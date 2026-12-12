import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {models} from './objects.js';
import {advanceTraffic,sampleLane} from './traffic.js';
import {surfaceHeight} from './terrain.js';

const paint=['#f8f8f1','#325c87','#e8a634','#ae3736','#bfc7cd','#49535c','#e6e4db','#28857a'];
const coats=['#cd4936','#2776aa','#efa92b','#226354','#f4eedf','#77588f','#df7967','#32435f'];
const pants=['#273348','#484547','#324d66','#776854'];
const skin=['#deb08d','#f1c69d','#b88466','#edba91'];
const hair=['#322825','#1e1c21','#50413a','#282425'];

// Bake each car paint variant once. All cars with that finish use one draw call.
function vehicle(color,compact) {
  const parts=(compact?models.car.slice(0,3):models.car).map(p=>{
    const g=p.geometry.clone().scale(p.sx,p.sy,p.sz).translate(p.x,p.y,p.z);
    const c=new T.Color(p.color || color);
    const rgb=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for(let i=0;i<rgb.count;i++)rgb.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute('color',rgb);
    return g;
  });
  return mergeGeometries(parts);
}

function batch(scene,geometry,material,capacity=256) {
  let mesh;
  function allocate(n) {
    const next=new T.InstancedMesh(geometry,material,n);
    next.frustumCulled=false;
    next.instanceMatrix.setUsage(T.DynamicDrawUsage);
    next.count=0;
    if(mesh) {
      next.instanceMatrix.array.set(mesh.instanceMatrix.array);
      if(mesh.instanceColor) {
        next.setColorAt(0,new T.Color());
        next.instanceColor.array.set(mesh.instanceColor.array);
      }
      next.count=mesh.count;
      scene.remove(mesh);
      mesh.dispose();
    }
    scene.add(next);
    mesh=next;
  }
  allocate(capacity);
  const tint=new T.Color();
  return {
    reset(){mesh.count=0;},
    add(matrix,color) {
      if(mesh.count===mesh.instanceMatrix.count)allocate(mesh.count*2);
      if(color)mesh.setColorAt(mesh.count,tint.set(color));
      mesh.setMatrixAt(mesh.count++,matrix);
    },
    flush() {
      mesh.visible=mesh.count>0;
      if(!mesh.visible)return;
      for(const attr of [mesh.instanceMatrix,mesh.instanceColor])if(attr) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0,mesh.count*attr.itemSize);
        attr.needsUpdate=true;
      }
    }
  };
}

export function movingObjects(scene,routes) {
  const batches=[];
  function pool(...args) {
    const b=batch(scene,...args);
    batches.push(b);
    return b;
  }
  const solid=new T.MeshLambertMaterial(),colored=new T.MeshLambertMaterial({vertexColors:true});
  const cars=[true,false].map(simple=>paint.map(color=>pool(vehicle(color,simple),colored)));
  const body=pool(new T.BoxGeometry(),solid,1024);
  const round=pool(new T.SphereGeometry(.5,8,6),solid,512);
  const shadows=pool(new T.CircleGeometry(.5,12).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0x171e24,transparent:true,opacity:.24,depthWrite:false}));
  const root=new T.Object3D(),part=new T.Object3D(),matrix=new T.Matrix4();
  function put(pool,color,x,y,z,w,h,d,angle=0) {
    part.position.set(x,y,z);
    part.rotation.z=angle;
    part.scale.set(w,h,d);
    part.updateMatrix();
    pool.add(matrix.multiplyMatrices(root.matrix,part.matrix),color);
  }

  function walker(style,distance,detailed,waiting) {
    const jacket=coats[style%8],trousers=pants[(style>>3)%4],face=skin[(style>>5)%4];
    const phase=distance*2*Math.PI/1.46;
    const hip=.87-.035*Math.cos(phase*2);
    put(body,jacket,0,hip+.28,0,.32,.59,.47,-.07);
    if(!detailed) {
      put(body,trousers,0,.44,0,.25,.87,.35);
      put(body,hair[style%4],.04,hip+.75,0,.32,.36,.32);
      return;
    }
    put(round,face,.05,hip+.74,0,.33,.38,.33);
    put(round,hair[style%4],.015,hip+.83,0,.36,.27,.36);
    if(style%3===0)put(body,'#353f4a',-.2,hip+.28,0,.18,.4,.35,-.07);
    // The stance foot stays planted while the opposite knee bends and swings.
    for(const side of [-1,1]) {
      const f=(phase/(2*Math.PI)+(side>0?.5:0))%1;
      const step=waiting?0:(f<.5 ? .365-1.46*f : -.365*Math.cos((f-.5)*2*Math.PI));
      const ankle=.09+(waiting || f<.5?0:.14*Math.sin((f-.5)*2*Math.PI));
      const drop=hip-ankle;
      const len=Math.hypot(step,drop);
      const bend=Math.sqrt(Math.max(0,.44*.44-len*len/4));
      const kneeX=step/2+drop*bend/len,kneeY=hip-drop/2+step*bend/len;
      const z=side*.115;
      put(body,trousers,kneeX/2,(hip+kneeY)/2,z,.16,.46,.16,Math.atan2(kneeX,hip-kneeY));
      put(body,trousers,(step+kneeX)/2,(ankle+kneeY)/2,z,.13,.46,.14,Math.atan2(step-kneeX,kneeY-ankle));
      put(body,'#332f31',step+.065,ankle-.038,z,.28,.105,.16);
      const arm=-step*1.24;
      const elbowX=Math.sin(arm)*.31,elbowY=hip+.48-Math.cos(arm)*.31;
      const handX=elbowX+Math.sin(arm+.36)*.27,handY=elbowY-Math.cos(arm+.36)*.27;
      put(body,jacket,elbowX/2,(hip+.48+elbowY)/2,side*.28,.15,.35,.145,arm);
      put(body,jacket,(elbowX+handX)/2,(elbowY+handY)/2,side*.28,.12,.29,.12,arm+.36);
      put(round,face,handX,handY,side*.28,.13,.15,.13);
    }
  }

  const frustum=new T.Frustum(),view=new T.Matrix4();
  const p=new T.Vector2(),a=new T.Vector2(),b=new T.Vector2();
  const ball=new T.Sphere();
  const controlled=routes.filter(r=>r.lights.length || r.signal);
  let visible=[],last=0;
  for(const route of routes) {
    const box=route.bounds;
    box.min.y=Infinity;box.max.y=-Infinity;
    for(const {x,z} of route.nodes) {
      const y=(route.height || surfaceHeight)(x,z);
      box.min.y=Math.min(box.min.y,y-2);
      box.max.y=Math.max(box.max.y,y+4);
    }
  }
  return function update(camera,time,density,vehicles,people,changed) {
    for(const route of controlled)advanceTraffic(route,time,time-last);
    last=time;
    if(changed) {
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      visible=routes.filter(r=>frustum.intersectsBox(r.bounds));
    }
    for(const pool of batches)pool.reset();
    let active=false;
    for(const route of visible) {
      const {walking,length,speed,phase}=route;
      const height=route.height || surfaceHeight;
      if(walking ? (!people || density<1.05) : !vehicles)continue;
      if(!route.main && density<.65)continue;
      active=true;
      const reach=walking ? .38 : 1.6;
      for(const actor of route.travelers) {
        const travel=time*speed+phase+actor.start;
        const distance=actor.d ?? travel%length;
        if(distance>route.hiddenStart && distance<route.hiddenEnd)continue;
        sampleLane(route,distance,p);
        sampleLane(route,distance-reach,a);
        sampleLane(route,distance+reach,b);
        const heading=Math.atan2(b.y-a.y,b.x-a.x)+(actor.reverse?Math.PI:0);
        if(route.signal) {
          const offset=(route.travelers.indexOf(actor)-.5)*.95;
          p.x-=Math.sin(heading)*offset;
          p.y+=Math.cos(heading)*offset;
        }
        const y=height(p.x,p.y);
        ball.center.set(p.x,y+1,p.y);
        ball.radius=walking?1.3:3;
        if(!frustum.intersectsSphere(ball))continue;
        const pitch=Math.atan2(height(b.x,b.y)-height(a.x,a.y),a.distanceTo(b));
        const dx=-Math.sin(heading),dz=Math.cos(heading);
        const roll=Math.atan((height(p.x-dx,p.y-dz)-height(p.x+dx,p.y+dz))/2);
        root.position.set(p.x,y+.045,p.y);
        root.rotation.set(roll,-heading,pitch,'YXZ');
        root.scale.setScalar(actor.size);
        root.updateMatrix();
        if(density>1.2)put(shadows,null,.04,.012,-.05,walking?.98:5.35,1,walking?.63:2.44);
        if(walking) {
          root.rotation.set(0,-heading,0,'YXZ');
          root.updateMatrix();
          const stride=route.signal?(actor.reverse?length-distance:distance):travel;
          walker(actor.style,stride/actor.size,density>=3,route.signal && (distance===0 || distance===length));
        } else cars[density<1.3?0:1][actor.style%paint.length].add(root.matrix);
      }
    }
    for(const pool of batches)pool.flush();
    return active;
  };
}
