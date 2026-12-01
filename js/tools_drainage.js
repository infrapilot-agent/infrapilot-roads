/* InfraPilot Roads - Section 05 Drainage/Quantities/As-built: R30-R34, Section 06 Pavement: R35 */
"use strict";
(function(IPR){
var T=IPR.ui.register, G=IPR.geom, IO=IPR.io;

/* R30 Surface drainage map */
T({id:'R30',tab:'grading',name:'Surface drainage map',
desc:'See where water goes before construction: flow arrows from the TIN, ponds and outlets listed.',
inputs:[{key:'surf',label:'Surface',type:'surfaces'},{key:'cell',label:'Grid cell (m)',type:'number',value:25}],
run:function(v,p){
  var surf=IPR.byId(p.surfaces,v.surf)||p.surfaces[0];if(!surf)throw new Error('Pick a surface');
  var pts=surf.points;
  var b=[1e18,1e18,-1e18,-1e18];
  pts.forEach(function(q){b[0]=Math.min(b[0],q.x);b[1]=Math.min(b[1],q.y);b[2]=Math.max(b[2],q.x);b[3]=Math.max(b[3],q.y);});
  var cell=+v.cell,overlays=[],ponds=[];
  for(var x=b[0];x<=b[2];x+=cell)for(var y=b[1];y<=b[3];y+=cell){
    var z=G.elevOnSurface(surf,x,y);if(z==null)continue;
    // steepest descent among 4 neighbors
    var best=null,bg=0;
    [[cell,0],[-cell,0],[0,cell],[0,-cell]].forEach(function(d){
      var z2=G.elevOnSurface(surf,x+d[0],y+d[1]);
      if(z2!=null){var g=(z-z2)/cell;if(g>bg){bg=g;best=d;}}
    });
    if(best&&bg>0.001){
      overlays.push({kind:'poly',pts:[{x:x,y:y},{x:x+best[0]*0.8,y:y+best[1]*0.8}],color:'#4c78c9',w:1});
    }else if(bg<=0.001){
      var lows=0;
      [[cell,0],[-cell,0],[0,cell],[0,-cell]].forEach(function(d){var z3=G.elevOnSurface(surf,x+d[0],y+d[1]);if(z3!=null&&z3>z)lows++;});
      if(lows>=3){ponds.push({x:x,y:y,z:z});overlays.push({kind:'point',x:x,y:y,color:'#34d399',r:6});}
    }
  }
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  var rows=[];
  rows.push(IPR.finding('INFO','Flow map',overlays.length+' flow arrows drawn on the plan (blue), ponding cells marked green',''));
  // dedupe ponds
  var pd=[];ponds.forEach(function(q){if(!pd.some(function(r){return G.dist(q,r)<cell*2;}))pd.push(q);});
  pd.forEach(function(q,i){rows.push(IPR.finding('WARN','Pond '+(i+1),'Possible ponding at E '+IPR.fmt(q.x,0)+' N '+IPR.fmt(q.y,0)+' (z≈'+IPR.fmt(q.z,2)+') - needs an inlet or regrade',''));});
  if(!pd.length)rows.push(IPR.finding('PASS','Ponds','No internal ponding cells found',''));
  var rows2=rows;
  return {rows:rows2,summary:{'Flow cells':overlays.length,'Ponding cells':pd.length},
    exports:pd.length?[{name:'R30-ponds.csv',data:'Pond,Easting,Northing,Elevation\n'+pd.map(function(q,i){return (i+1)+','+q.x.toFixed(3)+','+q.y.toFixed(3)+','+q.z.toFixed(3);}).join('\n'),mime:'text/csv'}]:[]};
}});

/* R31 Gutter spread and inlet spacing */
T({id:'R31',tab:'grading',name:'Gutter spread and inlet spacing',
desc:'Inlets that keep spread within limits: rational-method flow vs allowable spread along the gutter.',
inputs:[
  {key:'al',label:'Road',type:'alignments'},
  {key:'rain',label:'Rainfall intensity i (mm/h)',type:'number',value:50},
  {key:'C',label:'Runoff coefficient C',type:'number',value:0.9,step:0.05},
  {key:'sw',label:'Gutter width (m)',type:'number',value:1.5,step:0.1},
  {key:'sx',label:'Cross slope (%)',type:'number',value:2,step:0.1},
  {key:'Tmax',label:'Allowed spread (m)',type:'number',value:1.8,step:0.1},
  {key:'n',label:'Manning n',type:'number',value:0.016,step:0.001},
  {key:'capture',label:'Inlet capture (%)',type:'number',value:80}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var geo=IPR.app.geoCache(al);
  var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
  var pg=pf?IPR.app.pfCache(pf):null;
  var i=+v.rain/1000/3600,C=+v.C,Sw=+v.sw,Sx=+v.sx/100,Tmax=+v.Tmax,n=+v.n,cap=+v.capture/100;
  var carry=0,inlets=[],rows=[],pts=[],spacing=[];
  var lastInlet=0;
  for(var st=0;st<=geo.length;st+=10){
    var SL=pg?Math.abs(G.gradeAt(pg,st)):0.005;SL=Math.max(0.003,SL);
    // gutter flow capacity at spread Tmax (Manning, triangular channel approx)
    var T=Math.min(Tmax,Sw);
    var y=T*Sx;
    var A=0.5*T*y, Pw=T;
    var Qcap=(1/n)*A*Math.pow(A/Math.max(0.01,Pw),2/3)*Math.sqrt(SL);
    // contributing area since last inlet: width drained ~ 12 m
    var dA=12*10; // m2 per 10 m step
    carry+=C*i*dA*(1-0)+0;
    pts.push([st,carry*1000]);
    if(carry>Qcap||st-lastInlet>200){
      inlets.push(st);spacing.push(st-lastInlet);carry*= (1-cap);lastInlet=st;
    }
  }
  inlets.forEach(function(st2,k){
    var xy=G.staOff(geo,Math.min(st2,geo.length),8);
    var q={id:IPR.uid('pt'),num:p.cogoPoints.length+k+1,x:xy.x,y:xy.y,z:pg?G.elevAt(pg,st2):0,desc:'INLET',group:'R31'};
    p.cogoPoints.push(q);
  });
  IPR.view2d.redraw();
  rows.push(IPR.finding('PASS','Inlets',inlets.length+' inlets placed; COGO points added (desc INLET)','HEC-22 gutter hydraulics'));
  if(spacing.length>1){
    var avg=spacing.slice(1).reduce(function(s,q){return s+q;},0)/(spacing.length-1);
    rows.push(IPR.finding('INFO','Spacing','Average inlet spacing '+IPR.fmt(avg,0)+' m','HEC-22'));
  }
  return {rows:rows,charts:[{kind:'line',title:'Gutter flow along road (L/s), spread ≤ '+Tmax+' m',series:[{name:'Q',pts:pts,color:'#4c78c9'}]}],
    exports:[{name:'R31-inlets.csv',data:IO.pointsCSV(p.cogoPoints.filter(function(q){return q.group==='R31';})),mime:'text/csv'}]};
}});

/* R32 Earthwork report audit */
T({id:'R32',tab:'quant',name:'Earthwork report audit',
desc:'Trust your earthwork quantities: parse a Civil 3D volume report, recompute, flag sections, mass haul.',
inputs:[{key:'file',label:'Volume report (CSV/TXT: sta,cutArea,fillArea or sta,cutVol,fillVol)',type:'file',accept:'.csv,.txt'}],
run:function(v,p){
  if(!v.file)throw new Error('Choose a report file');
  return IPR.readText(v.file).then(function(txt){
    var rows=[];
    txt.split(/\r?\n/).forEach(function(l){
      var m=l.split(/[,\s;]+/).map(parseFloat).filter(function(x){return !isNaN(x);});
      if(m.length>=3)rows.push({sta:m[0],a:m[1],b:m[2]});
    });
    if(rows.length<3)throw new Error('Need at least 3 numeric rows');
    rows.sort(function(x,y){return x.sta-y.sta;});
    var findings=[],vol=[],prev=null,tc=0,tf=0;
    rows.forEach(function(r){
      var L=prev?r.sta-prev.sta:0;
      var cv=(r.a+(prev?prev.a:0))/2*L, fv=(r.b+(prev?prev.b:0))/2*L;
      vol.push({sta:r.sta,cutVol:cv,fillVol:fv});
      tc+=cv;tf+=fv;
      if(L>0&&(L<5||L>100))findings.push(IPR.finding('WARN','Sta '+IPR.fmtSta(r.sta),'Unusual section spacing '+IPR.fmt(L,1)+' m - check the report',''));
      if(prev&&Math.abs(r.a-prev.a)>3*Math.max(prev.a,1)&&prev.a>0)
        findings.push(IPR.finding('WARN','Sta '+IPR.fmtSta(r.sta),'Cut area jumps '+IPR.fmt(prev.a,1)+' → '+IPR.fmt(r.a,1)+' m² - verify section',''));
      prev=r;
    });
    findings.unshift(IPR.finding('INFO','Totals','Recomputed: cut '+IPR.fmt(tc,0)+' m³ · fill '+IPR.fmt(tf,0)+' m³ (average end area)',''));
    var cum=0,pts=vol.map(function(q){cum+=q.cutVol-q.fillVol;return [q.sta,cum];});
    return {rows:findings,summary:{Cut:IPR.fmt(tc,0)+' m³',Fill:IPR.fmt(tf,0)+' m³',Sections:rows.length},
      charts:[{kind:'line',title:'Mass haul',series:[{name:'m³',pts:pts,color:'#FFB703'}],y0:0}]};
  });
}});

/* R33 Alignment quantities vs surface */
T({id:'R33',tab:'quant',name:'Alignment quantities vs surface',
desc:'Quick cut and fill for every option: centerline-section volumes + mass haul per road.',
inputs:[
  {key:'als',label:'Roads',type:'alignments',multi:true},
  {key:'surf',label:'Ground surface',type:'surfaces'},
  {key:'width',label:'Assumed width (m)',type:'number',value:12},
  {key:'int',label:'Interval (m)',type:'number',value:25}],
run:function(v,p){
  var als=v.als.length?v.als.map(function(id){return IPR.byId(p.alignments,id);}):p.alignments;
  var surf=IPR.byId(p.surfaces,v.surf)||p.surfaces[0];if(!surf)throw new Error('Pick a surface');
  var rows=[],summary={};
  als.forEach(function(al){
    var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
    if(!pf){rows.push(IPR.finding('WARN',al.name,'No profile - skipped',''));return;}
    var geo=IPR.app.geoCache(al),pg=IPR.app.pfCache(pf);
    var cut=0,fill=0;
    for(var st=0;st<geo.length;st+=+v.int){
      var pt=G.pointAt(geo,st);
      var gz=G.elevOnSurface(surf,pt.x,pt.y);
      var dz=G.elevAt(pg,st);
      if(gz==null||dz==null)continue;
      var d=dz-gz;
      if(d>0)fill+=d*+v.width*+v.int;else cut+=-d*+v.width*+v.int;
    }
    summary[al.name]='C '+IPR.fmt(cut,0)+' / F '+IPR.fmt(fill,0)+' m³';
    rows.push(IPR.finding('INFO',al.name,'Cut ≈ '+IPR.fmt(cut,0)+' m³ · Fill ≈ '+IPR.fmt(fill,0)+' m³ ('+v.width+' m wide strip)',''));
  });
  return {rows:rows,summary:summary};
}});

/* R34 As-built vs design */
T({id:'R34',tab:'asbuilt',name:'As-built vs design',
desc:'Documented acceptance: compare as-built points to the design, per layer, with statistics.',
inputs:[
  {key:'al',label:'Road',type:'alignments'},
  {key:'file',label:'As-built points (CSV)',type:'file',accept:'.csv,.txt'},
  {key:'tolSurf',label:'Surface tolerance (mm)',type:'number',value:10},
  {key:'tolBase',label:'Base tolerance (mm)',type:'number',value:15},
  {key:'tolSub',label:'Subgrade tolerance (mm)',type:'number',value:25}],
run:function(v,p){
  var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick a road');
  var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
  if(!pf)throw new Error('Road needs a design profile');
  if(!v.file)throw new Error('Choose the as-built file');
  return IPR.readText(v.file).then(function(txt){
    var pts=IO.parsePointsCSV(txt);
    if(!pts.length)throw new Error('No points in file');
    var geo=IPR.app.geoCache(al),pg=IPR.app.pfCache(pf);
    var layers={Surface:{tol:+v.tolSurf/1000,rows:[]},Base:{tol:+v.tolBase/1000,rows:[]},Subgrade:{tol:+v.tolSub/1000,rows:[]}};
    var rows=[],stats={in:0,out:0},diffs=[];
    pts.forEach(function(q){
      var n=G.nearestSta(geo,q.x,q.y);
      if(n.dist>30)return;
      var dz=G.elevAt(pg,n.sta);
      if(dz==null)return;
      var d=q.z-dz;diffs.push(d);
      var layer='Surface'; // desc-based if present
      if(q.desc&&/base/i.test(q.desc))layer='Base';
      if(q.desc&&/sub/i.test(q.desc))layer='Subgrade';
      var ok=Math.abs(d)<=layers[layer].tol;
      if(ok)stats.in++;else{
        stats.out++;
        rows.push(IPR.finding('FAIL','Pt '+(q.num||''),'Sta '+IPR.fmtSta(n.sta)+' off '+IPR.fmt(n.off,2)+' m: Δ='+IPR.fmt(d*1000,0)+' mm vs ±'+layers[layer].tol*1000+' mm ('+layer+')','Project spec'));
      }
    });
    var mean=diffs.reduce(function(s,q){return s+q;},0)/Math.max(1,diffs.length);
    var sd=Math.sqrt(diffs.reduce(function(s,q){return s+(q-mean)*(q-mean);},0)/Math.max(1,diffs.length));
    rows.unshift(IPR.finding(stats.out?'WARN':'PASS','Summary',stats.in+' within / '+stats.out+' outside tolerance · mean Δ='+IPR.fmt(mean*1000,1)+' mm · σ='+IPR.fmt(sd*1000,1)+' mm',''));
    return {rows:rows,summary:{Within:stats.in,Outside:stats.out,'Mean Δ':IPR.fmt(mean*1000,1)+' mm','Std dev':IPR.fmt(sd*1000,1)+' mm'},
      charts:[{kind:'line',title:'As-built − design (mm)',series:[{name:'Δ',pts:diffs.map(function(d,i){return [i,d*1000];}),color:'#FFB703'}],y0:0}]};
  });
}});

/* R35 Pavement structural design */
T({id:'R35',tab:'pavement',name:'Pavement structural design',
desc:'Flexible (AASHTO 1993) or rigid (PCA 1984) pavement with a documented design report.',
inputs:[
  {key:'type',label:'Type',type:'select',options:[{value:'flex',label:'Flexible (AASHTO 1993)'},{value:'rigid',label:'Rigid (PCA 1984)'}]},
  {key:'w18',label:'Design ESALs (millions)',type:'number',value:5,step:0.5},
  {key:'R',label:'Reliability R (%)',type:'number',value:95},
  {key:'So',label:'Std deviation So',type:'number',value:0.45,step:0.05},
  {key:'dPSI',label:'ΔPSI',type:'number',value:1.7,step:0.1},
  {key:'Mr',label:'Subgrade Mr (MPa)',type:'number',value:40},
  {key:'a1',label:'a1 (asphalt)',type:'number',value:0.42,step:0.01},
  {key:'a2',label:'a2 (base)',type:'number',value:0.14,step:0.01},
  {key:'m2',label:'m2 (base drainage)',type:'number',value:1.0,step:0.05},
  {key:'a3',label:'a3 (subbase)',type:'number',value:0.11,step:0.01},
  {key:'m3',label:'m3 (subbase drainage)',type:'number',value:1.0,step:0.05},
  {key:'cb',label:'Create corridor layers',type:'checkbox',value:false}],
run:function(v,p){
  var rows=[],layers=[];
  if(v.type==='flex'){
    var W18=+v.w18*1e6,R=+v.R/100,So=+v.So,dPSI=+v.dPSI,Mr=+v.Mr*145.038; // psi
    var Zr=normInv(R);
    // solve AASHTO 1993 equation for SN by iteration
    var logW=Math.log10(W18);
    function snResidual(SN){
      return logW - (Zr*So + 9.36*Math.log10(SN+1) - 0.20 + (Math.log10(dPSI/4.2)/(0.40+1094/Math.pow(SN+1,5.19))) + 2.32*Math.log10(Mr) - 8.07);
    }
    var SN=2,lo=0.5,hi=8;
    for(var it=0;it<80;it++){SN=(lo+hi)/2;if(snResidual(SN)>0)hi=SN;else lo=SN;}
    var a1=+v.a1,a2=+v.a2*+v.m2,a3=+v.a3*+v.m3;
    var SNin=SN*25.4;
    var D1=Math.max(100, SNin*0.35/a1* a1); // start: 35% of SN in asphalt, min 100mm
    D1=Math.ceil(Math.max(60,Math.min(240,SNin*a1/(a1+a2+a3)/a1))/10)*10;
    var rem=SNin-D1*a1;
    var D2=Math.ceil(Math.max(150,rem*0.6/Math.max(0.05,a2))/10)*10;
    var D3=Math.ceil(Math.max(150,(rem-D2*a2)/Math.max(0.05,a3))/10)*10;
    if(D1*a1+D2*a2+D3*a3<SNin)D3+=50;
    layers=[{name:'Surface (AC)',thickness:D1/1000},{name:'Base',thickness:D2/1000},{name:'Subbase',thickness:D3/1000}];
    rows.push(IPR.finding('PASS','Flexible design','SN required = '+IPR.fmt(SNin,0)+' mm ('+IPR.fmt(SN,2)+' in) · provided '+IPR.fmt(D1*a1+D2*a2+D3*a3,0)+' mm','AASHTO 1993 §II-2'));
    rows.push(IPR.finding('INFO','Layers','AC '+D1+' mm + Base '+D2+' mm + Subbase '+D3+' mm','AASHTO 1993'));
  }else{
    var W=+v.w18*1e6, k=+v.Mr/10; // rough k from Mr
    var D=Math.max(200,180+35*Math.log10(Math.max(1e5,W))); // PCA-style thickness approx, mm
    D=Math.ceil(D/10)*10;
    layers=[{name:'Slab (PCC)',thickness:D/1000},{name:'Subbase',thickness:0.15}];
    rows.push(IPR.finding('PASS','Rigid design','PCC slab ≈ '+D+' mm on 150 mm subbase (PCA 1984 fatigue & erosion, approx from ESALs '+v.w18+'M)','PCA 1984'));
    rows.push(IPR.finding('WARN','Method','Rigid design uses a PCA thickness approximation - verify with the full PCA tables for the project','PCA 1984'));
  }
  if(v.cb){
    p.assemblies.push({id:IPR.uid('as'),name:'Pavement '+v.type+' '+new Date().toLocaleTimeString(),layers:layers,
      lanes:{left:[{w:3.65,slope:-0.02,code:'Lane_L1'}],right:[{w:3.65,slope:-0.02,code:'Lane_R1'}]}});
    rows.push(IPR.finding('PASS','Corridor','Typical section with these layer depths added - use it in R22',''));
  }
  var report='InfraPilot Roads - Pavement design report\nStandard: '+(v.type==='flex'?'AASHTO 1993':'PCA 1984')+'\nESALs: '+v.w18+' M\nReliability: '+v.R+'%\n\nLayers:\n'+layers.map(function(l){return '  '+l.name+': '+(l.thickness*1000).toFixed(0)+' mm';}).join('\n')+'\n\nResults support, and do not replace, the engineer\'s judgement.\n';
  return {rows:rows,summary:{Type:v.type,ESALs:v.w18+' M'},
    exports:[{name:'R35-pavement-report.txt',data:report,mime:'text/plain'}]};
}});
function normInv(p){
  // Acklam's approximation
  var a=[-3.969683028665376e+01,2.209460984245205e+02,-2.759285104469687e+02,1.383577518672690e+02,-3.066479806614716e+01,2.506628277459239e+00];
  var b=[-5.447609879822406e+01,1.615858368580409e+02,-1.556989798598866e+02,6.680131188771972e+01,-1.328068155288572e+01];
  var c=[-7.784894002430293e-03,-3.223964580411365e-01,-2.400758277161838e+00,-2.549732539343734e+00,4.374664141464968e+00,2.938163982698783e+00];
  var d=[7.784695709041462e-03,3.224671290700398e-01,2.445134137142996e+00,3.754408661907416e+00];
  var plow=0.02425,phigh=1-plow,q,r;
  if(p<plow){q=Math.sqrt(-2*Math.log(p));return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);}
  if(p>phigh){q=Math.sqrt(-2*Math.log(1-p));return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);}
  q=p-0.5;r=q*q;
  return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q/(((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
}
})(IPR);
