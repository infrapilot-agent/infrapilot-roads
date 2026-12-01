/* InfraPilot Roads - S14-S17: bridge hydraulics and scour, storm sewer network, foundations, street lighting. Preliminary screening calculators. */
"use strict";
(function(IPR){
var T=IPR.ui.register,F=IPR.fmt,U=IPR.sUtil;
function N(x){return +x;}
var G9=9.81;

/* ---------- S14 Bridge waterway and pier scour ---------- */
T({id:'S14',tab:'hydro',name:'Bridge waterway and pier scour',
desc:'Average velocity through the opening (Manning), afflux estimate, and local pier scour (CSU / HEC-18 equation) with a recommended foundation level.',
inputs:[
 {key:'Q',label:'Design flood Q (m³/s)',type:'number',value:350},
 {key:'W',label:'Waterway width between abutments (m)',type:'number',value:60},
 {key:'y',label:'Flow depth at bridge (m)',type:'number',value:4.2,step:0.1},
 {key:'S',label:'Channel slope (%)',type:'number',value:0.15,step:0.01},
 {key:'n',label:'Manning n',type:'number',value:0.035,step:0.005},
 {key:'pw',label:'Pier width (m)',type:'number',value:1.4,step:0.1},
 {key:'npier',label:'Number of piers in water',type:'number',value:2},
 {key:'shape',label:'Pier nose',type:'select',options:[{value:'1.1',label:'Square (K1 1.1)'},{value:'1',label:'Round (K1 1.0)'},{value:'0.9',label:'Sharp (K1 0.9)'}],value:'1'},
 {key:'skew',label:'Flow angle to pier (deg)',type:'number',value:0},
 {key:'bed',label:'River bed level (m)',type:'number',value:92,step:0.1},
 {key:'D50',label:'Bed D50 (mm)',type:'number',value:20}],
run:function(v){
  var Q=N(v.Q),W=N(v.W),y=N(v.y),pw=N(v.pw),np=Math.round(N(v.npier));
  var Aeff=(W-np*pw)*y,Vb=Q/Aeff;
  var Fr=Vb/Math.sqrt(G9*y);
  var K1=N(v.shape),K2=Math.pow(Math.cos(IPR.rad(N(v.skew)))+ (3.0/pw>2?1:3.0/pw)*Math.sin(IPR.rad(N(v.skew))),0.65);
  var K3=1.1;
  var ys=2.0*K1*K2*K3*Math.pow(pw/y,0.65)*y*Math.pow(Fr,0.43);
  ys=Math.min(ys,2.4*pw*(Fr>0.8?1:1.0)*(Fr>0.8?1.0:1));
  var Vc=6.19*Math.pow(y,1/6)*Math.pow(N(v.D50)/1000,1/3);
  var live=Vb>Vc;
  var cont=live?Math.max(0,0.5*y*Math.pow(Vb/Vc,0.5)-0*0):0; // rough contraction scour allowance
  var total=ys+cont;
  var fl=N(v.bed)-total-1.5;
  var afflux=Math.pow(Vb,2)/(2*G9)*(1/0.9/0.9-1)*(1+(np*pw)/W);
  var rows=[
   IPR.finding(Vb>3?'WARN':'PASS','Velocity','Average velocity through the opening '+F(Vb,2)+' m/s, Froude '+F(Fr,2)+(Vb>3?'. High, protect banks and abutments.':''),''),
   IPR.finding(live?'WARN':'INFO','Contraction','Critical velocity for D50 '+F(N(v.D50),0)+' mm is '+F(Vc,2)+' m/s. '+(live?'Live-bed conditions: add a contraction scour allowance of about '+F(cont,2)+' m.':'Clear-water conditions.'),''),
   IPR.finding('PASS','Pier scour','Local scour depth '+F(ys,2)+' m per pier (CSU equation, K1 '+F(K1,2)+', K2 '+F(K2,2)+')',''),
   IPR.finding('INFO','Foundation level','Founding at or below '+F(fl,2)+' m (bed '+F(N(v.bed),2)+' m minus total scour '+F(total,2)+' m minus 1.5 m embedment into scour-resistant soil)',''),
   IPR.finding(afflux>0.3?'WARN':'INFO','Afflux','Approximate backwater rise '+F(afflux,2)+' m'+(afflux>0.3?': widen the opening or reduce pier blockage.':''),'')];
  return {rows:rows,summary:{'Velocity':F(Vb,2)+' m/s','Pier scour':F(ys,2)+' m','Total scour':F(total,2)+' m','Founding level':F(fl,2)+' m','Afflux':F(afflux,2)+' m'}};
}});

/* ---------- S15 Storm sewer network ---------- */
T({id:'S15',tab:'hydro',name:'Storm sewer network sizing',
desc:'Size a chain of pipes with the rational method. One line per inlet: name, area ha, C, pipe length m, slope %. Flow accumulates down the chain.',
inputs:[
 {key:'rows',label:'Inlets (name,ha,C,length m,slope %)',type:'textarea',value:'MH1,0.8,0.85,60,1.0\nMH2,0.6,0.80,55,0.9\nMH3,1.1,0.70,70,0.8\nMH4,0.5,0.90,50,0.8\nOutfall,0.4,0.85,45,0.7',ph:'name,ha,C,length,slope'},
 {key:'a',label:'IDF a',type:'number',value:900},
 {key:'b',label:'IDF b (min)',type:'number',value:10},
 {key:'c',label:'IDF c',type:'number',value:0.75,step:0.01},
 {key:'t0',label:'Inlet time (min)',type:'number',value:8},
 {key:'n',label:'Manning n',type:'number',value:0.013,step:0.001}],
run:function(v){
  var lines=String(v.rows).split(/\n/).map(function(l){return l.split(',').map(function(s){return s.trim();});}).filter(function(a){return a.length>=5;});
  if(!lines.length)throw new Error('Give at least one line: name,ha,C,length,slope');
  var ds=[0.3,0.375,0.45,0.525,0.6,0.75,0.9,1.05,1.2,1.5,1.8,2.1],sumCA=0,t=N(v.t0),rows=[],csv=[['Pipe','Q m3/s','Diameter mm','Slope %','Velocity m/s','Travel min']];
  var prevD=0;
  lines.forEach(function(r,i){
    var ha=parseFloat(r[1]),C=parseFloat(r[2]),L=parseFloat(r[3]),S=parseFloat(r[4])/100;
    if([ha,C,L,S].some(isNaN))throw new Error('Line '+(i+1)+' has a bad number');
    sumCA+=ha*C;
    var tc=Math.max(t,5),intensity=N(v.a)/Math.pow(tc+N(v.b),N(v.c));
    var Q=intensity*sumCA/360,pick=null;
    ds.forEach(function(d){if(pick)return;var A=Math.PI*d*d/4,Qf=A*Math.pow(d/4,2/3)*Math.sqrt(S)/N(v.n);if(Qf>=Q&&d>=prevD-1e-9){pick={d:d,Qf:Qf};}});
    if(!pick){rows.push(IPR.finding('FAIL',r[0],'Q = '+F(Q,3)+' m³/s is above the largest pipe at this slope. Steepen the pipe or use a box culvert.',''));return;}
    var V=Q/(Math.PI*pick.d*pick.d/4)*1; var Vf=pick.Qf/(Math.PI*pick.d*pick.d/4);
    var tt=L/Vf/60;t+=tt;prevD=pick.d;
    rows.push(IPR.finding(Vf<0.75?'WARN':(Vf>5?'WARN':'PASS'),r[0],'Q '+F(Q,3)+' m³/s · pipe '+F(pick.d*1000,0)+' mm at '+F(S*100,2)+' % · full velocity '+F(Vf,2)+' m/s'+(Vf<0.75?' (below 0.75, silting risk)':(Vf>5?' (above 5, abrasion)':'')),''));
    csv.push([r[0],Q.toFixed(3),Math.round(pick.d*1000),(S*100).toFixed(2),Vf.toFixed(2),tt.toFixed(2)]);
  });
  return {rows:rows,summary:{'Pipes':lines.length,'Total CA':F(sumCA,2)+' ha','Time at outfall':F(t,1)+' min'},exports:[{name:'S15-storm-sewer.csv',mime:'text/csv',data:U.csv(csv)}]};
}});

/* ---------- S16 Foundations ---------- */
T({id:'S16',tab:'bridge',name:'Foundations: footing and pile capacity',
desc:'Spread footing bearing (Terzaghi / Meyerhof form) and bored pile axial capacity (alpha method clay or beta method sand) with factors of safety.',
inputs:[
 {key:'kind',label:'Type',type:'select',options:[{value:'footing',label:'Spread footing'},{value:'pile',label:'Bored pile'}],value:'footing'},
 {key:'P',label:'Service vertical load (kN)',type:'number',value:3500},
 {key:'B',label:'Footing width B (m) / pile diameter',type:'number',value:3,step:0.1},
 {key:'Lf',label:'Footing length L (m) / pile length',type:'number',value:3,step:0.5},
 {key:'Df',label:'Footing depth (m)',type:'number',value:1.5,step:0.1},
 {key:'soil',label:'Soil',type:'select',options:[{value:'sand',label:'Sand / gravel'},{value:'clay',label:'Clay'}],value:'sand'},
 {key:'phi',label:'Friction angle phi (deg)',type:'number',value:32},
 {key:'cu',label:'Undrained strength cu (kPa)',type:'number',value:60},
 {key:'g',label:'Soil unit weight (kN/m³)',type:'number',value:19,step:0.5},
 {key:'FS',label:'Factor of safety',type:'number',value:3,step:0.5}],
run:function(v){
  var P=N(v.P),B=N(v.B),L=N(v.Lf),FS=N(v.FS),g=N(v.g),phi=IPR.rad(N(v.phi)),cu=N(v.cu),sand=v.soil==='sand';
  if(v.kind==='pile'){
    var Ab=Math.PI*B*B/4,perim=Math.PI*B,Qs,Qb;
    if(sand){var beta=0.25*Math.min(1.5,Math.max(0.8,1.5-0.245*Math.sqrt(L/2)));var sv=g*L/2;Qs=beta*sv*perim*L;
      var Nq=Math.exp(Math.PI*Math.tan(phi))*Math.pow(Math.tan(Math.PI/4+phi/2),2);Qb=Math.min(0.2*Nq*g*L,3000)*Ab;}
    else{Qs=0.55*cu*perim*L;Qb=9*cu*Ab;}
    var Qu=Qs+Qb,Qa=Qu/FS;
    return {rows:[IPR.finding(Qa>=P?'PASS':'FAIL','Pile capacity','Ultimate '+F(Qu,0)+' kN (shaft '+F(Qs,0)+' + base '+F(Qb,0)+'), allowable '+F(Qa,0)+' kN against service load '+F(P,0)+' kN',''),
     IPR.finding(L/B<5?'WARN':'INFO','Slenderness','L/D = '+F(L/B,1)+(L/B<5?': short pile, check as a shallow foundation.':''),''),
     IPR.finding('INFO','Piles needed',Math.ceil(P/Qa*1.0)+' pile(s) at this size carry the service load; use a group efficiency of 0.8 to 0.9 for spacing under 3D.','')],
     summary:{'Allowable':F(Qa,0)+' kN','Ultimate':F(Qu,0)+' kN','Shaft':F(Qs,0)+' kN','Base':F(Qb,0)+' kN'}};
  }
  var c=sand?0:cu,ph=sand?phi:0;
  var Nq=Math.exp(Math.PI*Math.tan(ph))*Math.pow(Math.tan(Math.PI/4+ph/2),2),Nc=sand?(Nq-1)/Math.tan(ph||1e-6):5.14,Ng=sand?2*(Nq+1)*Math.tan(ph):0;
  var sc=1+0.2*B/L,sg=1-0.2*B/L,q=g*N(v.Df);
  var qu=c*Nc*sc+q*Nq+0.5*g*B*Ng*sg,qa=qu/FS,qn=P/(B*L);
  var rows=[IPR.finding(qn<=qa?'PASS':'FAIL','Bearing','Applied '+F(qn,0)+' kPa vs allowable '+F(qa,0)+' kPa (ultimate '+F(qu,0)+' kPa, FS '+F(FS,1)+')',''),
   IPR.finding(N(v.Df)<0.8?'WARN':'INFO','Depth','Founding depth '+F(N(v.Df),1)+' m'+(N(v.Df)<0.8?': below frost and scour depth, increase.':''),''),
   IPR.finding('INFO','Settlement','Not checked here. For sand, check elastic settlement under the service load (limit about 25 mm); for clay, consolidation.','')];
  return {rows:rows,summary:{'Applied pressure':F(qn,0)+' kPa','Allowable':F(qa,0)+' kPa','Ultimate':F(qu,0)+' kPa'}};
}});

/* ---------- S17 Street lighting ---------- */
T({id:'S17',tab:'traffic',name:'Street lighting spacing',
desc:'Pole spacing from lamp lumens, mounting height, road width, maintained illuminance target and utilisation factor.',
inputs:[
 {key:'lm',label:'Lamp luminous flux (lm)',type:'number',value:16000},
 {key:'h',label:'Mounting height (m)',type:'number',value:10,step:0.5},
 {key:'w',label:'Road width to light (m)',type:'number',value:11,step:0.5},
 {key:'arr',label:'Arrangement',type:'select',options:[{value:'1',label:'Single side'},{value:'2',label:'Staggered'},{value:'3',label:'Opposite'},{value:'4',label:'Central median (twin)'}],value:'1'},
 {key:'E',label:'Target average illuminance (lux)',type:'number',value:15},
 {key:'uf',label:'Utilisation factor',type:'number',value:0.45,step:0.01},
 {key:'mf',label:'Maintenance factor',type:'number',value:0.8,step:0.05},
 {key:'len',label:'Road length (m)',type:'number',value:1000}],
run:function(v){
  var lm=N(v.lm),w=N(v.w),E=N(v.E),uf=N(v.uf),mf=N(v.mf),h=N(v.h),a=N(v.arr),len=N(v.len);
  var eff=(a==2||a==3||a==4)?w/2:w;
  var s=lm*uf*mf/(E*eff)/(a==3?1:1);
  if(a==2||a==3||a==4)s=lm*uf*mf/(E*(w/2));
  s=Math.floor(s);
  var maxS=h*(a==1?3.5:4.5);
  var spacing=Math.min(s,maxS);
  var poles=Math.ceil(len/spacing)*((a==3||a==4)?2:1)*(a==4?0.5:1);
  poles=Math.ceil(poles);
  var rows=[IPR.finding(s>maxS?'WARN':'PASS','Spacing','Illuminance-based spacing '+F(s,0)+' m, limit by uniformity (about '+(a==1?'3.5':'4.5')+' x height) '+F(maxS,0)+' m. Use '+F(spacing,0)+' m.',''),
   IPR.finding(w/h>1.3&&a==1?'WARN':'INFO','Width ratio','Width/height = '+F(w/h,2)+(w/h>1.3&&a==1?': single-side arrangement is too wide for this height, use staggered or opposite.':''),''),
   IPR.finding('INFO','Poles','About '+poles+' luminaires for '+F(len,0)+' m (energy at 150 W each: '+F(poles*0.15,1)+' kW)','')];
  return {rows:rows,summary:{'Spacing':F(spacing,0)+' m','Luminaires':poles}};
}});
})(IPR);
