import * as T from 'three';

// Reuse the terrain's exact vertices and normals so neighboring tiles meet at
// every slope. The overview texture stays available while a new tile is painted.
export function groundTiles(ground,cols,rows,paint) {
  const grid=ground.geometry;
  const {width, height}=grid.parameters;
  const dx=width/(cols-1),dz=height/(rows-1);
  const base=ground.material.map;
  const group=new T.Group();
  ground.parent.add(group);
  const tiles=[],cache=new Set();
  const budget=24*1024*1024; // texels
  let used=0,level=0;
  const step=4;
  for(let j=0;j<rows-1;j+=step)for(let i=0;i<cols-1;i+=step) {
    const ni=Math.min(i+step,cols-1),nj=Math.min(j+step,rows-1);
    const geometry=new T.BufferGeometry(),indices=[];
    const bounds=new T.Box3(),p=new T.Vector3();
    for(let z=j;z<=nj;z++)for(let x=i;x<=ni;x++) {
      const k=z*cols+x;
      bounds.expandByPoint(p.fromBufferAttribute(grid.attributes.position,k));
      if(x<ni && z<nj)indices.push(k,k+cols,k+1,k+cols,k+cols+1,k+1);
    }
    geometry.setIndex(indices);
    for(const [name,attr] of Object.entries(grid.attributes))geometry.setAttribute(name,attr);
    geometry.boundingBox=bounds;
    geometry.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
    const mesh=new T.Mesh(geometry,ground.material.clone());
    mesh.receiveShadow=true;
    mesh.matrixAutoUpdate=false;
    group.add(mesh);
    tiles.push({mesh,bounds,center:bounds.getCenter(new T.Vector3()),
      left:i*dx-width/2,top:j*dz-height/2,width:(ni-i)*dx,height:(nj-j)*dz,size:0});
  }

  function release(tile) {
    if(!cache.delete(tile))return;
    const map=tile.mesh.material.map;
    tile.mesh.material.map=base;
    map.dispose();
    map.image.width=map.image.height=0;
    used-=tile.size*tile.size;
    tile.size=0;
  }

  function fill(tile,size) {
    release(tile);
    // Extra pixels keep bilinear and mipmap samples continuous at tile edges.
    const pad=6/(size-12);
    const area={left:tile.left-pad*tile.width,top:tile.top-pad*tile.height,
      width:tile.width*(1+2*pad),height:tile.height*(1+2*pad)};
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const map=paint(canvas,area,tile);
    map.repeat.set(width/area.width,height/area.height);
    map.offset.set(-(area.left+width/2)/area.width,(area.top+area.height-height/2)/area.height);
    tile.mesh.material.map=map;
    tile.size=size;
    used+=size*size;
    cache.add(tile);
  }

  function update(frustum,pixelsPerMeter,center) {
    ground.visible=!frustum;
    group.visible=!!frustum;
    if(!frustum)return false;
    const visible=[];
    for(const tile of tiles) {
      tile.mesh.visible=frustum.intersectsBox(tile.bounds);
      if(tile.mesh.visible)visible.push(tile);
    }
    const target=step*dx*pixelsPerMeter*1.15;
    // Leave headroom before promoting the resolution. Crossing a single tile
    // boundary while dragging must not repeatedly invalidate the entire view.
    const size=[1536,1024,512,256].find(n=>n<=target*1.5 &&
      n*n*visible.length<=budget*(n>level ? 0.65 : 1)) || 128;
    level=size;
    const pending=[];
    for(const tile of visible) {
      if(cache.delete(tile))cache.add(tile);
      if(tile.size!==size)pending.push(tile);
    }
    // Spread texture creation over frames, prioritizing the center of the view.
    const dist=t=>t.center.distanceToSquared(center);
    pending.sort((a,b)=>dist(a)-dist(b));
    const count=Math.min(pending.length,Math.max(1,Math.min(6,Math.floor(1048576/(size*size)))));
    for(let i=0;i<count;i++)fill(pending[i],size);
    for(const tile of cache) {
      if(used<=budget)break;
      if(!tile.mesh.visible)release(tile);
    }
    return pending.length>count;
  }
  return {update,clear(){for(const tile of cache)release(tile);}};
}
