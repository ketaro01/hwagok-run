import {groundTiles} from './groundTiles.js';
import {trafficRoutes} from './traffic.js';
import {accessRoads,buildTunnels,cutEntrances,nearEntrance} from './tunnel.js';
import {seeded} from './materials.js';
import {drawParcel, footprintShade} from './ground.js';
import {cityBlocks, models, objectBatch} from './objects.js';
import * as T from 'three';
import d from './map.json';

export const {width:W, depth:D} = d;
const {cols,rows,heights}=d;
const minimum=Math.min(...heights);
// Use the rendered triangle plane for small moving objects, including on slopes.
export function surfaceHeight(x,z) {
  const u=T.MathUtils.clamp((x/W+.5)*(cols-1),0,cols-1);
  const v=T.MathUtils.clamp((z/D+.5)*(rows-1),0,rows-1);
  const i=Math.min(cols-2,Math.floor(u)),j=Math.min(rows-2,Math.floor(v)),k=j*cols+i;
  const a=u-i,b=v-j;
  return (a+b<=1
    ? heights[k]*(1-a-b)+heights[k+1]*a+heights[k+cols]*b
    : heights[k+cols+1]*(a+b-1)+heights[k+1]*(1-b)+heights[k+cols]*(1-a))-minimum;
}
export function altitude(x,z) {
  const u=T.MathUtils.clamp((x/W+.5)*(cols-1),0,cols-1);
  const v=T.MathUtils.clamp((z/D+.5)*(rows-1),0,rows-1);
  const i=Math.min(cols-2,Math.floor(u)),j=Math.min(rows-2,Math.floor(v)),k=j*cols+i;
  return T.MathUtils.lerp(T.MathUtils.lerp(heights[k],heights[k+1],u-i),
    T.MathUtils.lerp(heights[k+cols],heights[k+cols+1],u-i),v-j)-minimum;
}
function path(ctx,pts,closed=false) {
  ctx.moveTo(...pts[0]);
  for(const p of pts.slice(1)) ctx.lineTo(...p);
  if(closed) ctx.closePath();
}
const streetWidths = {
  trunk:21, primary:15, secondary:14, tertiary:10, residential:5.5,
  primary_link:6, secondary_link:5, service:4, footway:2, steps:2, path:2, pedestrian:3
};

const fullArea={left:-W/2,top:-D/2,width:W,height:D};
const featureBounds=new WeakMap();
function featuresIn(area) {
  // Include strokes and sidewalks even when their centerlines are off-screen.
  const margin=16;
  function overlaps([points]) {
    let b=featureBounds.get(points);
    if(!b) {
      b={x0:Infinity,z0:Infinity,x1:-Infinity,z1:-Infinity};
      for(const [x,z] of points) {
        b.x0=Math.min(b.x0,x); b.x1=Math.max(b.x1,x);
        b.z0=Math.min(b.z0,z); b.z1=Math.max(b.z1,z);
      }
      featureBounds.set(points,b);
    }
    return b.x1>=area.left-margin && b.x0<=area.left+area.width+margin &&
      b.z1>=area.top-margin && b.z0<=area.top+area.height+margin;
  }
  return {surfaces:d.surfaces.filter(overlaps),parks:d.parks.filter(overlaps),
    roads:d.roads.filter(overlaps),buildings:d.buildings.filter(overlaps),models:d.models.filter(overlaps)};
}

function drawBase(green,c,area=fullArea,features=d,parkingSpots) {
  const ctx = c.getContext('2d');
  const sx=c.width/area.width,sy=c.height/area.height;
  ctx.setTransform(sx,0,0,sy,-area.left*sx,-area.top*sy);
  ctx.fillStyle = '#b9b5a9';
  ctx.fillRect(-W/2,-D/2,W,D);
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [points,use,sport] of features.surfaces) {
    if (use==='school' || (green && use==='residential'))drawParcel(ctx,points,use,sport);
  }
  if (green) {
    for (const rings of features.parks) {
      ctx.beginPath();
      for (const ring of rings) path(ctx,ring,true);
      ctx.fillStyle = '#87aa63';
      ctx.fill('evenodd');
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#488e61';
      ctx.stroke();
    }
  }
  for(const [points,use,sport] of features.surfaces) {
    if(use==='parking' || use==='playground' || use==='pitch')drawParcel(ctx,points,use,sport,parkingSpots);
  }
  // Outline streets first to give intersecting roads continuous pavement.
  for (const edge of [true,false]) {
    for (const [points,type] of features.roads) {
      if (type==='crossing') continue;
      ctx.beginPath();
      path(ctx,accessRoads.get(points) || points);
      const w = accessRoads.has(points) ? 8.4 : streetWidths[type] || 4;
      const road = w>=10 ? '#4e555d' : w>=5 ? '#777b7d' : w>=4 ? '#90918e' : '#d5c39e';
      ctx.strokeStyle = edge ? '#d9d4c9' : accessRoads.has(points) ? '#4e555d' : road;
      ctx.lineWidth = w + (edge ? (w>=10 ? 6 : 2) : 0);
      ctx.stroke();
    }
  }
  for (const [points,type] of features.roads) {
    if (type==='crossing') {
      ctx.save();
      ctx.beginPath();
      path(ctx,points);
      ctx.lineCap='butt';
      ctx.setLineDash([.8,.8]);
      ctx.lineWidth=4.5;
      ctx.strokeStyle='#fffef5';
      ctx.stroke();
      ctx.restore();
      continue;
    }
    const w=streetWidths[type] || 4;
    if (w<10) continue;
    const approach=accessRoads.has(points);
    ctx.beginPath();
    path(ctx,accessRoads.get(points) || points);
    ctx.strokeStyle = approach?'#f5f3e8':'#ffe2a1';
    if(approach)ctx.setLineDash([4,5]);
    ctx.lineWidth = .35;
    ctx.stroke();
    if(approach){ctx.setLineDash([]);continue;}
    ctx.setLineDash([4,5]);
    ctx.strokeStyle = '#f5f3e8';
    ctx.lineWidth = .25;
    for (let i=1;i<points.length;i++) {
      const [x,z] = points[i-1], [u,v] = points[i];
      const length = Math.hypot(u-x,v-z);
      if (length<4) continue;
      ctx.save();
      ctx.translate(x,z);
      ctx.rotate(Math.atan2(v-z,u-x));
      ctx.beginPath();
      for (const side of [-1,1]) {
        ctx.moveTo(0,side*w/4);
        ctx.lineTo(length,side*w/4);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.setLineDash([]);
  }
}

function scenery(baseMap,parkingSpots) {
  const mask = document.createElement('canvas');
  mask.width = Math.ceil(W);
  mask.height = Math.ceil(D);
  const ctx = mask.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(baseMap,0,0,W,D);
  ctx.translate(W/2,D/2);
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2;
  for (const [points] of [...d.buildings,...d.models]) {
    ctx.beginPath();
    path(ctx,points,true);
    ctx.fill();
    ctx.stroke();
  }
  const pixels = ctx.getImageData(0,0,W,D).data;
  function pixel(x,z) {
    if (Math.abs(x)>W/2-4 || Math.abs(z)>D/2-4) return 0;
    return pixels[4*(Math.floor(z+D/2)*W+Math.floor(x+W/2))];
  }
  let seed=4505;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const pick=list=>list[Math.floor(random()*list.length)];
  const trees=objectBatch(), street=objectBatch();
  const leaves=['#487e49','#84a74c','#a1bc63','#538955','#608e42','#9baa53','#678e46'];
  const cars=['#e9e9ec','#4478ae','#f4ad48','#d25d47','#fefefe','#627486','#b1ccd5'];
  let parked=0;
  for(const [x,z,angle] of parkingSpots) {
    if(random()>.68 || pixel(x,z)!==125)continue;
    const dx=Math.cos(angle)*1.7,dz=-Math.sin(angle)*1.7;
    if(pixel(x+dx,z+dz)!==125 || pixel(x-dx,z-dz)!==125)continue;
    const rotation=angle+(random()<.5?Math.PI:0),paint=pick(cars);
    if(parked++%2===0)street.place(models.car,x,altitude(x,z)+.1,z,rotation,.98,paint);
  }
  for (let x=-W/2+5;x<W/2-4;x+=8) {
    for (let z=-D/2+5;z<D/2-4;z+=8) {
      const xx=x+random()*6-3, zz=z+random()*6-3;
      if(nearEntrance(xx,zz))continue;
      const cover=pixel(xx,zz);
      if(cover===185 && random()<.24) {
        const space=[[-3,0],[3,0],[0,3],[0,-3]].every(([dx,dz])=>pixel(xx+dx,zz+dz)===185);
        if(space) {
          const model=random()<.48?models.shrub:models.broadleaf;
          trees.place(model,xx,altitude(xx,zz),zz,random()*6,.8+random()*.35,pick(leaves));
        }
        continue;
      }
      const lawn=cover===177;
      if(cover!==135 && !lawn)continue;
      if(lawn && random()<.45)continue;
      const y = altitude(xx,zz);
      if (random()<.035) {
        trees.place(models.bench,xx,y,zz,random()*Math.PI,1.2);
      } else {
        const pine=random()<.3;
        const size=lawn ? .74+random()*.43 : 1.02+random()*.78;
        trees.place(pine?models.pine:models.broadleaf,xx,y,zz,random()*6,size,
          pine?pick(['#357452','#427b4a','#356847']):pick(leaves));
        if(pixel(xx+3,zz+2)===cover && random()<.45) {
          trees.place(models.shrub,xx+3,altitude(xx+3,zz+2),zz+2,random()*6,1.4,pick(leaves));
        }
      }
    }
  }
  for (const [points,type] of d.roads) {
    if(accessRoads.has(points))continue;
    const w=streetWidths[type]||4;
    if (w<5.5) continue;
    for (let i=1;i<points.length;i++) {
      const [x,z]=points[i-1], [u,v]=points[i];
      const length=Math.hypot(u-x,v-z);
      if (length<14) continue;
      const dx=(u-x)/length, dz=(v-z)/length;
      const angle=-Math.atan2(dz,dx);
      for (const side of [-1,1]) {
        for (let s=7+random()*9;s<length-6;s+=14+random()*7) {
          const px=x+dx*s, pz=z+dz*s;
          const offset=w/2+1.6;
          const tx=px-dz*offset*side, tz=pz+dx*offset*side;
          if (!nearEntrance(tx,tz) && pixel(tx,tz)>170 && (w>=10 || random()<.43)) {
            if (random()<.22) {
              street.place(models.lamp,tx,altitude(tx,tz),tz,angle+(side===1?Math.PI:0),1);
            } else {
              trees.place(models.broadleaf,tx,altitude(tx,tz),tz,random()*6,.7+random()*.38,pick(leaves));
            }
          }
        }
      }
    }
  }
  const routes=trafficRoutes(d.roads.filter(([p])=>!accessRoads.has(p)),streetWidths,pixel,seeded(724));
  return {green:trees.build(),street:street.build(),routes};
}
function texture(c,renderer) {
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;
}
// Marching triangles gives the route card contours from the same elevation grid.
export function contourCard() {
  const c=document.querySelector('#contours');c.width=520;c.height=340;
  const ctx=c.getContext('2d');ctx.scale(c.width/40,c.height/34);ctx.translate(-18,-22);
  ctx.lineWidth=.09;ctx.strokeStyle='#93bba663';
  for(let h=11;h<78;h+=1.8){
    ctx.beginPath();
    for(let j=21;j<58;j++)for(let i=17;i<60;i++){
      const k=j*cols+i;
      const corners=[[i,j,heights[k]],[i+1,j,heights[k+1]],[i+1,j+1,heights[k+1+cols]],[i,j+1,heights[k+cols]]];
      for(const tri of [[0,1,2],[0,2,3]]){
        const hits=[];
        for(let a=0;a<3;a++){
          const p=corners[tri[a]],q=corners[tri[(a+1)%3]];
          if((p[2]<h)===(q[2]<h))continue;
          const f=(h-p[2])/(q[2]-p[2]); hits.push([p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f]);
        }
        if(hits.length===2){ctx.moveTo(...hits[0]);ctx.lineTo(...hits[1]);}
      }
    }ctx.stroke();
  }
}
const maxHeight=Math.max(...heights)-minimum;
function visibleGround(camera) {
  // Intersect the orthographic view with both limits of the terrain height.
  const ray=camera.getWorldDirection(new T.Vector3());
  const bounds=new T.Box2(),p=new T.Vector3(),point=new T.Vector2();
  for(const x of [-1,1])for(const y of [-1,1]) {
    p.set(x,y,0).unproject(camera);
    const t=-p.y/ray.y;
    bounds.expandByPoint(point.set(p.x+t*ray.x,p.z+t*ray.z));
  }
  function atHeights(low,high) {
    const box=bounds.clone();
    box.min.x+=Math.min(low*ray.x/ray.y,high*ray.x/ray.y);
    box.max.x+=Math.max(low*ray.x/ray.y,high*ray.x/ray.y);
    box.min.y+=Math.min(low*ray.z/ray.y,high*ray.z/ray.y);
    box.max.y+=Math.max(low*ray.z/ray.y,high*ray.z/ray.y);
    return box.intersect(new T.Box2(new T.Vector2(-W/2,-D/2),new T.Vector2(W/2,D/2)));
  }
  const box=atHeights(0,maxHeight);
  if(box.isEmpty() || camera.zoom<2)return box;
  // A distant hill should not lower the resolution of a close-up in a valley.
  const col=x=>(x/W+.5)*(cols-1),row=z=>(z/D+.5)*(rows-1);
  let low=maxHeight,high=0;
  for(let j=Math.floor(row(box.min.y));j<=Math.ceil(row(box.max.y));j++){
    for(let i=Math.floor(col(box.min.x));i<=Math.ceil(col(box.max.x));i++){
      const h=heights[j*cols+i]-minimum;
      low=Math.min(low,h);high=Math.max(high,h);
    }
  }
  return atHeights(low,high);
}

export function makeWorld(scene,renderer,sun) {
  const parkingSpots=[];
  const baseMap=document.createElement('canvas');
  baseMap.width=baseMap.height=Math.min(3072,renderer.capabilities.maxTextureSize);
  drawBase(true,baseMap,fullArea,d,parkingSpots);
  const {green,street,routes}=scenery(baseMap,parkingSpots);
  const groundMap=texture(baseMap,renderer);
  const grid=new T.PlaneGeometry(W,D,cols-1,rows-1);grid.rotateX(-Math.PI/2);
  const pos=grid.attributes.position;
  for(let i=0;i<pos.count;i++)pos.setY(i,heights[i]-minimum);
  grid.computeVertexNormals();
  const ground=new T.Mesh(grid,new T.MeshLambertMaterial({map:groundMap,alphaTest:.5}));ground.receiveShadow=true;scene.add(ground);
  buildTunnels(scene,surfaceHeight,routes);
  const sides=[];
  function edge(a,b){const top=p=>[p[0],altitude(...p),p[1]],low=p=>[p[0],-8,p[1]];sides.push(...top(a),...top(b),...low(a),...low(a),...top(b),...low(b));}
  for(let i=0;i<cols-1;i++)for(const z of [-D/2,D/2])edge([(i/(cols-1)-.5)*W,z],[((i+1)/(cols-1)-.5)*W,z]);
  for(let j=0;j<rows-1;j++)for(const x of [-W/2,W/2])edge([x,(j/(rows-1)-.5)*D],[x,((j+1)/(rows-1)-.5)*D]);
  const skirt=new T.BufferGeometry();skirt.setAttribute('position',new T.Float32BufferAttribute(sides,3));skirt.computeVertexNormals();
  scene.add(new T.Mesh(skirt,new T.MeshLambertMaterial({color:0xc4c0a9,side:T.DoubleSide})));
  const floor=new T.Mesh(new T.PlaneGeometry(26000,26000),new T.MeshBasicMaterial({color:0xe6eae0}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-9;scene.add(floor);
  const lines=new T.GridHelper(12000,240,0xcbd4c8,0xcbd4c8);lines.position.y=-8.8;lines.material.transparent=true;lines.material.opacity=.54;scene.add(lines);

  const buildings = cityBlocks(d.buildings, altitude);
  const examples = cityBlocks(d.models, altitude);
  buildings.add(examples);
  function finishGround(map,features) {
    const ctx=map.image.getContext('2d');
    if(buildings.visible) {
      footprintShade(ctx,features.buildings);
      if(examples.visible)footprintShade(ctx,features.models);
    }
    cutEntrances(ctx);
    map.needsUpdate=true;
  }
  finishGround(groundMap,d);
  scene.add(buildings,green,street,sun.target);
  const sunOffset=sun.position.clone();
  function focusShadows(x,z,radius) {
    sun.target.position.set(x,0,z);
    sun.position.copy(sunOffset).add(sun.target.position);
    Object.assign(sun.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate=true;
  }
  const tiles=groundTiles(ground,cols,rows,(canvas,area,tile)=>{
    // The crop changes slightly with texture resolution. Index the feature
    // list once with enough padding for all sampling resolutions.
    tile.features??=featuresIn({left:tile.left-5,top:tile.top-5,width:tile.width+10,height:tile.height+10});
    drawBase(green.visible,canvas,area,tile.features);
    const map=texture(canvas,renderer);
    finishGround(map,tile.features);
    return map;
  });
  const frustum=new T.Frustum(),projection=new T.Matrix4();
  const layers=[buildings,examples,green,street];
  let shadowArea=null;
  function prepareView(camera) {
    const box=visibleGround(camera);
    const extent=box.getSize(new T.Vector2());
    const span=Math.max(extent.x,extent.y);
    const near=!box.isEmpty() && span<1150;
    const center=box.getCenter(new T.Vector2());
    if(near) {
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      // Shadows are static across pans. Recenter only outside a generous guard band.
      if(!shadowArea || !shadowArea.containsBox(box) || shadowArea.max.x-shadowArea.min.x>Math.max(131,span*3.5)) {
        const size=Math.max(130,span*1.9);
        shadowArea=new T.Box2().setFromCenterAndSize(center,new T.Vector2(size,size));
        focusShadows(center.x,center.y,size*.71+125);
      }
    } else if(shadowArea) {
      shadowArea=null;
      focusShadows(0,0,1620);
    }
    let shadow=null;
    if(near && renderer.shadowMap.needsUpdate) {
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      shadow=sun.shadow.getFrustum();
    }
    for(const layer of layers)layer.select(near?frustum:null,shadow);
    const density=renderer.domElement.width*camera.zoom/(camera.right-camera.left);
    const target=new T.Vector3(center.x,altitude(center.x,center.y),center.y);
    return tiles.update(near && density>1.65 ? frustum:null,density,target);
  }
  return {
    buildings, examples, green, street, routes, baseMap, prepareView,
    updateGround() {
      drawBase(green.visible,baseMap);
      finishGround(groundMap,d);
      tiles.clear();
    }
  };
}
