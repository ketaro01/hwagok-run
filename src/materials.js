import * as T from 'three';

export function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c.getContext('2d');
}

function texture(ctx) {
  const map = new T.CanvasTexture(ctx.canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function grain(ctx, strength, random) {
  const {width,height}=ctx.canvas;
  const image=ctx.getImageData(0,0,width,height);
  for (let i=0;i<image.data.length;i+=4) {
    const offset=(random()-.5)*strength;
    for(let j=0;j<3;j++) image.data[i+j]+=offset;
  }
  ctx.putImageData(image,0,0);
}

function windowBay(ctx,x,y,w,h,random,glass) {
  ctx.fillStyle='#424950';
  ctx.fillRect(x-3,y-3,w+6,h+7);
  const g=ctx.createLinearGradient(x,y,x+w*.4,y+h);
  const shade=random();
  g.addColorStop(0,shade<.35?'#b7cbd0':'#89a7b7');
  g.addColorStop(.42,shade<.35?'#889ea7':'#597382');
  g.addColorStop(1,shade<.35?'#526573':'#273944');
  ctx.fillStyle=g;
  ctx.fillRect(x,y,w,h);
  ctx.fillStyle='#22323777';
  for(let i=0;i<6;i++) {
    const height=h*(.06+random()*.27);
    ctx.fillRect(x+w*i/6,y+h-height,w/6+.3,height);
  }
  if(!glass && random()<.55) {
    ctx.fillStyle=random()<.6?'#e2dbcaac':'#aaadb3bd';
    ctx.fillRect(x,y,w,h*(.18+random()*.72));
  }
  ctx.fillStyle=glass?'#3b4f59':'#e6e5dc';
  ctx.fillRect(x+w*.49,y,2,h);
  ctx.fillRect(x,y+h*.7,w,2);
  ctx.fillStyle='#121c2388';
  ctx.fillRect(x,y,w,4);
  ctx.fillStyle='#ffffffaa';
  ctx.fillRect(x-3,y+h+2,w+6,3);
}

export function facade(style) {
  const ctx=canvas(512);
  const random=seeded(6341);
  const glass=style==='glass', brick=style==='brick', shop=style==='shop';
  ctx.fillStyle=brick?'#ae7560':'#f0efe9';
  ctx.fillRect(0,0,512,512);
  if(brick) {
    for(let row=0;row<128;row++) for(let col=-1;col<64;col++) {
      ctx.fillStyle='rgba(66,30,23,'+random()*.35+')';
      ctx.fillRect(col*8+row%2*4,row*4,7.4,3.4);
    }
  } else {
    ctx.fillStyle='#8a929633';
    for(let x=0;x<512;x+=32)ctx.fillRect(x,0,1,512);
  }
  for(let row=0;row<4;row++) {
    const y=row*128;
    ctx.fillStyle=brick?'#5b372f':'#999fa0';
    ctx.fillRect(0,y+123,512,5);
    for(let col=0;col<4;col++) {
      const x=col*128;
      if (shop) {
        windowBay(ctx,x+5,y+38,118,86,random,true);
        ctx.fillStyle=['#314954','#2c5956','#a34534','#475676'][row];
        ctx.fillRect(x,y,128,34);
        ctx.fillStyle='#f4edce';
        ctx.font='bold 18px Malgun Gothic, sans-serif';
        ctx.textAlign='center';
        ctx.fillText(['마켓','커피','식당','서점'][row],x+64,y+24);
      } else if(glass) {
        windowBay(ctx,x+3,y+6,122,112,random,true);
      } else {
        windowBay(ctx,x+15,y+20,98,76,random,false);
        if (style==='apartment') {
          ctx.fillStyle='#26394299';
          ctx.fillRect(x,y+76,128,34);
          ctx.fillStyle='#e8ecec';
          for(let i=0;i<128;i+=8)ctx.fillRect(x+i,y+74,1.8,32);
          ctx.fillRect(x,y+73,128,3);
          ctx.fillRect(x,y+104,128,11);
          ctx.fillStyle='#67737c';
          ctx.fillRect(x,y+115,128,7);
        } else if(random()<.35) {
          ctx.fillStyle='#55473f';
          ctx.fillRect(x+74,y+99,42,26);
          ctx.fillStyle='#d9d6cc';
          ctx.fillRect(x+71,y+96,42,26);
          ctx.fillStyle='#777f80';
          for(let i=0;i<6;i++)ctx.fillRect(x+76,y+100+i*3,24,1.6);
        }
      }
    }
  }
  grain(ctx,brick?21:10,random);
  return texture(ctx);
}

export function metalRoof() {
  const ctx=canvas(256);
  ctx.fillStyle='#efeeeb';
  ctx.fillRect(0,0,256,256);
  // Low-contrast standing seams, without photographic noise or stains.
  for(let x=0;x<256;x+=16) {
    ctx.fillStyle='#50586138';
    ctx.fillRect(x,0,1,256);
    ctx.fillStyle='#ffffffb0';
    ctx.fillRect(x+1,0,1,256);
  }
  return texture(ctx);
}

// Alpha-cut leaves break up tree silhouettes at street level and in overhead views.
export function foliage(pine, overhead) {
  const ctx=canvas(256);
  const random=seeded(pine?519:516);
  const count=pine&&!overhead?65:88;
  const clusters=[];
  for(let i=0;i<count;i++) {
    const angle=random()*Math.PI*2;
    const radius=Math.sqrt(random());
    const x=128+Math.cos(angle)*radius*98;
    const y=128+Math.sin(angle)*radius*96;
    if(pine&&!overhead) {
      const height=random();
      clusters.push([128+(random()-.5)*(23+height*157),20+height*207,12+height*18]);
    } else clusters.push([x,y,14+random()*15]);
  }
  clusters.sort((a,b)=>b[1]-a[1]);
  for(const [x,y,r] of clusters) {
    const value=120+random()*60+(256-y)*.26;
    for(let i=0;i<100;i++) {
      const angle=random()*Math.PI*2, radius=Math.sqrt(random())*r;
      const dx=Math.cos(angle)*radius, dy=Math.sin(angle)*radius;
      const shade=Math.min(255,Math.round(value+random()*54-42-dy*1.45));
      ctx.fillStyle='rgb('+shade+','+shade+','+shade+')';
      ctx.beginPath();
      ctx.ellipse(x+dx,y+dy,2+random()*4,2+random()*3,angle,0,Math.PI*2);
      ctx.fill();
    }
  }
  return texture(ctx);
}
