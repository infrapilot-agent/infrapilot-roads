/* InfraPilot Roads - 2D plan / profile / section canvases with pan & zoom */
"use strict";
(function(IPR){
var V={};IPR.view2d=V;
var state={plan:{cx:0,cy:0,scale:1},overlays:[]};
V.overlays=state.overlays; // extra drawable entities from tools: {kind:'line'|'poly'|'point'|'text'|'circle',...}

function fitPlan(){
  var p=IPR.app.project,b=[1e18,1e18,-1e18,-1e18],any=false;
  function add(x,y){if(x==null)return;b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);any=true;}
  p.alignments.forEach(function(a){a.pis.forEach(function(pi){add(pi.x,pi.y);});});
  p.featureLines.forEach(function(f){f.pts.forEach(function(q){add(q.x,q.y);});});
  p.surfaces.forEach(function(s){s.points.forEach(function(q){add(q.x,q.y);});});
  p.cogoPoints.forEach(function(q){add(q.x,q.y);});
  state.overlays.forEach(function(o){
    (o.pts||[]).forEach(function(q){add(q.x,q.y);});
    if(o.x!=null)add(o.x,o.y);
  });
  if(!any){state.plan={cx:0,cy:0,scale:1};return;}
  var cv=document.getElementById('cv-plan');
  var w=cv.clientWidth||800,h=cv.clientHeight||500;
  state.plan.cx=(b[0]+b[2])/2;state.plan.cy=(b[1]+b[3])/2;
  state.plan.scale=Math.min(w/Math.max(1,b[2]-b[0]),h/Math.max(1,b[3]-b[1]))*0.85;
}
V.fit=fitPlan;

function drawPlan(){
  var cv=document.getElementById('cv-plan');
  if(cv.classList.contains('hidden'))return;
  cv.width=cv.clientWidth;cv.height=cv.clientHeight;
  var ctx=cv.getContext('2d');var s=state.plan;
  ctx.fillStyle=IPR.theme.bg;ctx.fillRect(0,0,cv.width,cv.height);
  var X=function(x){return cv.width/2+(x-s.cx)*s.scale;};
  var Y=function(y){return cv.height/2-(y-s.cy)*s.scale;};
  V.X=X;V.Y=Y;V.scale=function(){return s.scale;};
  V.invX=function(px){return s.cx+(px-cv.width/2)/s.scale;};
  V.invY=function(py){return s.cy-(py-cv.height/2)/s.scale;};
  // grid
  ctx.strokeStyle=IPR.theme.grid;
  var step=Math.pow(10,Math.ceil(Math.log10(80/s.scale)));
  V.gridStep=function(){return step;};
  for(var gx=Math.floor((s.cx-cv.width/2/s.scale)/step)*step;gx<s.cx+cv.width/2/s.scale;gx+=step){ctx.beginPath();ctx.moveTo(X(gx),0);ctx.lineTo(X(gx),cv.height);ctx.stroke();}
  for(var gy=Math.floor((s.cy-cv.height/2/s.scale)/step)*step;gy<s.cy+cv.height/2/s.scale;gy+=step){ctx.beginPath();ctx.moveTo(0,Y(gy));ctx.lineTo(cv.width,Y(gy));ctx.stroke();}
  var p=IPR.app.project;
  // surfaces (points)
  ctx.fillStyle=IPR.theme.mid;
  p.surfaces.forEach(function(su){su.points.forEach(function(q){ctx.fillRect(X(q.x)-1,Y(q.y)-1,2,2);});});
  // feature lines
  p.featureLines.forEach(function(f){
    ctx.strokeStyle=IPR.theme.feat;ctx.beginPath();
    f.pts.forEach(function(q,i){if(i===0)ctx.moveTo(X(q.x),Y(q.y));else ctx.lineTo(X(q.x),Y(q.y));});
    ctx.stroke();
  });
  // alignments
  p.alignments.forEach(function(a){
    var geo=IPR.app.geoCache(a);
    var rw=Math.max(5,(a.width||8)*s.scale);
    function trace(){ctx.beginPath();for(var st0=0;st0<=geo.length;st0+=Math.max(2,geo.length/400)){var p0=IPR.geom.pointAt(geo,st0);if(st0===0)ctx.moveTo(X(p0.x),Y(p0.y));else ctx.lineTo(X(p0.x),Y(p0.y));}}
    ctx.lineJoin='round';ctx.lineCap='round';
    trace();ctx.strokeStyle=IPR.theme.roadEdge;ctx.globalAlpha=.55;ctx.lineWidth=rw+2;ctx.stroke();ctx.globalAlpha=1;
    trace();ctx.strokeStyle=IPR.theme.road;ctx.lineWidth=rw;ctx.stroke();
    ctx.setLineDash([10,8]);ctx.lineCap='butt';
    ctx.strokeStyle=IPR.theme.accent;ctx.lineWidth=2;ctx.beginPath();
    for(var st=0;st<=geo.length;st+=Math.max(2,geo.length/400)){
      var pt=IPR.geom.pointAt(geo,st);
      if(st===0)ctx.moveTo(X(pt.x),Y(pt.y));else ctx.lineTo(X(pt.x),Y(pt.y));
    }
    ctx.stroke();ctx.lineWidth=1;ctx.setLineDash([]);ctx.lineCap='round';
    // station ticks every 100m
    ctx.fillStyle=IPR.theme.dim;ctx.font='10px Segoe UI';
    for(var st2=0;st2<=geo.length;st2+=100){
      var q=IPR.geom.pointAt(geo,st2);
      ctx.fillText(IPR.fmtSta(st2),X(q.x)+3,Y(q.y)-3);
    }
  });
  // cogo points
  p.cogoPoints.forEach(function(q){
    ctx.fillStyle=IPR.theme.good;ctx.beginPath();ctx.arc(X(q.x),Y(q.y),2.5,0,7);ctx.fill();
    ctx.fillStyle=IPR.theme.dim;ctx.font='9px Segoe UI';ctx.fillText(q.num||'',X(q.x)+4,Y(q.y)+8);
  });
  // overlays from tools
  state.overlays.forEach(function(o){
    ctx.strokeStyle=o.color||'#f87171';ctx.fillStyle=o.color||'#f87171';ctx.lineWidth=o.w||1.5;
    if(o.kind==='poly'){ctx.beginPath();o.pts.forEach(function(q,i){if(i===0)ctx.moveTo(X(q.x),Y(q.y));else ctx.lineTo(X(q.x),Y(q.y));});if(o.close)ctx.closePath();ctx.stroke();}
    else if(o.kind==='point'){ctx.beginPath();ctx.arc(X(o.x),Y(o.y),o.r||4,0,7);ctx.stroke();}
    else if(o.kind==='circle'){ctx.beginPath();ctx.arc(X(o.x),Y(o.y),o.r*s.scale,0,7);ctx.stroke();}
    else if(o.kind==='text'){ctx.font=(o.size||11)+'px Segoe UI';ctx.fillText(o.text,X(o.x),Y(o.y));}
  });
  ctx.lineWidth=1;
  if(IPR.draw&&IPR.draw.drawPlanOverlay)IPR.draw.drawPlanOverlay(ctx,X,Y,s.scale);
}
function drawProfile(){
  var cv=document.getElementById('cv-profile');
  if(cv.classList.contains('hidden'))return;
  cv.width=cv.clientWidth;cv.height=cv.clientHeight;
  var ctx=cv.getContext('2d');ctx.fillStyle=IPR.theme.bg;ctx.fillRect(0,0,cv.width,cv.height);
  V.profMap={valid:false};
  var al=IPR.byId(IPR.app.project.alignments,(IPR.draw&&IPR.draw.selAlign))||IPR.app.project.alignments[0];
  if(!al){ctx.fillStyle=IPR.theme.dim;ctx.fillText('No road yet. Draw one first: Draw road on the plan.',20,30);return;}
  var geo=IPR.app.geoCache(al);
  var pf=IPR.app.project.profiles.find(function(x){return x.alignmentId===al.id;})||IPR.app.project.profiles[0];
  var pg=pf?IPR.app.pfCache(pf):null;
  var surf=IPR.app.project.surfaces[0];
  var pts=[],gpts=[];
  for(var st=0;st<=geo.length;st+=Math.max(2,geo.length/300)){
    var e=pg?IPR.geom.elevAt(pg,st):null;
    pts.push([st,e]);
    if(surf){var xy=IPR.geom.pointAt(geo,st);gpts.push([st,IPR.geom.elevOnSurface(surf,xy.x,xy.y)]);}
  }
  var xs=pts.map(function(p){return p[0];}),ys=pts.concat(gpts).filter(function(p){return p[1]!=null;}).map(function(p){return p[1];});
  if(!ys.length){
    ctx.fillStyle=IPR.theme.dim;
    ctx.fillText('No profile yet. Click Edit profile, then click on this view to add height points.',20,30);
    V.profMap={valid:true,xmin:0,xmax:geo.length,ymin:0,ymax:100,
      px:function(x){return 40+(x-0)/(geo.length||1)*(cv.width-60);},
      py:function(y){return cv.height-30-(y-0)/(100)*(cv.height-60);},
      staAt:function(x){return (x-40)/(cv.width-60)*(geo.length||1);},
      elevAt:function(y){return (cv.height-30-y)/(cv.height-60)*100;}};
    if(IPR.draw&&IPR.draw.drawProfileOverlay)IPR.draw.drawProfileOverlay(ctx,V.profMap);
    return;
  }
  var xmin=0,xmax=geo.length,ymin=Math.min.apply(null,ys)-2,ymax=Math.max.apply(null,ys)+2;
  var px=function(x){return 40+(x-xmin)/(xmax-xmin)*(cv.width-60);};
  var py=function(y){return cv.height-30-(y-ymin)/(ymax-ymin)*(cv.height-60);};
  ctx.strokeStyle=IPR.theme.grid2;ctx.fillStyle=IPR.theme.dim;ctx.font='10px Segoe UI';
  for(var i=0;i<=5;i++){var gy=ymin+(ymax-ymin)*i/5;ctx.beginPath();ctx.moveTo(40,py(gy));ctx.lineTo(cv.width-20,py(gy));ctx.stroke();ctx.fillText(gy.toFixed(1),4,py(gy)+3);}
  for(var st2=0;st2<=geo.length;st2+=200){ctx.fillText(IPR.fmtSta(st2),px(st2)-10,cv.height-10);}
  ctx.strokeStyle=IPR.theme.line2;ctx.beginPath();var started=false;
  gpts.forEach(function(p){if(p[1]==null){started=false;return;}if(!started){ctx.moveTo(px(p[0]),py(p[1]));started=true;}else ctx.lineTo(px(p[0]),py(p[1]));});
  ctx.stroke();
  ctx.strokeStyle=IPR.theme.accent;ctx.lineWidth=2;ctx.beginPath();started=false;
  pts.forEach(function(p){if(p[1]==null){started=false;return;}if(!started){ctx.moveTo(px(p[0]),py(p[1]));started=true;}else ctx.lineTo(px(p[0]),py(p[1]));});
  ctx.stroke();ctx.lineWidth=1;
  V.profMap={valid:true,xmin:xmin,xmax:xmax,ymin:ymin,ymax:ymax,
    px:px,py:py,
    staAt:function(x){return xmin+(x-40)/(cv.width-60)*(xmax-xmin);},
    elevAt:function(y){return ymin+(cv.height-30-y)/(cv.height-60)*(ymax-ymin);}};
  if(IPR.draw&&IPR.draw.drawProfileOverlay)IPR.draw.drawProfileOverlay(ctx,V.profMap);
}
function drawSection(){
  var cv=document.getElementById('cv-section');
  if(cv.classList.contains('hidden'))return;
  cv.width=cv.clientWidth;cv.height=cv.clientHeight;
  var ctx=cv.getContext('2d');ctx.fillStyle=IPR.theme.bg;ctx.fillRect(0,0,cv.width,cv.height);
  ctx.fillStyle=IPR.theme.dim;
  var cor=IPR.app.project.corridors[0];
  if(!cor){ctx.fillText('No corridor yet. Create one in tab 07.',20,30);return;}
  var al=IPR.byId(IPR.app.project.alignments,cor.alignmentId);
  var pf=IPR.byId(IPR.app.project.profiles,cor.profileId);
  var asm=IPR.byId(IPR.app.project.assemblies,cor.assemblyId);
  if(!al){ctx.fillText('Corridor has no alignment.',20,30);return;}
  var geo=IPR.app.geoCache(al), pg=pf?IPR.app.pfCache(pf):null;
  var sta=IPR.app.sectionSta||0;
  var sec=IPR.geom.sectionAt(cor,geo,pg,asm,sta);
  if(!sec){ctx.fillText('No section.',20,30);return;}
  var zs=sec.map(function(s){return s.z;}),os=sec.map(function(s){return s.off;});
  var zmin=Math.min.apply(null,zs)-1,zmax=Math.max.apply(null,zs)+1,omin=Math.min.apply(null,os)-2,omax=Math.max.apply(null,os)+2;
  var px=function(o){return 40+(o-omin)/(omax-omin)*(cv.width-60);};
  var py=function(z){return cv.height-40-(z-zmin)/(zmax-zmin)*(cv.height-80);};
  ctx.strokeStyle=IPR.theme.accent;ctx.lineWidth=2;ctx.beginPath();
  sec.slice().sort(function(a,b){return a.off-b.off;}).forEach(function(s,i){if(i===0)ctx.moveTo(px(s.off),py(s.z));else ctx.lineTo(px(s.off),py(s.z));});
  ctx.stroke();ctx.lineWidth=1;
  ctx.fillStyle=IPR.theme.dim;ctx.font='11px Segoe UI';
  sec.forEach(function(s){ctx.fillText(s.code+' '+s.z.toFixed(2),px(s.off)-14,py(s.z)-6);});
  ctx.fillText('Station '+IPR.fmtSta(sta)+'  (use +/- in status bar tool)',20,cv.height-12);
}

V.redrawNow=function(){drawPlan();drawProfile();drawSection();if(IPR.view3d&&IPR.view3d.redraw)IPR.view3d.redraw();};
var _raf=0;
V.redraw=function(){if(_raf)return;_raf=requestAnimationFrame(function(){_raf=0;V.redrawNow();});};

V.init=function(){
  var cv=document.getElementById('cv-plan');
  var drag=null;
  cv.addEventListener('mousedown',function(e){drag={x:e.clientX,y:e.clientY};});
  window.addEventListener('mousemove',function(e){
    if(drag&&!(IPR.draw&&IPR.draw._draggingHandle)){var s=state.plan;s.cx-=(e.clientX-drag.x)/s.scale;s.cy+=(e.clientY-drag.y)/s.scale;drag={x:e.clientX,y:e.clientY};V.redraw();}
    var r=cv.getBoundingClientRect();
    if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){
      var wx=state.plan.cx+(e.clientX-r.left-cv.width/2)/state.plan.scale;
      var wy=state.plan.cy-(e.clientY-r.top-cv.height/2)/state.plan.scale;
      document.getElementById('coord').textContent='E '+wx.toFixed(2)+'  N '+wy.toFixed(2);
    }
  });
  window.addEventListener('mouseup',function(){drag=null;});
  cv.addEventListener('wheel',function(e){
    e.preventDefault();var s=state.plan;var f=e.deltaY<0?1.15:0.87;
    s.scale=IPR.clamp(s.scale*f,0.001,10000);V.redraw();
  },{passive:false});
  /* touch: one finger pan, two finger pinch zoom */
  var tp=null;
  function tdist(t){var dx=t[0].clientX-t[1].clientX,dy=t[0].clientY-t[1].clientY;return Math.sqrt(dx*dx+dy*dy);}
  cv.addEventListener('touchstart',function(e){
    if(e.touches.length===1)tp={x:e.touches[0].clientX,y:e.touches[0].clientY,d:0};
    else if(e.touches.length===2)tp={d:tdist(e.touches)};
  },{passive:true});
  cv.addEventListener('touchmove',function(e){
    if(!tp||(IPR.draw&&IPR.draw._draggingHandle))return;e.preventDefault();var s=state.plan;
    if(e.touches.length===1&&!tp.d){s.cx-=(e.touches[0].clientX-tp.x)/s.scale;s.cy+=(e.touches[0].clientY-tp.y)/s.scale;tp.x=e.touches[0].clientX;tp.y=e.touches[0].clientY;V.redraw();}
    else if(e.touches.length===2){var d=tdist(e.touches);if(tp.d){s.scale=IPR.clamp(s.scale*d/tp.d,0.001,10000);V.redraw();}tp.d=d;}
  },{passive:false});
  cv.addEventListener('touchend',function(){tp=null;},{passive:true});
  cv.addEventListener('dblclick',function(){V.fit();V.redraw();});
  var fb=document.getElementById('btn-fit');if(fb)fb.onclick=function(){V.fit();V.redraw();};
  document.querySelectorAll('#view-tabs button[data-view]').forEach(function(b){
    b.onclick=function(){
      var ws=document.getElementById('workspace');if(ws)ws.setAttribute('data-view',b.dataset.view);
      document.querySelectorAll('#view-tabs button[data-view]').forEach(function(x){x.classList.remove('active');});
      b.classList.add('active');
      var v=b.dataset.view;
      document.getElementById('cv-plan').classList.toggle('hidden',v!=='plan');
      document.getElementById('cv-profile').classList.toggle('hidden',v!=='profile');
      document.getElementById('cv-section').classList.toggle('hidden',v!=='section');
      document.getElementById('cv-3d').classList.toggle('hidden',v!=='view3d');
      if(v==='view3d'&&IPR.view3d)IPR.view3d.show();
      V.redraw();
    };
  });
  var rt;window.addEventListener('resize',function(){clearTimeout(rt);rt=setTimeout(V.redraw,80);});
};
})(IPR);
