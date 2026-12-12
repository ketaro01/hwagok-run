import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import d from './map.json';
import {altitude,contourCard,makeWorld,W,D} from './terrain.js';
import {walkingRoutes} from './walks.js';
import {streetAnimation} from './animation.js';
import {entrances} from './tunnel.js';

const $=s=>document.querySelector(s);
const icons={
  walk:'<circle cx="14" cy="4" r="2"/><path d="m6 13 2-4 5-2 3 5 4 1m-7-6-2 8 5 3 1 4m-6-7-2 4-5 3"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="3.5"/>',
  play:'<path d="M7 4v16l13-8z" fill="currentColor"/>',
  car:'<path d="m4 11 2-6h12l2 6M3 18h18v-7H3zM5 18v2m14-2v2M6 14h2m8 0h2"/>',
  map:'<path d="m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3zM8 3v15m8-12v15"/>',
  pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 0 1 5 .8c0 2-2.5 2.3-2.5 4M12 17h.01"/>',
  layers:'<path d="m3 8 9-5 9 5-9 5Zm0 5 9 5 9-5M3 17l9 5 9-5"/>',
  buildings:'<path d="M3 21V9h6V3h9v18M2 21h20M12 7h2m-2 4h2m-2 4h2M6 12v2"/>',
  tree:'<path d="m12 2-6 8h3l-5 7h7v5h2v-5h7l-5-7h3Z"/>',
  route:'<circle cx="5" cy="17" r="2.5"/><circle cx="19" cy="6" r="2.5"/><path d="M5 14.5V11a3 3 0 0 1 3-3h5a3 3 0 0 0 3-2h.5"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  cube:'<path d="m12 2 9 5v10l-9 5-9-5V7Zm0 10 9-5m-9 5L3 7m9 5v10"/>',
  flat:'<path d="m2 12 10-7 10 7-10 7Z"/>',
  fit:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  focus:'<circle cx="12" cy="12" r="6"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>'};
for(const el of document.querySelectorAll('[data-icon]')){
  el.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[el.dataset.icon]+'</svg>';
}
$('#help').onclick=()=>$('#guide').showModal();$('#close').onclick=()=>$('#guide').close();
$('#guide').onclick=e=>{if(e.target===$('#guide'))$('#guide').close();};
function panel(open){$('#panel').classList.toggle('open',open);$('#panel-toggle').setAttribute('aria-expanded',open);}
$('#panel-toggle').onclick=()=>panel(!$('#panel').classList.contains('open'));
const stations=[{name:'까치산역',p:d.route[0]},{name:'화곡역',p:d.route.at(-1)}];
const length=d.route.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-d.route[i][0],p[1]-d.route[i][1]),0);
$('.length').textContent=(length/1000).toFixed(2)+' km';$('#count').textContent=d.buildings.length.toLocaleString('ko-KR')+'동';$('#area').textContent=(W*D/1e6).toFixed(2)+' km²';
contourCard();

function start(){
  const canvas=$('#map'),view=$('#view'),renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
  const scene=new T.Scene();scene.background=new T.Color('#e6eae0');scene.fog=new T.Fog('#dce7f2',3350,5750);
  scene.add(new T.HemisphereLight(0xf1f6ff,0xc6d0d9,1.78));
  const sun=new T.DirectionalLight(0xfff4e7,2.38);sun.position.set(-1150,1550,1190);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-1620,right:1620,top:1620,bottom:-1620,near:10,far:4300});
  const resolution=renderer.capabilities.maxTextureSize>=4096 && view.clientWidth>720?4096:2048;
  sun.shadow.mapSize.set(resolution,resolution);sun.shadow.normalBias=.42;sun.shadow.bias=-.0001;scene.add(sun);
  const world=makeWorld(scene,renderer,sun);
  let showSubway=true;
  const labels=[];
  function label(el,p,offset,kind){$('#labels').append(el);labels.push({el,p:new T.Vector3(p[0],altitude(...p)+2,p[1]),offset,kind});}
  stations.forEach(({name,p},i)=>{
    const el=document.createElement('button');el.className='marker';el.innerHTML='<i>5</i>'+name;el.title=name+' 주변 보기';el.onclick=()=>focus(i);label(el,p,16,'route');
  });
  for(const [i,p] of entrances.entries()) {
    const el=document.createElement('button');
    el.className='place tunnel-label';
    el.textContent=p.name;
    el.title=p.z<0?'화곡역 쪽 터널 입구':'까치산역 쪽 터널 입구';
    el.onclick=()=>focusTunnel(i);
    label(el,[p.x,p.z],13,'tunnel');
  }
  for(const [name,p] of d.places){
    const el=document.createElement('span');
    el.className='place';
    el.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor">'+icons.tree+'</svg>';
    el.append(name);
    label(el,p,5,'place');
  }
  for(const [name,p] of d.schools){
    const el=document.createElement('span');
    el.className='place school';
    el.textContent=name;
    label(el,p,8,'school');
  }
  const camera=new T.OrthographicCamera(-1,1,1,-1,1,12000);
  const drawStreet=streetAnimation(renderer,scene,world,camera);
  let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,people=true;
  const motion=$('#motion');
  function motionLabel(){
    motion.title=playing?'차량·보행자 일시 정지':'차량·보행자 재생';
    motion.setAttribute('aria-label',motion.title);
    motion.querySelector('svg').innerHTML=icons[playing?'pause':'play'];
  }
  motionLabel();
  motion.onclick=()=>{playing=!playing;motionLabel();schedule();};
  const controls=new OrbitControls(camera,canvas);controls.enableDamping=false;controls.screenSpacePanning=false;controls.minZoom=.48;controls.maxZoom=28;
  controls.maxPolarAngle=Math.PI*.435;controls.rotateSpeed=.7;controls.zoomSpeed=1;controls.panSpeed=1;
  const dir=new T.Vector3();
  let flat=false,selected=-1,frame=0,camWidth=0,camHeight=0;
  function defaultDirection(){
    if(view.clientWidth/view.clientHeight<.92) return dir.set(.25,1.27,1).normalize();
    return dir.set(1,1.02,.24).normalize();
  }
  function homeSpan(){
    const aspect=view.clientWidth/view.clientHeight;
    if(aspect<.92) return Math.max(1510,740/aspect);
    return Math.max(1300,1710/aspect);
  }
  function orient(v){camera.position.copy(controls.target).addScaledVector(v,2700);controls.update();}
  function mode(isFlat){
    flat=isFlat;controls.enableRotate=!flat;
    controls.mouseButtons.LEFT=flat?T.MOUSE.PAN:T.MOUSE.ROTATE;controls.touches.ONE=flat?T.TOUCH.PAN:T.TOUCH.ROTATE;
    $('#mode2').setAttribute('aria-pressed',flat);$('#mode3').setAttribute('aria-pressed',!flat);
    orient(flat?new T.Vector3(0,1,.00001):defaultDirection());
    if(walks.current && selected<0)fitWalk(walks.current);
    schedule();
  }
  function selection(i){selected=i;$('#location').textContent=i<0?(walks.current?.title || '전체 구간'):stations[i].name+' 주변';
    document.querySelectorAll('.stop').forEach((el,j)=>el.classList.toggle('active',j===i));}
  function focus(i){
    const p=stations[i].p,offset=camera.position.clone().sub(controls.target);
    controls.target.set(p[0],altitude(...p),p[1]);camera.position.copy(controls.target).add(offset);
    camera.zoom=T.MathUtils.clamp(homeSpan()/340,1.8,10);camera.updateProjectionMatrix();controls.update();selection(i);panel(false);schedule();
  }
  const walks=walkingRoutes((course,fit)=>{
    panel(false);
    selection(-1);
    if (fit && course) fitWalk(course);
    schedule();
  });
  function fitWalk(course){
    const direction=flat?new T.Vector3(0,1,.00001):defaultDirection();
    const center=new T.Box3().setFromPoints(course.vertices).getCenter(new T.Vector3());
    controls.target.copy(center);
    camera.zoom=1;
    camera.updateProjectionMatrix();
    orient(direction);
    camera.updateMatrixWorld();
    const bounds=new T.Box3().setFromPoints(course.vertices.map(p=>p.clone().applyMatrix4(camera.matrixWorldInverse)));
    const extent=bounds.getSize(new T.Vector3());
    const middle=bounds.getCenter(new T.Vector3());
    const paddingX=camWidth<600?58:110;
    const roomX=Math.max(100,camWidth-2*paddingX);
    const roomY=Math.max(80,camHeight-230);
    const metersPerPixel=Math.max(extent.x/roomX,extent.y/roomY,.32);
    camera.zoom=T.MathUtils.clamp(homeSpan()/camHeight/metersPerPixel,controls.minZoom,controls.maxZoom);
    const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0);
    const up=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
    controls.target.addScaledVector(right,middle.x).addScaledVector(up,middle.y-24*metersPerPixel);
    camera.updateProjectionMatrix();
    orient(direction);
  }
  function reset(){
    walks.select(null,false);
    controls.target.set(0,12,-15);
    camera.zoom=1;
    camera.updateProjectionMatrix();
    mode(false);
    selection(-1);
  }
  document.querySelectorAll('.stop').forEach(el=>el.onclick=()=>focus(Number(el.dataset.station)));
  $('#mode2').onclick=()=>mode(true);$('#mode3').onclick=()=>mode(false);$('#reset').onclick=reset;
  $('#north').onclick=()=>{const angle=controls.getPolarAngle();orient(new T.Vector3(0,Math.cos(angle),Math.sin(angle)));};
  function zoom(mult){camera.zoom=T.MathUtils.clamp(camera.zoom*mult,controls.minZoom,controls.maxZoom);camera.updateProjectionMatrix();schedule();}
  $('#plus').onclick=()=>zoom(1.35);$('#minus').onclick=()=>zoom(1/1.35);
  $('#street-view').onclick=()=>{
    focus(1);
    zoom(340/72);
  };
  function focusTunnel(i) {
    const p=entrances[i];
    walks.select(null,false);
    mode(false);
    controls.target.set(p.x+p.dx*6,p.base+3,p.z+p.dz*6);
    camera.zoom=T.MathUtils.clamp(homeSpan()/Math.max(54,37*camHeight/camWidth),1,controls.maxZoom);
    camera.updateProjectionMatrix();
    orient(new T.Vector3(p.dx,.43,p.dz).normalize());
    $('#location').textContent=p.name;
    panel(false);
    schedule();
  }
  for(const b of document.querySelectorAll('[data-tunnel]'))b.onclick=()=>focusTunnel(+b.dataset.tunnel);
  document.querySelectorAll('[data-layer]').forEach(b=>b.onclick=()=>{
    const on=b.getAttribute('aria-checked')!=='true';b.setAttribute('aria-checked',on);
    if(b.dataset.layer==='route')showSubway=on;
    else if(b.dataset.layer==='people')people=on;
    else world[b.dataset.layer].visible=on;
    if(b.dataset.layer==='buildings'){
      const examples=$('[data-layer="examples"]');
      examples.disabled=!on;
      examples.setAttribute('aria-checked',on && world.examples.visible);
    }
    if(['green','buildings','examples'].includes(b.dataset.layer)){
      world.updateGround();
      m.drawImage(world.baseMap,0,0,base.width,base.height);
    }
    if(!['people','route'].includes(b.dataset.layer))renderer.shadowMap.needsUpdate=true;
    schedule();
  });
  function size(){
    const oldAspect=camWidth/camHeight;
    camWidth=view.clientWidth;camHeight=view.clientHeight;
    const span=homeSpan();camera.top=span/2;camera.bottom=-span/2;camera.right=span*camWidth/camHeight/2;camera.left=-camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(camWidth,camHeight,false);
    if (Number.isFinite(oldAspect) && (oldAspect<.92)!==(camWidth/camHeight<.92)) {
      if(walks.current) fitWalk(walks.current);
      else if(!flat) orient(defaultDirection());
    }
    schedule();
  }
  const mini=$('#mini'),ctx=mini.getContext('2d'),base=document.createElement('canvas');base.width=mini.width;base.height=mini.height;
  const m=base.getContext('2d'),mp=([x,z])=>[(x/W+.5)*mini.width,(z/D+.5)*mini.height];
  m.drawImage(world.baseMap,0,0,base.width,base.height);
  function miniLine(points,color){
    ctx.strokeStyle=color;
    ctx.lineWidth=3.5;
    ctx.beginPath();
    points.forEach((p,i)=>i?ctx.lineTo(...mp(p)):ctx.moveTo(...mp(p)));
    ctx.stroke();
  }
  const tmp=new T.Vector3();
  let overlayDirty=true,moreTiles=false,nextTick=0;
  function render(now){
    frame=0;
    if(document.hidden)return;
    const changed=overlayDirty || moreTiles;
    if(!changed && now<nextTick-2) {
      frame=requestAnimationFrame(render);
      return;
    }
    if(changed) {
      camera.updateMatrixWorld();
      moreTiles=world.prepareView(camera);
    }
    const rate=drawStreet(now,changed,playing,people);
    if(rate)nextTick=now+1000/rate;
    if(moreTiles || rate)frame=requestAnimationFrame(render);
    if(!overlayDirty)return;
    overlayDirty=false;
    const boxes=walks.draw(camera,camWidth,camHeight,showSubway);
    const names=new Set();
    for(const {el,p,offset,kind} of labels){
      tmp.copy(p).project(camera);
      const x=(tmp.x*.5+.5)*camWidth;
      let y=(-tmp.y*.5+.5)*camHeight-offset;
      let show=x>45 && y>32 && x<camWidth-45 && y<camHeight-22;
      if(kind==='route'){
        show=show && showSubway;
        const below=walks.current && boxes.some(([xx,yy])=>Math.abs(xx-x)<62 && Math.abs(yy-y+15)<30);
        el.classList.toggle('below',!!below);
        if(below)y+=2*offset+36;
      } else if(kind==='tunnel'){
        show=show && camera.zoom<7 && (camera.zoom>2 || !names.has('화곡터널')) &&
          !boxes.some(([xx,yy])=>Math.abs(xx-x)<78 && Math.abs(yy-y)<30);
        if(show)names.add('화곡터널');
      } else {
        const name=el.textContent;
        const prominent=name.includes('근린공원') || walks.current?.names.includes(name)
          || ['볏골어린이공원','배다리공원','은행어린이공원','초롱어린이공원','한글공원','수명공원'].includes(name);
        const layerVisible=kind==='school'?world.buildings.visible:world.green.visible;
        show=show && layerVisible && !names.has(name) && (prominent || camera.zoom>2.2)
          && !boxes.some(([xx,yy])=>Math.abs(xx-x)<105 && Math.abs(yy-y)<34);
        if(show)names.add(name);
      }
      el.hidden=!show;
      el.style.display=show?'':'none';
      if(show){
        el.style.left=x+'px';el.style.top=y+'px';
        boxes.push([x,kind==='route'?y-14:y]);
      }
    }
    const bearing=controls.getAzimuthalAngle();
    const northAngle=Math.atan2(Math.sin(bearing),Math.cos(bearing)*Math.cos(controls.getPolarAngle()));
    $('#needle').style.transform='rotate('+northAngle+'rad)';
    const meterPerPixel=(camera.right-camera.left)/camera.zoom/camWidth;
    const values=[1,2,5,10,20,50,100,200,500,1000];const meters=values.filter(n=>n/meterPerPixel<=92).at(-1)||1;
    $('#scale').textContent=meters+' m';$('#scale-bar').style.width=(meters/meterPerPixel)+'px';
    ctx.drawImage(base,0,0);
    if(showSubway)miniLine(d.route,'#9362b5');
    if(walks.current)miniLine(walks.current.points,walks.current.color);
    const [cx,cy]=mp([controls.target.x,controls.target.z]);
    ctx.beginPath();ctx.arc(cx,cy,9,0,Math.PI*2);ctx.fillStyle='#25563f';ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#fcfff9';ctx.stroke();
    if(selected>=0 && Math.hypot(controls.target.x-stations[selected].p[0],controls.target.z-stations[selected].p[1])>120)selection(-1);
  }
  function schedule(){overlayDirty=true;if(!frame)frame=requestAnimationFrame(render);}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
  controls.addEventListener('change',()=>{
    const x=T.MathUtils.clamp(controls.target.x,-W/2,W/2),z=T.MathUtils.clamp(controls.target.z,-D/2,D/2);
    camera.position.x+=x-controls.target.x;camera.position.z+=z-controls.target.z;controls.target.x=x;controls.target.z=z;
    schedule();
  });
  renderer.shadowMap.needsUpdate=true;
  size();
  reset();
  walks.select(walks.initial,false);
  new ResizeObserver(size).observe(view);
}
try{start();}catch(error){console.error(error);$('#failure').hidden=false;$('#failure').textContent='입체지도를 시작할 수 없습니다. 브라우저에서 그래픽 가속과 WebGL 2를 활성화한 뒤 다시 열어 주세요.';}
