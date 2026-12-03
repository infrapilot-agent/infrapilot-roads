/* InfraPilot Roads - direct-edit and drafting-office tools: R50-R56
   R50 set grade between stations, R51 intersection to roundabout, R52 CAD polyline to road,
   R53 pavement area audit and quantities, R54 road length summary, R55 setting-out table, R56 renumber points.
   Our own implementation. Preliminary screening calculators; check against the governing code. */
"use strict";
(function(IPR){
var T=IPR.ui.register,G=IPR.geom,IO=IPR.io,S=IPR.standards,F=IPR.fmt;
var OPS=IPR.ops={};

function commit(fn){if(IPR.draw&&IPR.draw.commit)IPR.draw.commit(fn);else fn();}
function csvq(s){s=String(s==null?'':s);return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
function profileOf(p,al){return p.profiles.find(function(x){return x.alignmentId===al.id;});}
function az(dir){var a=90-IPR.deg(dir);a=((a%360)+360)%360;return a;}
function dms(a){var d=Math.floor(a),m=Math.floor((a-d)*60),s=((a-d)*60-m)*60;if(s>=59.995){s=0;m++;}if(m>=60){m=0;d++;}return d+'\u00b0'+('0'+m).slice(-2)+"'"+(s<9.995?'0':'')+s.toFixed(2)+'"';}

/* caveats: shown on every result and stamped on exports (see ui.js) */
IPR.ui.CAVEATS.R50='Straight-line grade between the two stations. Vertical curve lengths at the new points use the K rule of the selected standard only if you ask for it; neighbouring curves are not redesigned. Check clearances, drainage, sight distance and tie-ins before use.';
IPR.ui.CAVEATS.R51='Concept geometry: ring and island from the diameters you give, legs are not trimmed or redesigned. Entry speed uses a simple radius-speed relation. Capacity, fastest path, deflection, sight distance and swept paths need a proper roundabout design check.';
IPR.ui.CAVEATS.R52='Straight segments are taken from the CAD vertices, curves are simple circular fillets. Bulges, splines and arcs in the CAD polyline are ignored. Coordinates are assumed to be in metres. Levels from CAD vertices are not checked against a surface.';
IPR.ui.CAVEATS.R53='Areas come from the closed polylines as drawn. Overlap and gap areas are estimated by grid sampling and are accurate to about the cell size along each edge. Thickness and density are your inputs. Not a quantity take-off that replaces the contract measurement rules.';

/* ============================================================ R50 */
function gradeCheckRows(p,al,pg,s1,s2){
  var rows=[],V=al.designSpeed||80,std=S.get(p.standard);
  var mg=S.maxGrade(p.standard,V,'rural');
  var pv=pg.pvis;
  for(var i=0;i<pv.length-1;i++){
    var a=pv[i],b=pv[i+1];if(b.sta<s1-0.01||a.sta>s2+0.01)continue;
    var g=(b.elev-a.elev)/(b.sta-a.sta)*100;
    var label='Grade '+IPR.fmtSta(a.sta)+' to '+IPR.fmtSta(b.sta);
    if(Math.abs(g)>mg.max)rows.push(IPR.finding('FAIL',label,F(g,2)+'% is steeper than the maximum '+mg.max+'% for '+V+' km/h','Design standard maximum grade'));
    else if(Math.abs(g)<std.minGrade&&Math.abs(g)>0)rows.push(IPR.finding('WARN',label,F(g,2)+'% is flatter than the minimum '+std.minGrade+'% for drainage',''));
    else if(g===0)rows.push(IPR.finding('WARN',label,'Dead flat. Surface water will not drain along the road without cross-fall or ditches.',''));
    else rows.push(IPR.finding('PASS',label,F(g,2)+'% within '+std.minGrade+'% to '+mg.max+'%',''));
  }
  return rows;
}
function vcRows(p,al,pg){
  var rows=[],V=al.designSpeed||80,pv=pg.pvis;
  G.vCurvesOf(pg).forEach(function(c){
    var chk=S.minK(p.standard,V,c.type);
    if(c.K<chk.K)rows.push(IPR.finding('WARN','Vertical curve '+IPR.fmtSta(c.sta),c.type+' curve K='+F(c.K,1)+' is below K='+F(chk.K,1)+' for '+V+' km/h (needs L about '+F(Math.ceil(chk.K*c.A),0)+' m)',chk.clause));
  });
  for(var i=1;i<pv.length-1;i++){
    var d1=pv[i].sta-pv[i-1].sta,d2=pv[i+1].sta-pv[i].sta;
    if((pv[i].l||0)/2>d1*0.999||(pv[i].l||0)/2>d2*0.999)rows.push(IPR.finding('WARN','Vertical curve '+IPR.fmtSta(pv[i].sta),'Curve length '+F(pv[i].l,0)+' m does not fit between its neighbours','' ));
  }
  return rows;
}
OPS.setGrade=function(p,al,s1,s2,gradePct,hold,autoK){
  var pf=profileOf(p,al);
  if(!pf)throw new Error('This road has no profile yet. Draw one in Edit profile first.');
  var geo=IPR.app.geoCache(al);
  s1=+s1;s2=+s2;var g=+gradePct/100;
  if(isNaN(s1)||isNaN(s2)||isNaN(g))throw new Error('Enter both stations and the grade');
  if(s2<s1){var t=s1;s1=s2;s2=t;}
  if(s2-s1<1)throw new Error('The two stations must be at least 1 m apart');
  if(s1<0||s2>geo.length+0.001)throw new Error('Stations must lie on the road (0 to '+F(geo.length,1)+' m)');
  var oldPv=JSON.parse(JSON.stringify(pf.pvis.slice().sort(function(a,b){return a.sta-b.sta;})));
  var oldPg=G.buildProfile({pvis:oldPv});
  var e1o=G.elevAt(oldPg,s1),e2o=G.elevAt(oldPg,s2),E1,E2;
  if(e1o==null)throw new Error('The profile has no levels yet');
  if(hold==='end'){E2=e2o;E1=E2-g*(s2-s1);}else{E1=e1o;E2=E1+g*(s2-s1);}
  var V=al.designSpeed||80;
  commit(function(){
    var keep=pf.pvis.filter(function(q){return q.sta<s1-0.01||q.sta>s2+0.01;});
    var n1={sta:s1,elev:E1,l:0},n2={sta:s2,elev:E2,l:0};
    keep.push(n1);keep.push(n2);keep.sort(function(a,b){return a.sta-b.sta;});
    if(autoK){
      keep.forEach(function(q,i){
        if(q!==n1&&q!==n2)return;
        if(i===0||i===keep.length-1){q.l=0;return;}
        var a=keep[i-1],b=keep[i+1];
        var g1=(q.elev-a.elev)/(q.sta-a.sta),g2=(b.elev-q.elev)/(b.sta-q.sta);
        var A=Math.abs(g2-g1)*100;if(A<0.05){q.l=0;return;}
        var chk=S.minK(p.standard,V,g2>g1?'sag':'crest');
        var L=Math.ceil(chk.K*A/10)*10;
        var maxL=2*Math.min(q.sta-a.sta,b.sta-q.sta)*0.45;
        q.l=Math.max(0,Math.min(L,Math.floor(maxL)));
      });
    }
    pf.pvis=keep;IPR.app.bumpCache(pf);
  });
  var newPg=IPR.app.pfCache(pf);
  var rows=[IPR.finding('PASS','Set grade','Stations '+IPR.fmtSta(s1)+' to '+IPR.fmtSta(s2)+' now at a uniform '+F(g*100,2)+'% ('+F(s2-s1,1)+' m), level '+F(E1,3)+' to '+F(E2,3)+' m. Held the level at the '+(hold==='end'?'end':'start')+'.','')];
  // tie-in grades
  var pv=newPg.pvis;
  pv.forEach(function(q,i){
    if(Math.abs(q.sta-s1)<0.02&&i>0){var gg=(q.elev-pv[i-1].elev)/(q.sta-pv[i-1].sta)*100;rows.push(IPR.finding('INFO','Tie-in at start','The grade arriving at '+IPR.fmtSta(s1)+' is '+F(gg,2)+'% (a change of '+F(Math.abs(g*100-gg),2)+'% at the break point)',''));}
    if(Math.abs(q.sta-s2)<0.02&&i<pv.length-1){var g2=(pv[i+1].elev-q.elev)/(pv[i+1].sta-q.sta)*100;rows.push(IPR.finding('INFO','Tie-in at end','The grade leaving '+IPR.fmtSta(s2)+' is '+F(g2,2)+'% (a change of '+F(Math.abs(g*100-g2),2)+'% at the break point)',''));}
  });
  rows=rows.concat(gradeCheckRows(p,al,newPg,s1-1e-3,s2+1e-3)).concat(vcRows(p,al,newPg));
  var pts=function(pgx){var a=[],step=Math.max(2,geo.length/220);for(var st=0;st<=geo.length;st+=step)a.push([st,G.elevAt(pgx,st)]);a.push([geo.length,G.elevAt(pgx,geo.length)]);return a;};
  var maxMove=0,st2;for(st2=s1;st2<=s2;st2+=Math.max(1,(s2-s1)/50))maxMove=Math.max(maxMove,Math.abs(G.elevAt(newPg,st2)-G.elevAt(oldPg,st2)));
  return {rows:rows,summary:{Road:al.name,'Set grade':F(g*100,2)+'%',Length:F(s2-s1,1)+' m','Largest level change':F(maxMove,2)+' m','Profile points':pv.length},
    charts:[{kind:'line',title:'Profile before and after',series:[{name:'Before',pts:pts(oldPg),color:'#8da2c0'},{name:'After',pts:pts(newPg),color:'#FFB703'}]}],
    note:'Applied to the profile. Use Undo to go back.'};
};
T({id:'R50',tab:'profile',name:'Set grade between stations',
desc:'Pick a start and end station and type the grade. The profile between them is rebuilt to one straight grade, then checked against the standard.',
inputs:[
  {key:'al',label:'Road',type:'alignments'},
  {key:'s1',label:'From station (m)',type:'number',value:0,step:10},
  {key:'s2',label:'To station (m)',type:'number',value:200,step:10},
  {key:'g',label:'Grade (%, + uphill)',type:'number',value:2,step:0.1},
  {key:'hold',label:'Keep the level fixed at',type:'select',options:[{value:'start',label:'Start station'},{value:'end',label:'End station'}]},
  {key:'autoK',label:'Size the vertical curves at the two end points (K rule)',type:'checkbox',value:true}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  return OPS.setGrade(p,al,v.s1,v.s2,v.g,v.hold,v.autoK);
}});

/* ============================================================ R51 */
function legInfo(p,cx,cy,R){
  var legs=[];
  p.alignments.forEach(function(al){
    var geo=IPR.app.geoCache(al);if(!geo.length)return;
    var n=G.nearestSta(geo,cx,cy,5);
    if(n.dist>Math.max(60,R*1.5))return;
    var pa=G.pointAt(geo,Math.max(0,n.sta-R*2)),pb=G.pointAt(geo,Math.min(geo.length,n.sta+R*2));
    if(n.sta-R>1)legs.push({al:al,ang:Math.atan2(pa.y-cy,pa.x-cx)});
    if(geo.length-n.sta-R>1)legs.push({al:al,ang:Math.atan2(pb.y-cy,pb.x-cx)});
  });
  return legs;
}
OPS.convertToRoundabout=function(objId,opt){
  var p=IPR.app.project;opt=opt||{};
  var icd=+opt.icd||40,circW=+opt.circW||8,entryR=+opt.entryR||25;
  var cx,cy,old=null;
  if(objId)old=(p.objects||[]).find(function(o){return o.id===objId;});
  if(old){cx=old.x;cy=old.y;}
  else{
    var ints=[];
    for(var i=0;i<p.alignments.length;i++)for(var j=i+1;j<p.alignments.length;j++)
      ints=ints.concat(IPR._findIntersections(IPR.app.geoCache(p.alignments[i]),IPR.app.geoCache(p.alignments[j])));
    if(!ints.length)throw new Error('No intersection found. Place an Intersection first, or draw two roads that cross.');
    cx=ints[0].x;cy=ints[0].y;
  }
  if(icd<circW*2+4)throw new Error('The inscribed circle must be larger than twice the circulatory width plus 4 m');
  var R=icd/2,Ri=R-circW,rows=[],legs=legInfo(p,cx,cy,R);
  var name=old?old.name.replace(/^Intersection/,'Roundabout'):'Roundabout '+(((p.objects||[]).filter(function(o){return o.type==='roundabout';}).length)+1);
  var ro={id:IPR.uid('ob'),type:'roundabout',x:cx,y:cy,name:name,icd:icd,circW:circW,convertedFrom:old?old.id:null};
  commit(function(){
    p.objects=p.objects||[];
    if(old){
      p.featureLines=p.featureLines.filter(function(fl){return fl.ownerId!==old.id;});
      p.objects=p.objects.filter(function(o){return o.id!==old.id;});
    }
    p.objects.push(ro);
    IPR.draw.regenObjGeometry(ro);
    IPR.draw.selObj=ro.id;
  });
  rows.push(IPR.finding('PASS','Converted',(old?'Intersection "'+old.name+'" replaced by ':'Roundabout "'+ro.name+'" built at the crossing: ')+'ICD '+icd+' m, island \u00d8 '+F(Ri*2,1)+' m, circulatory width '+circW+' m.',''));
  rows.push(IPR.finding(icd>=28&&icd<=60?'PASS':'WARN','ICD','Inscribed circle \u00d8 '+icd+' m (typical single-lane 28-55 m)','NCHRP 672 \u00a76.4'));
  rows.push(IPR.finding(circW>=8?'PASS':'WARN','Circulatory width',circW+' m (at least 8 m for one lane with trucks)','NCHRP 672 \u00a76.4'));
  var vE=S.v85curve(entryR);
  rows.push(IPR.finding(vE<=40?'PASS':'WARN','Fastest path','Estimated entry speed '+F(vE,0)+' km/h through R1='+entryR+' m (target 40 km/h or less)','NCHRP 672 \u00a76.7'));
  rows.push(IPR.finding(legs.length>=3?'PASS':'WARN','Legs',legs.length+' leg(s) found within '+F(Math.max(60,R*1.5),0)+' m of the centre'+(legs.length<3?'. A roundabout needs 3 or more.':'.'),''));
  if(legs.length>=2){
    var angs=legs.map(function(l){return l.ang;}).sort(function(a,b){return a-b;});
    var minSep=1e9;for(var k=0;k<angs.length;k++){var d=(angs[(k+1)%angs.length]-angs[k]);if(k===angs.length-1)d+=2*Math.PI;minSep=Math.min(minSep,d);}
    var ms=IPR.deg(minSep);
    rows.push(IPR.finding(ms>=30?'PASS':'WARN','Leg spacing','Closest two legs are '+F(ms,0)+'\u00b0 apart'+(ms<30?'. Under 30\u00b0 the entries are hard to fit.':'.'),'NCHRP 672 \u00a76.5'));
  }
  rows.push(IPR.finding('INFO','Roads','The roads are not trimmed at the ring. Edit each road end so it meets the circle.',''));
  return {toolId:'R51',title:'R51 \u00b7 Convert intersection to roundabout',rows:rows,
    summary:{Name:ro.name,ICD:icd+' m','Central island':F(Ri*2,1)+' m',Legs:legs.length},
    note:'Applied. Use Undo to go back to the intersection.'};
};
T({id:'R51',tab:'planning',name:'Convert intersection to roundabout',
desc:'Pick a placed intersection (or leave empty to use the first crossing of two roads) and turn it into a roundabout with real geometry and the safety checks. You can also click an intersection on the plan and press Convert.',
inputs:[
  {key:'obj',label:'Intersection',type:'objects',objFilter:'intersection',allowEmpty:true},
  {key:'icd',label:'Inscribed circle \u00d8 (m)',type:'number',value:40},
  {key:'circW',label:'Circulatory width (m)',type:'number',value:8,step:0.5},
  {key:'entryR',label:'Entry radius (m)',type:'number',value:25}],
run:function(v,p){return OPS.convertToRoundabout(v.obj||null,{icd:v.icd,circW:v.circW,entryR:v.entryR});}});

/* ============================================================ R52 */
function fitRadius(pts,i,wanted){
  var a=pts[i-1],b=pts[i],c=pts[i+1];
  var u1={x:a.x-b.x,y:a.y-b.y},u2={x:c.x-b.x,y:c.y-b.y};
  var l1=Math.hypot(u1.x,u1.y),l2=Math.hypot(u2.x,u2.y);if(l1<1e-6||l2<1e-6)return 0;
  var cosA=IPR.clamp((u1.x*u2.x+u1.y*u2.y)/(l1*l2),-1,1);
  var inner=Math.acos(cosA);               // interior angle at the vertex
  var defl=Math.PI-inner;                  // deflection
  if(defl<IPR.rad(0.5))return 0;
  var maxT=Math.min(l1,l2)/2*(i===1||i===pts.length-2?1.8:1);
  var T=wanted*Math.tan(defl/2);
  return T<=maxT?wanted:Math.max(0,maxT/Math.tan(defl/2));
}
OPS.polylinesToRoads=function(p,parsed,layer,radius,speed,useZ){
  var ents=parsed.entities.filter(function(e){return (e.type==='LWPOLYLINE'||e.type==='POLYLINE')&&e.pts.length>=2&&(!layer||e.layer===layer);});
  if(!ents.length)throw new Error('No polylines found'+(layer?' on layer "'+layer+'"':'')+'. Layers in the file: '+IO.dxfLayers(parsed).join(', '));
  ents=ents.slice(0,50);
  var rows=[],made=[],minR=0;
  try{var mr=S.minRadius(p.standard,+speed);minR=mr&&mr.R?mr.R:(typeof mr==='number'?mr:0);}catch(e){}
  commit(function(){
    ents.forEach(function(e,k){
      var pts=e.pts.filter(function(q,i,a){return i===0||Math.hypot(q.x-a[i-1].x,q.y-a[i-1].y)>0.01;});
      if(pts.length<2)return;
      var al={id:IPR.uid('al'),name:(layer||e.layer||'CAD')+' road '+(p.alignments.length+1),designSpeed:+speed||60,pis:[]};
      var shrunk=0;
      pts.forEach(function(q,i){
        var r=0;
        if(i>0&&i<pts.length-1&&radius>0){r=fitRadius(pts,i,radius);if(r<radius-0.01)shrunk++;}
        al.pis.push({x:q.x,y:q.y,r:Math.round(r*100)/100,ls1:0,ls2:0});
      });
      p.alignments.push(al);
      var geo=IPR.app.geoCache(al);
      var note=al.pis.length+' points, '+F(geo.length,1)+' m';
      var sev='PASS';
      if(shrunk){note+='. '+shrunk+' curve(s) smaller than '+radius+' m because the segments are short';sev='WARN';}
      var smallest=al.pis.reduce(function(m,q){return q.r>0?Math.min(m,q.r):m;},1e9);
      if(minR&&smallest<1e8&&smallest<minR){note+='. Smallest radius '+F(smallest,0)+' m is below the minimum '+F(minR,0)+' m for '+speed+' km/h';sev='WARN';}
      if(useZ){
        var zs=pts.map(function(q){return q.z;});
        if(zs.every(function(z){return z!=null&&!isNaN(z);})&&Math.max.apply(0,zs)-Math.min.apply(0,zs)>0.001){
          var pf={id:IPR.uid('pf'),name:al.name+' (from CAD levels)',alignmentId:al.id,pvis:[]};
          pts.forEach(function(q,i){var n=G.nearestSta(geo,q.x,q.y,5);pf.pvis.push({sta:i===0?0:(i===pts.length-1?geo.length:n.sta),elev:q.z,l:0});});
          pf.pvis.sort(function(a,b){return a.sta-b.sta;});
          p.profiles.push(pf);note+=', profile built from vertex levels ('+pf.pvis.length+' points)';
        }else note+=', no usable vertex levels, no profile made';
      }
      rows.push(IPR.finding(sev,al.name,note,''));made.push(al);
    });
  });
  IPR.app.project.alignments.forEach(function(a){IPR.app.bumpCache(a);});
  return {rows:rows,summary:{'Roads created':made.length,Layer:layer||'(all)','Fillet radius':radius>0?radius+' m':'none'},
    note:'Roads added. Use Undo to remove them.'};
};
T({id:'R52',tab:'alignment',name:'CAD polyline to road',
desc:'Turn polylines from a DXF drawing into roads (alignments) with curve fillets, and optionally a profile from the vertex levels.',
inputs:[
  {key:'file',label:'DXF file',type:'file',accept:'.dxf'},
  {key:'layer',label:'Layer name (empty = every polyline)',type:'text',value:''},
  {key:'r',label:'Fillet radius at bends (m, 0 = none)',type:'number',value:200},
  {key:'v',label:'Design speed (km/h)',type:'number',value:60,step:5},
  {key:'z',label:'Build a profile from vertex levels (3D polylines)',type:'checkbox',value:false}],
run:function(v,p){
  if(!v.file)throw new Error('Choose a DXF file');
  return IPR.readText(v.file).then(function(txt){
    return OPS.polylinesToRoads(p,IO.parseDXF(txt),(v.layer||'').trim(),+v.r,+v.v,v.z);
  });
}});

/* ============================================================ R53 */
function ring(pts){return pts.map(function(q){return {x:q.x,y:q.y};});}
function area(pts){var a=0;for(var i=0;i<pts.length;i++){var q=pts[i],n=pts[(i+1)%pts.length];a+=q.x*n.y-n.x*q.y;}return Math.abs(a)/2;}
function closedPolys(parsed,layers){
  var out=[];
  parsed.entities.forEach(function(e){
    if(e.type!=='LWPOLYLINE'&&e.type!=='POLYLINE')return;
    if(layers&&layers.length&&layers.indexOf(e.layer)<0)return;
    var pts=ring(e.pts);if(pts.length<3)return;
    var f=e.extra&&e.extra.flags;var first=pts[0],last=pts[pts.length-1];
    var closed=(f&1)||Math.hypot(first.x-last.x,first.y-last.y)<0.001;
    if(!closed)return;
    if(Math.hypot(first.x-last.x,first.y-last.y)<0.001)pts.pop();
    if(pts.length<3)return;
    out.push({layer:e.layer,pts:pts,area:area(pts)});
  });
  return out;
}
function rasterize(polys,x0,y0,c,nx,ny){
  var g=new Uint16Array(nx*ny);
  polys.forEach(function(pl){
    var minY=1e18,maxY=-1e18;pl.pts.forEach(function(q){minY=Math.min(minY,q.y);maxY=Math.max(maxY,q.y);});
    var r0=Math.max(0,Math.floor((minY-y0)/c)),r1=Math.min(ny-1,Math.floor((maxY-y0)/c));
    for(var r=r0;r<=r1;r++){
      var yy=y0+(r+0.5)*c,xs=[];
      for(var i=0;i<pl.pts.length;i++){
        var a=pl.pts[i],b=pl.pts[(i+1)%pl.pts.length];
        if((a.y<=yy&&b.y>yy)||(b.y<=yy&&a.y>yy))xs.push(a.x+(yy-a.y)/(b.y-a.y)*(b.x-a.x));
      }
      xs.sort(function(a,b){return a-b;});
      for(var k=0;k+1<xs.length;k+=2){
        var c0=Math.max(0,Math.ceil((xs[k]-x0)/c-0.5)),c1=Math.min(nx-1,Math.floor((xs[k+1]-x0)/c-0.5));
        for(var cc=c0;cc<=c1;cc++)g[r*nx+cc]++;
      }
    }
  });
  return g;
}
OPS.pavementAudit=function(parsed,layers,outline,cell,thick,density){
  var polys=closedPolys(parsed,layers);
  var outPolys=outline?closedPolys(parsed,[outline]):[];
  if(!polys.length)throw new Error('No closed polylines found'+(layers.length?' on '+layers.join(', '):'')+'. Layers in the file: '+IO.dxfLayers(parsed).join(', '));
  var minX=1e18,minY=1e18,maxX=-1e18,maxY=-1e18;
  polys.concat(outPolys).forEach(function(pl){pl.pts.forEach(function(q){minX=Math.min(minX,q.x);maxX=Math.max(maxX,q.x);minY=Math.min(minY,q.y);maxY=Math.max(maxY,q.y);});});
  var c=Math.max(0.01,cell),note='';
  while(((maxX-minX)/c+2)*((maxY-minY)/c+2)>3e6){c*=1.5;}
  if(c>cell+1e-9)note='Cell size raised to '+F(c,2)+' m to keep the drawing within limits. ';
  var nx=Math.ceil((maxX-minX)/c)+1,ny=Math.ceil((maxY-minY)/c)+1;
  var byLayer={};polys.forEach(function(pl){(byLayer[pl.layer]=byLayer[pl.layer]||[]).push(pl);});
  var rows=[],csv=['Layer,Polygons,Drawn area m2,Overlap area m2,Net area m2,Thickness mm,Volume m3,Mass t'],totArea=0,totVol=0,totMass=0,totOv=0;
  var unionAll=new Uint8Array(nx*ny);
  Object.keys(byLayer).sort().forEach(function(L){
    var arr=byLayer[L],g=rasterize(arr,minX,minY,c,nx,ny),cnt1=0,cnt2=0;
    for(var i=0;i<g.length;i++){if(g[i]>=1){cnt1++;unionAll[i]=1;}if(g[i]>=2)cnt2++;}
    var drawn=arr.reduce(function(s,q){return s+q.area;},0);
    var ov=cnt2*c*c;
    var net=Math.max(0,drawn-ov);
    var t=thick[L]!=null?thick[L]:null;
    var vol=t!=null?net*t/1000:null,mass=vol!=null?vol*density:null;
    totArea+=net;totOv+=ov;if(vol!=null){totVol+=vol;totMass+=mass;}
    var tol=arr.reduce(function(s,q){return s+perim(q.pts);},0)*c/2;
    var sev=ov>Math.max(1,drawn*0.002)?'WARN':'PASS';
    rows.push(IPR.finding(sev,L,arr.length+' polygon(s), drawn '+F(drawn,1)+' m\u00b2, overlap about '+F(ov,1)+' m\u00b2 (net '+F(net,1)+' m\u00b2)'+(t!=null?', '+t+' mm = '+F(vol,1)+' m\u00b3 = '+F(mass,1)+' t':', no thickness given')+'. Estimate accuracy about \u00b1'+F(tol,1)+' m\u00b2.',''));
    csv.push([csvq(L),arr.length,drawn.toFixed(2),ov.toFixed(2),net.toFixed(2),t!=null?t:'',vol!=null?vol.toFixed(2):'',mass!=null?mass.toFixed(2):''].join(','));
  });
  var gapArea=null;
  if(outPolys.length){
    var go=rasterize(outPolys,minX,minY,c,nx,ny),gap=0,out=0,outside=0;
    for(var j=0;j<go.length;j++){if(go[j]>=1){out++;if(!unionAll[j])gap++;}else if(unionAll[j])outside++;}
    gapArea=gap*c*c;
    rows.push(IPR.finding(gapArea>Math.max(1,out*c*c*0.002)?'WARN':'PASS','Gaps','Outline layer "'+outline+'" ('+F(out*c*c,1)+' m\u00b2): about '+F(gapArea,1)+' m\u00b2 is not covered by any pavement polygon','' ));
    if(outside>0)rows.push(IPR.finding('INFO','Outside outline','About '+F(outside*c*c,1)+' m\u00b2 of pavement polygons lie outside the outline',''));
    csv.push('"Gap inside outline m2",,'+gapArea.toFixed(2));
  }
  csv.push('Total,,,'+totOv.toFixed(2)+','+totArea.toFixed(2)+',,'+totVol.toFixed(2)+','+totMass.toFixed(2));
  return {rows:rows,summary:{Layers:Object.keys(byLayer).length,'Net area':F(totArea,1)+' m\u00b2','Overlap':F(totOv,1)+' m\u00b2','Volume':F(totVol,1)+' m\u00b3','Mass':F(totMass,1)+' t','Cell':F(c,2)+' m'},
    exports:[{name:'R53-pavement-quantities.csv',data:csv.join('\n'),mime:'text/csv'}],
    note:note+'Audit only: your drawing is not changed.'};
};
function perim(pts){var s=0;for(var i=0;i<pts.length;i++){var a=pts[i],b=pts[(i+1)%pts.length];s+=Math.hypot(a.x-b.x,a.y-b.y);}return s;}
T({id:'R53',tab:'quant',name:'Pavement area audit and quantities',
desc:'Read closed polylines (pavement hatches drawn as outlines) from a DXF. Finds overlaps and gaps, then gives area, volume and mass per layer for the bill of quantities.',
inputs:[
  {key:'file',label:'DXF file',type:'file',accept:'.dxf'},
  {key:'layers',label:'Pavement layers (comma separated, empty = all)',type:'text',value:''},
  {key:'outline',label:'Outline layer for gap check (optional)',type:'text',value:''},
  {key:'cell',label:'Sampling cell (m, smaller = more exact)',type:'number',value:0.25,step:0.05},
  {key:'thick',label:'Thickness per layer, one per line: LAYER=mm',type:'textarea',value:'',ph:'ASPHALT=70\nBASE=200'},
  {key:'dens',label:'Density (t/m\u00b3)',type:'number',value:2.35,step:0.05}],
run:function(v,p){
  if(!v.file)throw new Error('Choose a DXF file');
  var layers=(v.layers||'').split(',').map(function(s){return s.trim();}).filter(Boolean);
  var thick={};(v.thick||'').split(/\r?\n/).forEach(function(l){var m=l.match(/^\s*(.+?)\s*=\s*([\d.]+)/);if(m)thick[m[1]]=+m[2];});
  return IPR.readText(v.file).then(function(txt){return OPS.pavementAudit(IO.parseDXF(txt),layers,(v.outline||'').trim(),+v.cell||0.25,thick,+v.dens||2.35);});
}});

/* ============================================================ R54 */
T({id:'R54',tab:'quant',name:'Road length summary',
desc:'Length of every road, number of curves, smallest radius, and a total in metres and kilometres. Also lists placed structures with their stations.',
inputs:[{key:'dummy',label:'All roads in the project are listed',type:'checkbox',value:true}],
run:function(v,p){
  if(!p.alignments.length)throw new Error('The project has no roads yet');
  var rows=[],csv=['Road,Length m,Length km,Points,Curves,Smallest radius m,Design speed km/h'],tot=0;
  p.alignments.forEach(function(al){
    var geo=IPR.app.geoCache(al),arcs=geo.elements.filter(function(e){return e.type==='arc';});
    var minR=arcs.reduce(function(m,e){return Math.min(m,e.r);},1e9);
    tot+=geo.length;
    rows.push(IPR.finding('INFO',al.name,F(geo.length,1)+' m ('+F(geo.length/1000,3)+' km), '+al.pis.length+' points, '+arcs.length+' curve(s)'+(arcs.length?', smallest radius '+F(minR,0)+' m':'')+', '+(al.designSpeed||80)+' km/h',''));
    csv.push([csvq(al.name),geo.length.toFixed(2),(geo.length/1000).toFixed(3),al.pis.length,arcs.length,arcs.length?minR.toFixed(1):'',al.designSpeed||80].join(','));
  });
  csv.push('Total,'+tot.toFixed(2)+','+(tot/1000).toFixed(3));
  (p.objects||[]).forEach(function(o){
    var al=IPR.byId(p.alignments,o.alignmentId);
    var where=o.sta!=null?(al?al.name+' at '+IPR.fmtSta(o.sta):'station '+IPR.fmtSta(o.sta)):'E '+F(o.x,1)+' N '+F(o.y,1);
    rows.push(IPR.finding('INFO',(o.name||o.type),o.type+' at '+where,''));
    csv.push('"'+(o.name||o.type)+' ('+o.type+')",'+csvq(where));
  });
  return {rows:rows,summary:{Roads:p.alignments.length,'Total length':F(tot,1)+' m ('+F(tot/1000,3)+' km)',Structures:(p.objects||[]).length},
    exports:[{name:'R54-road-lengths.csv',data:csv.join('\n'),mime:'text/csv'}]};
}});

/* ============================================================ R55 */
T({id:'R55',tab:'cogo',name:'Setting-out table (centreline and edges)',
desc:'Stations with easting, northing, bearing and level on the centreline, plus left and right edge coordinates. Curve key points are included. Exports CSV and a DXF with station ticks.',
inputs:[
  {key:'al',label:'Road',type:'alignments'},
  {key:'int',label:'Interval (m)',type:'number',value:20,step:5},
  {key:'wl',label:'Left edge offset (m)',type:'number',value:7.3,step:0.05},
  {key:'wr',label:'Right edge offset (m)',type:'number',value:7.3,step:0.05},
  {key:'keys',label:'Add curve key points (start / end of each curve)',type:'checkbox',value:true}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var geo=IPR.app.geoCache(al);if(!geo.length)throw new Error('The road has no length');
  var pf=profileOf(p,al),pg=pf?IPR.app.pfCache(pf):null;
  var int=Math.max(1,+v.int||20),list=[];
  for(var st=0;st<geo.length;st+=int)list.push({sta:st,tag:''});
  list.push({sta:geo.length,tag:'End'});
  if(v.keys)geo.elements.forEach(function(e){
    if(e.type==='tan')return;
    list.push({sta:e.s0,tag:e.type==='arc'?'Curve start':'Spiral start'});
    list.push({sta:e.s0+e.len,tag:e.type==='arc'?'Curve end':'Spiral end'});
  });
  list.sort(function(a,b){return a.sta-b.sta||(a.tag?-1:1);});
  var seen={},rows2=[];list.forEach(function(q){var k=q.sta.toFixed(2)+q.tag;if(!seen[k]){seen[k]=1;rows2.push(q);}});
  var csv=['Station,Easting,Northing,Bearing deg,Bearing DMS,Level m,Left E,Left N,Right E,Right N,Note'],dxf=[],out=[];
  rows2.forEach(function(q){
    var c=G.pointAt(geo,q.sta),l=G.staOff(geo,q.sta,Math.abs(+v.wl)),r=G.staOff(geo,q.sta,-Math.abs(+v.wr));
    var z=pg?G.elevAt(pg,q.sta):null,a=az(c.dir);
    csv.push([IPR.fmtSta(q.sta),c.x.toFixed(3),c.y.toFixed(3),a.toFixed(4),csvq(dms(a)),z==null?'':z.toFixed(3),l.x.toFixed(3),l.y.toFixed(3),r.x.toFixed(3),r.y.toFixed(3),csvq(q.tag)].join(','));
    dxf.push(IO.dxfLine(l.x,l.y,r.x,r.y,'SETOUT-TICKS'));
    dxf.push(IO.dxfText(r.x+1,r.y+1,2,IPR.fmtSta(q.sta)+(q.tag?' '+q.tag:''),'SETOUT-TEXT'));
    out.push(IPR.finding(q.tag?'INFO':'PASS',IPR.fmtSta(q.sta)+(q.tag?' '+q.tag:''),'E '+F(c.x,3)+'  N '+F(c.y,3)+'  bearing '+dms(a)+(z==null?'':'  level '+F(z,3)),''));
  });
  var cl=[];for(var s=0;s<=geo.length;s+=Math.max(2,geo.length/300))cl.push(G.pointAt(geo,s));
  dxf.push(IO.dxfPolyline(cl,false,'SETOUT-CL'));
  return {rows:out.slice(0,300),summary:{Road:al.name,Length:F(geo.length,1)+' m',Rows:rows2.length,'Bearing':'from grid north, clockwise',Levels:pg?'from profile':'no profile, blank'},
    exports:[{name:'R55-setting-out.csv',data:csv.join('\n'),mime:'text/csv'},{name:'R55-setting-out.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'}],
    note:(out.length>300?'First 300 rows shown here, the CSV has all '+rows2.length+'. ':'')+'Edge offsets are plain widths from the centreline, not taken from the corridor section.'};
}});

/* ============================================================ R56 */
T({id:'R56',tab:'cogo',name:'Renumber points and find clutter',
desc:'Renumber COGO points in a clean order (along a road, west to east, south to north), remove exact duplicates, and report points that sit so close their labels would overlap.',
inputs:[
  {key:'start',label:'First number',type:'number',value:1},
  {key:'order',label:'Order by',type:'select',options:[{value:'road',label:'Station along a road'},{value:'we',label:'West to east'},{value:'sn',label:'South to north'},{value:'keep',label:'Keep the current order'}]},
  {key:'al',label:'Road (for station order)',type:'alignments',allowEmpty:true},
  {key:'dup',label:'Remove exact duplicates (same spot within 1 cm)',type:'checkbox',value:false},
  {key:'gap',label:'Label clutter distance (m)',type:'number',value:2,step:0.5}],
run:function(v,p){
  var pts=p.cogoPoints;if(!pts.length)throw new Error('The project has no COGO points. Make some with R27 first.');
  var al=v.al?IPR.byId(p.alignments,v.al):null;
  if(v.order==='road'&&!al)throw new Error('Pick the road to order by');
  var geo=al?IPR.app.geoCache(al):null,start=Math.round(+v.start)||1;
  var removed=0;
  commit(function(){
    var arr=p.cogoPoints.slice();
    if(v.order==='road')arr.forEach(function(q){q._k=G.nearestSta(geo,q.x,q.y,5).sta;});
    arr.sort(function(a,b){
      if(v.order==='road')return a._k-b._k;
      if(v.order==='we')return a.x-b.x||a.y-b.y;
      if(v.order==='sn')return a.y-b.y||a.x-b.x;
      return 0;
    });
    if(v.dup){var seen={},keep=[];arr.forEach(function(q){var k=Math.round(q.x*100)+'|'+Math.round(q.y*100)+'|'+Math.round((q.z||0)*100);if(seen[k]){removed++;}else{seen[k]=1;keep.push(q);}});arr=keep;}
    arr.forEach(function(q,i){q.num=start+i;delete q._k;});
    p.cogoPoints=arr;
  });
  var list=p.cogoPoints,close=[],gap=+v.gap||2;
  for(var i=0;i<list.length;i++)for(var j=i+1;j<list.length;j++){
    var d=Math.hypot(list[i].x-list[j].x,list[i].y-list[j].y);
    if(d<gap)close.push([list[i].num,list[j].num,d]);
    if(close.length>200)break;
  }
  var rows=[IPR.finding('PASS','Renumbered',list.length+' point(s) numbered '+start+' to '+(start+list.length-1)+(removed?'; '+removed+' duplicate(s) removed':''),'')];
  close.slice(0,20).forEach(function(c){rows.push(IPR.finding('WARN','Points '+c[0]+' and '+c[1],F(c[2],2)+' m apart, labels would overlap below '+gap+' m',''));});
  if(!close.length)rows.push(IPR.finding('PASS','Label clutter','No two points are closer than '+gap+' m',''));
  return {rows:rows,summary:{Points:list.length,Removed:removed,'Close pairs':close.length},
    exports:[{name:'R56-points.csv',data:IO.pointsCSV(list),mime:'text/csv'}],note:'Applied. Use Undo to go back.'};
}});

})(IPR);
