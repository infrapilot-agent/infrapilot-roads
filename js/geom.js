/* InfraPilot Roads - geometry engine: horizontal alignments, vertical profiles, TIN surfaces, corridors */
"use strict";
(function(IPR){
var G={};IPR.geom=G;
function dist(a,b){return Math.hypot(b.x-a.x,b.y-a.y);}
function bearing(a,b){return Math.atan2(b.y-a.y,b.x-a.x);}
function normAng(a){while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a;}
G.dist=dist;G.bearing=bearing;G.normAng=normAng;

/* ============ Horizontal alignment from PIs ============
   PI: {x,y,r (curve radius,0=tangent), ls1,ls2 (spiral lengths,0=none)} */
G.buildAlignment=function(al){
  var pis=al.pis, els=[], sta=0, i;
  if(!pis||pis.length<2)return{elements:[],length:0};
  var pos={x:pis[0].x,y:pis[0].y}, dir=bearing(pis[0],pis[1]);
  for(i=1;i<pis.length;i++){
    var pi=pis[i];
    var nextDir=(i<pis.length-1)?bearing(pi,pis[i+1]):dir;
    var dTo=dist(pos,pi);
    var r=pi.r||0, ls1=pi.ls1||0, ls2=pi.ls2||0;
    var delta=normAng(nextDir-dir);
    var sign=delta>=0?1:-1, adelta=Math.abs(delta);
    var tanLen=dTo, arcLen=0;
    if(r>0&&adelta>1e-9){
      var T1=r*Math.tan(adelta/2)+(ls1>0?ls1/2:0);
      var T2=r*Math.tan(adelta/2)+(ls2>0?ls2/2:0);
      T1=Math.min(T1,dTo*0.999);
      tanLen=Math.max(0,dTo-T1);
    }
    if(tanLen>1e-9){
      els.push({type:'tan',s0:sta,x0:pos.x,y0:pos.y,dir:dir,len:tanLen});
      pos={x:pos.x+Math.cos(dir)*tanLen,y:pos.y+Math.sin(dir)*tanLen};sta+=tanLen;
    }
    if(r>0&&adelta>1e-9){
      if(ls1>0){
        var sp1={type:'sp',s0:sta,x0:pos.x,y0:pos.y,dir:dir,len:ls1,r0:Infinity,r1:r,sign:sign};
        els.push(sp1);
        var e1=G.spiralEnd(sp1);pos={x:e1.x,y:e1.y};dir=e1.dir;sta+=ls1;
      }
      var arcLen=r*Math.max(0.0001,adelta-(ls1>0?ls1/(2*r):0)-(ls2>0?ls2/(2*r):0));
      var arc={type:'arc',s0:sta,x0:pos.x,y0:pos.y,dir:dir,len:arcLen,r:r,sign:sign};
      els.push(arc);
      var ea=G.arcEnd(arc);pos={x:ea.x,y:ea.y};dir=ea.dir;sta+=arc.len;
      if(ls2>0){
        var sp2={type:'sp',s0:sta,x0:pos.x,y0:pos.y,dir:dir,len:ls2,r0:r,r1:Infinity,sign:sign};
        els.push(sp2);
        var e2=G.spiralEnd(sp2);pos={x:e2.x,y:e2.y};dir=e2.dir;sta+=ls2;
      }
      dir=nextDir;
    }else{
      dir=nextDir;
    }
  }
  return {elements:els,length:sta};
};
G.arcEnd=function(el){
  var cx=el.x0-Math.sin(el.dir)*el.r*el.sign, cy=el.y0+Math.cos(el.dir)*el.r*el.sign;
  var ang=el.len/el.r*el.sign, endDir=el.dir+ang;
  var a0=Math.atan2(el.y0-cy,el.x0-cx), a1=a0+ang;
  return {x:cx+Math.cos(a1)*el.r, y:cy+Math.sin(a1)*el.r, dir:endDir};
};
G.spiralEnd=function(el){
  var n=64, ds=el.len/n, x=el.x0,y=el.y0,dir=el.dir,s=0;
  for(var i=0;i<n;i++){
    var k0=G.spiralCurv(el,s), k1=G.spiralCurv(el,s+ds);
    x+=Math.cos(dir)*ds; y+=Math.sin(dir)*ds;
    dir+=(k0+k1)/2*ds*el.sign; s+=ds;
  }
  return {x:x,y:y,dir:dir};
};
G.spiralCurv=function(el,s){
  if(!isFinite(el.r0))return s/el.len*(1/el.r1);
  if(!isFinite(el.r1))return (1-s/el.len)*(1/el.r0);
  return 1/el.r0+(1/el.r1-1/el.r0)*(s/el.len);
};
G.pointAt=function(geo,sta){
  var els=geo.elements;if(!els.length)return null;
  sta=IPR.clamp(sta,0,geo.length);
  var el=null;
  for(var i=0;i<els.length;i++){if(sta<=els[i].s0+els[i].len+1e-9){el=els[i];break;}}
  if(!el)el=els[els.length-1];
  var ds=sta-el.s0;
  if(el.type==='tan')return {x:el.x0+Math.cos(el.dir)*ds,y:el.y0+Math.sin(el.dir)*ds,dir:el.dir,curv:0,type:'tan'};
  if(el.type==='arc'){
    var cx=el.x0-Math.sin(el.dir)*el.r*el.sign, cy=el.y0+Math.cos(el.dir)*el.r*el.sign;
    var a0=Math.atan2(el.y0-cy,el.x0-cx), ang=ds/el.r*el.sign;
    return {x:cx+Math.cos(a0+ang)*el.r, y:cy+Math.sin(a0+ang)*el.r, dir:el.dir+ang, curv:el.sign/el.r, type:'arc', r:el.r};
  }
  var n=Math.max(8,Math.ceil(ds/2)), h=ds/n, x=el.x0,y=el.y0,dir=el.dir,s=0;
  for(var j=0;j<n;j++){var k0=G.spiralCurv(el,s),k1=G.spiralCurv(el,s+h);
    x+=Math.cos(dir)*h;y+=Math.sin(dir)*h;dir+=(k0+k1)/2*h*el.sign;s+=h;}
  return {x:x,y:y,dir:dir,curv:el.sign*G.spiralCurv(el,ds),type:'sp'};
};
G.staOff=function(geo,sta,off){var p=G.pointAt(geo,sta);if(!p)return null;
  return {x:p.x-Math.sin(p.dir)*off, y:p.y+Math.cos(p.dir)*off, dir:p.dir};};
G.nearestSta=function(geo,x,y,step){
  step=step||5;var best={d:1e18,sta:0};
  for(var s=0;s<=geo.length;s+=step){var p=G.pointAt(geo,s);var d=Math.hypot(p.x-x,p.y-y);if(d<best.d)best={d:d,sta:s};}
  var s0=Math.max(0,best.sta-step),s1=Math.min(geo.length,best.sta+step);
  for(var k=0;k<=40;k++){var st=s0+(s1-s0)*k/40;var q=G.pointAt(geo,st);var dd=Math.hypot(q.x-x,q.y-y);if(dd<best.d)best={d:dd,sta:st};}
  var pp=G.pointAt(geo,best.sta);
  var off=(x-pp.x)*(-Math.sin(pp.dir))+(y-pp.y)*(Math.cos(pp.dir));
  return {sta:best.sta,off:off,dist:best.d};
};
G.curvesOf=function(geo){
  var out=[];var els=geo.elements;
  for(var i=0;i<els.length;i++){var e=els[i];
    if(e.type==='arc'){out.push({s0:e.s0,s1:e.s0+e.len,r:e.r,dir:e.sign>0?'L':'R',len:e.len,
      spIn:(i>0&&els[i-1].type==='sp')?els[i-1].len:0, spOut:(i<els.length-1&&els[i+1].type==='sp')?els[i+1].len:0});}}
  return out;};
G.tangentsOf=function(geo){return geo.elements.filter(function(e){return e.type==='tan';});};

/* ============ Vertical profile from PVIs ============ pvi {sta,elev,l} */
G.buildProfile=function(pf){
  var pv=pf.pvis.slice().sort(function(a,b){return a.sta-b.sta;});
  return {pvis:pv};
};
G.elevAt=function(pg,sta){
  var pv=pg.pvis;if(!pv.length)return null;
  if(sta<=pv[0].sta)return pv[0].elev;
  if(sta>=pv[pv.length-1].sta)return pv[pv.length-1].elev;
  for(var i=0;i<pv.length-1;i++){
    var a=pv[i],b=pv[i+1];
    if(sta>=a.sta&&sta<=b.sta){
      var e=G._vcCorrect(pg,a,sta);if(e!=null)return e;
      e=G._vcCorrect(pg,b,sta);if(e!=null)return e;
      var g=(b.elev-a.elev)/(b.sta-a.sta);
      return a.elev+g*(sta-a.sta);
    }
  }
  return pv[pv.length-1].elev;
};
G._vcCorrect=function(pg,pvi,sta){
  var pv=pg.pvis;var i=pv.indexOf(pvi);if(i<=0||i>=pv.length-1)return null;
  var L=pvi.l||0;if(L<=0)return null;
  var g1=(pvi.elev-pv[i-1].elev)/(pvi.sta-pv[i-1].sta);
  var g2=(pv[i+1].elev-pvi.elev)/(pv[i+1].sta-pvi.sta);
  var xs=pvi.sta-L/2, xe=pvi.sta+L/2;
  if(sta<xs||sta>xe)return null;
  var ys=pvi.elev-g1*L/2, x=sta-xs;
  return ys+g1*x+(g2-g1)*x*x/(2*L);
};
G.gradeAt=function(pg,sta){
  var pv=pg.pvis;if(pv.length<2)return 0;
  sta=IPR.clamp(sta,pv[0].sta+0.001,pv[pv.length-1].sta-0.001);
  var h=0.5;var e1=G.elevAt(pg,sta-h),e2=G.elevAt(pg,sta+h);
  return (e2-e1)/(2*h);
};
G.vCurvesOf=function(pg){
  var out=[];var pv=pg.pvis;
  for(var i=1;i<pv.length-1;i++){var pvi=pv[i];var L=pvi.l||0;if(L<=0)continue;
    var g1=(pvi.elev-pv[i-1].elev)/(pvi.sta-pv[i-1].sta);
    var g2=(pv[i+1].elev-pvi.elev)/(pv[i+1].sta-pv[i].sta);
    var A=Math.abs(g2-g1)*100;
    out.push({pvi:pvi,sta:pvi.sta,L:L,g1:g1,g2:g2,A:A,K:L/Math.max(1e-9,A),
      type:(g2-g1)>0?'sag':'crest'});}
  return out;
};

/* ============ TIN surface (Bowyer-Watson Delaunay) ============ */
G.buildTIN=function(surf){
  var pts=surf.points;if(pts.length<3){surf.tris=[];return surf;}
  var minx=1e18,miny=1e18,maxx=-1e18,maxy=-1e18;
  pts.forEach(function(p){minx=Math.min(minx,p.x);miny=Math.min(miny,p.y);maxx=Math.max(maxx,p.x);maxy=Math.max(maxy,p.y);});
  var dmax=Math.max(maxx-minx,maxy-miny)*10+1,midx=(minx+maxx)/2,midy=(miny+maxy)/2;
  var all=pts.concat([{x:midx-2*dmax,y:midy-dmax},{x:midx,y:midy+2*dmax},{x:midx+2*dmax,y:midy-dmax}]);
  var n=pts.length;
  var tris=[[n,n+1,n+2]];
  function circum(t){
    var ax=all[t[0]].x,ay=all[t[0]].y,bx=all[t[1]].x,by=all[t[1]].y,cx=all[t[2]].x,cy=all[t[2]].y;
    var d=2*(ax*(by-cy)+bx*(cy-ay)+cx*(ay-by));if(Math.abs(d)<1e-12)return null;
    var ux=((ax*ax+ay*ay)*(by-cy)+(bx*bx+by*by)*(cy-ay)+(cx*cx+cy*cy)*(ay-by))/d;
    var uy=((ax*ax+ay*ay)*(cx-bx)+(bx*bx+by*by)*(ax-cx)+(cx*cx+cy*cy)*(bx-ax))/d;
    return {x:ux,y:uy,r:Math.hypot(ux-ax,uy-ay)};
  }
  for(var i=0;i<n;i++){
    var p=all[i],bad=[];
    tris.forEach(function(t,ti){var c=t._c||(t._c=circum(t));if(c&&Math.hypot(p.x-c.x,p.y-c.y)<c.r)bad.push(ti);});
    var edges={};
    bad.forEach(function(ti){var t=tris[ti];
      [[t[0],t[1]],[t[1],t[2]],[t[2],t[0]]].forEach(function(e){
        var k=Math.min(e[0],e[1])+'_'+Math.max(e[0],e[1]);
        if(edges[k])delete edges[k];else edges[k]=e;});
      tris[ti]=null;});
    tris=tris.filter(function(t){return t;});
    for(var k in edges){tris.push([edges[k][0],edges[k][1],i]);}
  }
  tris=tris.filter(function(t){return t[0]<n&&t[1]<n&&t[2]<n;});
  tris.forEach(function(t){delete t._c;});
  surf.tris=tris;return surf;
};
G.elevOnSurface=function(surf,x,y){
  var pts=surf.points,tris=surf.tris||[];
  for(var i=0;i<tris.length;i++){
    var a=pts[tris[i][0]],b=pts[tris[i][1]],c=pts[tris[i][2]];
    var d=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(Math.abs(d)<1e-12)continue;
    var w1=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/d;
    var w2=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/d;
    var w3=1-w1-w2;
    if(w1>=-1e-9&&w2>=-1e-9&&w3>=-1e-9)return w1*a.z+w2*b.z+w3*c.z;
  }
  return null;
};

/* ============ Corridor sections & volumes ============ */
G.sectionAt=function(cor,alGeo,pfGeom,asm,sta,supAt){
  var p=G.pointAt(alGeo,sta);if(!p)return null;
  var zc=pfGeom?G.elevAt(pfGeom,sta):0;if(zc==null)zc=0;
  var sup=(supAt?supAt(sta):0)||0;
  var out=[{off:0,z:zc,code:'CL'}];
  var lanes=(asm&&asm.lanes)||{left:[{w:3.65,slope:-0.02}],right:[{w:3.65,slope:-0.02}]};
  var acc=0,zl=zc;
  (lanes.left||[]).forEach(function(l){
    var s=(l.slope!=null?l.slope:-0.02)+sup;
    acc+=l.w; zl=zc+s*acc;
    out.push({off:-acc,z:zl,code:l.code||'Lane_L'});
  });
  acc=0;var zr=zc;
  (lanes.right||[]).forEach(function(l){
    var s=(l.slope!=null?l.slope:-0.02)-sup;
    acc+=l.w; zr=zc-s*acc;
    out.push({off:acc,z:zr,code:l.code||'Lane_R'});
  });
  return out;
};
G.sectionAreas=function(sec,surf,p,dir){
  var pts=sec.map(function(s){
    var gx=p.x-Math.sin(dir)*s.off, gy=p.y+Math.cos(dir)*s.off;
    var gz=surf?G.elevOnSurface(surf,gx,gy):null;
    return {off:s.off,dz:s.z, gz:(gz==null?s.z:gz)};
  });
  var cut=0,fill=0;
  for(var i=0;i<pts.length-1;i++){
    var a=pts[i],b=pts[i+1];
    var da=a.dz-a.gz, db=b.dz-b.gz, w=b.off-a.off;
    if(da*db>=0){var avg=(da+db)/2;if(avg>0)fill+=avg*w;else cut+=-avg*w;}
    else{var zc=a.off+(0-da)*(b.off-a.off)/(db-da);
      var w1=zc-a.off,w2=b.off-zc;
      if(da>0){fill+=da/2*w1;cut+=-db/2*w2;}else{cut+=-da/2*w1;fill+=db/2*w2;}}
  }
  return {cut:Math.abs(cut),fill:Math.abs(fill)};
};
G.corridorVolumes=function(cor,alGeo,pfGeom,asm,surf,supAt){
  var st=cor.startSta!=null?cor.startSta:0;
  var en=cor.endSta!=null?cor.endSta:alGeo.length;
  var f=cor.freq||25, rows=[], sta=st, prev=null;
  while(sta<=en+1e-6){
    var p=G.pointAt(alGeo,sta);
    var sec=G.sectionAt(cor,alGeo,pfGeom,asm,sta,supAt);
    var ar=sec?G.sectionAreas(sec,surf,p,p.dir):{cut:0,fill:0};
    var row={sta:sta,cutArea:ar.cut,fillArea:ar.fill,cutVol:0,fillVol:0};
    if(prev){var L=sta-prev.sta;
      row.cutVol=(ar.cut+prev.cutArea)/2*L;row.fillVol=(ar.fill+prev.fillArea)/2*L;}
    rows.push(row);prev={sta:sta,cutArea:ar.cut,fillArea:ar.fill};
    sta+=f;
  }
  var tc=rows.reduce(function(s,r){return s+r.cutVol;},0), tf=rows.reduce(function(s,r){return s+r.fillVol;},0);
  return {rows:rows,totalCut:tc,totalFill:tf};
};
G.massHaul=function(vol){var cum=0;return vol.rows.map(function(r){cum+=r.cutVol-r.fillVol;return {sta:r.sta,haul:cum};});};

/* ============ best-fit helpers ============ */
G.bestFitLine=function(pts){
  var n=pts.length,mx=0,my=0;pts.forEach(function(p){mx+=p.x;my+=p.y;});mx/=n;my/=n;
  var sxx=0,sxy=0,syy=0;pts.forEach(function(p){var dx=p.x-mx,dy=p.y-my;sxx+=dx*dx;sxy+=dx*dy;syy+=dy*dy;});
  return {cx:mx,cy:my,dir:0.5*Math.atan2(2*sxy,sxx-syy)};
};
G.bestFitCircle=function(pts){
  var n=pts.length,sx=0,sy=0,sxx=0,syy=0,sxy=0,sxz=0,syz=0,sz=0;
  pts.forEach(function(p){var z=p.x*p.x+p.y*p.y;sx+=p.x;sy+=p.y;sxx+=p.x*p.x;syy+=p.y*p.y;sxy+=p.x*p.y;sxz+=p.x*z;syz+=p.y*z;sz+=z;});
  var A=[[sxx,sxy,sx],[sxy,syy,sy],[sx,sy,n]],B=[sxz,syz,sz];
  function solve(A,B){var M=A.map(function(r,i){return r.concat(B[i]);});
    for(var c=0;c<3;c++){var piv=c;for(var r=c+1;r<3;r++)if(Math.abs(M[r][c])>Math.abs(M[piv][c]))piv=r;
      var t=M[c];M[c]=M[piv];M[piv]=t;
      for(var r2=0;r2<3;r2++){if(r2===c)continue;var f=M[r2][c]/M[c][c];for(var k=c;k<4;k++)M[r2][k]-=f*M[c][k];}}
    return [M[0][3]/M[0][0],M[1][3]/M[1][1],M[2][3]/M[2][2]];}
  try{var sol=solve(A,B);var cx=sol[0]/2,cy=sol[1]/2,r=Math.sqrt(Math.max(0,sol[2]+cx*cx+cy*cy));return {cx:cx,cy:cy,r:r};}catch(e){return null;}
};
G.bestFitProfile=function(samples){
  function perp(p,a,b){
    var dx=b.sta-a.sta,dy=b.elev-a.elev,len=Math.hypot(dx,dy);if(len<1e-9)return 0;
    return Math.abs(dy*(p.sta-a.sta)-dx*(p.elev-a.elev))/len;
  }
  function dp(pts,eps){
    if(pts.length<3)return pts;
    var a=pts[0],b=pts[pts.length-1],maxD=-1,idx=0;
    for(var i=1;i<pts.length-1;i++){var d=perp(pts[i],a,b);if(d>maxD){maxD=d;idx=i;}}
    if(maxD>eps){var l=dp(pts.slice(0,idx+1),eps),r=dp(pts.slice(idx),eps);return l.slice(0,-1).concat(r);}
    return [a,b];
  }
  var sc=samples.map(function(s){return {sta:s.sta,elev:s.elev*10};});
  return dp(sc,1.0).map(function(s){return {sta:s.sta,elev:s.elev/10,l:0};});
};
})(IPR);
