/* InfraPilot Roads - lightweight canvas charts */
"use strict";
(function(IPR){
var C={};IPR.charts=C;
/* spec: {kind:'line'|'bar'|'profile'|'masshaul'|'bands', title, series:[{name,pts:[[x,y]],color,dash}], xlabel,ylabel,h:px, zones:[], markers:[{x,label,color}]} */
function sketchBounds(spec){
  var b=[1e18,1e18,-1e18,-1e18];
  function add(x,y){b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);}
  (spec.shapes||[]).forEach(function(s){s.pts.forEach(function(p){add(p[0],p[1]);});});
  (spec.lines||[]).forEach(function(l){add(l.a[0],l.a[1]);add(l.b[0],l.b[1]);});
  (spec.texts||[]).forEach(function(t){add(t.x,t.y);});
  return b;
}
C.sketch=function(host,spec){
  var box=document.createElement('div');box.className='chart-box';
  var cv=document.createElement('canvas');var W=480,H=spec.h||240;cv.width=W;cv.height=H;cv.style.width='100%';
  box.appendChild(cv);host.appendChild(box);
  var ctx=cv.getContext('2d');ctx.fillStyle='#081426';ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#FFB703';ctx.font='bold 11px sans-serif';ctx.fillText(spec.title||'',8,14);
  var b=sketchBounds(spec);if(b[0]>b[2])return;
  var m=26,sc=Math.min((W-2*m)/Math.max(1e-6,b[2]-b[0]),(H-m-22)/Math.max(1e-6,b[3]-b[1]));
  var ox=(W-(b[2]-b[0])*sc)/2,oy=H-m+4;
  var X=function(x){return ox+(x-b[0])*sc;},Y=function(y){return oy-(y-b[1])*sc;};
  (spec.shapes||[]).forEach(function(s){
    ctx.beginPath();s.pts.forEach(function(p,i){i?ctx.lineTo(X(p[0]),Y(p[1])):ctx.moveTo(X(p[0]),Y(p[1]));});
    if(s.close!==false)ctx.closePath();
    if(s.fill){ctx.fillStyle=s.fill;ctx.fill();}
    if(s.stroke!==null){ctx.strokeStyle=s.stroke||'#9db3d6';ctx.lineWidth=s.w||1;ctx.stroke();}
  });
  (spec.lines||[]).forEach(function(l){ctx.strokeStyle=l.color||'#9db3d6';ctx.lineWidth=l.w||1;ctx.setLineDash(l.dash?[5,3]:[]);
    ctx.beginPath();ctx.moveTo(X(l.a[0]),Y(l.a[1]));ctx.lineTo(X(l.b[0]),Y(l.b[1]));ctx.stroke();ctx.setLineDash([]);});
  ctx.font='10px sans-serif';
  (spec.texts||[]).forEach(function(t){ctx.fillStyle=t.color||'#e8eefb';ctx.textAlign=t.align||'center';ctx.fillText(t.t,X(t.x),Y(t.y));});
  ctx.textAlign='left';
};
C.svg=function(spec){
  var b=sketchBounds(spec),sc=100,pad=0.6;
  var X=function(x){return ((x-b[0]+pad)*sc).toFixed(1);},Y=function(y){return ((b[3]-y+pad)*sc).toFixed(1);};
  var w=((b[2]-b[0]+2*pad)*sc).toFixed(0),h=((b[3]-b[1]+2*pad)*sc).toFixed(0);
  var o=['<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" style="background:#fff">'];
  (spec.shapes||[]).forEach(function(s){o.push('<polygon points="'+s.pts.map(function(p){return X(p[0])+','+Y(p[1]);}).join(' ')+'" fill="'+(s.fill?'#dde3ee':'none')+'" stroke="#000" stroke-width="1.5"/>');});
  (spec.lines||[]).forEach(function(l){o.push('<line x1="'+X(l.a[0])+'" y1="'+Y(l.a[1])+'" x2="'+X(l.b[0])+'" y2="'+Y(l.b[1])+'" stroke="#444" stroke-width="1"'+(l.dash?' stroke-dasharray="6 4"':'')+'/>');});
  (spec.texts||[]).forEach(function(t){o.push('<text x="'+X(t.x)+'" y="'+Y(t.y)+'" font-size="14" font-family="sans-serif" text-anchor="middle" fill="#000">'+String(t.t).replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</text>');});
  o.push('</svg>');return o.join('\n');
};
C.render=function(host,spec){
  if(spec.kind==='sketch')return C.sketch(host,spec);
  var box=document.createElement('div');box.className='chart-box';
  var cv=document.createElement('canvas');cv.width=460;cv.height=spec.h||170;cv.style.width='100%';
  box.appendChild(cv);host.appendChild(box);
  var ctx=cv.getContext('2d');
  var W=cv.width,H=cv.height,pad={l:44,r:8,t:22,b:22};
  ctx.fillStyle='#081426';ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#FFB703';ctx.font='bold 11px Segoe UI';ctx.fillText(spec.title||'',8,14);
  var xs=[],ys=[];
  (spec.series||[]).forEach(function(s){(s.pts||[]).forEach(function(p){xs.push(p[0]);ys.push(p[1]);});});
  (spec.zones||[]).forEach(function(z){xs.push(z.x0,z.x1);});
  if(!xs.length)return;
  var xmin=Math.min.apply(null,xs),xmax=Math.max.apply(null,xs);
  var ymin=Math.min.apply(null,ys),ymax=Math.max.apply(null,ys);
  if(spec.y0!=null)ymin=Math.min(ymin,spec.y0);
  if(spec.y1!=null)ymax=Math.max(ymax,spec.y1);
  if(ymax-ymin<1e-9){ymax+=1;ymin-=1;}
  var px=function(x){return pad.l+(x-xmin)/(xmax-xmin)*(W-pad.l-pad.r);};
  var py=function(y){return H-pad.b-(y-ymin)/(ymax-ymin)*(H-pad.t-pad.b);};
  // grid
  ctx.strokeStyle='#1b3560';ctx.fillStyle='#9db3d6';ctx.font='9px Segoe UI';
  for(var i=0;i<=4;i++){
    var gy=ymin+(ymax-ymin)*i/4, yy=py(gy);
    ctx.beginPath();ctx.moveTo(pad.l,yy);ctx.lineTo(W-pad.r,yy);ctx.stroke();
    ctx.fillText(gy.toFixed(Math.abs(gy)<10?2:0),4,yy+3);
  }
  for(var j=0;j<=5;j++){
    var gx=xmin+(xmax-xmin)*j/5, xx=px(gx);
    ctx.beginPath();ctx.moveTo(xx,pad.t);ctx.lineTo(xx,H-pad.b);ctx.stroke();
    ctx.fillText(spec.xfmt?spec.xfmt(gx):IPR.fmtSta(gx),xx-12,H-8);
  }
  // zones
  (spec.zones||[]).forEach(function(z){
    ctx.fillStyle=z.color||'rgba(248,113,113,0.15)';
    ctx.fillRect(px(z.x0),pad.t,px(z.x1)-px(z.x0),H-pad.t-pad.b);
  });
  // zero line
  if(ymin<0&&ymax>0){ctx.strokeStyle='#33507f';ctx.beginPath();ctx.moveTo(pad.l,py(0));ctx.lineTo(W-pad.r,py(0));ctx.stroke();}
  // series
  (spec.series||[]).forEach(function(s){
    ctx.strokeStyle=s.color||'#FFB703';ctx.lineWidth=1.6;ctx.setLineDash(s.dash?[4,3]:[]);
    ctx.beginPath();var started=false;
    (s.pts||[]).forEach(function(p){
      if(p[1]==null||isNaN(p[1])){started=false;return;}
      if(!started){ctx.moveTo(px(p[0]),py(p[1]));started=true;}else ctx.lineTo(px(p[0]),py(p[1]));
    });
    ctx.stroke();ctx.setLineDash([]);
    if(s.name){ctx.fillStyle=s.color||'#FFB703';ctx.fillText(s.name,pad.l+6,pad.t+10+12*(spec.series.indexOf(s)));}
  });
  (spec.markers||[]).forEach(function(m){
    ctx.strokeStyle=m.color||'#f87171';ctx.beginPath();ctx.moveTo(px(m.x),pad.t);ctx.lineTo(px(m.x),H-pad.b);ctx.stroke();
    if(m.label){ctx.fillStyle=m.color||'#f87171';ctx.fillText(m.label,px(m.x)+2,pad.t+10);}
  });
};
})(IPR);
