import * as T from 'three';
import d from './map.json';
import {altitude} from './terrain.js';

const colors = ['#cd522e', '#007b71', '#2564c6'];
const directions = ['순환', '편도', '편도'];
const buttonList = document.querySelector('#choices');
const summary = document.querySelector('#summary');
const overlay = document.querySelector('#trail');
const ctx = overlay.getContext('2d');
const walks = d.walks.map((walk, index) => {
  const distance = (walk.meters/1000).toFixed(2)+' km';
  const time = Math.round(walk.meters*60/4000)+'분';
  const color = colors[index];
  const button = document.createElement('button');
  button.className = 'choice';
  button.style.setProperty('--accent',color);
  button.setAttribute('aria-pressed','false');
  button.innerHTML = '<i>'+(index+1)+'</i><span><strong>'+walk.title+'</strong><small>'+
    directions[index]+' · '+distance+'</small></span><b>'+time+'</b>';
  buttonList.append(button);
  const vertices = walk.points.map(([x,z])=>new T.Vector3(x,altitude(x,z)+1,z));
  return {...walk, distance, time, color, button, vertices};
});

const subway = [];
for(let i=1;i<d.route.length;i++) {
  const [x,z]=d.route[i-1], [u,v]=d.route[i];
  const steps=Math.ceil(Math.hypot(u-x,v-z)/12);
  for(let j=i===1?0:1;j<=steps;j++) {
    const px=x+(u-x)*j/steps,pz=z+(v-z)*j/steps;
    subway.push(new T.Vector3(px,altitude(px,pz)+2,pz));
  }
}

function drawSubway(project) {
  const points=subway.map(project);
  ctx.beginPath();
  for(const p of points)ctx.lineTo(...p);
  ctx.lineJoin=ctx.lineCap='round';
  ctx.strokeStyle='#f2e5ffe0';
  ctx.lineWidth=6;
  ctx.stroke();
  ctx.strokeStyle='#9259bb';
  ctx.lineWidth=3.4;
  ctx.stroke();
  for(const point of [points[0],points.at(-1)]) {
    ctx.beginPath();
    ctx.arc(...point,5,0,Math.PI*2);
    ctx.fillStyle='white';
    ctx.fill();
    ctx.lineWidth=3;
    ctx.stroke();
  }
}

export function walkingRoutes(onChange) {
  let current = null;
  function select(walk, fit=true) {
    current = walk;
    for (const item of walks) item.button.setAttribute('aria-pressed',item===current);
    summary.hidden = !walk;
    if (walk) {
      summary.style.setProperty('--accent',walk.color);
      summary.querySelector('strong').textContent = walk.title;
      summary.querySelector('span').textContent = walk.distance+' · 약 '+walk.time;
      const itinerary = document.querySelector('#itinerary');
      itinerary.replaceChildren();
      walk.names.forEach((name,i)=>{
        const stop = document.createElement('span');
        stop.textContent = name;
        if (i>0 && i<walk.names.length-1) {
          const badge=document.createElement('b');
          badge.textContent=i;
          stop.prepend(badge);
        }
        itinerary.append(stop);
      });
    }
    onChange(current,fit);
  }
  walks.forEach(walk=>{
    walk.button.onclick=()=>select(walk);
  });
  document.querySelector('#dismiss').onclick=()=>select(null);
  document.querySelector('#refit').onclick=()=>select(current);

  function draw(camera,w,h,showSubway) {
    const ratio=Math.min(devicePixelRatio,2);
    if (overlay.width!==Math.round(w*ratio) || overlay.height!==Math.round(h*ratio)) {
      overlay.width=Math.round(w*ratio);
      overlay.height=Math.round(h*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,w,h);
    const reserved = [];
    function project(vertex) {
      const p=vertex.clone().project(camera);
      return [(1+p.x)*w/2,(1-p.y)*h/2];
    }
    if(showSubway) drawSubway(project);
    if (!current) return reserved;
    const {vertices,markers,color} = current;
    const points=vertices.map(project);
    const inView=([x,y],margin)=>x>=-margin && y>=-margin && x<=w+margin && y<=h+margin;
    const outside=([x,y],[u,v])=>Math.max(x,u)<-12 || Math.min(x,u)>w+12 ||
      Math.max(y,v)<-12 || Math.min(y,v)>h+12;
    ctx.beginPath();
    points.forEach(([x,y],i)=>i && !outside(points[i-1],points[i])?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.lineCap=ctx.lineJoin='round';
    ctx.strokeStyle='#ffffff';
    ctx.lineWidth=8;
    ctx.shadowColor='#19332a55';
    ctx.shadowBlur=4;
    ctx.stroke();
    ctx.shadowBlur=0;
    ctx.lineWidth=4.8;
    ctx.strokeStyle=color;
    ctx.stroke();

    // Place direction arrows at screen-space intervals, even along short street segments.
    let next = 34;
    for (let i=1; i<points.length; i++) {
      const [x,y]=points[i-1], dx=points[i][0]-x, dy=points[i][1]-y;
      const distance=Math.hypot(dx,dy);
      while (next<distance) {
        const px=x+dx*next/distance,py=y+dy*next/distance;
        next+=74;
        if(!inView([px,py],5))continue;
        ctx.save();
        ctx.translate(px,py);
        ctx.rotate(Math.atan2(dy,dx));
        ctx.beginPath();
        ctx.moveTo(-3,-3);
        ctx.lineTo(1,0);
        ctx.lineTo(-3,3);
        ctx.strokeStyle='white';
        ctx.lineWidth=1.7;
        ctx.stroke();
        ctx.restore();
      }
      next-=distance;
    }
    const loop = current.names[0]===current.names.at(-1);
    markers.forEach((n,i)=>{
      if (loop && i===markers.length-1) return;
      if(!inView(points[n],36))return;
      const [x,y]=points[n];
      const end=i===0 || i===markers.length-1;
      const caption=end ? (loop?'출발·도착':i===0?'출발':'도착') : String(i);
      const halfWidth=end ? (loop?30:18) : 10;
      ctx.beginPath();
      ctx.roundRect(x-halfWidth,y-10,halfWidth*2,20,10);
      ctx.fillStyle=end?color:'white';
      ctx.fill();
      ctx.strokeStyle=end?'white':color;
      ctx.lineWidth=2;
      ctx.stroke();
      ctx.fillStyle=end?'white':color;
      ctx.font='bold 11px "Malgun Gothic",sans-serif';
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.fillText(caption,x,y+.5);
      reserved.push([x,y]);
    });
    return reserved;
  }
  return {draw, select, get current(){return current;}, initial:walks[1]};
}
