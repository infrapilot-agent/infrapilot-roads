/* InfraPilot Roads - Structures batch 2: S18 pier, S19 abutment, S20 box culvert reinforcement, S21 overlay.
   Preliminary screening calculators. Results must be checked against the governing code by the engineer of record. */
"use strict";
(function(IPR){
var T=IPR.ui.register,F=IPR.fmt,U=IPR.sUtil;
function N(x){return +x;}
var svgExport=U.svgExport,csv=U.csv;

/* ---------- wire placed structures into S02, S04, S14 ---------- */
function wire(id,type,pick,write){
  var t=IPR.ui.tools.filter(function(x){return x.id===id;})[0];
  if(!t)return;
  t.inputs.unshift({key:'obj',label:'Placed '+type+' (optional)',type:'objects',objFilter:type,allowEmpty:true});
  var run=t.run;
  t.run=function(v,p){
    var obj=v.obj?IPR.byId((p||IPR.app.project).objects||[],v.obj):null;
    var vv=Object.assign({},v);
    if(obj)pick(vv,obj,p||IPR.app.project);
    var res=run.call(t,vv,p);
    if(obj&&res){
      if(write)write(obj,vv,res);
      res.rows=(res.rows||[]);
      res.rows.unshift(IPR.finding('INFO','Placed '+type,'Sized for "'+(obj.name||type)+'"'+(obj.sta!=null?' at '+IPR.fmtSta(obj.sta):'')+'. The object on the plan was updated with the result.',''));
    }
    return res;
  };
}
wire('S02','culvert',function(v,o,p){
  var al=IPR.byId(p.alignments,o.alignmentId);
  var cw=36;
  v.L=Math.max(N(v.rw)+2*(N(v.fill)*1.5+1),12);
  var m=String(o.size||'').split('x');
},function(o,v,res){
  var s=res&&res.summary&&res.summary['Clear size'];
  var nb=res&&res.summary&&res.summary['Barrels'];
  if(s){var m=String(s).split(' x ');if(m.length===2){o.size=(parseFloat(m[0])+'x'+parseFloat(m[1]));o.barrels=nb;}}
});
wire('S04','bridge',function(v,o){if(o.span)v.len=o.span;if(o.width&&N(v.lanes)>0){/* keep deck inputs */}},function(o,v){o.span=N(v.len);});
wire('S14','bridge',function(v,o){if(o.span)v.W=o.span;});

/* ---------- S18 Pier screening ---------- */
T({id:'S18',tab:'bridge',name:'Pier design (column screening)',
desc:'Circular or rectangular pier columns: factored axial and moment, slenderness and moment magnification, estimated reinforcement ratio and bar count.',
inputs:[
 {key:'obj',label:'Placed bridge (optional)',type:'objects',objFilter:'bridge',allowEmpty:true},
 {key:'shape',label:'Column section',type:'select',options:[{value:'circ',label:'Circular'},{value:'rect',label:'Rectangular (wall)'}],value:'circ'},
 {key:'d',label:'Diameter / thickness (m)',type:'number',value:1.2,step:0.1},
 {key:'bw',label:'Width across bent (rect, m)',type:'number',value:6,step:0.5},
 {key:'nc',label:'Columns in bent',type:'number',value:2},
 {key:'H',label:'Clear height cap to footing (m)',type:'number',value:7,step:0.5},
 {key:'DL',label:'Dead load axial total (kN)',type:'number',value:8000,step:100},
 {key:'LL',label:'Live load axial total (kN)',type:'number',value:3000,step:100},
 {key:'Ml',label:'Longitudinal moment total (kNm)',type:'number',value:1200,step:50},
 {key:'Mt',label:'Transverse moment total (kNm)',type:'number',value:800,step:50},
 {key:'fck',label:'Concrete fck (MPa)',type:'number',value:35,step:5},
 {key:'fy',label:'Steel fy (MPa)',type:'number',value:420,step:20}],
run:function(v){
  var nc=Math.max(1,Math.round(N(v.nc))),H=N(v.H),fck=N(v.fck),fy=N(v.fy);
  var Nu=(1.25*N(v.DL)+1.75*N(v.LL))/nc;
  var Mu=Math.sqrt(Math.pow(1.25*N(v.Ml),2)+Math.pow(1.25*N(v.Mt),2))/nc;
  var Ag,d,r,Ig;
  if(v.shape==='circ'){d=N(v.d);Ag=Math.PI*d*d/4;r=d/4;Ig=Math.PI*Math.pow(d,4)/64;}
  else{d=N(v.d);Ag=d*N(v.bw);r=d/Math.sqrt(12);Ig=N(v.bw)*Math.pow(d,3)/12;}
  var Ec=4700*Math.sqrt(fck); // MPa
  var slend=H/r;
  var short=slend<=34;
  var EI=Ec*1e3*0.7*Ig; // kN·m², cracked 0.7Ig
  var Ncr=Math.PI*Math.PI*EI/Math.pow(H,2);
  var delta=Math.max(1,1/(1-Nu/Math.max(Ncr,1e-6)));
  delta=Math.min(delta,3);
  var Mc=Mu*delta;
  /* iterate reinforcement ratio with a linear interaction approximation between
     pure axial capacity and pure flexural capacity */
  function caps(rho){
    var Ast=rho*Ag*1e6; // mm²
    var Pn=0.85*fck*(Ag*1e6-Ast)+fy*Ast; // N
    var phiPn=0.65*0.8*Pn/1000; // kN
    var Mn=fy*Ast*0.4*(d*1000)/1e6; // kNm, internal lever arm ~0.4d... use 0.8d/2
    Mn=fy*Ast*(0.8*(d*1000))/2/1e6;
    var phiMn=0.65*Mn;
    return {phiPn:phiPn,phiMn:phiMn,Ast:Ast};
  }
  var rho=0.01,sol=null;
  for(;rho<=0.06;rho+=0.002){
    var c=caps(rho);
    if(c.phiPn<=0)continue;
    var u=Nu/c.phiPn+(c.phiMn>0?Mc/c.phiMn:1e9);
    if(u<=1){sol={rho:rho,u:u,c:c};break;}
  }
  var rows=[];
  rows.push(IPR.finding('INFO','Loads','Factored axial per column Nu = '+F(Nu,0)+' kN, factored resultant moment Mu = '+F(Mu,0)+' kNm (LRFD 1.25/1.75 approx)',''));
  rows.push(IPR.finding(short?'PASS':'WARN','Slenderness','Height/radius of gyration = '+F(slend,0)+(short?' (short column, no magnification)':' (slender: moments magnified x '+F(delta,2)+', Ncr '+F(Ncr,0)+' kN)'),'AASHTO LRFD 5.6.4.3 approx'));
  if(!short)rows.push(IPR.finding('INFO','Magnified moment','Design moment Mc = '+F(Mc,0)+' kNm per column',''));
  if(sol){
    var Astmm2=sol.c.Ast,barA=Math.PI*25*25/4,nbars=Math.ceil(Astmm2/barA);
    rows.push(IPR.finding('PASS','Reinforcement','Estimated ratio '+F(sol.rho*100,1)+'% ('+F(Astmm2,0)+' mm²) - about '+nbars+' bars of 25 mm per column. Utilization '+F(sol.u*100,0)+'% of the screening interaction line.',''));
    if(sol.rho>0.04)rows.push(IPR.finding('WARN','Congestion','Ratio above 4% - enlarge the section rather than stacking bars.','AASHTO LRFD 5.6.4.2'));
  }else{
    rows.push(IPR.finding('FAIL','Reinforcement','Even 6% steel does not pass the screening interaction. Enlarge the column section or add columns.',''));
  }
  var obj=v.obj?IPR.byId(IPR.app.project.objects||[],v.obj):null;
  if(obj)rows.push(IPR.finding('INFO','Placed bridge','Sized for "'+(obj.name||'bridge')+'"'+(obj.sta!=null?' at '+IPR.fmtSta(obj.sta):'')+'. Pier count from the S04 layout ('+(obj.span?F(obj.span,0)+' m bridge':'')+').',''));
  return {rows:rows,summary:{'Nu per column':F(Nu,0)+' kN','Design moment':F(Mc,0)+' kNm','Slenderness':F(slend,0),'Steel ratio':sol?F(sol.rho*100,1)+'%':'>6%','Bars (25 mm)':sol?Math.ceil(sol.c.Ast/(Math.PI*625/4)):''}};
}});

/* ---------- S19 Abutment screening ---------- */
T({id:'S19',tab:'bridge',name:'Abutment design (cantilever screening)',
desc:'Cantilever abutment: earth pressure with traffic surcharge, sliding / overturning / bearing checks, stem reinforcement estimate.',
inputs:[
 {key:'obj',label:'Placed bridge (optional)',type:'objects',objFilter:'bridge',allowEmpty:true},
 {key:'H',label:'Height footing top to bearing seat (m)',type:'number',value:5.5,step:0.1},
 {key:'t',label:'Stem thickness (m)',type:'number',value:0.9,step:0.05},
 {key:'B',label:'Base width (m, 0 = auto 0.6H)',type:'number',value:0,step:0.1},
 {key:'bt',label:'Base thickness (m)',type:'number',value:1,step:0.1},
 {key:'phi',label:'Backfill friction angle (deg)',type:'number',value:33,step:1},
 {key:'gam',label:'Backfill unit weight (kN/m³)',type:'number',value:18,step:0.5},
 {key:'q',label:'Traffic surcharge (kPa)',type:'number',value:10,step:1},
 {key:'qa',label:'Allowable bearing (kPa)',type:'number',value:250,step:10},
 {key:'fck',label:'Concrete fck (MPa)',type:'number',value:35,step:5},
 {key:'fy',label:'Steel fy (MPa)',type:'number',value:420,step:20}],
run:function(v){
  var H=N(v.H)+N(v.bt),t=N(v.t),bt=N(v.bt),phi=N(v.phi),gam=N(v.gam),q=N(v.q),qa=N(v.qa);
  var B=N(v.B)>0?N(v.B):Math.ceil(0.6*H*2)/2;
  var toe=B/3;
  var Ka=Math.pow(Math.tan(Math.PI/4-IPR.rad(phi)/2),2);
  var Pa=0.5*Ka*gam*H*H,Pq=Ka*q*H;
  var Wstem=t*(H-bt)*24,Wbase=B*bt*24,Wsoil=(B-toe-t)*(H-bt)*gam,Wsur=(B-toe-t)*q;
  var W=Wstem+Wbase+Wsoil+Wsur;
  var mu=Math.tan(IPR.rad(phi*2/3));
  var Fh=Pa+Pq;
  var fsSlide=W*mu/Fh;
  var Mres=Wstem*(toe+t/2)+Wbase*B/2+Wsoil*(toe+t+(B-toe-t)/2)+Wsur*(toe+t+(B-toe-t)/2);
  var Mov=Pa*H/3+Pq*H/2;
  var fsOt=Mres/Mov;
  var x=(Mres-Mov)/W,e=B/2-x;
  var qmax=W/B*(1+6*Math.max(0,e)/B);
  var rows=[
   IPR.finding(fsSlide>=1.5?'PASS':(fsSlide>=1.2?'WARN':'FAIL'),'Sliding','FS = '+F(fsSlide,2)+' (target 1.5). '+(fsSlide<1.5?'Add a shear key or widen the base.':''),'AASHTO LRFD 10.6.3.4'),
   IPR.finding(fsOt>=2?'PASS':(fsOt>=1.5?'WARN':'FAIL'),'Overturning','FS = '+F(fsOt,2)+' about the toe (target 2.0)',''),
   IPR.finding(e<=B/6?'PASS':'WARN','Eccentricity','e = '+F(e,2)+' m vs B/6 = '+F(B/6,2)+' m'+(e>B/6?' - resultant outside the middle third, heel lifts.':' (resultant inside the kern)'),''),
   IPR.finding(qmax<=qa?'PASS':'FAIL','Bearing','Max pressure '+F(qmax,0)+' kPa vs allowable '+F(qa,0)+' kPa'+(qmax>qa?' - widen the base or improve the foundation.':''),'')];
  var dmm=t*1000-75;
  var Mu=(1.6*Pa*(H-bt)/3+1.6*Pq*(H-bt)/2); // kNm per m, stem base
  var As=Mu*1e6/(0.9*N(v.fy)*0.9*dmm);
  var AsMin=0.0012*t*1000*1000/1e2*100; // 0.12% of gross per m width in mm²
  AsMin=0.0012*(t*1000)*1000/1000*1000; // mm² per m
  As=Math.max(As,AsMin);
  var barD=16,barA=Math.PI*barD*barD/4,spacing=Math.min(200,Math.floor(barA/As*1000/5)*5);
  rows.push(IPR.finding('PASS','Stem steel','Required As = '+F(As,0)+' mm²/m at the stem base (Mu '+F(Mu,0)+' kNm/m). Suggest '+barD+' mm bars at '+spacing+' mm vertical, with horizontal T12@200 each face.',''));
  rows.push(IPR.finding('INFO','Concrete','Stem + base about '+F(t*(H-bt)+B*bt,2)+' m³ per metre of abutment (excl. wing walls and backwall)',''));
  var obj=v.obj?IPR.byId(IPR.app.project.objects||[],v.obj):null;
  if(obj)rows.push(IPR.finding('INFO','Placed bridge','Two abutments for "'+(obj.name||'bridge')+'". Multiply quantities by 2 x bridge width for the job total.',''));
  /* section sketch */
  var shapes=[
   {pts:[[0,0],[B,0],[B,bt],[toe+t,bt],[toe+t,H],[toe,H],[toe,bt],[0,bt]],fill:'#3b4d73',stroke:'#cbd6ee',w:1.5},
   {pts:[[toe+t,bt],[B,bt],[B,H],[toe+t,H]],fill:'#5b4a2f',stroke:null}];
  var texts=[{x:B*0.75,y:(bt+H)/2,t:'backfill',color:'#9db3d6'},{x:B/2,y:-0.4,t:'B = '+F(B,2)+' m',color:'#9db3d6'},{x:toe+t+0.2,y:H+0.3,t:'H = '+F(H,2)+' m',align:'left',color:'#9db3d6'}];
  var spec={kind:'sketch',title:'Abutment section (per metre run)',h:240,shapes:shapes,texts:texts};
  return {rows:rows,summary:{'Sliding FS':F(fsSlide,2),'Overturning FS':F(fsOt,2),'Bearing':F(qmax,0)+' kPa','Stem steel':F(As,0)+' mm²/m','Base width':F(B,2)+' m'},
   charts:[spec],exports:[svgExport('S19-abutment-section.svg',spec)]};
}});

/* ---------- S20 Box culvert reinforcement ---------- */
T({id:'S20',tab:'hydro',name:'Box culvert reinforcement',
desc:'Reinforcement for the box culvert from S02: earth + HL-93 loads through the fill, frame moments, required steel per face, bar schedule and drawing.',
inputs:[
 {key:'obj',label:'Placed culvert (optional)',type:'objects',objFilter:'culvert',allowEmpty:true},
 {key:'B',label:'Clear span B (m)',type:'number',value:2,step:0.1},
 {key:'D',label:'Clear rise D (m)',type:'number',value:2,step:0.1},
 {key:'ts',label:'Slab thickness (m)',type:'number',value:0.3,step:0.05},
 {key:'tw',label:'Wall thickness (m)',type:'number',value:0.25,step:0.05},
 {key:'fill',label:'Fill over top slab (m)',type:'number',value:1.5,step:0.1},
 {key:'gam',label:'Soil unit weight (kN/m³)',type:'number',value:19,step:0.5},
 {key:'ll',label:'Live load',type:'select',options:[{value:'hl93',label:'HL-93 truck'},{value:'none',label:'None'}],value:'hl93'},
 {key:'fck',label:'Concrete fck (MPa)',type:'number',value:35,step:5},
 {key:'fy',label:'Steel fy (MPa)',type:'number',value:420,step:20}],
run:function(v){
  var B=N(v.B),D=N(v.D),ts=N(v.ts),tw=N(v.tw),fill=N(v.fill),gam=N(v.gam);
  var obj=v.obj?IPR.byId(IPR.app.project.objects||[],v.obj):null;
  if(obj&&obj.size){var m=String(obj.size).split('x');if(m.length===2){B=N(m[0])||B;D=N(m[1])||D;}}
  var qe=gam*fill+24*ts;
  var wll=0;
  if(v.ll==='hl93'){
    var IM=Math.max(1,1.33-0.125*fill);
    wll=fill<0.6? 72.5*2/((1.2+fill)*(2.4+fill))*IM : 30/(1+fill)*IM;
  }
  var qv=qe+wll;
  var Ko=0.5;
  var qhTop=Ko*(gam*fill+wll),qhBot=Ko*(gam*(fill+D)+wll);
  var qh=(qhTop+qhBot)/2;
  /* closed frame, approximate coefficients */
  var MslabC=qv*B*B/12,MslabM=qv*B*B/16;
  var Mwall=qh*D*D/12;
  var fact=1.3;
  function steel(Mu,t){
    var d=t*1000-60;
    var As=fact*Mu*1e6/(0.9*N(v.fy)*0.85*d);
    var AsMin=0.0018*t*1000*1000/1000; // shrinkage ~0.18% per face, mm² per m
    return Math.max(As,AsMin);
  }
  function bars(As){
    var opts=[[12,150],[16,150],[16,125],[20,150],[20,125],[20,100],[25,150],[25,125],[25,100]];
    for(var i=0;i<opts.length;i++){var a=Math.PI*opts[i][0]*opts[i][0]/4*1000/opts[i][1];if(a>=As)return 'T'+opts[i][0]+'@'+opts[i][1]+' (As '+F(a,0)+')';}
    return 'T32@100 (check spacing)';
  }
  var AsTopOut=steel(MslabC,ts),AsTopIn=steel(MslabM,ts),AsBotIn=steel(MslabM*1.1,ts),AsWall=steel(Mwall,tw);
  var rows=[
   IPR.finding('INFO','Loads','Earth + self '+F(qe,1)+' kPa, live '+F(wll,1)+' kPa'+(v.ll==='hl93'?' (HL-93 through '+F(fill,2)+' m fill with impact)':''),'AASHTO LRFD 3.6.1.2.6 approx'),
   IPR.finding('PASS','Top slab','Corner (outer face) '+F(AsTopOut,0)+' mm²/m: '+bars(AsTopOut)+' · midspan (inner face) '+F(AsTopIn,0)+' mm²/m: '+bars(AsTopIn),''),
   IPR.finding('PASS','Bottom slab','Inner face '+F(AsBotIn,0)+' mm²/m: '+bars(AsBotIn)+' · outer face matches top slab corners',''),
   IPR.finding('PASS','Walls','Inner face '+F(AsWall,0)+' mm²/m: '+bars(AsWall)+' · outer face minimum steel T12@200',''),
   IPR.finding('INFO','Distribution','Distribution steel T12@250 perpendicular to the main bars, both slabs','')];
  if(obj)rows.push(IPR.finding('INFO','Placed culvert','Sized for "'+(obj.name||'culvert')+'"'+(obj.sta!=null?' at '+IPR.fmtSta(obj.sta):'')+(obj.size?' ('+obj.size+' m)':'')+'.',''));
  var x0=-(B+2*tw)/2,W=B+2*tw,H=D+2*ts;
  var shapes=[
   {pts:[[x0-1.5,0],[x0+W+1.5,0],[x0+W+1.5,H+fill],[x0-1.5,H+fill]],fill:'#5b4a2f',stroke:null},
   {pts:[[x0,0],[x0+W,0],[x0+W,H],[x0,H]],fill:'#3b4d73',stroke:'#cbd6ee',w:1.5},
   {pts:[[x0+tw,ts],[x0+tw+B,ts],[x0+tw+B,ts+D],[x0+tw,ts+D]],fill:'#081426',stroke:'#cbd6ee',w:1}];
  var texts=[
   {x:0,y:ts+D/2,t:F(B,1)+' x '+F(D,1)+' m',color:'#e8eefb'},
   {x:0,y:H+fill+0.5,t:'fill '+F(fill,2)+' m',color:'#9db3d6'},
   {x:0,y:-0.6,t:'slab steel: corners '+bars(AsTopOut)+' · midspan '+bars(AsTopIn),color:'#9db3d6'},
   {x:0,y:-1.1,t:'wall steel: '+bars(AsWall),color:'#9db3d6'}];
  var spec={kind:'sketch',title:'Box culvert reinforcement',h:260,shapes:shapes,texts:texts};
  return {rows:rows,summary:{'Top slab corners':bars(AsTopOut),'Top slab midspan':bars(AsTopIn),'Bottom slab':bars(AsBotIn),'Walls':bars(AsWall)},
   charts:[spec],
   exports:[svgExport('S20-culvert-reinforcement.svg',spec),
    {name:'S20-bar-schedule.csv',mime:'text/csv',data:csv([['Member','Face','As required (mm2/m)','Bars'],
      ['Top slab','outer (corners)',F(AsTopOut,0),bars(AsTopOut)],['Top slab','inner (midspan)',F(AsTopIn,0),bars(AsTopIn)],
      ['Bottom slab','inner',F(AsBotIn,0),bars(AsBotIn)],['Bottom slab','outer','match top corners',bars(AsTopOut)],
      ['Walls','inner',F(AsWall,0),bars(AsWall)],['Walls','outer','minimum','T12@200'],['All','distribution','minimum','T12@250']])}]};
}});

/* ---------- S21 Overlay design ---------- */
T({id:'S21',tab:'pavement',name:'Overlay design (AASHTO SN)',
desc:'Asphalt overlay thickness from structural numbers: SN required (from R35) minus effective SN of the existing pavement, with milling option.',
inputs:[
 {key:'snr',label:'Required SN (mm, from R35)',type:'number',value:120},
 {key:'ac',label:'Existing asphalt (mm)',type:'number',value:120},
 {key:'base',label:'Existing base (mm)',type:'number',value:200},
 {key:'sub',label:'Existing subbase (mm)',type:'number',value:200},
 {key:'cond',label:'Existing condition',type:'select',options:[{value:'0.9',label:'Good (a x 0.90)'},{value:'0.7',label:'Fair (a x 0.70)'},{value:'0.5',label:'Poor (a x 0.50)'}],value:'0.7'},
 {key:'mill',label:'Mill off (mm)',type:'number',value:40},
 {key:'a1',label:'New asphalt a1',type:'number',value:0.42,step:0.01}],
run:function(){
  var a1=0.42,a2=0.14,a3=0.11,cond=N(arguments[0].cond),mill=N(arguments[0].mill);
  var v=arguments[0];
  var snEff=Math.max(0,(N(v.ac)-mill))*a1*cond+N(v.base)*a2*cond+N(v.sub)*a3*cond;
  var deficit=N(v.snr)-snEff;
  var ov=Math.max(0,deficit/N(v.a1));
  var rec=Math.ceil(ov/10)*10;
  var rows=[
   IPR.finding('INFO','Existing SN','Effective SN of the existing pavement after milling '+mill+' mm: '+F(snEff,0)+' mm','AASHTO 1993 §5.4'),
   IPR.finding(deficit<=0?'PASS':'INFO','Deficit',deficit<=0?'Existing pavement already meets SN '+N(v.snr)+' mm. Functional overlay only (40-50 mm).':'SN deficit '+F(deficit,0)+' mm',''),
   IPR.finding('PASS','Overlay','Required overlay ≈ '+F(ov,0)+' mm, use '+Math.max(50,rec)+' mm new asphalt'+(mill?' after milling '+mill+' mm':'')+' (a1 '+N(v.a1)+')','AASHTO 1993')];
  return {rows:rows,summary:{'Effective SN':F(snEff,0)+' mm','Overlay':Math.max(50,rec)+' mm','With milling':mill+' mm'}};
}});
})(IPR);
