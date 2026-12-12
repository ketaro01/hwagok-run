// Fit lot markings to the longest mapped edge, clipping to the parcel boundary.
export function drawParcel(ctx, points, use, sport, parkingSpots) {
  const p = points[0];
  let length=0,angle=0;
  for(let i=1;i<points.length;i++) {
    const dx=points[i][0]-points[i-1][0],dy=points[i][1]-points[i-1][1];
    if(Math.hypot(dx,dy)>length) {
      length=Math.hypot(dx,dy);
      angle=Math.atan2(dy,dx);
    }
  }
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const local=points.map(([x,y])=>[(x-p[0])*cos+(y-p[1])*sin,(y-p[1])*cos-(x-p[0])*sin]);
  const xs=local.map(a=>a[0]),ys=local.map(a=>a[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  if(w<1 || h<1)return;
  ctx.save();
  ctx.translate(...p);
  ctx.rotate(angle);
  ctx.beginPath();
  for(const point of local)ctx.lineTo(...point);
  ctx.closePath();
  ctx.clip();
  ctx.translate(x,y);
  const fill={school:'#c8bba0',parking:'#7d8588',residential:'#b1bea0',playground:'#d6ac70',pitch:'#628f78'};
  ctx.fillStyle=fill[use];
  ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#f8f6e6';
  ctx.lineWidth=.38;
  if(use==='parking') {
    for(let j=1;j<h-3;j+=13) {
      ctx.beginPath();
      for(let i=1;i<w;i+=2.6) {
        ctx.moveTo(i,j);
        ctx.lineTo(i,j+5);
        if(parkingSpots && i+2.6<w && j+5<h) {
          const u=x+i+1.3,v=y+j+2.5;
          parkingSpots.push([p[0]+u*cos-v*sin,p[1]+u*sin+v*cos,Math.PI/2-angle]);
        }
      }
      ctx.moveTo(1,j);
      ctx.lineTo(w,j);
      ctx.stroke();
    }
  } else if(use==='pitch') {
    if(['basketball','tennis','badminton'].includes(sport)) {
      ctx.fillStyle=sport==='basketball'?'#b26c54':'#578598';
      ctx.fillRect(1,1,w-2,h-2);
    }
    ctx.strokeRect(1,1,w-2,h-2);
    ctx.beginPath();
    ctx.moveTo(w/2,1);
    ctx.lineTo(w/2,h-1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w/2,h/2,Math.min(w,h)*.16,0,Math.PI*2);
    ctx.stroke();
    for(const end of [1,w-w*.16-1])ctx.strokeRect(end,h*.28,w*.16,h*.44);
  } else if(use==='school' && w>48 && h>40) {
    ctx.strokeStyle='#f9e7c5';
    ctx.lineWidth=.32;
    for(let inset=0;inset<3;inset++) {
      ctx.beginPath();
      ctx.ellipse(w/2,h/2,w*.35-inset*1.4,h*.34-inset*1.4,0,0,Math.PI*2);
      ctx.stroke();
    }
    ctx.strokeRect(w*.26,h*.31,w*.48,h*.38);
    ctx.beginPath();
    ctx.arc(w/2,h/2,Math.min(w,h)*.07,0,Math.PI*2);
    ctx.stroke();
  } else if(use==='residential') {
    ctx.strokeStyle='#c9c6b8';
    ctx.lineWidth=12;
    ctx.stroke();
  }
  ctx.restore();
}

// Local darkening at walls and courtyard edges complements directional shadows.
export function footprintShade(ctx,footprints) {
  ctx.save();
  ctx.lineJoin='round';
  for(const [pts] of footprints) {
    ctx.beginPath();
    for(const point of pts)ctx.lineTo(...point);
    ctx.closePath();
    ctx.strokeStyle='#2b292110';
    ctx.lineWidth=5;
    ctx.stroke();
    ctx.strokeStyle='#1e26292e';
    ctx.lineWidth=2.3;
    ctx.stroke();
    ctx.fillStyle='#73726a';
    ctx.fill();
  }
  ctx.restore();
}
