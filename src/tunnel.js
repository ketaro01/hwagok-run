import * as T from 'three';
import d from './map.json';

export const accessRoads=new Map();
const ramp=36;
function portal(bore,entry) {
  const points=d.roads[entry?bore.entry:bore.exit][0];
  const [x,z]=entry?points.at(-1):points[0];
  const [u,v]=entry?points[0]:points.at(-1);
  // The two one-way centerlines meet at the same node on Gangseo-ro.
  // Fan them out to the corresponding side of the undivided carriageway.
  const shift=(entry?4.2:-4.2)/Math.hypot(u-x,v-z);
  const end=[u+shift*(v-z),v-shift*(u-x)];
  const length=Math.hypot(end[0]-x,end[1]-z);
  const dx=(end[0]-x)/length,dz=(end[1]-z)/length;
  accessRoads.set(points,entry?[end,[x,z]]:[[x,z],end]);
  // Local +Z points out of the tunnel. Local X measures the lane offset.
  return {x,z,dx,dz,length,entry,name:bore.name,
    point:(w,s)=>[x+w*dz+s*dx,z-w*dx+s*dz],
    along:(u,v)=>(u-x)*dx+(v-z)*dz,
    across:(u,v)=>(u-x)*dz-(v-z)*dx};
}
const bores=d.tunnels.map(bore=>[portal(bore,true),portal(bore,false)]);
export const entrances=bores.map(pair=>pair[0]);
const mouths=bores.flat();
export function nearEntrance(x,z) {
  return mouths.some(p=>Math.abs(p.across(x,z))<9 && p.along(x,z)>-5 && p.along(x,z)<ramp+5);
}

// Cut the same opening in overview and detail textures. The retaining walls
// overlap the cut so texture filtering never exposes the underside of the map.
export function cutEntrances(ctx) {
  ctx.save();
  ctx.globalCompositeOperation='destination-out';
  ctx.strokeStyle='#000';
  ctx.lineWidth=9.6;
  ctx.lineCap='butt';
  for(const p of mouths) {
    ctx.beginPath();
    ctx.moveTo(...p.point(0,-.5));
    // Leave a half-meter overlap with the surface road at the flush joint.
    ctx.lineTo(...p.point(0,ramp-.55));
    ctx.stroke();
  }
  ctx.restore();
}

function sign(p) {
  const canvas=document.createElement('canvas');
  canvas.width=768;canvas.height=144;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#153e40';ctx.fillRect(0,0,768,144);
  ctx.strokeStyle='#d0dcd2';ctx.lineWidth=5;ctx.strokeRect(5,5,758,134);
  ctx.fillStyle='#fcfff6';ctx.textAlign='center';
  ctx.font='bold 98px "Malgun Gothic",sans-serif';
  ctx.fillText([...p.name].join(' '),384,107);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const mesh=new T.Mesh(new T.PlaneGeometry(7.5,1.4),new T.MeshBasicMaterial({map}));
  mesh.position.set(0,7.22,.89);
  return mesh;
}

function buildMouth(scene,p,terrain) {
  const group=new T.Group();
  group.position.set(p.x,p.base,p.z);
  group.rotation.y=Math.atan2(p.dx,p.dz);
  scene.add(group);
  const positions=[],colors=[],tint=new T.Color();
  function vertex(point,color) {
    positions.push(...point);
    tint.set(color);
    colors.push(tint.r,tint.g,tint.b);
  }
  function quad(a,b,c,d,color) {
    for(const point of [a,b,c,a,c,d])vertex(point,color);
  }
  function block(x,y,z,w,h,depth,color) {
    const g=new T.BoxGeometry(w,h,depth).translate(x,y,z);
    const a=g.attributes.position;
    for(const i of g.index.array)vertex([a.getX(i),a.getY(i),a.getZ(i)],color);
    g.dispose();
  }
  const deck=(x,s,dy=0)=>[x,p.floor(x,s)-p.base+dy,s];
  for(let i=-15;i<ramp;i++) {
    const j=i+1;
    const color=i<-7?'#161b21':i<0?'#30383e':'#4e555d';
    quad(deck(-5,i),deck(-5,j),deck(5,j),deck(5,i),color);
    if(i<-7)continue;
    if((i+9)%8<4)quad(deck(-.1,i,.04),deck(-.1,j,.04),deck(.1,j,.04),deck(.1,i,.04),'#eeeede');
    for(const side of [-1,1]) {
      const x=side*3.83;
      quad(deck(x,i,.04),deck(x,j,.04),deck(x+.14*side,j,.04),deck(x+.14*side,i,.04),'#edd18d');
      if(i<0)continue;
      const inner=side*4.25,outer=side*5.35;
      const top=s=>Math.max(terrain(...p.point(outer,s))-p.base+.38,8.22*(1-s/ramp),deck(inner,s,.48)[1]);
      const wall=(w,s)=>[w,top(s),s];
      quad(deck(inner,i,-.35),wall(inner,i),wall(inner,j),deck(inner,j,-.35),'#9a9c99');
      quad(wall(inner,i),wall(outer,i),wall(outer,j),wall(inner,j),'#d8d6c9');
      quad(wall(outer,i),[outer,-6,i],[outer,-6,j],wall(outer,j),'#a19f94');
      if(j===ramp)quad(wall(inner,j),wall(outer,j),[outer,-6,j],[inner,-6,j],'#8d908a');
      if(i%4===0) {
        const x=side*4.21;
        quad(deck(x,i),deck(x,i+.05),wall(x,i+.05),wall(x,i),'#787e7b');
      }
      if(i%5===2)block(side*4.19,deck(inner,i,.36)[1],i,.15,.19,.55,'#f4b746');
    }
  }
  // Concrete arch, recessed lining, ceiling lights and a dark interior.
  const arc=(i,outer,z)=>{
    const angle=i*Math.PI/24;
    return [(outer?5.04:4.24)*Math.cos(angle),3+(outer?3.56:2.9)*Math.sin(angle),z];
  };
  for(let i=0;i<24;i++) {
    quad(arc(i,false,.8),arc(i+1,false,.8),arc(i+1,true,.8),arc(i,true,.8),'#e5e3d9');
    const a=arc(i,true,.79),b=arc(i+1,true,.79);
    quad(a,b,[b[0],8.15,.79],[a[0],8.15,.79],'#aaa99e');
    quad(arc(i,false,.8),arc(i,false,-14),arc(i+1,false,-14),arc(i+1,false,.8),'#343b3c');
  }
  block(0,8.15,-1.7,12.6,.36,5.3,'#dddccf');
  // Rail above the headwall and a cap along the recessed roadside.
  for(let i=-6;i<=6;i+=2)block(i,8.81,.28,.095,1,.095,'#525f61');
  for(const y of [8.78,9.27])block(0,y,.28,12.15,.095,.095,'#465557');
  block(0,7.28,-1.75,12.15,1.58,5,'#979b92');
  block(0,3,-14,9,6.5,.3,'#10151a');
  for(const side of [-1,1]) {
    block(side*5.57,3.63,-1.7,1.08,8.8,5,'#adafa7');
    block(side*4.64,1.4,.45,.8,3.2,.7,'#dfded6');
    block(side*4.35,1.38,-6.8,.25,3.3,14.6,'#4c5555');
    block(side*4.02,.15,-6.4,.48,.3,14,'#a6a79e');
    for(let j=0;j<6;j++)block(side*4.51,.2+j*.37,.84,.46,.36,.11,j%2?'#343b3c':'#ffb62b');
    for(const s of [-1,-5,-9])block(side*2.9,4.89,s,.2,.15,2.4,'#fff1bb');
    if(p.entry) {
      const x=side*1.93;
      block(x,4.92,.48,1.25,.92,.21,'#162529');
      block(x,4.99,.603,.13,.51,.04,'#75ffab');
      quad([x-.34,4.94,.605],[x+.34,4.94,.605],[x,4.58,.605],[x,4.58,.605],'#75ffab');
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  mesh.castShadow=mesh.receiveShadow=true;
  group.add(mesh,sign(p));
}

export function buildTunnels(scene,terrain,routes) {
  for(const [entry,exit] of bores) {
    for(const p of [entry,exit]) {
      // DEM samples represent the hilltop. Estimate the bed independently from
      // the terrain at the approach and blend it into the existing road.
      p.base=terrain(p.x,p.z)-(p.z>0?7.9:6.45);
      const end=terrain(...p.point(0,ramp));
      p.floor=(x,s)=>{
        if(s<=0)return p.base;
        const blend=T.MathUtils.smoothstep(s,ramp-7,ramp);
        return T.MathUtils.lerp(p.base+(end-p.base)*s/ramp,terrain(...p.point(x,s)),blend)+.035;
      };
      buildMouth(scene,p,terrain);
    }
    for(const side of [-1,1]) {
      const nodes=[],bounds=new T.Box3();
      let length=0;
      function append(p,s,w) {
        const [x,z]=p.point(w,s),last=nodes.at(-1);
        if(last)length+=Math.hypot(x-last.x,z-last.z);
        nodes.push({x,z,d:length});
        bounds.expandByPoint(new T.Vector3(x,p.floor(w,s),z));
      }
      append(entry,entry.length,-side*1.89);
      append(entry,-11,-side*1.89);
      const hiddenStart=length;
      append(exit,-11,side*1.89);
      const hiddenEnd=length;
      append(exit,exit.length,side*1.89);
      const height=(x,z)=>{
        const p=entry.along(x,z)>-19?entry:exit;
        return p.floor(p.across(x,z),p.along(x,z));
      };
      const travelers=Array.from({length:4},(_,i)=>({start:i*length/4,style:i*3+(side+1),size:.98}));
      routes.push({nodes,length,bounds:bounds.expandByScalar(4),travelers,main:true,walking:false,
        speed:side===1?10.3:8.9,phase:(side===1?28:95)+(entry.z>0?40:0),lights:[],height,hiddenStart,hiddenEnd});
    }
  }
}
