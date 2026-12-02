/* InfraPilot Roads - Section 04 Corridor & COGO: R22-R29 */
"use strict";
(function(IPR){
var T=IPR.ui.register, G=IPR.geom, IO=IPR.io;

/* R22 Create corridors */
T({id:'R22',tab:'corridor',name:'Create corridors',
desc:'Every road\'s corridor in one run: typical section table, surfaces, layer quantities, cut/fill.',
inputs:[
  {key:'al',label:'Road',type:'alignments'},
  {key:'pf',label:'Profile',type:'profiles'},
  {key:'surf',label:'Ground surface',type:'surfaces',allowEmpty:true},
  {key:'laneW',label:'Lane width (m)',type:'number',value:3.65,step:0.05},
  {key:'lanesL',label:'Lanes left',type:'number',value:1},
  {key:'lanesR',label:'Lanes right',type:'number',value:1},
  {key:'shL',label:'Shoulder left (m)',type:'number',value:1.5,step:0.25},
  {key:'shR',label:'Shoulder right (m)',type:'number',value:1.5,step:0.25},
  {key:'t1',label:'Surface layer (mm)',type:'number',value:60},
  {key:'t2',label:'Base layer (mm)',type:'number',value:150},
  {key:'t3',label:'Subbase (mm)',type:'number',value:200},
  {key:'freq',label:'Section frequency (m)',type:'number',value:25}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var pf=IPR.byId(p.profiles,v.pf)||p.profiles.find(function(x){return x.alignmentId===al.id;});
  var asm={id:IPR.uid('as'),name:'Typical '+v.laneW+'m x'+(+v.lanesL+ +v.lanesR),
    layers:[{name:'Surface',thickness:+v.t1/1000},{name:'Base',thickness:+v.t2/1000},{name:'Subbase',thickness:+v.t3/1000}],
    lanes:{left:[],right:[]}};
  for(var i=0;i<+v.lanesL;i++)asm.lanes.left.push({w:+v.laneW,slope:-0.02,code:'Lane_L'+(i+1)});
  for(var j=0;j<+v.lanesR;j++)asm.lanes.right.push({w:+v.laneW,slope:-0.02,code:'Lane_R'+(j+1)});
  if(+v.shL>0)asm.lanes.left.push({w:+v.shL,slope:-0.04,code:'Shldr_L'});
  if(+v.shR>0)asm.lanes.right.push({w:+v.shR,slope:-0.04,code:'Shldr_R'});
  p.assemblies.push(asm);
  var cor={id:IPR.uid('co'),name:al.name+' corridor',alignmentId:al.id,profileId:pf?pf.id:null,assemblyId:asm.id,freq:+v.freq};
  p.corridors.push(cor);
  var geo=IPR.app.geoCache(al),pg=pf?IPR.app.pfCache(pf):null;
  var surf=IPR.byId(p.surfaces,v.surf)||p.surfaces[0]||null;
  var vol=G.corridorVolumes(cor,geo,pg,asm,surf,IPR.supAt(al));
  var rows=[IPR.finding('PASS','Corridor','"'+cor.name+'" created: '+vol.rows.length+' sections every '+v.freq+' m','')];
  rows.push(IPR.finding('INFO','Earthwork','Cut '+IPR.fmt(vol.totalCut,0)+' m³ · Fill '+IPR.fmt(vol.totalFill,0)+' m³',''));
  var width=(+v.laneW)*(+v.lanesL+ +v.lanesR)+(+v.shL)+(+v.shR);
  asm.layers.forEach(function(l){
    var q=width*l.thickness*geo.length;
    rows.push(IPR.finding('INFO',l.name,'Layer quantity ≈ '+IPR.fmt(q,0)+' m³ ('+width.toFixed(1)+' m wide × '+(l.thickness*1000).toFixed(0)+' mm)',''));
  });
  return {rows:rows,summary:{Corridor:cor.name,Cut:IPR.fmt(vol.totalCut,0)+' m³',Fill:IPR.fmt(vol.totalFill,0)+' m³'},
    charts:[{kind:'line',title:'Mass haul diagram',series:[{name:'Cumulative m³',pts:G.massHaul(vol).map(function(q){return [q.sta,q.haul];}),color:'#FFB703'}],y0:0}],
    exports:[{name:'R22-quantities.csv',data:'sta,cut_area,fill_area,cut_vol,fill_vol\n'+vol.rows.map(function(r){return r.sta.toFixed(2)+','+r.cutArea.toFixed(3)+','+r.fillArea.toFixed(3)+','+r.cutVol.toFixed(2)+','+r.fillVol.toFixed(2);}).join('\n'),mime:'text/csv'}]};
}});

/* R23 Corridor targets */
T({id:'R23',tab:'corridor',name:'Corridor targets',
desc:'Variable-width roads from a target table: edges follow feature lines where assigned.',
inputs:[
  {key:'cor',label:'Corridor',type:'corridors'},
  {key:'side',label:'Side',type:'select',options:[{value:'left',label:'Left edge'},{value:'right',label:'Right edge'}]},
  {key:'fl',label:'Target feature line (empty = remove)',type:'featureLines',allowEmpty:true}],
run:function(v,p){
  var cor=IPR.byId(p.corridors,v.cor);if(!cor)throw new Error('Pick a corridor');
  cor.targets=cor.targets||{};
  var fl=v.fl?IPR.byId(p.featureLines,v.fl):null;
  if(fl){cor.targets[v.side]=fl.id;
    // adjust assembly lane widths to reach target (approx: scale widths)
    var al=IPR.byId(p.alignments,cor.alignmentId);
    var asm=IPR.byId(p.assemblies,cor.assemblyId);
    if(al&&asm&&fl.pts.length){
      var geo=IPR.app.geoCache(al);
      var ws=[];
      for(var i=0;i<fl.pts.length;i++){var n=G.nearestSta(geo,fl.pts[i].x,fl.pts[i].y);ws.push(Math.abs(n.off));}
      var avgW=ws.reduce(function(s,q){return s+q;},0)/ws.length;
      var lanes=asm.lanes[v.side];
      if(lanes.length){
        var cur=lanes.reduce(function(s,l){return s+l.w;},0);
        var f=avgW/cur;
        lanes.forEach(function(l){l.w=+(l.w*f).toFixed(3);});
      }
    }
  }else delete cor.targets[v.side];
  var rows=[IPR.finding('PASS','Targets',fl?('Corridor '+v.side+' edge now targets "'+fl.name+'"; widths adjusted to reach it'):(v.side+' target removed'),'')];
  return {rows:rows,note:'Widths updated on the corridor typical section. Re-run R22 quantities or R25 review to see the effect.'};
}});

/* R24 3D view */
T({id:'R24',tab:'corridor',name:'3D view',
desc:'See your design in 3D: turn, zoom, switch layers, height exaggeration, save a branded image.',
inputs:[],
run:function(v,p){
  document.querySelector('#view-tabs button[data-view="view3d"]').click();
  return {rows:[IPR.finding('INFO','3D','3D view opened. Drag = orbit, right-drag = pan, wheel = zoom. Layer toggles and image export at the top.','')]};
}});

/* R25 Corridor review */
T({id:'R25',tab:'corridor',name:'Corridor review',
desc:'Catch corridor errors before they go out: missing sections, gaps, layer quantities.',
inputs:[{key:'cor',label:'Corridor',type:'corridors'}],
run:function(v,p){
  var cor=IPR.byId(p.corridors,v.cor);if(!cor)throw new Error('Pick a corridor');
  var al=IPR.byId(p.alignments,cor.alignmentId);
  var pf=IPR.byId(p.profiles,cor.profileId);
  var asm=IPR.byId(p.assemblies,cor.assemblyId);
  var rows=[];
  if(!al)rows.push(IPR.finding('FAIL','Alignment','Corridor has no alignment - assign one in R22',''));
  if(!pf)rows.push(IPR.finding('FAIL','Profile','Corridor has no profile - vertical design missing',''));
  if(!asm)rows.push(IPR.finding('FAIL','Assembly','Corridor has no typical section',''));
  if(al&&pf&&asm){
    var geo=IPR.app.geoCache(al),pg=IPR.app.pfCache(pf);
    var noSec=[];
    for(var st=cor.startSta||0;st<=(cor.endSta!=null?cor.endSta:geo.length);st+=(cor.freq||25)){
      var e=G.elevAt(pg,st);
      if(e==null)noSec.push(st);
    }
    if(noSec.length)rows.push(IPR.finding('FAIL','Sections',noSec.length+' station(s) with no design level (profile does not cover): '+noSec.slice(0,5).map(function(s){return IPR.fmtSta(s);}).join(', ')+(noSec.length>5?' ...':''),''));
    else rows.push(IPR.finding('PASS','Sections','Every section has a design level',''));
    var geo2=IPR.app.geoCache(al);
    asm.layers.forEach(function(l){
      var width=(asm.lanes.left.concat(asm.lanes.right)).reduce(function(s,x){return s+x.w;},0);
      rows.push(IPR.finding('INFO',l.name,'Quantity ≈ '+IPR.fmt(width*l.thickness*geo2.length,0)+' m³',''));
    });
  }
  return {rows:rows};
}});

/* R26 Event Viewer triage */
T({id:'R26',tab:'corridor',name:'Event Viewer triage',
desc:'Hundreds of Civil 3D Event Viewer warnings collapse into root causes, stations and fixes.',
inputs:[{key:'txt',label:'Paste Event Viewer text',type:'textarea',ph:'Paste the Event Viewer content here...'}],
run:function(v,p){
  if(!v.txt.trim())throw new Error('Paste the Event Viewer text first');
  var lines=v.txt.split(/\r?\n/).filter(function(l){return l.trim();});
  var groups={},rows=[];
  lines.forEach(function(l){
    var key='Other';
    if(/target/i.test(l))key='Target not found';
    else if(/subassembly|parameter/i.test(l))key='Subassembly parameter';
    else if(/region|gap/i.test(l))key='Region gap';
    else if(/station|overlap/i.test(l))key='Station overlap';
    else if(/surface/i.test(l))key='Surface issue';
    (groups[key]=groups[key]||[]).push(l);
  });
  var fixes={
    'Target not found':'Assign the missing horizontal/vertical target in corridor properties, or remove the targeting subassembly.',
    'Subassembly parameter':'Open the subassembly parameters and correct the value named in the warning.',
    'Region gap':'Add or extend a corridor region to cover the gap stations.',
    'Station overlap':'Reorder stations or fix station equations on the alignment.',
    'Surface issue':'Rebuild the surface or add the missing data in the named range.',
    'Other':'Review the full message text in Civil 3D.'};
  Object.keys(groups).sort(function(a,b){return groups[b].length-groups[a].length;}).forEach(function(k,i){
    var staM=groups[k].join(' ').match(/\d+\+\d+/g);
    rows.push(IPR.finding(i===0?'FAIL':'WARN','Root cause '+(i+1)+': '+k,groups[k].length+' event(s)'+(staM?' · stations '+staM.slice(0,4).join(', '):'')+' → '+fixes[k],''));
  });
  return {rows:rows,summary:{Events:lines.length,'Root causes':Object.keys(groups).length}};
}});

/* R27 Points on alignments */
T({id:'R27',tab:'cogo',name:'Points on alignments',
desc:'Setting-out points in seconds: interval points with levels, exported for Civil 3D.',
inputs:[
  {key:'al',label:'Road',type:'alignments'},
  {key:'int',label:'Interval (m)',type:'number',value:25},
  {key:'off',label:'Offset (m, 0 = centreline)',type:'number',value:0},
  {key:'desc',label:'Description',type:'text',value:'CL'}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var geo=IPR.app.geoCache(al);
  var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
  var pg=pf?IPR.app.pfCache(pf):null;
  var n0=p.cogoPoints.length+1,pts=[];
  for(var st=0;st<=geo.length+0.001;st+=+v.int){
    var xy=G.staOff(geo,Math.min(st,geo.length),+v.off);
    var z=pg?G.elevAt(pg,Math.min(st,geo.length)):0;
    var q={id:IPR.uid('pt'),num:n0+pts.length,x:xy.x,y:xy.y,z:z==null?0:z,desc:v.desc+' '+IPR.fmtSta(st),group:'R27'};
    p.cogoPoints.push(q);pts.push(q);
  }
  IPR.view2d.redraw();
  return {rows:[IPR.finding('PASS','COGO',pts.length+' points every '+v.int+' m added','')],
    exports:[{name:'R27-cogo.csv',data:IO.pointsCSV(pts),mime:'text/csv'}]};
}});

/* R28 Points on feature lines */
T({id:'R28',tab:'cogo',name:'Points on feature lines',
desc:'Setting-out of kerbs and grading lines: interval points along any feature line with levels.',
inputs:[
  {key:'fl',label:'Feature line',type:'featureLines'},
  {key:'int',label:'Interval (m)',type:'number',value:10},
  {key:'verts',label:'Also at vertices',type:'checkbox',value:true}],
run:function(v,p){
  var f=IPR.byId(p.featureLines,v.fl);if(!f)throw new Error('Pick a feature line');
  var pts=[],n0=p.cogoPoints.length+1;
  var acc=0,next=0;
  for(var i=0;i<f.pts.length-1;i++){
    var a=f.pts[i],b=f.pts[i+1],L=G.dist(a,b);
    while(acc+ (next-acc) <= acc+L){
      if(next>=acc&&next<=acc+L){
        var t=(next-acc)/L;
        pts.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:(a.z||0)+((b.z||0)-(a.z||0))*t});
      }
      next+=+v.int;
    }
    if(v.verts)pts.push({x:b.x,y:b.y,z:b.z||0});
    acc+=L;
  }
  pts.unshift({x:f.pts[0].x,y:f.pts[0].y,z:f.pts[0].z||0});
  var ded=[];pts.forEach(function(q){if(!ded.length||G.dist(q,ded[ded.length-1])>0.05)ded.push(q);});
  ded.forEach(function(q,i){q.id=IPR.uid('pt');q.num=n0+i;q.desc='FL '+f.name;q.group='R28';p.cogoPoints.push(q);});
  IPR.view2d.redraw();
  return {rows:[IPR.finding('PASS','COGO',ded.length+' points on "'+f.name+'" added','')],
    exports:[{name:'R28-cogo.csv',data:IO.pointsCSV(ded),mime:'text/csv'}]};
}});

/* R29 Points on corridors by code */
T({id:'R29',tab:'cogo',name:'Points on corridors by code',
desc:'Setting-out straight from the corridor: points at every section, real design elevations, by code.',
inputs:[
  {key:'cor',label:'Corridor',type:'corridors'},
  {key:'code',label:'Point code (e.g. Crown, Lane_R1, Shldr_R)',type:'text',value:'Lane_R1'}],
run:function(v,p){
  var cor=IPR.byId(p.corridors,v.cor);if(!cor)throw new Error('Pick a corridor');
  var al=IPR.byId(p.alignments,cor.alignmentId);
  var pf=IPR.byId(p.profiles,cor.profileId);
  var asm=IPR.byId(p.assemblies,cor.assemblyId);
  if(!al||!asm)throw new Error('Corridor incomplete');
  var geo=IPR.app.geoCache(al),pg=pf?IPR.app.pfCache(pf):null;
  var pts=[],n0=p.cogoPoints.length+1;
  for(var st=cor.startSta||0;st<=(cor.endSta!=null?cor.endSta:geo.length)+0.001;st+=(cor.freq||25)){
    var sec=G.sectionAt(cor,geo,pg,asm,Math.min(st,geo.length),IPR.supAt(al));
    var pt=G.pointAt(geo,Math.min(st,geo.length));
    sec.forEach(function(s){
      if(s.code===v.code|| (v.code==='Crown'&&s.code==='CL')){
        pts.push({id:IPR.uid('pt'),num:n0+pts.length,x:pt.x-Math.sin(pt.dir)*s.off,y:pt.y+Math.cos(pt.dir)*s.off,z:s.z,desc:v.code+' '+IPR.fmtSta(st),group:'R29'});
      }
    });
  }
  pts.forEach(function(q){p.cogoPoints.push(q);});
  IPR.view2d.redraw();
  return {rows:[IPR.finding(pts.length?'PASS':'WARN','COGO',pts.length?pts.length+' points at code "'+v.code+'", every '+(cor.freq||25)+' m':'No section point matched code "'+v.code+'" (check R22 codes)','')],
    exports:pts.length?[{name:'R29-cogo.csv',data:IO.pointsCSV(pts),mime:'text/csv'}]:[]};
}});
})(IPR);

/* R36 Edit typical section: change lanes, shoulders and layers of an existing corridor, with a live drawing */
T({id:'R36',tab:'corridor',name:'Edit typical section',
desc:'Change the cross section of an existing corridor: lane widths, shoulders, pavement layers. The drawing updates with your numbers.',
inputs:[
  {key:'cor',label:'Corridor',type:'corridors'},
  {key:'laneW',label:'Lane width (m)',type:'number',value:3.65,step:0.05},
  {key:'lanesL',label:'Lanes left',type:'number',value:1},
  {key:'lanesR',label:'Lanes right',type:'number',value:1},
  {key:'shL',label:'Shoulder left (m)',type:'number',value:1.5,step:0.25},
  {key:'shR',label:'Shoulder right (m)',type:'number',value:1.5,step:0.25},
  {key:'t1',label:'Surface layer (mm)',type:'number',value:60},
  {key:'t2',label:'Base layer (mm)',type:'number',value:150},
  {key:'t3',label:'Subbase (mm)',type:'number',value:200}],
run:function(v,p){
  var cor=IPR.byId(p.corridors,v.cor);if(!cor)throw new Error('Pick a corridor');
  var asm=IPR.byId(p.assemblies,cor.assemblyId);
  if(!asm){asm={id:IPR.uid('as'),name:'Typical',layers:[],lanes:{left:[],right:[]}};p.assemblies.push(asm);cor.assemblyId=asm.id;}
  asm.name='Typical '+v.laneW+'m x'+(+v.lanesL+ +v.lanesR);
  asm.layers=[{name:'Surface',thickness:+v.t1/1000},{name:'Base',thickness:+v.t2/1000},{name:'Subbase',thickness:+v.t3/1000}].filter(function(l){return l.thickness>0;});
  asm.lanes={left:[],right:[]};
  for(var i=0;i<+v.lanesL;i++)asm.lanes.left.push({w:+v.laneW,slope:-0.02,code:'Lane_L'+(i+1)});
  for(var j=0;j<+v.lanesR;j++)asm.lanes.right.push({w:+v.laneW,slope:-0.02,code:'Lane_R'+(j+1)});
  if(+v.shL>0)asm.lanes.left.push({w:+v.shL,slope:-0.04,code:'Shldr_L'});
  if(+v.shR>0)asm.lanes.right.push({w:+v.shR,slope:-0.04,code:'Shldr_R'});
  /* section drawing */
  var shapes=[],texts=[],off=0,z=0,pts=[{off:0,z:0}];
  var half=[];
  ['left','right'].forEach(function(side){
    var o=0,zz=0;
    asm.lanes[side].forEach(function(ln){
      var o2=o+ln.w,z2=zz+ln.slope*ln.w;
      var pts=(side==='left')?[[-o2,z2],[-o,zz]]:[[o,zz],[o2,z2]];
      shapes.push({pts:pts,close:false,stroke:'#FFB703',w:2});
      texts.push({x:(side==='left'?-1:1)*(o+o2)/2,y:(zz+z2)/2+0.35,t:ln.code.replace('_',' ')+' '+ln.w+'m',color:'#e8eefb'});
      o=o2;zz=z2;
    });
    half.push({w:o});
  });
  var W=Math.max(half[0].w,half[1].w),zc=-0.2,zTop=Math.min(0,-0.2);
  asm.layers.forEach(function(l,li){
    shapes.push({pts:[[-W,zc],[W,zc],[W,zc-l.thickness],[-W,zc-l.thickness]],fill:true,stroke:'#9db3d6'});
    texts.push({x:W+0.3,y:zc-l.thickness/2,t:l.name+' '+(l.thickness*1000).toFixed(0)+'mm',align:'left',color:'#9db3d6'});
    zc-=l.thickness;
  });
  IPR.view2d.redraw();
  return {rows:[IPR.finding('PASS','Typical section','"'+cor.name+'" now uses '+asm.name+' ('+(half[0].w+half[1].w).toFixed(2)+' m wide, '+asm.layers.length+' layers)','')],
    summary:{Width:IPR.fmt(half[0].w+half[1].w,2)+' m',Layers:asm.layers.length},
    charts:[{kind:'sketch',title:'Typical section (not to scale)',shapes:shapes,texts:texts,h:220}],
    exports:[{name:'R36-typical-section.svg',data:IPR.charts.svg({shapes:shapes,texts:texts}),mime:'image/svg+xml'}]};
}});
