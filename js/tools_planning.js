/* InfraPilot Roads - Section 01 Planning: R01-R05 */
"use strict";
(function(IPR){
var T=IPR.ui.register, G=IPR.geom, IO=IPR.io;

/* R01 Road plan from centrelines */
T({id:'R01',tab:'planning',name:'Road plan from centrelines',
desc:'Full road-network layout from centrelines: edges, medians, sidewalks, curb returns.',
inputs:[
  {key:'als',label:'Roads (alignments)',type:'alignments',multi:true},
  {key:'laneW',label:'Lane width (m)',type:'number',value:3.65,step:0.05},
  {key:'lanes',label:'Lanes per direction',type:'number',value:1},
  {key:'median',label:'Median width (m, 0 = none)',type:'number',value:0,step:0.5},
  {key:'sidewalk',label:'Sidewalk width (m, 0 = none)',type:'number',value:0,step:0.5},
  {key:'curbR',label:'Curb return radius (m)',type:'number',value:8}],
run:function(v,p){
  var als=v.als.length?v.als.map(function(id){return IPR.byId(p.alignments,id);}):p.alignments;
  var hw=+v.laneW*+v.lanes + (+v.median)/2, sw=+v.sidewalk;
  var dxf=[],rows=[],overlays=[];
  als.forEach(function(al){
    if(!al)return;var geo=IPR.app.geoCache(al);
    var edges={l:[],r:[],swl:[],swr:[]};
    for(var st=0;st<=geo.length;st+=Math.max(2,geo.length/300)){
      var pt=G.staOff(geo,st,0);
      edges.l.push(G.staOff(geo,st,-hw));edges.r.push(G.staOff(geo,st,hw));
      if(sw>0){edges.swl.push(G.staOff(geo,st,-hw-sw));edges.swr.push(G.staOff(geo,st,hw+sw));}
    }
    function layer(name,pts){dxf.push(IO.dxfPolyline(pts,false,name));overlays.push({kind:'poly',pts:pts,color:'#4c78c9',w:1});}
    layer(al.name+'-EDGE-L',edges.l);layer(al.name+'-EDGE-R',edges.r);
    if(sw>0){layer(al.name+'-SWALK-L',edges.swl);layer(al.name+'-SWALK-R',edges.swr);}
    if(+v.median>0){
      var ml=[],mr=[];var mh=(+v.median)/2;
      for(var st2=0;st2<=geo.length;st2+=Math.max(2,geo.length/300)){ml.push(G.staOff(geo,st2,-(+v.laneW*+v.lanes)));mr.push(G.staOff(geo,st2,(+v.laneW*+v.lanes)));}
      layer(al.name+'-MEDIAN-L',ml);layer(al.name+'-MEDIAN-R',mr);
    }
    rows.push(IPR.finding('INFO',al.name,'Edges'+(sw>0?' + sidewalks':'')+(+v.median>0?' + median':'')+' generated · length '+IPR.fmt(geo.length,0)+' m',''));
  });
  // curb returns at crossings
  for(var i=0;i<als.length;i++)for(var j=i+1;j<als.length;j++){
    var g1=IPR.app.geoCache(als[i]),g2=IPR.app.geoCache(als[j]);
    var ints=findIntersections(g1,g2);
    ints.forEach(function(pt){
      overlays.push({kind:'circle',x:pt.x,y:pt.y,r:+v.curbR,color:'#FFB703'});
      dxf.push(IO.dxfCircle(pt.x,pt.y,+v.curbR,'CURB-RETURN'));
    });
    if(ints.length)rows.push(IPR.finding('INFO',als[i].name+' × '+als[j].name,ints.length+' curb return(s) R='+v.curbR+' m',''));
  }
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  return {rows:rows,summary:{Roads:als.length,'Total width (each)':IPR.fmt(hw*2+sw*2,2)+' m'},
    exports:[{name:'R01-road-plan.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'}]};
}});

function findIntersections(g1,g2){
  var out=[],step=10;
  var bb1=bbox(g1),bb2=bbox(g2);
  if(bb1[0]>bb2[2]||bb2[0]>bb1[2]||bb1[1]>bb2[3]||bb2[1]>bb1[3])return out;
  for(var s1=0;s1<=g1.length;s1+=step){
    var p1=G.pointAt(g1,s1);
    if(p1.x<bb2[0]-20||p1.x>bb2[2]+20||p1.y<bb2[1]-20||p1.y>bb2[3]+20)continue;
    var n=G.nearestSta(g2,p1.x,p1.y,step);
    if(n.dist<8)out.push(p1);
  }
  // dedupe
  var ded=[];
  out.forEach(function(p){if(!ded.some(function(q){return G.dist(p,q)<50;}))ded.push(p);});
  return ded;
}
function bbox(g){var b=[1e18,1e18,-1e18,-1e18];
  for(var s=0;s<=g.length;s+=25){var p=G.pointAt(g,s);b[0]=Math.min(b[0],p.x);b[1]=Math.min(b[1],p.y);b[2]=Math.max(b[2],p.x);b[3]=Math.max(b[3],p.y);}return b;}
IPR._findIntersections=findIntersections;

/* R02 Intersection builder (beta) */
T({id:'R02',tab:'planning',name:'Intersection builder',beta:true,
desc:'T and four-leg junctions built to the active standard: corner radii, tapers, turn lanes.',
inputs:[
  {key:'major',label:'Major road',type:'alignments'},
  {key:'minor',label:'Minor road',type:'alignments'},
  {key:'cornerR',label:'Corner radius (m)',type:'number',value:12},
  {key:'taper',label:'Taper length (m)',type:'number',value:45},
  {key:'storage',label:'Storage length (m)',type:'number',value:40},
  {key:'laneW',label:'Lane width (m)',type:'number',value:3.65,step:0.05},
  {key:'turnLane',label:'Add left-turn lane',type:'checkbox',value:true}],
run:function(v,p){
  var A=IPR.byId(p.alignments,v.major),B=IPR.byId(p.alignments,v.minor);
  if(!A||!B)throw new Error('Pick both roads');
  var ints=IPR._findIntersections(IPR.app.geoCache(A),IPR.app.geoCache(B));
  if(!ints.length)throw new Error('Roads do not cross');
  var dxf=[],rows=[],overlays=[];
  ints.forEach(function(pt,i){
    var c={x:pt.x,y:pt.y,r:+v.cornerR};
    overlays.push({kind:'circle',x:pt.x,y:pt.y,r:+v.cornerR,color:'#FFB703'});
    dxf.push(IO.dxfCircle(pt.x,pt.y,+v.cornerR,'JUNCTION-CORNER'));
    dxf.push(IO.dxfText(pt.x+2,pt.y+2,2.5,'R'+v.cornerR,'JUNCTION-LABELS'));
    if(v.turnLane){
      var gA=IPR.app.geoCache(A);var n=G.nearestSta(gA,pt.x,pt.y);
      var a=G.pointAt(gA,n.sta-+v.storage-+v.taper),b=G.pointAt(gA,n.sta);
      var off=+v.laneW;
      var tl=[G.staOff(gA,n.sta-+v.storage-+v.taper,0),G.staOff(gA,n.sta-+v.taper,-off),G.staOff(gA,n.sta,-off)];
      dxf.push(IO.dxfPolyline(tl,false,'TURN-LANE'));
      overlays.push({kind:'poly',pts:tl,color:'#34d399'});
    }
    rows.push(IPR.finding('INFO','Junction '+(i+1),'Corner R='+v.cornerR+' m, taper '+v.taper+' m, storage '+v.storage+' m'+(v.turnLane?', left-turn lane added':''),''));
  });
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  return {rows:rows,exports:[{name:'R02-intersection.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'}]};
}});

/* R03 Roundabout builder (beta) */
T({id:'R03',tab:'planning',name:'Roundabout builder',beta:true,
desc:'Roundabout concept with safety checks: ICD, central island, entries/exits, fastest path.',
inputs:[
  {key:'als',label:'Legs (alignments)',type:'alignments',multi:true},
  {key:'icd',label:'Inscribed circle Ø (m)',type:'number',value:40},
  {key:'circW',label:'Circulatory width (m)',type:'number',value:8},
  {key:'entryR',label:'Entry radius (m)',type:'number',value:25},
  {key:'exitR',label:'Exit radius (m)',type:'number',value:55}],
run:function(v,p){
  var als=v.als.length?v.als.map(function(id){return IPR.byId(p.alignments,id);}):p.alignments;
  if(als.length<3)throw new Error('Need at least 3 legs');
  var icd=+v.icd,R=icd/2;
  // center = centroid of pairwise intersections
  var ints=[];
  for(var i=0;i<als.length;i++)for(var j=i+1;j<als.length;j++)
    ints=ints.concat(IPR._findIntersections(IPR.app.geoCache(als[i]),IPR.app.geoCache(als[j])));
  var cx=0,cy=0;
  if(ints.length){ints.forEach(function(q){cx+=q.x;cy+=q.y;});cx/=ints.length;cy/=ints.length;}
  else{als.forEach(function(a){var pt=G.pointAt(IPR.app.geoCache(a),0);cx+=pt.x;cy+=pt.y;});cx/=als.length;cy/=als.length;}
  var dxf=[],rows=[],overlays=[];
  var ring=[];for(var a=0;a<=64;a++){var t=a/64*2*Math.PI;ring.push({x:cx+Math.cos(t)*R,y:cy+Math.sin(t)*R});}
  var ringIn=[];var Ri=R-+v.circW;
  for(var a2=0;a2<=64;a2++){var t2=a2/64*2*Math.PI;ringIn.push({x:cx+Math.cos(t2)*Ri,y:cy+Math.sin(t2)*Ri});}
  dxf.push(IO.dxfPolyline(ring,true,'RAB-OUTER'));dxf.push(IO.dxfPolyline(ringIn,true,'RAB-ISLAND'));
  overlays.push({kind:'poly',pts:ring,close:true,color:'#FFB703',w:2});
  overlays.push({kind:'poly',pts:ringIn,close:true,color:'#34d399',w:2});
  // checks per NCHRP 672 style rules
  var std=p.standard;
  rows.push(IPR.finding(icd>=28&&icd<=60?'PASS':'WARN','ICD','Inscribed circle Ø '+icd+' m (typical single-lane 28-55 m)','NCHRP 672 §6.4'));
  var vEntry=IPR.standards.v85curve(+v.entryR);
  rows.push(IPR.finding(vEntry<=40?'PASS':'WARN','Fastest path','Estimated entry speed '+IPR.fmt(vEntry,0)+' km/h through R1='+v.entryR+' m (target ≤ 40)','NCHRP 672 §6.7'));
  rows.push(IPR.finding((+v.exitR)>(+v.entryR)?'PASS':'WARN','Exit radius','Exit R='+v.exitR+' m > entry R='+v.entryR+' m','NCHRP 672 §6.6'));
  rows.push(IPR.finding((+v.circW)>=8?'PASS':'INFO','Circulatory width',+v.circW+' m','NCHRP 672 §6.4'));
  // splitters
  als.forEach(function(al){
    var geo=IPR.app.geoCache(al);
    var n=G.nearestSta(geo,cx,cy,10);
    var dir=G.pointAt(geo,n.sta).dir;
    var px=cx-Math.cos(dir)*R, py=cy-Math.sin(dir)*R;
    var sp=[{x:px-Math.sin(dir)*2,y:py+Math.cos(dir)*2},{x:px-Math.cos(dir)*14,y:py-Math.sin(dir)*14},{x:px+Math.sin(dir)*2,y:py-Math.cos(dir)*2}];
    dxf.push(IO.dxfPolyline(sp,true,'RAB-SPLITTER'));
    overlays.push({kind:'poly',pts:sp,close:true,color:'#f87171'});
  });
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  return {rows:rows,summary:{ICD:icd+' m','Central island Ø':IPR.fmt(Ri*2,1)+' m',Legs:als.length},
    exports:[{name:'R03-roundabout.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'}]};
}});

/* R04 Interchange builder (beta) */
T({id:'R04',tab:'planning',name:'Interchange builder',beta:true,
desc:'Diamond or cloverleaf interchange: ramps, loops, speed-change lanes.',
inputs:[
  {key:'freeway',label:'Freeway',type:'alignments'},
  {key:'cross',label:'Crossroad',type:'alignments'},
  {key:'type',label:'Type',type:'select',options:[{value:'diamond',label:'Diamond'},{value:'cloverleaf',label:'Cloverleaf'}]},
  {key:'rampR',label:'Ramp curve radius (m)',type:'number',value:60},
  {key:'loopR',label:'Loop radius (cloverleaf, m)',type:'number',value:50},
  {key:'decL',label:'Deceleration lane (m)',type:'number',value:200},
  {key:'accL',label:'Acceleration lane (m)',type:'number',value:300}],
run:function(v,p){
  var A=IPR.byId(p.alignments,v.freeway),B=IPR.byId(p.alignments,v.cross);
  if(!A||!B)throw new Error('Pick both roads');
  var gA=IPR.app.geoCache(A),gB=IPR.app.geoCache(B);
  var ints=IPR._findIntersections(gA,gB);
  if(!ints.length)throw new Error('Roads do not cross');
  var c=ints[0];
  var dirA=G.pointAt(gA,G.nearestSta(gA,c.x,c.y).sta).dir;
  var dirB=G.pointAt(gB,G.nearestSta(gB,c.x,c.y).sta).dir;
  var dxf=[],rows=[],overlays=[];
  var std=S=>IPR.standards;
  var R=v.type==='cloverleaf'?+v.loopR:+v.rampR;
  var vRamp=IPR.standards.v85curve(R);
  rows.push(IPR.finding(vRamp<=50?'PASS':'WARN','Ramp speed','Radius '+R+' m serves ~'+IPR.fmt(vRamp,0)+' km/h','AASHTO GB2018 §10.9'));
  rows.push(IPR.finding('INFO','Speed-change lanes','Decel '+v.decL+' m / accel '+v.accL+' m per AASHTO Table 10-5 approx','AASHTO GB2018 §10.9.6'));
  var quad=[[1,1],[1,-1],[-1,-1],[-1,1]];
  quad.forEach(function(q,qi){
    var vx=Math.cos(dirA)*q[0],vy=Math.sin(dirA)*q[0];
    var ux=Math.cos(dirB)*q[1],uy=Math.sin(dirB)*q[1];
    var sep=12;
    var p0={x:c.x+vx*sep,y:c.y+vy*sep};
    var p1={x:c.x+ux*sep,y:c.y+uy*sep};
    var ramp;
    if(v.type==='diamond'){
      var mid={x:(p0.x+p1.x)/2+(vx+ux)*R*0.4,y:(p0.y+p1.y)/2+(vy+uy)*R*0.4};
      ramp=[p0,mid,p1];
    }else{
      var ccx=c.x+(vx+ux)*(sep+R),ccy=c.y+(vy+uy)*(sep+R);
      ramp=[];for(var k=0;k<=24;k++){var t0=Math.atan2(p0.y-ccy,p0.x-ccx),t1=Math.atan2(p1.y-ccy,p1.x-ccx);
        var tt=t0+(t1-t0)*k/24;ramp.push({x:ccx+Math.cos(tt)*R,y:ccy+Math.sin(tt)*R});}
    }
    dxf.push(IO.dxfPolyline(ramp,false,'RAMP-Q'+(qi+1)));
    overlays.push({kind:'poly',pts:ramp,color:'#FFB703',w:2});
    // speed change lanes along freeway
    var d0=[G.staOff(gA,IPR.geom.nearestSta(gA,c.x,c.y).sta- +v.decL,0),G.staOff(gA,IPR.geom.nearestSta(gA,c.x,c.y).sta,0)];
    overlays.push({kind:'poly',pts:d0,color:'#34d399'});
  });
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  return {rows:rows,summary:{Type:v.type,'Quadrants':4},
    exports:[{name:'R04-interchange.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'}]};
}});

/* R05 Marking and signing plan (beta) */
T({id:'R05',tab:'planning',name:'Marking and signing plan',beta:true,
desc:'Layered marking and sign drawing with quantities, matched to the geometry.',
inputs:[
  {key:'als',label:'Roads',type:'alignments',multi:true},
  {key:'laneW',label:'Lane width (m)',type:'number',value:3.65,step:0.05},
  {key:'speed',label:'Speed limit (km/h)',type:'number',value:80}],
run:function(v,p){
  var als=v.als.length?v.als.map(function(id){return IPR.byId(p.alignments,id);}):p.alignments;
  var dxf=[],rows=[],overlays=[],signCount={};
  als.forEach(function(al){
    var geo=IPR.app.geoCache(al);
    // centerline marking (dashed on tangent, solid on curve)
    var curves=G.curvesOf(geo);
    var inCurve=function(st){return curves.some(function(c){return st>=c.s0&&st<=c.s1;});};
    var st=0,seg=[],solid=inCurve(0);
    while(st<=geo.length){
      seg.push(G.pointAt(geo,st));
      var ns=st+5;
      if(inCurve(ns)!==solid||ns>=geo.length){
        dxf.push(IO.dxfPolyline(seg,false,solid?'MK-SOLID':'MK-DASH'));
        overlays.push({kind:'poly',pts:seg,color:solid?'#f87171':'#e8eefb',w:1});
        seg=[G.pointAt(geo,ns)];solid=!solid;
      }
      st=ns;
    }
    // edge lines
    [-1,1].forEach(function(sd){
      var pts=[];for(var s2=0;s2<=geo.length;s2+=10)pts.push(G.staOff(geo,s2,sd*+v.laneW));
      dxf.push(IO.dxfPolyline(pts,false,'MK-EDGE'));
    });
    // signs
    var signs=[{sta:0,t:'Speed limit '+v.speed},{sta:10,t:'Speed limit '+v.speed}];
    curves.forEach(function(c){
      if(c.len>30){signs.push({sta:Math.max(0,c.s0-80),t:'Curve warning'});signs.push({sta:c.s0,t:'Chevron'});}
    });
    signs.forEach(function(sg){
      var pt=G.staOff(geo,sg.sta, +v.laneW+3);
      dxf.push(IO.dxfText(pt.x,pt.y,2.5,sg.t,'SIGNS'));
      overlays.push({kind:'point',x:pt.x,y:pt.y,color:'#FFB703',r:5});
      signCount[sg.t]=(signCount[sg.t]||0)+1;
    });
    rows.push(IPR.finding('INFO',al.name,'Markings + '+signs.length+' signs placed','MUTCD-style'));
  });
  var summary={};Object.keys(signCount).forEach(function(k){summary[k]=signCount[k];});
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  return {rows:rows,summary:summary,
    exports:[{name:'R05-marking-signing.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'},
             {name:'R05-sign-schedule.csv',data:'Sign,Quantity\n'+Object.keys(signCount).map(function(k){return k+','+signCount[k];}).join('\n'),mime:'text/csv'}]};
}});
})(IPR);
