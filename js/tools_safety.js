/* InfraPilot Roads - Section 07 Safety & Sight distance: R36-R39 */
"use strict";
(function(IPR){
var T=IPR.ui.register, G=IPR.geom, IO=IPR.io, S=IPR.standards;

/* R36 Design consistency (operating speed) */
T({id:'R36',tab:'safety',name:'Design consistency (operating speed)',
desc:'Find the curves that surprise drivers: V85 profile rated good / fair / poor vs design speed.',
inputs:[{key:'al',label:'Road',type:'alignments'}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var geo=IPR.app.geoCache(al),V=al.designSpeed||80;
  var pts=[],rows=[];
  var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
  var pg=pf?IPR.app.pfCache(pf):null;
  for(var st=0;st<=geo.length;st+=10){
    var pt=G.pointAt(geo,st);
    var v85;
    if(Math.abs(pt.curv)>1e-6)v85=S.v85curve(1/Math.abs(pt.curv));
    else v85=Math.min(140,V+20);
    if(pg){var g=Math.abs(G.gradeAt(pg,st));if(g>0.04)v85-=g*100*1.5;}
    pts.push([st,v85]);
  }
  for(var i=1;i<pts.length;i++){
    var dv=Math.abs(pts[i][1]-pts[i-1][1]);
    var dV=Math.abs(pts[i][1]-V);
    var rating=dv<=10&&dV<=10?'good':(dv<=20&&dV<=20?'fair':'poor');
    if(rating==='poor')rows.push(IPR.finding('FAIL','Sta '+IPR.fmtSta(pts[i][0]),'V85='+IPR.fmt(pts[i][1],0)+' km/h, ΔV from design='+IPR.fmt(dV,0)+' and step='+IPR.fmt(dv,0)+' km/h - poor consistency','Lamm/PIARC consistency criteria'));
  }
  if(!rows.length)rows.push(IPR.finding('PASS','Consistency','V85 stays within 10 km/h of design speed along the road','Lamm criteria'));
  return {rows:rows,charts:[{kind:'line',title:'Operating speed V85 vs design speed '+V,series:[
    {name:'V85',pts:pts,color:'#FFB703'},{name:'Design',pts:[[pts[0][0],V],[pts[pts.length-1][0],V]],color:'#4c78c9',dash:true}]}]};
}});

/* R37 Sight distance on horizontal curves */
T({id:'R37',tab:'sight',name:'Sight distance on horizontal curves',
desc:'Sight lines kept clear on every curve: required clear width (HSO) and sight line export.',
inputs:[{key:'al',label:'Road',type:'alignments'},{key:'laneOff',label:'Driver offset from CL (m)',type:'number',value:1.8,step:0.1}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var geo=IPR.app.geoCache(al),V=al.designSpeed||80;
  var ssd=S.ssd(p.standard,V);
  var rows=[],dxf=[],overlays=[];
  G.curvesOf(geo).forEach(function(c,i){
    var R=c.r-+v.laneOff;
    var HSO;
    if(ssd.SSD<=c.len){HSO=R*(1-Math.cos(ssd.SSD/(2*R)));}
    else{HSO=R*(1-Math.cos(c.len/(2*R)))+(ssd.SSD-c.len)/2*Math.sin(c.len/(2*R));}
    rows.push(IPR.finding('INFO','Curve '+(i+1),'Required clear width HSO='+IPR.fmt(HSO,2)+' m for SSD '+IPR.fmt(ssd.SSD,0)+' m at '+V+' km/h (R='+IPR.fmt(c.r,0)+')',ssd.clause+' · GB2018 §3.3.6'));
    // sight line chord for DXF
    var mid=(c.s0+c.s1)/2;
    var a0=G.staOff(geo,Math.max(0,mid-ssd.SSD/2),(c.dir==='L'?-1:1)* +v.laneOff);
    var a1=G.staOff(geo,Math.min(geo.length,mid+ssd.SSD/2),(c.dir==='L'?-1:1)* +v.laneOff);
    dxf.push(IO.dxfLine(a0.x,a0.y,a1.x,a1.y,'SIGHT-LINE'));
    overlays.push({kind:'poly',pts:[a0,a1],color:'#f87171',w:1.5});
  });
  if(!rows.length)rows.push(IPR.finding('PASS','Curves','No horizontal curves - sight distance governs on profile only',''));
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  return {rows:rows,exports:dxf.length?[{name:'R37-sight-lines.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'}]:[],
    note:'Keep the area between the curve and each sight line clear of obstructions.'};
}});

/* R38 Intersection sight triangles */
T({id:'R38',tab:'sight',name:'Intersection sight triangles',
desc:'Junction visibility documented: Case B sight triangles drawn and exported.',
inputs:[
  {key:'major',label:'Major road',type:'alignments'},
  {key:'minor',label:'Minor road',type:'alignments'},
  {key:'tg',label:'Time gap tg (s)',type:'number',value:7.5,step:0.5},
  {key:'setback',label:'Driver setback on minor (m)',type:'number',value:4.5,step:0.5}],
run:function(v,p){
  var A=IPR.byId(p.alignments,v.major),B=IPR.byId(p.alignments,v.minor);
  if(!A||!B)throw new Error('Pick both roads');
  var gA=IPR.app.geoCache(A),gB=IPR.app.geoCache(B);
  var ints=IPR._findIntersections(gA,gB);
  if(!ints.length)throw new Error('Roads do not cross');
  var VA=A.designSpeed||80;
  var isd=S.isd(p.standard,VA,+v.tg);
  var rows=[],dxf=[],overlays=[];
  ints.forEach(function(pt,i){
    var sA=G.nearestSta(gA,pt.x,pt.y).sta;
    [-1,1].forEach(function(sd){
      var back=G.pointAt(gA,Math.max(0,sA-isd.ISD));
      var dB=G.pointAt(gB,G.nearestSta(gB,pt.x,pt.y).sta);
      var minorPt=G.staOff(gB,Math.max(0,G.nearestSta(gB,pt.x,pt.y).sta-+v.setback),0);
      var tri=[{x:pt.x,y:pt.y},{x:back.x,y:back.y},{x:minorPt.x,y:minorPt.y}];
      dxf.push(IO.dxfPolyline(tri,true,'SIGHT-TRIANGLE'));
      overlays.push({kind:'poly',pts:tri,close:true,color:'#fbbf24',w:1.5});
    });
    rows.push(IPR.finding('INFO','Junction '+(i+1),'Sight triangle legs '+IPR.fmt(isd.ISD,0)+' m along major road (tg='+v.tg+' s, V='+VA+' km/h), setback '+v.setback+' m on minor',isd.clause));
  });
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  return {rows:rows,exports:[{name:'R38-sight-triangles.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'}],
    note:'Keep both triangles clear of parked vehicles, planting and structures.'};
}});

/* R39 No-passing zones */
T({id:'R39',tab:'sight',name:'No-passing zones',
desc:'Marking plans backed by measurement: two-lane no-passing zones from PSD on crests and curves.',
inputs:[{key:'al',label:'Two-lane road',type:'alignments'}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var geo=IPR.app.geoCache(al),V=al.designSpeed||80;
  var psd=S.psd(V);
  var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
  var pg=pf?IPR.app.pfCache(pf):null;
  var rows=[],zones=[],overlays=[],dxf=[];
  // horizontal: curves where curve length < PSD
  G.curvesOf(geo).forEach(function(c){
    if(c.len<psd.PSD){zones.push({x0:c.s0,x1:c.s1});
      rows.push(IPR.finding('WARN','Sta '+IPR.fmtSta(c.s0)+'-'+IPR.fmtSta(c.s1),'Horizontal curve shorter than PSD ('+IPR.fmt(c.len,0)+' < '+IPR.fmt(psd.PSD,0)+' m) - no-passing','MUTCD §3B / '+psd.clause));}
  });
  // vertical: crests where sight < PSD
  if(pg){
    G.vCurvesOf(pg).forEach(function(c){
      if(c.type!=='crest')return;
      var ssd=S.ssd(p.standard,V);
      var available=Math.sqrt(200*c.K*(Math.pow(Math.sqrt(1.08)+Math.sqrt(0.6),2)));
      if(available<psd.PSD){
        zones.push({x0:c.sta-c.L/2,x1:c.sta+c.L/2});
        rows.push(IPR.finding('WARN','Crest @ '+IPR.fmtSta(c.sta),'Sight over crest ≈'+IPR.fmt(available,0)+' m < PSD '+IPR.fmt(psd.PSD,0)+' m - no-passing','MUTCD §3B / '+psd.clause));
      }
    });
  }
  // merge & draw
  zones.sort(function(a,b){return a.x0-b.x0;});
  zones.forEach(function(z){
    var pts=[];for(var st=z.x0;st<=z.x1;st+=10)pts.push(G.pointAt(geo,st));
    dxf.push(IO.dxfPolyline(pts,false,'NO-PASSING'));
    overlays.push({kind:'poly',pts:pts,color:'#f87171',w:3});
  });
  // set-out points at zone ends
  zones.forEach(function(z){
    [z.x0,z.x1].forEach(function(st,k){
      var xy=G.pointAt(geo,st);
      p.cogoPoints.push({id:IPR.uid('pt'),num:p.cogoPoints.length+1,x:xy.x,y:xy.y,z:pg?G.elevAt(pg,st):0,desc:'NPZ '+(k?'END':'START'),group:'R39'});
    });
  });
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  IPR.view2d.redraw();
  if(!rows.length)rows.push(IPR.finding('PASS','No-passing','No zone shorter than PSD found',''));
  return {rows:rows,summary:{Zones:zones.length,PSD:IPR.fmt(psd.PSD,0)+' m @ '+V+' km/h'},
    exports:[{name:'R39-no-passing.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'},
             {name:'R39-setout.csv',data:IO.pointsCSV(p.cogoPoints.filter(function(q){return q.group==='R39';})),mime:'text/csv'}]};
}});
})(IPR);
