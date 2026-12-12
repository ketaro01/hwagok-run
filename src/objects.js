import * as T from 'three';
import {facade, foliage, metalRoof} from './materials.js';
import {cellKey, SpatialLayer} from './spatial.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// A prototype is built once. Its parts share geometry and material across every placement.
const box = new T.BoxGeometry();
const leaves = new Map();
function canopy(pine, overhead=false) {
  const shape=overhead ? new T.PlaneGeometry().rotateX(-Math.PI/2)
    : mergeGeometries([0,Math.PI/3,2*Math.PI/3].map(a=>new T.PlaneGeometry().rotateY(a)));
  const material=new T.MeshLambertMaterial({
    map:foliage(pine,overhead),side:T.DoubleSide,alphaTest:.36,
  });
  leaves.set(shape,material);
  return shape;
}
const deciduous=canopy(false);
const evergreen=canopy(true);
const topLeaves=canopy(false,true);
const pole = new T.CylinderGeometry(1, 1, 1, 6);
const wheel = new T.CylinderGeometry(1,1,1,10).rotateX(Math.PI/2);
const windshield = new T.BoxGeometry();
const pane=windshield.attributes.position;
for(let i=0;i<pane.count;i++) {
  if(pane.getY(i)>0) {
    pane.setX(i,pane.getX(i)*.69-.035);
    pane.setZ(i,pane.getZ(i)*.87);
  }
}
windshield.computeVertexNormals();
const part = (geometry, color, x, y, z, sx, sy, sz) => ({geometry, color, x, y, z, sx, sy, sz});
const block = (...args) => part(box, ...args);
const trunk = part(pole, '#785a45', 0, 1.8, 0, .35, 3.8, .35);

export const models = {
  broadleaf: [
    trunk,
    part(deciduous,null,0,5.6,0,8.6,8.4,8.6),
    part(topLeaves,null,0,6.1,0,7.8,1,7.8),
  ],
  pine: [
    trunk,
    part(evergreen,null,0,6.5,0,7.5,11.7,7.5),
    part(topLeaves,null,0,4.5,0,5.3,1,5.3),
  ],
  shrub: [
    part(deciduous,null,0,.8,0,3.3,2,3.3),
    part(topLeaves,null,0,1.1,0,3,1,3),
  ],
  solar: [
    block('#242e36',0,.18,0,4.8,.38,3.2),
    block('#28435c',0,.41,0,4.8,.12,3.2),
    ...[-2.38,-1.2,0,1.2,2.38].map(x=>block('#afbac4',x,.49,0,.052,.04,3.2)),
    ...[-1.58,0,1.58].map(z=>block('#afbac4',0,.49,z,4.8,.04,.05)),
  ],
  vent: [
    block('#656967',0,.16,0,2.6,.32,1.6),
    block('#cccfc9',0,.53,0,2.44,.55,1.48),
    ...[-.58,.58].map(x=>part(pole,'#364047',x,.85,0,.46,.1,.46)),
  ],
  lamp: [
    part(pole, '#465462', 0, 3.4, 0, .13, 6.8, .13),
    block('#495865', 0, 6.8, .8, .22, .25, 1.8),
    block('#ffe4a4', 0, 6.61, 1.55, .5, .2, 1),
  ],
  car: [
    block(null, 0, .62, 0, 4.4, .75, 1.85),
    part(windshield,'#253d4b',-.12,1.23,0,3.1,.58,1.78),
    block(null, -.23, 1.54, 0, 2.14, .09, 1.56),
    block('#263038',2.21,.53,0,.05,.26,1.15),
    ...[-1,1].flatMap(side=>[
      block('#fff5cf',2.21,.79,.65*side,.06,.17,.44),
      block('#b33627',-2.21,.76,.65*side,.06,.2,.44),
      ...[-1.4,1.4].map(x=>part(wheel,'#22252a',x,.32,.87*side,.35,.35,.23)),
    ]),
  ],
  rooftop: [
    block('#abb0b1', 0, 1, 0, 3.3, 2.2, 3.1),
    block('#e8e7e1', 0, 2.18, 0, 3.65, .28, 3.45),
    block('#728392', .7, 2.5, 0, 1.25, .4, 1.5),
  ],
  bench: [
    block('#ad5f32', 0, .56, 0, 2.5, .17, .72),
    block('#c37c49', 0, 1, -.3, 2.5, .56, .16),
    ...[-.86, .86].map(x => block('#485749', x, .25, 0, .16, .5, .62)),
  ],
};

export function objectBatch() {
  const batches = new Map();
  const parent = new T.Object3D(), child = new T.Object3D();
  const matrix = new T.Matrix4();
  const material = new T.MeshLambertMaterial();
  return {
    place(model, x, y, z, rotation, size, tint) {
      const key=cellKey(x,z);
      parent.position.set(x, y, z);
      parent.rotation.y = rotation;
      parent.scale.setScalar(size);
      parent.updateMatrix();
      for (const p of model) {
        if (!batches.has(p.geometry)) batches.set(p.geometry,new Map());
        const parts=batches.get(p.geometry);
        if(!parts.has(key))parts.set(key,[]);
        child.position.set(p.x, p.y, p.z);
        child.scale.set(p.sx, p.sy, p.sz);
        child.updateMatrix();
        matrix.multiplyMatrices(parent.matrix, child.matrix);
        parts.get(key).push({matrix:matrix.clone(), color:p.color || tint});
      }
    },
    build(group=new SpatialLayer()) {
      for (const [geometry, parts] of batches) {
        group.addInstances(geometry,leaves.get(geometry) || material,parts);
      }
      batches.clear();
      return group;
    }
  };
}

function surface(map) {
  const coords = [], colors = [], uvs = [];
  const ranges=[];
  const color = new T.Color();
  return {
    triangle(a, b, c, paint, uv) {
      if(ranges.at(-1)?.key!==this.key)ranges.push({key:this.key,start:coords.length/3,count:0});
      ranges.at(-1).count+=3;
      coords.push(...a,...b,...c);
      color.set(paint);
      for (let i=0;i<3;i++) colors.push(color.r,color.g,color.b);
      if (uv) uvs.push(...uv);
    },
    quad(a,b,c,d,paint,uv=[0,0,1,0,1,1,0,1]) {
      this.triangle(a,b,c,paint,uv.slice(0,6));
      this.triangle(a,c,d,paint,[uv[0],uv[1],...uv.slice(4)]);
    },
    build(group) {
      if(!coords.length)return;
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(coords,3));
      geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      if (map) geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
      geometry.computeVertexNormals();
      const material = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map});
      group.addSurface(new T.Mesh(geometry,material),ranges);
    }
  };
}

const skins = {
  brick:facade('brick'), apartment:facade('apartment'), glass:facade('glass'),
  home:facade('home'), shop:facade('shop'), metal:metalRoof()
};

function pitchedRoof(roof, metal, trim, color) {
  const [a,b,c,d]=roof;
  const ridge=(p,q)=>[(p[0]+q[0])/2,p[1]+Math.min(3,Math.hypot(q[0]-p[0],q[2]-p[2])*.2),(p[2]+q[2])/2];
  const left=ridge(a,b),right=ridge(d,c);
  metal.quad(a,d,right,left,color);
  metal.quad(b,c,right,left,color);
  trim.triangle(a,b,left,'#c9b7a4');
  trim.triangle(c,d,right,'#c9b7a4');
}

export function cityBlocks(footprints, altitude) {
  const group = new SpatialLayer();
  const layers=Object.fromEntries(Object.entries(skins).map(([name,map])=>[name,surface(map)]));
  const trim=surface(null);
  const equipment=objectBatch();
  const paint=['#ddc5ae','#ded9ce','#d0ceca','#f1dec3','#c4cbd1','#f3eadb','#d8aa91'];
  const caps=['#c9c5bd','#eee5d4','#c7c4be','#94aaa5','#b5afa3','#d0d1c9','#62958a','#cdd4d7','#ac6951','#657b90'];
  const offset=(p,dy)=>[p[0],p[1]+dy,p[2]];
  const surfaces=[...Object.values(layers),trim];
  const ordered=footprints.map(([points],index)=>({index,key:cellKey(...points[0])}));
  ordered.sort((a,b)=>a.key-b.key);
  for (const {index,key} of ordered) {
    for(const surface of surfaces)surface.key=key;
    const [points,h,kind]=footprints[index];
    const base=Math.max(...points.map(p=>altitude(...p)));
    const top=base+h;
    const roof=points.map(([x,z])=>[x,top,z]);
    const facets=T.ShapeUtils.triangulateShape(points.map(p=>new T.Vector2(...p)),[]);
    const commercial=kind==='commercial' || (kind!=='apartments' && h>18);
    const apartment=kind==='apartments'||h>28;
    const brick=!apartment && !commercial && index%3===0;
    const style=apartment?'apartment':commercial?'glass':brick?'brick':'home';
    const walls=layers[style];
    const wallColor=brick || commercial ? '#ffffff' : paint[index%paint.length];
    const example=kind==='model';
    const roofColor=example ? ['#9dbbcf','#afc9da','#afbfce'][index%3]
      : commercial ? '#d9dede' : caps[index%caps.length];
    const floors=Math.max(1,Math.round(h/3.2));
    const pitch=roof.length===4 && (kind==='house' || example) && h<=10 && index%3===0;
    let bestRadius=0, center;
    if(pitch) pitchedRoof(roof,layers.metal,trim,example?roofColor:['#8b4933','#435463','#7f5547'][index%3]);
    for(const [i,j,k] of facets) {
      const a=roof[i], b=roof[j], c=roof[k];
      if(!pitch)trim.triangle(c,b,a,roofColor);
      const ab=Math.hypot(a[0]-b[0],a[2]-b[2]);
      const bc=Math.hypot(b[0]-c[0],b[2]-c[2]);
      const ca=Math.hypot(c[0]-a[0],c[2]-a[2]);
      const perimeter=ab+bc+ca;
      const radius=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])) / perimeter;
      if (radius>bestRadius) {
        bestRadius=radius;
        center=[0,2].map(axis=>(a[axis]*bc+b[axis]*ca+c[axis]*ab)/perimeter);
      }
    }
    const angle=Math.atan2(roof[0][2]-roof[1][2],roof[1][0]-roof[0][0]);
    if(!pitch && bestRadius>1.8) {
      const model=index%5===0?models.solar:index%3===0?models.vent:models.rooftop;
      equipment.place(model,center[0],top,center[1],angle,Math.min(1.4,bestRadius/3));
      if(bestRadius>5)equipment.place(models.vent,center[0]+3.4,top,center[1],angle,.9);
    }
    const area=T.ShapeUtils.area(points.map(p=>new T.Vector2(...p)));
    const sign=area>0?1:-1;
    for(let i=0;i<roof.length;i++) {
      const a=roof[i], b=roof[(i+1)%roof.length];
      const span=Math.hypot(a[0]-b[0],a[2]-b[2]);
      if(span<.05)continue;
      const u=[a[0],altitude(a[0],a[2])-1.5,a[2]], v=[b[0],altitude(b[0],b[2])-1.5,b[2]];
      const repeats=Math.max(1,Math.round(span/3.25))/4;
      const shop=(kind==='commercial' || (example && h>15)) && span>4 && floors>=2;
      const p=shop?offset(a,-h+h/floors):u;
      const q=shop?offset(b,-h+h/floors):v;
      if(span<2.2) {
        trim.quad(a,b,v,u,wallColor);
      } else {
        const row=index%4/4;
        const topUV=row+floors/4;
        const bottomUV=shop ? row+.25 : row;
        const minU=shop?bottomUV:row+(u[1]-base)/12.8;
        const minV=shop?bottomUV:row+(v[1]-base)/12.8;
        walls.quad(a,b,q,p,wallColor,[0,topUV,repeats,topUV,repeats,minV,0,minU]);
        if(shop) {
          const tone=1-row;
          layers.shop.quad(p,q,v,u,'#ffffff',[0,tone,repeats,tone,repeats,tone-.26,0,tone-.26]);
        }
      }
      if(pitch || span<1)continue;
      const rise=apartment ? .84 : .44;
      const ta=offset(a,rise),tb=offset(b,rise);
      const inset=(p,w)=>[p[0]-(b[2]-a[2])*w*sign/span,p[1],p[2]+(b[0]-a[0])*w*sign/span];
      trim.quad(a,b,tb,ta,'#8a8983');
      trim.quad(ta,tb,inset(tb,.23),inset(ta,.23),'#efefea');
      const edgeA=offset(a,.025),edgeB=offset(b,.025);
      trim.quad(edgeA,edgeB,inset(edgeB,.48),inset(edgeA,.48),'#686c69');
    }
  }
  for(const surface of surfaces)surface.build(group);
  equipment.build(group);
  return group;
}
