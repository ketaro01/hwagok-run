import * as T from 'three';

// Round the bends of a lane, retaining the original straight road sections.
function lane(points,offset,walking) {
  const line=[];
  for(const [x,z] of points) {
    const p=new T.Vector2(x,z);
    if(!line.length || p.distanceToSquared(line.at(-1))>.04)line.push(p);
  }
  if(line.length<2)return [];
  const route=[];
  for(let i=0;i<line.length;i++) {
    const p=line[i];
    const incoming=p.clone().sub(line[i-1] || p);
    const outgoing=(line[i+1] || p).clone().sub(p);
    const turn=Math.min(walking?1.4:5,incoming.length()*.4,outgoing.length()*.4);
    const a=incoming.normalize(),b=outgoing.normalize();
    const tangent=a.clone().add(b).normalize();
    const scale=offset/Math.max(.7,tangent.dot(i?a:b));
    const center=p.clone().add(new T.Vector2(-tangent.y,tangent.x).multiplyScalar(scale));
    if(turn>.1 && a.dot(b)<.995) {
      const start=center.clone().addScaledVector(a,-turn);
      const end=center.clone().addScaledVector(b,turn);
      route.push(...new T.QuadraticBezierCurve(start,center,end).getPoints(5));
    } else route.push(center);
  }
  return route;
}

// Map ways frequently end at junction centers. Join the straight continuation
// in either orientation before offsetting the lanes, not the turning branches.
function corridors(roads,widths) {
  const main=[],other=[],ends=new Map(),nodes=new Map();
  for(const [points,type] of roads) {
    if(!(widths[type]>=10)) {other.push([points,type]);continue;}
    const path={points,type};
    main.push(path);
    for(const p of [points[0],points.at(-1)]) {
      const key=p.join(',');
      if(!ends.has(key))ends.set(key,[]);
      ends.get(key).push(path);
    }
    for(const p of points) {
      const key=p.join(',');
      if(!nodes.has(key))nodes.set(key,{p,types:new Set()});
      nodes.get(key).types.add(type);
    }
  }
  const junctions=[...nodes.values()].filter(n=>n.types.size>1);
  function extend(points,type) {
    while(true) {
      const a=points.at(-2),b=points.at(-1);
      const incoming=new T.Vector2(b[0]-a[0],b[1]-a[1]).normalize();
      let best=.72,choice,link;
      for(const path of ends.get(b.join(',')) || []) {
        if(path.used || path.type!==type)continue;
        const next=path.points[0].join(',')===b.join(',')?path.points:path.points.slice().reverse();
        const score=incoming.dot(new T.Vector2(next[1][0]-b[0],next[1][1]-b[1]).normalize());
        if(score>best) {best=score;choice=path;link=next;}
      }
      if(!choice)return;
      choice.used=true;
      points.push(...link.slice(1));
    }
  }
  for(const road of main) {
    if(road.used)continue;
    road.used=true;
    const points=road.points.slice();
    extend(points,road.type);
    extend(points.reverse(),road.type);
    other.push([points,road.type]);
  }
  return {paths:other,junctions};
}

// Store cumulative distances once, so the simulation clock can advance even
// when a road isn't rendered. Re-entering the view never restarts its traffic.
export function trafficRoutes(roads,widths,pixel,random) {
  const routes=[];
  const {paths,junctions}=corridors(roads,widths);
  function add(points,offset,walking,spacing,speed,main,type) {
    const path=lane(points,offset,walking);
    const crossing=type==='crossing';
    const sidewalk=walking && !crossing && (widths[type]>=10 || type==='residential');
    let nodes=[],length=0;
    function finish() {
      if(length>=(walking?14:46)) {
        const count=Math.max(1,Math.round(length/spacing));
        const gap=length/count;
        const bounds=new T.Box3();
        for(const p of nodes)bounds.expandByPoint(new T.Vector3(p.x,0,p.z));
        bounds.expandByScalar(4);
        const travelers=Array.from({length:count},(_,i)=>({
          start:(i+random()*.42)*gap, style:Math.floor(random()*1000),
          size:walking ? .95+random()*.2 : .95+random()*.09
        }));
        const phase=random()*length;
        const lights=[];
        if(!walking && main)for(const {p,types} of junctions) {
          if(!types.has(type) || p[0]<bounds.min.x-8 || p[0]>bounds.max.x+8 ||
            p[1]<bounds.min.z-8 || p[1]>bounds.max.z+8)continue;
          let nearest=8,at=0;
          for(const node of nodes) {
            const dist=Math.hypot(node.x-p[0],node.z-p[1]);
            if(dist<nearest){nearest=dist;at=node.d;}
          }
          if(at>29 && at<length-25)lights.push({stop:at-28,green:widths[type]===Math.max(...[...types].map(t=>widths[t]))?0:17});
        }
        if(lights.length) {
          for(const actor of travelers) {
            actor.d=(actor.start+phase)%length;
            actor.v=speed;
            for(const light of lights)if(actor.d>light.stop && actor.d<light.stop+56) {
              actor.d=light.stop;actor.v=0;
            }
          }
          travelers.sort((a,b)=>a.d-b.d);
          for(let i=count-2;i>=0;i--)travelers[i].d=Math.min(travelers[i].d,travelers[i+1].d-6.5);
        }
        const signal=crossing && junctions.some(({p})=>nodes.some(n=>Math.hypot(n.x-p[0],n.z-p[1])<36));
        routes.push({nodes,length,bounds,travelers,walking,speed,main,phase,lights,signal});
      }
      nodes=[];length=0;
    }
    for(let i=1;i<path.length;i++) {
      const a=path[i-1],b=path[i];
      const count=Math.max(1,Math.ceil(a.distanceTo(b)/2));
      for(let j=i===1?0:1;j<=count;j++) {
        const x=a.x+(b.x-a.x)*j/count,z=a.y+(b.y-a.y)*j/count;
        // The existing placement mask excludes building footprints and map edges.
        const shade=pixel(x,z);
        if(!shade || (sidewalk && (shade<165 || (main && junctions.some(({p})=>Math.hypot(x-p[0],z-p[1])<18))))) {
          finish();continue;
        }
        const last=nodes.at(-1);
        if(last) {
          const distance=Math.hypot(x-last.x,z-last.z);
          if(distance<.01)continue;
          length+=distance;
        }
        nodes.push({x,z,d:length});
      }
    }
    finish();
  }
  for(const [points,type] of paths) {
    const w=widths[type] || 4;
    const main=w>=10;
    if(main || type==='residential') {
      for(const sign of [1,-1]) {
        const path=sign===1?points:points.slice().reverse();
        const speed=main?7.5+random()*3:3.7+random()*1.9;
        if(main || random()<.48) {
          add(path,w>=14?w*.125:w*.25,false,main?66:150,speed,main,type);
          if(w>=14)add(path,w*.375,false,85,speed*.82,true,type);
        }
        if(main || random()<.72)add(path,w/2+(main?1:.5),true,main?25:70,1.12+random()*.47,main,type);
      }
    } else if(['path','footway','pedestrian','crossing'].includes(type)) {
      const path=random()<.5?points:points.slice().reverse();
      const chunks=type==='crossing' && path.length===5?[path.slice(0,3),path.slice(2)]:[path];
      for(const part of chunks)add(part,.26,true,type==='crossing'?18:36,1.13+random()*.48,true,type);
    }
  }
  // Thin existing lanes rather than regenerating pedestrian timing and styles.
  let laneIndex=0;
  for(const route of routes)if(!route.walking) {
    const parity=laneIndex++%2;
    route.travelers=route.travelers.filter((_,i)=>i%2===parity);
  }
  return routes.filter(route=>route.travelers.length>0);
}

// Two alternating vehicle phases followed by a pedestrian phase. The lights
// and queues are illustrative, independent of real-world signal timing.
export function advanceTraffic(route,time,dt) {
  const {length,travelers,lights,speed}=route;
  if(route.signal) {
    for(const [i,actor] of travelers.entries()) {
      const start=time-34-i*1.1;
      const t=((start%63)+63)%63;
      const progress=Math.min(1,t/25);
      actor.reverse=Math.abs(Math.floor(start/63)%2)===1;
      actor.d=(actor.reverse?1-progress:progress)*length;
    }
  }
  if(!lights.length)return;
  for(const [i,actor] of travelers.entries()) {
    const front=travelers[(i+1)%travelers.length];
    let space=length;
    if(front!==actor)space=(front.d-actor.d+length)%length-6.5;
    for(const light of lights) {
      if((time+63-light.green)%63<9)continue;
      const remaining=light.stop-actor.d;
      space=Math.min(space,remaining<-.001?remaining+length:Math.max(0,remaining));
    }
    actor.v=Math.min(speed,actor.v+dt*3.5,Math.sqrt(8*Math.max(0,space)));
    actor.move=Math.min(actor.v*dt,Math.max(0,space));
  }
  for(const actor of travelers)actor.d=(actor.d+actor.move)%length;
}

export function sampleLane(route,distance,out) {
  const nodes=route.nodes;
  let lo=0,hi=nodes.length-1;
  while(hi-lo>1) {
    const mid=(lo+hi)>>1;
    if(nodes[mid].d<=distance)lo=mid;
    else hi=mid;
  }
  const a=nodes[lo],b=nodes[hi];
  const t=T.MathUtils.clamp((distance-a.d)/(b.d-a.d),0,1);
  return out.set(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t);
}
