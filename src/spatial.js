import * as T from 'three';

// Group static geometry in world space without changing feature IDs or materials.
export function cellKey(x,z) {
  return Math.floor(x/128)*1000+Math.floor(z/128);
}

export class SpatialLayer extends T.Group {
  constructor() {
    super();
    this.overview=new T.Group();
    this.detail=new T.Group();
    this.cells=new Map();
    this.add(this.overview,this.detail);
  }

  addPart(mesh,key,bounds) {
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.matrixAutoUpdate=false;
    if(key===undefined) {
      this.overview.add(mesh);
      return;
    }
    if(!this.cells.has(key)) {
      const group=new T.Group();
      group.matrixAutoUpdate=false;
      this.cells.set(key,{group,box:new T.Box3()});
      this.detail.add(group);
    }
    const cell=this.cells.get(key);
    cell.box.union(bounds);
    cell.group.add(mesh);
  }

  // Merge distant views into one draw per material. Up close, keep only visible
  // cells plus any that can cast into a shadow map being refreshed this frame.
  select(frustum,shadow) {
    this.overview.visible=!frustum;
    this.detail.visible=!!frustum;
    if(!frustum)return;
    for(const {group,box} of this.cells.values()) {
      group.visible=frustum.intersectsBox(box) || !!shadow?.intersectsBox(box);
    }
  }

  addSurface(mesh,ranges) {
    if(!ranges.length)return;
    this.addPart(mesh);
    const {attributes}=mesh.geometry;
    const p=new T.Vector3();
    for(const {key,start,count} of ranges) {
      // Draw ranges share the original GPU buffers. Each needs its own bounds
      // since Three's default bounding sphere would include the entire city.
      const geometry=new T.BufferGeometry();
      for(const [name,attribute] of Object.entries(attributes))geometry.setAttribute(name,attribute);
      geometry.setDrawRange(start,count);
      const bounds=new T.Box3();
      for(let i=start;i<start+count;i++)bounds.expandByPoint(p.fromBufferAttribute(attributes.position,i));
      geometry.boundingBox=bounds;
      geometry.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
      this.addPart(new T.Mesh(geometry,mesh.material),key,bounds);
    }
  }

  addInstances(geometry,material,parts) {
    let total=0;
    for(const items of parts.values())total+=items.length;
    const all=new T.InstancedMesh(geometry,material,total);
    this.addPart(all);
    const color=new T.Color();
    let i=0;
    for(const [key,items] of parts) {
      const start=i;
      for(const item of items) {
        all.setMatrixAt(i,item.matrix);
        all.setColorAt(i++,color.set(item.color));
      }
      const mesh=new T.InstancedMesh(geometry,material,0);
      mesh.count=items.length;
      const slice=(attr,n)=>new T.InstancedBufferAttribute(attr.array.subarray(start*n,i*n),n);
      mesh.instanceMatrix=slice(all.instanceMatrix,16);
      mesh.instanceColor=slice(all.instanceColor,3);
      mesh.computeBoundingBox();
      mesh.boundingSphere=mesh.boundingBox.getBoundingSphere(new T.Sphere());
      this.addPart(mesh,key,mesh.boundingBox);
    }
  }
}
