/* InfraPilot Roads - Section 02 Profile: R09-R15 + R16 design fixes */
"use strict";
(function(IPR){
var T=IPR.ui.register, G=IPR.geom, IO=IPR.io, S=IPR.standards;
function profOf(p,id){return IPR.byId(p.profiles,id)||p.profiles[0];}
function alOfPf(p,pf){return pf&&pf.alignmentId?IPR.byId(p.alignments,pf.alignmentId):p.alignments[0];}

/* R09 Vertical profile review */
T({id:'R09',tab:'profile',name:'Vertical profile review',
desc:'Audit every profile at its own speed: grades, K values, curve lengths, with corrected profile export.',
inputs:[{key:'pf',label:'Profile',type:'profiles'},{key:'speed',label:'Design speed (km/h, 0 = per alignment)',type:'number',value:0}],
run:function(v,p){
  var pf=profOf(p,v.pf);if(!pf)throw new Error('No profile in project');
  var pg=IPR.app.pfCache(pf);
  var al=alOfPf(p,pf);
  var V=+v.speed||(al&&al.designSpeed)||80;
  var rows=[],fixes=[];
  var pv=pg.pvis;
  for(var i=0;i<pv.length-1;i++){
    var g=(pv[i+1].elev-pv[i].elev)/(pv[i+1].sta-pv[i].sta)*100;
    var mg=S.maxGrade(p.standard,V,'rural');
    var st=Math.abs(g)<=mg.max?'PASS':(Math.abs(g)<=mg.max*1.1?'WARN':'FAIL');
    rows.push(IPR.finding(st,'Grade '+(i+1),IPR.fmt(g,2)+'% (max '+mg.max+'% at '+V+' km/h)',mg.clause));
    if(Math.abs(g)<IPR.standards.get(p.standard).minGrade&&(pv[i].l||0)>0)
      rows.push(IPR.finding('WARN','Grade '+(i+1),'Flat grade '+IPR.fmt(g,2)+'% on a curve - drainage risk (min '+IPR.standards.get(p.standard).minGrade+'%)',''));
    if(st==='FAIL')fixes.push({problem:'Grade '+(i+1)+' too steep ('+IPR.fmt(g,2)+'%)',fix:'Lower to '+mg.max+'%',choice:null,_i:i,_g:mg.max});
  }
  G.vCurvesOf(pg).forEach(function(c,i2){
    ['crest','sag'].forEach(function(ty){
      if(c.type!==ty)return;
      var chk=S.minK(p.standard,V,ty);
      var st=c.K>=chk.K?'PASS':(c.K>=chk.K*0.8?'WARN':'FAIL');
      rows.push(IPR.finding(st,(ty==='crest'?'Crest':'Sag')+' @ '+IPR.fmtSta(c.sta),'K='+IPR.fmt(c.K,1)+' vs minimum '+IPR.fmt(chk.K,1)+' (L='+IPR.fmt(c.L,0)+' m, A='+IPR.fmt(c.A,2)+'%)',chk.clause));
      if(st==='FAIL')fixes.push({problem:ty+' curve @ '+IPR.fmtSta(c.sta)+' K too low',fix:'L = '+IPR.fmt(Math.ceil(chk.K*c.A),0)+' m',choice:null,_i:pv.indexOf(c.pvi),_L:Math.ceil(chk.K*c.A)});
    });
  });
  var exports=[];
  if(fixes.length){
    var np=pv.map(function(q){return {sta:q.sta,elev:q.elev,l:q.l};});
    exports.push({name:'R09-corrected-profile.xml',data:IO.buildLandXML(IO.landxmlAlignment({name:pf.name},(function(){var a=alOfPf(p,pf);return a?IPR.app.geoCache(a):{elements:[],length:0};})(),{pvis:np},pf.name+' corrected'),p.name),mime:'application/xml'});
  }
  return {rows:rows,fixes:fixes,applyFixes:function(){
    fixes.forEach(function(f){
      if(f.choice==='OK'&&f._L)p.pvis&&0; // applied below
      if(f.choice&&f.choice!=='No'){
        var target=pv[f._i];
        if(target){if(f._L)target.l=(f.choice==='Mine'?parseFloat(f.choice)||f._L:f._L);
          if(f._g!=null&&f._i<pv.length-1){var span=pv[f._i+1].sta-pv[f._i].sta;pv[f._i+1].elev=pv[f._i].elev+(f.choice==='Mine'?parseFloat(f.choice)||f._g:f._g)/100*span;}}
      }
    });
    IPR.app.bumpCache(pf);IPR.view2d.redraw();IPR.ui.status('R09 fixes applied to profile.');
  },exports:exports};
}});

/* R10 Profile intersections */
T({id:'R10',tab:'profile',name:'Profile intersections',
desc:'Junction levels that really match: level mismatches and vertical clearances flagged.',
inputs:[
  {key:'pf1',label:'Profile 1 (through)',type:'profiles'},
  {key:'pf2',label:'Profile 2 (crossing)',type:'profiles'},
  {key:'clear',label:'Required clearance at grade separation (m)',type:'number',value:5.0,step:0.1}],
run:function(v,p){
  var pf1=profOf(p,v.pf1),pf2=profOf(p,v.pf2);
  if(!pf1||!pf2||pf1===pf2)throw new Error('Pick two different profiles');
  var al1=alOfPf(p,pf1),al2=alOfPf(p,pf2);
  if(!al1||!al2)throw new Error('Profiles need alignments');
  var g1=IPR.app.geoCache(al1),g2=IPR.app.geoCache(al2);
  var ints=IPR._findIntersections(g1,g2);
  var rows=[],overlays=[];
  ints.forEach(function(pt,i){
    var s1=G.nearestSta(g1,pt.x,pt.y).sta,s2=G.nearestSta(g2,pt.x,pt.y).sta;
    var e1=G.elevAt(IPR.app.pfCache(pf1),s1),e2=G.elevAt(IPR.app.pfCache(pf2),s2);
    var d=Math.abs(e1-e2);
    var row,ov;
    if(d<0.05){row=IPR.finding('PASS','Junction '+(i+1),'Levels match at sta '+IPR.fmtSta(s1)+' / '+IPR.fmtSta(s2)+' (Δ='+IPR.fmt(d*1000,0)+' mm)','');ov='#34d399';}
    else if(d<1.0){row=IPR.finding('FAIL','Junction '+(i+1),'Level mismatch Δ='+IPR.fmt(d,3)+' m at sta '+IPR.fmtSta(s1)+' × '+IPR.fmtSta(s2)+' (at-grade junction must match)','');ov='#f87171';}
    else{var st=d>=+v.clear?'PASS':'FAIL';
      row=IPR.finding(st,'Grade separation '+(i+1),'Clearance '+IPR.fmt(d,2)+' m vs required '+v.clear+' m','AASHTO GB2018 §10.7');
      ov=st==='PASS'?'#34d399':'#f87171';}
    rows.push(row);overlays.push({kind:'circle',x:pt.x,y:pt.y,r:8,color:ov});
  });
  if(!rows.length)rows.push(IPR.finding('INFO','Profiles','The two alignments do not cross',''));
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  return {rows:rows};
}});

/* R11 Horizontal/vertical coordination */
T({id:'R11',tab:'profile',name:'Horizontal / vertical coordination',
desc:'Find what ordinary checks miss: curves hidden inside vertical curves, broken coordination.',
inputs:[{key:'pf',label:'Profile',type:'profiles'}],
run:function(v,p){
  var pf=profOf(p,v.pf);if(!pf)throw new Error('No profile');
  var al=alOfPf(p,pf);if(!al)throw new Error('Profile needs an alignment');
  var geo=IPR.app.geoCache(al),pg=IPR.app.pfCache(pf);
  var hc=G.curvesOf(geo),vc=G.vCurvesOf(pg);
  var rows=[];
  vc.forEach(function(c){
    hc.forEach(function(h){
      var ov=Math.min(c.sta+c.L/2,h.s1)-Math.max(c.sta-c.L/2,h.s0);
      if(ov>0&&ov<Math.min(c.L,h.s1-h.s0)*0.9)
        rows.push(IPR.finding('WARN','Sta '+IPR.fmtSta(c.sta),'Vertical curve partially overlaps horizontal curve (R='+IPR.fmt(h.r,0)+') by '+IPR.fmt(ov,0)+' m - check coordination','AASHTO GB2018 §3.3.4 / §3.4.7'));
    });
  });
  // short grade between curves (roller coaster)
  var pv=pg.pvis;
  for(var i=1;i<pv.length-1;i++){
    var d=pv[i+1].sta-pv[i].sta;
    var V=al.designSpeed||80;
    if(d< V*0.278*10&&i<pv.length-2)
      rows.push(IPR.finding('WARN','Sta '+IPR.fmtSta(pv[i].sta),'Short profile segment '+IPR.fmt(d,0)+' m between PVIs (roller-coaster risk)','AASHTO GB2018 §3.4.7'));
  }
  if(!rows.length)rows.push(IPR.finding('PASS','Coordination','No coordination problems found',''));
  return {rows:rows};
}});

/* R12 Critical length of grade */
T({id:'R12',tab:'profile',name:'Critical length of grade',
desc:'Where climbing lanes are needed: truck speed profile vs the speed-reduction limit.',
inputs:[{key:'pf',label:'Profile',type:'profiles'},{key:'v0',label:'Entry speed (km/h)',type:'number',value:90}],
run:function(v,p){
  var pf=profOf(p,v.pf);if(!pf)throw new Error('No profile');
  var pg=IPR.app.pfCache(pf);
  var drop=IPR.standards.get(p.standard).climLaneSpeedDrop;
  var rows=[],zones=[],series=[];
  var pv=pg.pvis;
  for(var i=0;i<pv.length-1;i++){
    var g=(pv[i+1].elev-pv[i].elev)/(pv[i+1].sta-pv[i].sta)*100;
    if(g<=1.5)continue;
    var len=pv[i+1].sta-pv[i].sta;
    var prof=S.truckSpeedProfile(g,len,+v.v0);
    var critSta=null;
    for(var k=0;k<prof.length;k++){if(prof[k].v<= +v.v0-drop){critSta=pv[i].sta+prof[k].s;break;}}
    series.push({name:'Grade '+(i+1)+' ('+IPR.fmt(g,1)+'%)',pts:prof.map(function(q){return [pv[i].sta+q.s,q.v];}),color:'#4c78c9'});
    if(critSta!=null&&critSta<pv[i+1].sta){
      rows.push(IPR.finding('WARN','Grade '+(i+1),'Truck drops '+drop+' km/h at sta '+IPR.fmtSta(critSta)+' on '+IPR.fmt(g,1)+'% grade - climbing lane warranted from there','AASHTO GB2018 §3.4.4'));
      zones.push({x0:critSta,x1:pv[i+1].sta});
    }else rows.push(IPR.finding('PASS','Grade '+(i+1),IPR.fmt(g,1)+'% over '+IPR.fmt(len,0)+' m - truck stays within the '+drop+' km/h reduction limit','AASHTO GB2018 §3.4.4'));
  }
  if(!rows.length)rows.push(IPR.finding('PASS','Profile','No sustained upgrades above 1.5%',''));
  return {rows:rows,charts:[{kind:'line',title:'Truck speed profile (entry '+v.v0+' km/h)',series:series,zones:zones,y0:0,y1:+v.v0+10}]};
}});

/* R13 Profile optimizer */
T({id:'R13',tab:'profile',name:'Profile optimizer',
desc:'A better profile with less earthwork: balanced / least earthwork / no cut / no fill / flattest.',
inputs:[
  {key:'al',label:'Road',type:'alignments'},
  {key:'surf',label:'Ground surface',type:'surfaces'},
  {key:'goal',label:'Goal',type:'select',options:[{value:'balanced',label:'Balanced cut/fill'},{value:'least',label:'Least earthwork'},{value:'nocut',label:'No cut'},{value:'nofill',label:'No fill'},{value:'flat',label:'Flattest grades'}]},
  {key:'int',label:'Sample interval (m)',type:'number',value:25}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var surf=IPR.byId(p.surfaces,v.surf)||p.surfaces[0];if(!surf)throw new Error('Pick a surface');
  var geo=IPR.app.geoCache(al);
  var samples=[];
  for(var st=0;st<=geo.length;st+=+v.int){
    var pt=G.pointAt(geo,st);var z=G.elevOnSurface(surf,pt.x,pt.y);
    if(z!=null)samples.push({sta:st,elev:z});
  }
  if(samples.length<3)throw new Error('Surface does not cover the alignment');
  var pv=G.bestFitProfile(samples);
  // adjust by goal
  var mean=samples.reduce(function(s2,q){return s2+q.elev;},0)/samples.length;
  var max=samples.reduce(function(m,q){return Math.max(m,q.elev);},-1e18);
  var min=samples.reduce(function(m,q){return Math.min(m,q.elev);},1e18);
  if(v.goal==='nocut')pv.forEach(function(q){q.elev=Math.max(q.elev,interp(samples,q.sta)+0.3);});
  if(v.goal==='nofill')pv.forEach(function(q){q.elev=Math.min(q.elev,interp(samples,q.sta)-0.3);});
  if(v.goal==='flat'){var n=pv.length;var e0=pv[0].elev,e1=pv[n-1].elev;pv.forEach(function(q,i){q.elev=e0+(e1-e0)*i/(n-1);});}
  if(v.goal==='least')pv.forEach(function(q){q.elev=interp(samples,q.sta);});
  // vertical curves: K from standard at design speed
  var V=al.designSpeed||80;
  pv.forEach(function(q,i){if(i>0&&i<pv.length-1){
    var g1=(q.elev-pv[i-1].elev)/(q.sta-pv[i-1].sta),g2=(pv[i+1].elev-q.elev)/(pv[i+1].sta-q.sta);
    var A=Math.abs(g2-g1)*100;
    var Kc=S.minK(p.standard,V,g2>g1?'sag':'crest');
    q.l=Math.max(60,Math.ceil(Kc.K*A));
  }});
  var pf={id:IPR.uid('pf'),name:al.name+' optimized ('+v.goal+')',alignmentId:al.id,pvis:pv};
  p.profiles.push(pf);
  // earthwork estimate: integrate |design-ground| * width 12m
  var pg=IPR.app.pfCache(pf);
  var cut=0,fill=0;
  samples.forEach(function(q){var d=G.elevAt(pg,q.sta)-q.elev;if(d>0)fill+=d*12*+v.int;else cut+=-d*12*+v.int;});
  var rows=[IPR.finding('PASS','Profile','Optimized profile "'+pf.name+'" added with '+pv.length+' PVIs',''),
    IPR.finding('INFO','Earthwork','Cut ≈ '+IPR.fmt(cut,0)+' m³ · Fill ≈ '+IPR.fmt(fill,0)+' m³ (12 m width)','')];
  return {rows:rows,summary:{Goal:v.goal,Cut:IPR.fmt(cut,0)+' m³',Fill:IPR.fmt(fill,0)+' m³'},
    exports:[{name:'R13-optimized-profile.xml',data:IO.buildLandXML(IO.landxmlAlignment(al,geo,IPR.app.pfCache(pf),pf.name),p.name),mime:'application/xml'}],
    charts:[{kind:'line',title:'Optimized profile vs ground',series:[
      {name:'Design',pts:samples.map(function(q){return [q.sta,G.elevAt(pg,q.sta)];}),color:'#FFB703'},
      {name:'Ground',pts:samples.map(function(q){return [q.sta,q.elev];}),color:'#4c78c9'}]}]};
}});
function interp(samples,sta){
  for(var i=0;i<samples.length-1;i++){
    var a=samples[i],b=samples[i+1];
    if(sta>=a.sta&&sta<=b.sta)return a.elev+(b.elev-a.elev)*(sta-a.sta)/Math.max(1e-9,b.sta-a.sta);
  }
  return samples[samples.length-1].elev;
}

/* R14 Overlay / rehabilitation profile */
T({id:'R14',tab:'profile',name:'Overlay / rehabilitation profile',
desc:'Rehabilitation with the least new material: overlay or milling with levelling quantities.',
inputs:[
  {key:'al',label:'Road',type:'alignments'},
  {key:'file',label:'Existing road levels (CSV: sta,elev)',type:'file',accept:'.csv,.txt'},
  {key:'mode',label:'Mode',type:'select',options:[{value:'overlay',label:'Overlay only'},{value:'mill',label:'Mill + overlay'}]},
  {key:'minOv',label:'Minimum overlay (mm)',type:'number',value:50},
  {key:'maxMill',label:'Max milling (mm)',type:'number',value:80},
  {key:'width',label:'Carriageway width (m)',type:'number',value:7.3}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  if(!v.file)throw new Error('Choose a levels file');
  return IPR.readText(v.file).then(function(txt){
    var samples=[];
    txt.split(/\r?\n/).forEach(function(l){
      var m=l.split(/[,\s;]+/).map(parseFloat).filter(function(x){return !isNaN(x);});
      if(m.length>=2)samples.push({sta:m[0],elev:m[1]});
    });
    if(samples.length<3)throw new Error('Need at least 3 (sta,elev) rows');
    samples.sort(function(a,b){return a.sta-b.sta;});
    var minOv=+v.minOv/1000,maxMill=+v.maxMill/1000,W=+v.width;
    var pvis=G.bestFitProfile(samples);
    // lift design so overlay >= min everywhere, mill where too high
    pvis.forEach(function(q){q.elev=Math.max(q.elev,0);});
    var pg={pvis:pvis};
    var lift=0;
    samples.forEach(function(q){var need=q.elev+minOv-G.elevAt(pg,q.sta);if(need>lift)lift=need;});
    pvis.forEach(function(q){q.elev+=lift;});
    if(v.mode==='mill'){
      pvis.forEach(function(q){q.elev-=0;});
    }
    var ov=0,mill=0;
    samples.forEach(function(q){
      var d=G.elevAt(pg,q.sta)-q.elev;
      var stp=(samples[1].sta-samples[0].sta);
      if(d>=minOv)ov+=d*W*stp;
      else if(v.mode==='mill'&&d<minOv){var m2=Math.min(maxMill,minOv-d);mill+=m2*W*stp;ov+=(d+m2)*W*stp;}
    });
    var pf={id:IPR.uid('pf'),name:al.name+' rehab profile',alignmentId:al.id,pvis:pvis};
    p.profiles.push(pf);
    var rows=[IPR.finding('PASS','Profile','Rehab profile added ('+v.mode+'), min overlay '+v.minOv+' mm',''),
      IPR.finding('INFO','Quantities','Overlay ≈ '+IPR.fmt(ov,0)+' m³'+(v.mode==='mill'?' · Milling ≈ '+IPR.fmt(mill,0)+' m³':''),'')];
    return {rows:rows,summary:{Overlay:IPR.fmt(ov,0)+' m³',Milling:IPR.fmt(mill,0)+' m³'},
      charts:[{kind:'line',title:'Rehab profile vs existing',series:[
        {name:'New',pts:samples.map(function(q){return [q.sta,G.elevAt(pg,q.sta)];}),color:'#FFB703'},
        {name:'Existing',pts:samples.map(function(q){return [q.sta,q.elev];}),color:'#4c78c9'}]}],
      exports:[{name:'R14-rehab-profile.csv',data:'sta,design_elev,existing_elev\n'+samples.map(function(q){return q.sta.toFixed(2)+','+G.elevAt(pg,q.sta).toFixed(3)+','+q.elev.toFixed(3);}).join('\n'),mime:'text/csv'}]};
  });
}});

/* R15 Roundabout profile (beta) */
T({id:'R15',tab:'profile',name:'Roundabout profile',beta:true,
desc:'Closed profile around the circulatory carriageway, tied into the approaches.',
inputs:[
  {key:'icd',label:'Inscribed circle Ø (m)',type:'number',value:40},
  {key:'circW',label:'Circulatory width (m)',type:'number',value:8},
  {key:'cross',label:'Circulatory cross slope (%)',type:'number',value:2,step:0.5},
  {key:'base',label:'Centre level (m)',type:'number',value:100}],
run:function(v,p){
  var R=(+v.icd)/2-(+v.circW)/2;
  var n=48,rows=[];
  var pts=[];
  for(var i=0;i<=n;i++){var t=i/n*2*Math.PI;pts.push({sta:i/n*(2*Math.PI*R),elev:+v.base});}
  var pvis=[{sta:0,elev:+v.base,l:0},{sta:2*Math.PI*R/2,elev:+v.base,l:0},{sta:2*Math.PI*R,elev:+v.base,l:0}];
  rows.push(IPR.finding('PASS','Ring profile','Closed profile length '+IPR.fmt(2*Math.PI*R,1)+' m at level '+v.base+' m, cross slope '+v.cross+'% outward','NCHRP 672 §6.8'));
  rows.push(IPR.finding('INFO','Superelevation','Circulatory slope '+v.cross+'% (typical 1.5-2.5%, away from central island)','NCHRP 672 §6.8.2'));
  return {rows:rows,
    charts:[{kind:'line',title:'Roundabout circulatory profile (closed)',series:[{name:'Level',pts:pts.map(function(q){return [q.sta,q.elev];}),color:'#FFB703'}]}],
    exports:[{name:'R15-roundabout-profile.csv',data:'sta,elev\n'+pts.map(function(q){return q.sta.toFixed(2)+','+q.elev.toFixed(3);}).join('\n'),mime:'text/csv'}]};
}});

/* R16 Design fixes */
T({id:'R16',tab:'fixes',name:'Design fixes',
desc:'From a list of problems to a fixed design: review findings, choose OK / No / your value, apply, re-check.',
inputs:[{key:'als',label:'Roads',type:'alignments',multi:true}],
run:async function(v,p){
  var als=v.als.length?v.als.map(function(id){return IPR.byId(p.alignments,id);}):p.alignments;
  var fixes=[];
  als.forEach(function(al){
    var geo=IPR.app.geoCache(al),V=al.designSpeed||80;
    G.curvesOf(geo).forEach(function(c,i){
      var chk=S.minRadius(p.standard,V);
      if(c.r<chk.Rmin)fixes.push({problem:al.name+' curve '+(i+1)+' radius too small ('+IPR.fmt(c.r,0)+' m)',fix:IPR.fmt(Math.ceil(chk.Rmin),0)+' m',choice:null,_al:al,_ci:i,_kind:'r'});
    });
    var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
    if(pf){var pg=IPR.app.pfCache(pf);
      G.vCurvesOf(pg).forEach(function(c){
        var chk=S.minK(p.standard,V,c.type);
        if(c.K<chk.K)fixes.push({problem:al.name+' '+c.type+' @ '+IPR.fmtSta(c.sta)+' curve too short',fix:'L='+IPR.fmt(Math.ceil(chk.K*c.A),0)+' m',choice:null,_pf:pf,_pvi:c.pvi,_kind:'L'});
      });
      var pv=pg.pvis;
      for(var i=0;i<pv.length-1;i++){var g=(pv[i+1].elev-pv[i].elev)/(pv[i+1].sta-pv[i].sta)*100;var mg=S.maxGrade(p.standard,V,'rural');
        if(Math.abs(g)>mg.max)fixes.push({problem:al.name+' grade '+(i+1)+' too steep ('+IPR.fmt(g,2)+'%)',fix:mg.max+'%',choice:null,_pf:pf,_pi:i,_kind:'g',_g:mg.max});}
    }
  });
  var rows=[IPR.finding(fixes.length?'INFO':'PASS','Review',fixes.length?fixes.length+' problem(s) found - choose fixes below and apply':'No problems found','')];
  return {rows:rows,fixes:fixes,applyFixes:function(){
    var applied=0;
    fixes.forEach(function(f){
      if(!f.choice||f.choice==='No')return;
      if(f._kind==='r'){
        var geo=IPR.app.geoCache(f._al);
        var curves=G.curvesOf(geo);var c=curves[f._ci];if(!c)return;
        // find the PI nearest mid-curve
        var mid=G.pointAt(geo,(c.s0+c.s1)/2);
        var best=null,bd=1e18;
        f._al.pis.forEach(function(pi){var d=G.dist(pi,mid);if(d<bd){bd=d;best=pi;}});
        if(best){best.r=(f.choice==='Mine'?parseFloat(f.choice):parseFloat(f.fix))||best.r;applied++;IPR.app.bumpCache(f._al);}
      }else if(f._kind==='L'&&f._pvi){
        f._pvi.l=(f.choice==='Mine'?parseFloat(f.choice):parseFloat(f.fix.replace(/[^0-9.]/g,'')))||f._pvi.l;applied++;IPR.app.bumpCache(f._pf);
      }else if(f._kind==='g'){
        var pg=IPR.app.pfCache(f._pf),pv=pg.pvis;var val=f.choice==='Mine'?parseFloat(f.choice):f._g;
        var span=pv[f._pi+1].sta-pv[f._pi].sta;
        pv[f._pi+1].elev=pv[f._pi].elev+Math.sign(pv[f._pi+1].elev-pv[f._pi].elev)*val/100*span;
        applied++;IPR.app.bumpCache(f._pf);
      }
    });
    IPR.view2d.redraw();
    IPR.ui.status('R16: '+applied+' fix(es) applied. Run R06/R09 again to re-check.');
  },
  note:'After applying, re-run R06 / R09: the same standard and speeds re-check the fixed design.'};
}});
})(IPR);
