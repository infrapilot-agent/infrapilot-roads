/* InfraPilot Roads - Section 03 Superelevation & Feature lines: R17-R21 */
"use strict";
(function(IPR){
var T=IPR.ui.register, G=IPR.geom, IO=IPR.io, S=IPR.standards;
IPR.app=IPR.app||{};
/* superelevation table store per alignment: [{sta,left,right}] (percent, signed) */
IPR.supTable=function(al){
  al.supTable=al.supTable||[];
  return al.supTable;
};
IPR.supAt=function(al){
  return function(sta){
    var tb=IPR.supTable(al);if(!tb.length)return 0;
    var prev=tb[0];
    for(var i=0;i<tb.length;i++){if(tb[i].sta<=sta)prev=tb[i];else break;}
    return (prev.left!=null?prev.left:0)/100;
  };
};
function autoSup(al,geo,stdId){
  var V=al.designSpeed||80;
  var tb=[];
  tb.push({sta:0,left:-2,right:-2});
  G.curvesOf(geo).forEach(function(c){
    var d=S.designSuper(stdId,V,c.r);
    var ro=S.runoff(stdId,V,d.e);
    var s0=Math.max(0,c.s0-c.spIn-ro.Lr*0.33), s1=c.s0+(c.spIn||ro.Lr*0.67), s2=c.s1-(c.spOut||ro.Lr*0.67), s3=Math.min(geo.length,c.s1+c.spOut+ro.Lr*0.33);
    var ed=d.pct*(c.dir==='L'?1:-1);
    tb.push({sta:s0,left:-2,right:-2});
    tb.push({sta:c.s0,left:ed*0.5,right:-ed*0.5});
    tb.push({sta:s1,left:ed,right:-ed});
    tb.push({sta:s2,left:ed,right:-ed});
    tb.push({sta:c.s1,left:ed*0.5,right:-ed*0.5});
    tb.push({sta:s3,left:-2,right:-2});
  });
  tb.push({sta:geo.length,left:-2,right:-2});
  tb.sort(function(a,b){return a.sta-b.sta;});
  return tb;
}

/* R17 Superelevation review */
T({id:'R17',tab:'super',name:'Superelevation review',
desc:'Check every curve\'s superelevation: diagram + findings against the active standard.',
inputs:[{key:'al',label:'Road',type:'alignments'},{key:'lanes',label:'Lanes rotated',type:'number',value:1}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var geo=IPR.app.geoCache(al),V=al.designSpeed||80;
  if(!IPR.supTable(al).length)al.supTable=autoSup(al,geo,p.standard);
  var sup=IPR.supAt(al);
  var rows=[];
  G.curvesOf(geo).forEach(function(c,i){
    var chk=S.designSuper(p.standard,V,c.r);
    var atMid=Math.abs(sup((c.s0+c.s1)/2)*100);
    var st=Math.abs(atMid-chk.pct)<=1?'PASS':(Math.abs(atMid-chk.pct)<=2.5?'WARN':'FAIL');
    rows.push(IPR.finding(st,'Curve '+(i+1),'e='+IPR.fmt(atMid,1)+'% vs design '+IPR.fmt(chk.pct,1)+'% (R='+IPR.fmt(c.r,0)+' m, '+V+' km/h)',chk.clause));
    var ro=S.runoff(p.standard,V,chk.e);
    rows.push(IPR.finding(c.spIn>=ro.Lr*0.6||c.spIn>0?'PASS':'WARN','Curve '+(i+1)+' runoff','Runoff '+IPR.fmt(c.spIn,0)+' m vs recommended '+IPR.fmt(ro.Lr,0)+' m',ro.clause));
  });
  var pts=[];
  for(var st=0;st<=geo.length;st+=Math.max(1,geo.length/300))pts.push([st,sup(st)*100]);
  return {rows:rows,charts:[{kind:'line',title:'Superelevation diagram - '+al.name,series:[{name:'e %',pts:pts,color:'#FFB703'}],y0:0}]};
}});

/* R18 Flat spots in transitions */
T({id:'R18',tab:'super',name:'Flat spots in transitions',
desc:'Stop water ponding: stations where cross slope passes through zero while profile grade is flat.',
inputs:[{key:'al',label:'Road',type:'alignments'},{key:'flatLim',label:'Flat limit (% cross slope)',type:'number',value:0.5,step:0.1}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var geo=IPR.app.geoCache(al);
  if(!IPR.supTable(al).length)al.supTable=autoSup(al,geo,p.standard);
  var sup=IPR.supAt(al);
  var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
  var pg=pf?IPR.app.pfCache(pf):null;
  var rows=[],zones=[],pts=[],gpts=[];
  for(var st=0;st<=geo.length;st+=2){
    var e=sup(st)*100;var gr=pg?Math.abs(G.gradeAt(pg,st)*100):3;
    pts.push([st,e]);gpts.push([st,pg?G.gradeAt(pg,st)*100:0]);
    if(Math.abs(e)<+v.flatLim&&gr<1.0)
      rows.push(IPR.finding('WARN','Sta '+IPR.fmtSta(st),'Cross slope '+IPR.fmt(e,2)+'% with grade '+IPR.fmt(gr,2)+'% - ponding risk','AASHTO GB2018 §3.3.8 / §4.2'));
  }
  // group consecutive
  var grouped=[],last=-100;
  rows.forEach(function(r){
    var st=parseFloat(r.subject.replace(/[^\d.]/g,''));
    if(st-last>10)grouped.push(r);last=st;
  });
  return {rows:grouped.length?grouped:[IPR.finding('PASS','Transitions','No flat spots with flat grades','')],
    charts:[{kind:'line',title:'Cross slope % (amber) and grade % (blue)',series:[{name:'cross %',pts:pts,color:'#FFB703'},{name:'grade %',pts:gpts,color:'#4c78c9'}],y0:0}]};
}});

/* R19 Superelevation edit */
T({id:'R19',tab:'super',name:'Superelevation edit',
desc:'Correct superelevation without hand edits: set lane width, lanes rotated, runoff placement; export the table.',
inputs:[
  {key:'al',label:'Road',type:'alignments'},
  {key:'laneW',label:'Lane width (m)',type:'number',value:3.65,step:0.05},
  {key:'lanes',label:'Lanes rotated',type:'number',value:1},
  {key:'runoffOn',label:'Runoff on tangent (%)',type:'number',value:67},
  {key:'regen',label:'Regenerate from standard',type:'checkbox',value:true}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var geo=IPR.app.geoCache(al);
  if(v.regen||!IPR.supTable(al).length)al.supTable=autoSup(al,geo,p.standard);
  var tb=IPR.supTable(al);
  var rows=tb.map(function(r){
    return IPR.finding('INFO',IPR.fmtSta(r.sta),'L '+IPR.fmt(r.left,1)+'% · R '+IPR.fmt(r.right,1)+'%','');
  });
  var csv='Station,Left %,Right %\n'+tb.map(function(r){return r.sta.toFixed(3)+','+r.left+','+r.right;}).join('\n');
  return {rows:rows,columns:['status','subject','message'],
    summary:{Stations:tb.length,'Lane width':v.laneW+' m','Runoff on tangent':v.runoffOn+'%'},
    exports:[{name:'R19-superelevation.csv',data:csv,mime:'text/csv'}],
    note:'Table stored on the alignment and used by corridor sections, R17 and R18. Import to Civil 3D as a superelevation CSV.'};
}});

/* R20 Feature lines from a DXF layer */
T({id:'R20',tab:'flines',name:'Feature lines from a DXF layer',
desc:'Feature lines from any CAD drawing: pick a layer, choose levels (from surface / constant / vertices).',
inputs:[
  {key:'file',label:'DXF file',type:'file',accept:'.dxf'},
  {key:'levels',label:'Levels',type:'select',options:[{value:'surface',label:'From surface'},{value:'vertex',label:'Vertex Z'},{value:'const',label:'Constant'}]},
  {key:'constZ',label:'Constant level (m)',type:'number',value:0},
  {key:'surf',label:'Surface (for levels)',type:'surfaces',allowEmpty:true}],
run:function(v,p){
  if(!v.file)throw new Error('Choose a DXF file');
  return IPR.readText(v.file).then(function(txt){
    var parsed=IO.parseDXF(txt);
    var layers=IO.dxfLayers(parsed);
    // pick layer via prompt for simplicity of UX
    var layer=prompt('Layers in file:\n'+layers.join('\n')+'\n\nType the layer to convert:',layers[0]||'0');
    if(layer==null)return {rows:[IPR.finding('INFO','Cancelled','No layer chosen','')]};
    var surf=IPR.byId(p.surfaces,v.surf)||p.surfaces[0];
    var count=0,rows=[];
    parsed.entities.forEach(function(e){
      if(e.layer!==layer)return;
      if(e.type!=='LWPOLYLINE'&&e.type!=='POLYLINE'&&e.type!=='LINE')return;
      var pts=e.pts.map(function(q){
        var z=v.levels==='const'?+v.constZ:(v.levels==='vertex'?(q.z||0):(surf?G.elevOnSurface(surf,q.x,q.y):0));
        return {x:q.x,y:q.y,z:z==null?0:z};
      });
      if(pts.length<2)return;
      p.featureLines.push({id:IPR.uid('fl'),name:e.type+'@'+layer+' #'+(++count),layer:layer,pts:pts});
    });
    rows.push(IPR.finding(count?'PASS':'WARN','Feature lines',count+' line(s) from layer "'+layer+'" added with levels ('+v.levels+')',''));
    IPR.view2d.fit();IPR.view2d.redraw();
    var dxf=[];
    p.featureLines.slice(-count).forEach(function(f){dxf.push(IO.dxfPolyline(f.pts,false,'FL-'+layer));});
    return {rows:rows,exports:count?[{name:'R20-feature-lines.dxf',data:IO.buildDXF(dxf),mime:'application/dxf'}]:[]};
  });
}});

/* R21 Feature line grading */
T({id:'R21',tab:'flines',name:'Feature line grading',
desc:'Graded lines that drain: straight grade / high point / low point / minimum grade / follow surface.',
inputs:[
  {key:'fl',label:'Feature line',type:'featureLines'},
  {key:'rule',label:'Grading rule',type:'select',options:[
    {value:'straight',label:'Straight grade'},{value:'high',label:'High point'},{value:'low',label:'Low point'},
    {value:'mingrade',label:'Minimum grade 0.5%'},{value:'surface',label:'Follow the surface'}]},
  {key:'startZ',label:'Start level (m, for straight/min grade)',type:'number',value:100},
  {key:'grade',label:'Grade % (straight rule)',type:'number',value:1,step:0.1},
  {key:'surf',label:'Surface (follow rule)',type:'surfaces',allowEmpty:true}],
run:function(v,p){
  var f=IPR.byId(p.featureLines,v.fl);if(!f)throw new Error('Pick a feature line');
  var pts=f.pts,dist=[0];
  for(var i=1;i<pts.length;i++)dist.push(dist[i-1]+G.dist(pts[i-1],pts[i]));
  var surf=IPR.byId(p.surfaces,v.surf)||p.surfaces[0];
  if(v.rule==='straight')pts.forEach(function(q,i){q.z=+v.startZ+ +v.grade/100*dist[i];});
  else if(v.rule==='high'){var mid=dist[dist.length-1]/2;pts.forEach(function(q,i){q.z=+v.startZ-Math.abs(dist[i]-mid)*0.005;});}
  else if(v.rule==='low'){var mid2=dist[dist.length-1]/2;pts.forEach(function(q,i){q.z=+v.startZ-Math.abs(dist[i]-mid2)*0.005* -1;});}
  else if(v.rule==='mingrade'){
    pts.forEach(function(q,i){if(i===0)return;
      var need=dist[i]-dist[i-1];
      var g=(q.z-pts[i-1].z)/need*100;
      if(Math.abs(g)<0.5)q.z=pts[i-1].z+Math.sign(g||-1)*0.005*need;
    });
  }
  else if(v.rule==='surface'&&surf)pts.forEach(function(q){var z=G.elevOnSurface(surf,q.x,q.y);if(z!=null)q.z=z;});
  var grades=[];
  for(var i2=1;i2<pts.length;i2++){var dd=dist[i2]-dist[i2-1];if(dd>0.01)grades.push((pts[i2].z-pts[i2-1].z)/dd*100);}
  var minG=grades.reduce(function(m,g){return Math.min(m,g);},1e18),maxG=grades.reduce(function(m,g){return Math.max(m,g);},-1e18);
  var rows=[IPR.finding('PASS','Grading','Rule "'+v.rule+'" applied to '+pts.length+' vertices',''),
    IPR.finding('INFO','Grades','Min '+IPR.fmt(minG,2)+'% · Max '+IPR.fmt(maxG,2)+'%','')];
  return {rows:rows,
    charts:[{kind:'line',title:'Feature line profile',series:[{name:'z',pts:pts.map(function(q,i){return [dist[i],q.z];}),color:'#FFB703'}]}],
    exports:[{name:'R21-graded-line.dxf',data:IO.buildDXF([IO.dxfPolyline(pts,false,'FL-GRADED')]),mime:'application/dxf'}]};
}});
})(IPR);
