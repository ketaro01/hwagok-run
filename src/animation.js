import * as T from 'three';
import {movingObjects} from './movingObjects.js';

// Keep the opaque city and its depth together while the camera is stationary.
// Depth testing still hides travelers behind buildings without drawing the
// entire city and its shadows on every animation tick.
export function streetAnimation(renderer,city,world,camera) {
  const scene=new T.Scene();
  scene.fog=city.fog;
  const light=new T.DirectionalLight(0xfff4e7,2.38);
  light.position.set(-1150,1550,1190);
  scene.add(light,new T.HemisphereLight(0xf1f6ff,0xc6d0d9,1.78));
  const update=movingObjects(scene,world.routes);
  const target=new T.WebGLRenderTarget(1,1,{
    colorSpace:T.SRGBColorSpace,depthTexture:new T.DepthTexture(1,1),
    minFilter:T.NearestFilter,magFilter:T.NearestFilter
  });
  const restore=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{image:{value:target.texture},depth:{value:target.depthTexture}},
    depthFunc:T.AlwaysDepth,
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`uniform sampler2D image,depth;
      varying vec2 v;
      void main(){
        gl_FragColor=texture2D(image,v);
        gl_FragDepth=texture2D(depth,v).r;
        #include <colorspace_fragment>
      }`
  }));
  restore.frustumCulled=false;
  restore.renderOrder=-1;
  scene.add(restore);
  const canvas=renderer.domElement;
  let cached=false,time=0,previous=0,lastChange=0;
  return function draw(now,changed,playing,people) {
    if(playing && previous)time+=Math.min(.15,(now-previous)/1000);
    previous=playing?now:0;
    const density=canvas.clientWidth*camera.zoom/(camera.right-camera.left);
    const moving=update(camera,time,density,world.street.visible,people,changed);
    if(changed) {
      cached=false;
      lastChange=now;
    }
    if(!cached && playing && moving && now-lastChange>100) {
      target.samples=canvas.width*canvas.height<=3200000?Math.min(4,renderer.capabilities.maxSamples):0;
      target.setSize(canvas.width,canvas.height);
      renderer.setRenderTarget(target);
      renderer.render(city,camera);
      renderer.setRenderTarget(null);
      cached=true;
    }
    restore.visible=cached;
    if(!cached)renderer.render(city,camera);
    renderer.autoClear=cached;
    renderer.render(scene,camera);
    renderer.autoClear=true;
    return playing && moving ? (density<1.05?16:30) : 0;
  };
}
