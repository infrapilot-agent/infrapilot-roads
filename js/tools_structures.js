/* InfraPilot Roads - Structures: S01-S06 hydrology, culverts, bridges, retaining walls.
   Preliminary design / screening calculators. Results must be checked against the governing code by the engineer of record. */
"use strict";
(function(IPR){
var T=IPR.ui.register,F=IPR.fmt;
var G9=9.81;
function N(x){return +x;}
function ceilTo(x,s){return Math.ceil(x/s-1e-9)*s;}
function svgExport(name,spec){return {name:name,data:IPR.charts.svg(spec),mime:'image/svg+xml'};}
function csv(rows){return rows.map(function(r){return r.map(function(c){c=String(c);return /[",\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;}).join(',');}).join('\n');}
IPR.sUtil={ceilTo:ceilTo,csv:csv,svgExport:svgExport};
var CONC='#3b4d73',GROUND='#5b4a2f',ASPH='#222c3d';

/* ---------- S01 Rational method peak flow ---------- */
T({id:'S01',tab:'hydro',name:'Peak flow (rational method)',
desc:'Design discharge Q = C i A / 360 with time of concentration (Kirpich) and an IDF curve i = a / (t + b)^c. Use the result as Q in S02/S03.',
inputs:[
 {key:'A',label:'Catchment area (ha)',type:'number',value:25,step:0.1},
 {key:'C',label:'Runoff coefficient C',type:'number',value:0.5,step:0.05},
 {key:'L',label:'Flow path length (m)',type:'number',value:1200},
 {key:'H',label:'Elevation drop along path (m)',type:'number',value:18,step:0.5},
 {key:'a',label:'IDF a',type:'number',value:900},
 {key:'b',label:'IDF b (min)',type:'number',value:10},
 {key:'c',label:'IDF c',type:'number',value:0.75,step:0.01},
 {key:'f',label:'Return period factor (1 = as IDF)',type:'number',value:1,step:0.05}],
run:function(v){
  var A=N(v.A),C=N(v.C),L=N(v.L),H=N(v.H);
  if(!(A>0&&C>0&&L>0&&H>0))throw new Error('Area, C, length and drop must be above zero');
  var S=H/L;var tc=0.0195*Math.pow(L,0.77)*Math.pow(S,-0.385);tc=Math.max(tc,5);
  var i=N(v.f)*N(v.a)/Math.pow(tc+N(v.b),N(v.c));
  var Q=C*i*A/360;
  var pts=[];for(var t=5;t<=120;t+=5)pts.push([t,N(v.f)*N(v.a)/Math.pow(t+N(v.b),N(v.c))]);
  return {summary:{'Time of concentration':F(tc,1)+' min','Intensity i':F(i,1)+' mm/h','Peak flow Q':F(Q,3)+' m³/s','Path slope':F(S*100,2)+' %'},
   rows:[IPR.finding(Q>20?'WARN':'INFO','Peak flow','Q = '+F(Q,3)+' m³/s. '+(A>200?'Catchment above about 200 ha: rational method is outside its usual range, use a unit hydrograph.':'Use this Q in the culvert tools.'),'')],
   charts:[{kind:'line',title:'IDF curve (mm/h vs minutes)',series:[{name:'i',pts:pts,color:'#4c78c9'}],xfmt:function(x){return x.toFixed(0);}}]};
}});

/* ---------- S02 Box culvert ---------- */
function boxHydraulics(Q,B,D,nb,n,L,S,TW,Ke){
  var A=B*D*nb,q=Q/(B*nb),dc=Math.min(D,Math.pow(q*q/G9,1/3));
  var x=Q/(A*Math.sqrt(D));
  var hwUn=dc/D+0.061*Math.pow(x,0.75)-0.5*S;      // unsubmerged inlet control (approximate FHWA HDS-5 box form)
  var hwSub=0.0385*x*x+0.81-0.5*S;                  // submerged inlet control
  var hwi=(x<=3.5?hwUn:hwSub)*D;
  var R=B*D/(2*(B+D)),V=Q/A;
  var H=(1+Ke+19.63*n*n*L/Math.pow(R,1.33))*V*V/(2*G9);
  var ho=Math.max(TW,(dc+D)/2);ho=Math.min(ho,D);
  var hwo=H+ho-L*S;
  return {A:A,dc:dc,V:V,hwi:hwi,hwo:hwo,hw:Math.max(hwi,hwo),ctl:hwi>=hwo?'Inlet':'Outlet'};
}
T({id:'S02',tab:'hydro',name:'Box culvert design',
desc:'Pick the smallest standard box culvert that passes Q within the headwater limit: inlet and outlet control, velocity, member thickness, concrete and steel quantities, section drawing (SVG export).',
inputs:[
 {key:'Q',label:'Design flow Q (m³/s)',type:'number',value:12,step:0.1},
 {key:'L',label:'Culvert length (m)',type:'number',value:28},
 {key:'S',label:'Barrel slope (%)',type:'number',value:1,step:0.1},
 {key:'n',label:'Manning n (concrete)',type:'number',value:0.013,step:0.001},
 {key:'TW',label:'Tailwater depth above invert (m)',type:'number',value:0.5,step:0.1},
 {key:'fill',label:'Fill cover over top slab (m)',type:'number',value:1.5,step:0.1},
 {key:'hwr',label:'Max HW / rise',type:'number',value:1.2,step:0.05},
 {key:'maxn',label:'Max barrels',type:'select',options:[{value:'1',label:'1'},{value:'2',label:'2'},{value:'3',label:'3'},{value:'4',label:'4'}],value:'3'},
 {key:'rw',label:'Road width on culvert (m)',type:'number',value:12},
 {key:'rebar',label:'Steel (kg per m³ concrete)',type:'number',value:130}],
run:function(v){
  var Q=N(v.Q),L=N(v.L),S=N(v.S)/100,n=N(v.n),TW=N(v.TW),fill=N(v.fill),hwr=N(v.hwr),maxn=N(v.maxn||3);
  if(!(Q>0&&L>0&&S>=0))throw new Error('Check Q, length and slope');
  var spans=[1,1.2,1.5,1.8,2,2.5,3,3.5,4,5,6],rises=[1,1.2,1.5,1.8,2,2.5,3,3.5,4],opts=[];
  for(var nb=1;nb<=maxn;nb++)spans.forEach(function(B){rises.forEach(function(D){
    if(D>B+1e-9)return;
    var h=boxHydraulics(Q,B,D,nb,n,L,S,TW,0.4);
    var allow=Math.min(hwr*D,D+fill-0.3);
    var tw=Math.max(0.2,ceilTo(Math.max(B,D)/12,0.05)),ts=Math.max(0.25,ceilTo(B/10+0.02*fill,0.05));
    var area=(nb+1)*tw*D+2*ts*(nb*B+(nb+1)*tw);
    opts.push({nb:nb,B:B,D:D,h:h,allow:allow,ok:h.hw<=allow&&h.V<=6,tw:tw,ts:ts,area:area});
  });});
  var good=opts.filter(function(o){return o.ok;}).sort(function(a,b){return a.area-b.area;});
  if(!good.length){
    var best=opts.slice().sort(function(a,b){return a.h.hw/a.D-b.h.hw/b.D;})[0];
    return {rows:[IPR.finding('FAIL','Box culvert','No standard size up to '+maxn+' barrels passes Q='+F(Q,2)+' m³/s within the headwater limit. Closest: '+best.nb+' x '+F(best.B,1)+' x '+F(best.D,1)+' m with HW '+F(best.h.hw,2)+' m. Allow more barrels, a higher fill or a bridge.','')]};
  }
  var s=good[0],h=s.h;
  var conc=s.area,steel=conc*N(v.rebar)*L/1000;
  var width=s.nb*s.B+(s.nb+1)*s.tw,height=s.D+2*s.ts;
  var exc=(width+2*1.0)*(height+0.15+0.3)*L;
  var rows=[
   IPR.finding('PASS','Selected',s.nb+' barrel(s) '+F(s.B,1)+' m wide x '+F(s.D,1)+' m high','' ),
   IPR.finding(h.hw<=s.allow?'PASS':'FAIL','Headwater','HW = '+F(h.hw,2)+' m ('+F(h.hw/s.D,2)+' x rise), allowed '+F(s.allow,2)+' m, '+h.ctl+' control',''),
   IPR.finding(h.V>4?'WARN':'PASS','Barrel velocity',F(h.V,2)+' m/s. '+(h.V>4?'Add outlet scour protection (riprap apron or stilling basin).':'Within normal limits for concrete.'),''),
   IPR.finding(s.ts<0.3&&fill>3?'WARN':'INFO','Members','Walls '+F(s.tw*1000,0)+' mm, slabs '+F(s.ts*1000,0)+' mm (preliminary: structural design of the box to AASHTO LRFD / BS 5400 still required)',''),
   IPR.finding(fill<0.6?'WARN':'PASS','Cover','Fill over top slab '+F(fill,2)+' m'+(fill<0.6?' is thin for live-load distribution; check minimum cover.':''),'')];
  var tbl=good.slice(0,6).map(function(o,i){return IPR.finding(i===0?'PASS':'INFO','Option '+(i+1),o.nb+' x '+F(o.B,1)+' x '+F(o.D,1)+' m · HW '+F(o.h.hw,2)+' m · V '+F(o.h.V,2)+' m/s · concrete '+F(o.area,2)+' m³/m','');});
  // drawing
  var x0=-width/2,shapes=[],lines=[],texts=[];
  var gl=height+fill+1.2;
  shapes.push({pts:[[x0-4,-0.6],[x0+width+4,-0.6],[x0+width+4,height+fill],[x0-4,height+fill]],fill:GROUND,stroke:null});
  shapes.push({pts:[[x0-4,height],[x0+width+4,height],[x0+width+4,height+fill],[x0-4,height+fill]],fill:'#4b3d27',stroke:null});
  shapes.push({pts:[[x0,0],[x0+width,0],[x0+width,height],[x0,height]],fill:CONC,stroke:'#cbd6ee',w:1.5});
  for(var k=0;k<s.nb;k++){var bx=x0+s.tw+k*(s.B+s.tw);shapes.push({pts:[[bx,s.ts],[bx+s.B,s.ts],[bx+s.B,s.ts+s.D],[bx,s.ts+s.D]],fill:'#081426',stroke:'#cbd6ee',w:1});}
  shapes.push({pts:[[x0-4,height+fill],[x0+width+4,height+fill],[x0+width+4,height+fill+0.25],[x0-4,height+fill+0.25]],fill:ASPH,stroke:null});
  texts.push({x:0,y:height+fill+0.7,t:'Road level',color:'#9db3d6'});
  texts.push({x:0,y:s.ts+s.D/2,t:s.nb+'x'+F(s.B,1)+' x '+F(s.D,1)+' m',color:'#e8eefb'});
  texts.push({x:0,y:-1.0,t:'Overall width '+F(width,2)+' m, height '+F(height,2)+' m',color:'#9db3d6'});
  var spec={kind:'sketch',title:'Box culvert cross section',h:260,shapes:shapes,lines:lines,texts:texts};
  return {rows:rows.concat(tbl),
   summary:{'Barrels':s.nb,'Clear size':F(s.B,1)+' x '+F(s.D,1)+' m','Headwater':F(h.hw,2)+' m','Velocity':F(h.V,2)+' m/s','Concrete':F(conc*L,1)+' m³','Steel':F(steel,2)+' t','Excavation':F(exc,0)+' m³'},
   charts:[spec],
   exports:[svgExport('S02-box-culvert-section.svg',spec),{name:'S02-box-culvert-options.csv',mime:'text/csv',data:csv([['Barrels','Span m','Rise m','HW m','Velocity m/s','Concrete m3/m']].concat(good.slice(0,20).map(function(o){return [o.nb,o.B,o.D,o.h.hw.toFixed(3),o.h.V.toFixed(2),o.area.toFixed(3)];})))}]};
}});

/* ---------- S03 Pipe culvert ---------- */
T({id:'S03',tab:'hydro',name:'Pipe culvert / storm pipe sizing',
desc:'Circular pipe by Manning full-flow capacity, velocity limits and a headwater check for inlet control.',
inputs:[
 {key:'Q',label:'Design flow Q (m³/s)',type:'number',value:1.2,step:0.05},
 {key:'S',label:'Slope (%)',type:'number',value:1,step:0.1},
 {key:'n',label:'Manning n',type:'number',value:0.013,step:0.001},
 {key:'L',label:'Length (m)',type:'number',value:20},
 {key:'fill',label:'Cover above crown (m)',type:'number',value:1.2,step:0.1},
 {key:'nb',label:'Number of pipes',type:'number',value:1}],
run:function(v){
  var Q=N(v.Q),S=N(v.S)/100,n=N(v.n),L=N(v.L),nb=Math.max(1,Math.round(N(v.nb))),fill=N(v.fill);
  if(!(Q>0&&S>0))throw new Error('Q and slope must be above zero');
  var ds=[0.3,0.375,0.45,0.525,0.6,0.75,0.9,1.05,1.2,1.35,1.5,1.8,2.1,2.4],rows=[],pick=null;
  ds.forEach(function(d){
    var A=Math.PI*d*d/4,R=d/4,Qf=nb*A*Math.pow(R,2/3)*Math.sqrt(S)/n,V=Q/(nb*A);
    var x=Q/(nb*A*Math.sqrt(d));
    // inlet control, circular concrete, square edge with headwall (HDS-5 form, approximate): unsubmerged HW/D = Hc/D + 0.0098 x^2 - 0.5S, submerged HW/D = 0.0398 x^2 + 0.67 - 0.5S
    var dc=Math.min(d,Math.pow(Math.pow(Q/nb,2)/(G9*d),1/3));
    var Hc=dc+Math.pow(Q/nb/A,2)/(2*G9);
    var hwD=x<=3.5?(Hc/d+0.0098*x*x-0.5*S):(0.0398*x*x+0.67-0.5*S);
    var HW=hwD*d,ok=Qf>=Q&&V>=0.6&&V<=5&&HW<=d*1.5&&HW<=d+fill-0.3;
    rows.push({d:d,Qf:Qf,V:V,HW:HW,ok:ok});
    if(ok&&!pick)pick=rows[rows.length-1];
  });
  var out=rows.map(function(r){return IPR.finding(r===pick?'PASS':(r.ok?'INFO':'WARN'),'D = '+F(r.d*1000,0)+' mm'+(nb>1?' x '+nb:''),'Capacity '+F(r.Qf,2)+' m³/s · V '+F(r.V,2)+' m/s · HW '+F(r.HW,2)+' m'+(r.ok?'':' (does not meet limits)'),'');});
  if(!pick)out.unshift(IPR.finding('FAIL','Pipe','No diameter up to 2.4 m passes. Add pipes or use a box culvert (S02).',''));
  return {rows:out,summary:pick?{'Selected':nb+' x '+F(pick.d*1000,0)+' mm','Capacity':F(pick.Qf,2)+' m³/s','Velocity':F(pick.V,2)+' m/s','Headwater':F(pick.HW,2)+' m','Pipe length':F(L*nb,0)+' m'}:{}};
}});

/* ---------- S04 Bridge layout ---------- */
var DEPTH_RATIO={slab:{n:'Reinforced concrete slab',r:0.033,smin:6,smax:14,dmin:0.0},
 box:{n:'Prestressed concrete box girder',r:0.045,smin:30,smax:60},
 ibeam:{n:'Precast prestressed I-girder',r:0.045,smin:18,smax:40},
 tbeam:{n:'Reinforced concrete T-beam',r:0.07,smin:10,smax:22},
 steel:{n:'Steel plate girder (composite)',r:0.04,smin:25,smax:70}};
T({id:'S04',tab:'bridge',name:'Bridge layout and quantities',
desc:'Span arrangement, deck width, girders, superstructure depth, abutments, piers, soffit and freeboard check, quantity take-off, elevation and cross-section drawings.',
inputs:[
 {key:'len',label:'Total bridge length (m)',type:'number',value:90},
 {key:'type',label:'Superstructure type',type:'select',options:Object.keys(DEPTH_RATIO).map(function(k){return {value:k,label:DEPTH_RATIO[k].n};}),value:'ibeam'},
 {key:'lanes',label:'Traffic lanes',type:'number',value:2},
 {key:'lw',label:'Lane width (m)',type:'number',value:3.65,step:0.05},
 {key:'sh',label:'Shoulder each side (m)',type:'number',value:1.5,step:0.1},
 {key:'sw',label:'Sidewalk each side (m, 0 = none)',type:'number',value:1.5,step:0.1},
 {key:'bar',label:'Barrier width each side (m)',type:'number',value:0.5,step:0.05},
 {key:'sp',label:'Preferred span (m, 0 = auto)',type:'number',value:0},
 {key:'gs',label:'Target girder spacing (m)',type:'number',value:2.6,step:0.1},
 {key:'rl',label:'Road level at deck top (m)',type:'number',value:105,step:0.1},
 {key:'bed',label:'River bed level (m)',type:'number',value:92,step:0.1},
 {key:'hfl',label:'Design flood level (m)',type:'number',value:99,step:0.1},
 {key:'ab',label:'Abutment height (m)',type:'number',value:6,step:0.5},
 {key:'rebar',label:'Steel in RC (kg/m³)',type:'number',value:180}],
run:function(v){
  var T0=DEPTH_RATIO[v.type]||DEPTH_RATIO.ibeam,len=N(v.len),lanes=Math.round(N(v.lanes)),lw=N(v.lw),sh=N(v.sh),sw=N(v.sw),bar=N(v.bar);
  if(!(len>0&&lanes>0))throw new Error('Check length and lanes');
  var carriage=lanes*lw+2*sh,deck=carriage+2*(sw+bar);
  var pref=N(v.sp)>0?N(v.sp):(T0.smin+T0.smax)/2;
  var spans=Math.max(1,Math.round(len/pref)),span=len/spans;
  var rows=[];
  if(span<T0.smin)rows.push(IPR.finding('WARN','Span','Span '+F(span,1)+' m is short for '+T0.n+' (usual '+T0.smin+' to '+T0.smax+' m). Use fewer spans or a lighter type.',''));
  else if(span>T0.smax)rows.push(IPR.finding('WARN','Span','Span '+F(span,1)+' m is long for '+T0.n+' (usual '+T0.smin+' to '+T0.smax+' m). Add spans or change type.',''));
  else rows.push(IPR.finding('PASS','Span',spans+' span(s) of '+F(span,2)+' m, within the usual range for '+T0.n,''));
  var depth=Math.max(0.3,ceilTo(T0.r*span,0.05));
  var gs=N(v.gs),ng=v.type==='slab'?0:Math.max(2,Math.round((deck-bar*2)/gs)+1);
  var sg=ng?(deck-2*bar-1.0)/(ng-1):0; // girders inside, 0.5 m min overhang each side from barrier face
  var ts=v.type==='slab'?depth:Math.max(0.2,ceilTo((sg*1000+3000)/30/1000,0.025));
  var ov=ng?(deck-(ng-1)*sg)/2:0;
  if(ng&&(sg<1.8||sg>3.6))rows.push(IPR.finding('WARN','Girder spacing',F(sg,2)+' m is outside 1.8 to 3.6 m.',''));
  if(ng&&ov>0.45*sg+0.4)rows.push(IPR.finding('WARN','Overhang','Overhang '+F(ov,2)+' m is large, check deck cantilever design.',''));
  rows.push(IPR.finding('INFO','Deck','Overall width '+F(deck,2)+' m (carriageway '+F(carriage,2)+' m)'+(ng?', '+ng+' girders at '+F(sg,2)+' m, deck slab '+F(ts*1000,0)+' mm':', solid slab '+F(depth*1000,0)+' mm'),''));
  var superD=(ng?depth+ts*0:depth)+(ng?ts:0), soffit=N(v.rl)-0.075-superD;
  var free=soffit-N(v.hfl);
  rows.push(IPR.finding(free>=1?'PASS':(free>=0.5?'WARN':'FAIL'),'Freeboard','Soffit '+F(soffit,2)+' m, design flood '+F(N(v.hfl),2)+' m, clearance '+F(free,2)+' m'+(free<1?' (1.0 m is typical minimum for debris; 0.5 m absolute).':''),''));
  var clr=soffit-N(v.bed);
  rows.push(IPR.finding('INFO','Pier height',F(N(v.rl)-N(v.bed),1)+' m from bed to deck top; superstructure depth incl. slab '+F(superD,2)+' m',''));
  // quantities
  var deckC=deck*len*(ng?ts:depth);
  var girderArea={ibeam:0.55+0.0*span,box:Math.max(2.8,0.1*span),tbeam:0.45+0.012*span,steel:0}[v.type]||0;
  var girderC=ng?girderArea*(v.type==='box'?1:ng)*len:0;
  var steelT=v.type==='steel'?ng*len*(0.1+0.0033*span)*7.85/1:0; // t: web+flanges mean area (m2)*len*7.85
  var barC=2*0.35*len;
  var pierH=Math.max(2,N(v.rl)-N(v.bed)-superD-1.2),npiers=spans-1;
  var pierCap=npiers*(deck-1)*1.4*1.2,pierColsN=Math.max(1,Math.round(deck/6));
  var pierCols=npiers*pierColsN*Math.PI*0.6*0.6*pierH;
  var abH=N(v.ab),abC=2*(deck*0.8*abH+deck*(0.8*abH*0.9)*0.5+deck*3.0*1.0*0.0)+2*deck*4.0*0.9;
  var foot=npiers*(pierColsN>1?deck:3.5)*3.5*1.2;
  var conc=deckC+girderC+barC+pierCap+pierCols+abC+foot;
  var rc=(deckC+barC+pierCap+pierCols+abC+foot)*N(v.rebar)/1000,ps=girderC*60/1000;
  rows.push(IPR.finding('INFO','Quantities','Concrete '+F(conc,0)+' m³ · reinforcement '+F(rc,1)+' t · prestress strand about '+F(ps,1)+' t'+(steelT?' · structural steel about '+F(steelT,0)+' t':'')+' (take-off from the layout, ±20%)',''));
  rows.push(IPR.finding('INFO','Bearings & joints',2*spans*Math.max(ng,2)+' bearings, '+(spans+1)+' expansion joints along '+F(deck,1)+' m width',''));
  // elevation drawing
  var shapes=[],lines=[],texts=[],L0=0;
  shapes.push({pts:[[-8,N(v.bed)-3],[len+8,N(v.bed)-3],[len+8,N(v.bed)],[-8,N(v.bed)]],fill:GROUND,stroke:null});
  var waterFloor=N(v.bed);
  shapes.push({pts:[[0,waterFloor],[len,waterFloor],[len,N(v.hfl)],[0,N(v.hfl)]],fill:'rgba(76,120,201,0.35)',stroke:null});
  shapes.push({pts:[[-8,N(v.rl)-0.1],[len+8,N(v.rl)-0.1],[len+8,N(v.rl)],[-8,N(v.rl)]],fill:ASPH,stroke:null});
  shapes.push({pts:[[0,soffit],[len,soffit],[len,N(v.rl)-0.1],[0,N(v.rl)-0.1]],fill:CONC,stroke:'#cbd6ee',w:1});
  for(var k=1;k<spans;k++){var px=k*span;shapes.push({pts:[[px-0.7,N(v.bed)-1.2],[px+0.7,N(v.bed)-1.2],[px+0.7,soffit],[px-0.7,soffit]],fill:CONC,stroke:'#cbd6ee',w:1});}
  shapes.push({pts:[[-3,N(v.bed)-1],[0,N(v.bed)-1],[0,soffit],[-3,N(v.rl)-0.1]],fill:CONC,stroke:'#cbd6ee',w:1});
  shapes.push({pts:[[len,N(v.bed)-1],[len+3,N(v.bed)-1],[len+3,N(v.rl)-0.1],[len,soffit]],fill:CONC,stroke:'#cbd6ee',w:1});
  lines.push({a:[0,N(v.hfl)],b:[len,N(v.hfl)],color:'#4c78c9',dash:true});
  texts.push({x:len/2,y:N(v.rl)+0.9,t:spans+' x '+F(span,1)+' m = '+F(len,1)+' m',color:'#FFB703'});
  texts.push({x:len/2,y:N(v.hfl)-0.8,t:'Design flood '+F(N(v.hfl),1),color:'#9db3d6'});
  var el={kind:'sketch',title:'Bridge elevation',h:230,shapes:shapes,lines:lines,texts:texts};
  // cross section
  var s2=[],t2=[],xl=-deck/2;
  s2.push({pts:[[xl,0],[xl+deck,0],[xl+deck,ts],[xl,ts]],fill:CONC,stroke:'#cbd6ee',w:1});
  for(var g=0;g<ng;g++){var gx=xl+ov+g*sg;
    if(v.type==='box'){}else s2.push({pts:[[gx-0.35,-depth+ts],[gx+0.35,-depth+ts],[gx+0.1,0],[gx-0.1,0]],fill:CONC,stroke:'#cbd6ee',w:1});
  }
  if(!ng)s2=[{pts:[[xl,0],[xl+deck,0],[xl+deck,-depth],[xl,-depth]],fill:CONC,stroke:'#cbd6ee',w:1.5}];
  var topY=ng?ts:0;
  s2.push({pts:[[xl,topY],[xl+bar,topY],[xl+bar,topY+0.8],[xl,topY+0.8]],fill:'#53648a',stroke:'#cbd6ee'});
  s2.push({pts:[[xl+deck-bar,topY],[xl+deck,topY],[xl+deck,topY+0.8],[xl+deck-bar,topY+0.8]],fill:'#53648a',stroke:'#cbd6ee'});
  t2.push({x:0,y:topY+1.3,t:'Deck '+F(deck,2)+' m: '+lanes+' lanes x '+F(lw,2)+', shoulders '+F(sh,1)+', sidewalks '+F(sw,1),color:'#FFB703'});
  t2.push({x:0,y:-depth-0.7,t:T0.n+', depth '+F(depth,2)+' m',color:'#9db3d6'});
  var cs={kind:'sketch',title:'Bridge cross section',h:200,shapes:s2,lines:[],texts:t2};
  return {rows:rows,summary:{'Spans':spans+' x '+F(span,1)+' m','Deck width':F(deck,2)+' m','Superstructure depth':F(superD,2)+' m','Soffit level':F(soffit,2)+' m','Freeboard':F(free,2)+' m','Concrete':F(conc,0)+' m³'},
   charts:[el,cs],exports:[svgExport('S04-bridge-elevation.svg',el),svgExport('S04-bridge-section.svg',cs)]};
}});

/* ---------- S05 Girder screening (HL-93) ---------- */
function truckMoment(L,xs,ws){ // max midspan-governed simple-span moment of axle group; scan positions
  var best=0,Rm=0;
  for(var p=-30;p<=L+30;p+=0.05){
    var sum=0,R=0;
    xs.forEach(function(x,i){var a=p+x;if(a>=0&&a<=L){R+=ws[i]*(L-a)/L;}});
    var M=function(at){var m=R*at;xs.forEach(function(x,i){var a=p+x;if(a>=0&&a<=at)m-=ws[i]*(at-a);});return m;};
    var step=Math.max(0.05,L/80);
    for(var c=0;c<=L;c+=step)best=Math.max(best,M(c));
  }
  return best;
}
T({id:'S05',tab:'bridge',name:'Bridge girder screening (HL-93)',
desc:'Simple-span girder: dead load, HL-93 truck / tandem + lane moment and shear with distribution factors and impact, Strength I factored demand, live-load deflection limit.',
inputs:[
 {key:'L',label:'Span (m)',type:'number',value:30},
 {key:'S',label:'Girder spacing (m)',type:'number',value:2.6,step:0.1},
 {key:'ts',label:'Deck slab thickness (mm)',type:'number',value:200},
 {key:'wg',label:'Girder self weight (kN/m)',type:'number',value:13.5,step:0.5},
 {key:'wb',label:'Barrier + overlay per girder (kN/m)',type:'number',value:4.5,step:0.5},
 {key:'ng',label:'Number of girders',type:'number',value:5},
 {key:'EI',label:'Girder EI (MN·m²)',type:'number',value:900}],
run:function(v){
  var L=N(v.L),S=N(v.S),ts=N(v.ts)/1000,wg=N(v.wg),wb=N(v.wb),ng=N(v.ng);
  if(!(L>3&&S>0))throw new Error('Check span and spacing');
  var wd=wg+25*ts*S*1.0+wb; // kN/m DC+DW per girder
  var Mdc=wd*L*L/8,Vdc=wd*L/2;
  var truck=truckMoment(L,[0,4.3,8.6],[35,145,145]);
  var tandem=truckMoment(L,[0,1.2],[110,110]);
  var lane=9.3*L*L/8,Mveh=Math.max(truck,tandem);
  var MLL=1.33*Mveh+lane;
  // shear (support): truck at support
  var Vtruck=145*(1+(L-4.3)/L)+35*((L-8.6)/L>0?(L-8.6)/L:0);Vtruck=Math.max(Vtruck,35*1+145*(L-4.3)/L+145*Math.max(0,(L-8.6))/L);
  var Vtr=35*Math.max(0,(L-8.6)/L)+145*Math.max(0,(L-4.3)/L)+145;
  var VLL=1.33*Math.max(Vtr,110+110*(L-1.2)/L)+9.3*L/2;
  // distribution factors (interior girder, AASHTO 4.6.2.2, Kg term taken as 1.0 for screening)
  var DFm=ng>=3?Math.min(1,0.075+Math.pow(S/2.9,0.6)*Math.pow(S/L,0.2)):1;
  var DFv=ng>=3?Math.min(1,0.36+S/7.6):1;
  var Mu=1.25*Mdc+1.75*DFm*MLL,Vu=1.25*Vdc+1.75*DFv*VLL;
  var defl=(DFm*(Mveh*1.33/1000)*L*L/(12*N(v.EI))*1000*1.0); // very approximate m*1000 = mm, uniform-load equivalent
  var delLim=L*1000/800;
  var wLive=8*DFm*MLL/(L*L);
  var delLive=5*wLive*Math.pow(L,4)/(384*N(v.EI)*1000)*1000;
  var rows=[
   IPR.finding('INFO','Dead load','DC+DW '+F(wd,1)+' kN/m per girder: M = '+F(Mdc,0)+' kN·m, V = '+F(Vdc,0)+' kN',''),
   IPR.finding('INFO','Live load (HL-93)','Truck M '+F(truck,0)+', tandem M '+F(tandem,0)+', lane M '+F(lane,0)+' kN·m (before impact 1.33 and DF)',''),
   IPR.finding('INFO','Distribution factors','Moment '+F(DFm,3)+' · shear '+F(DFv,3)+' (interior girder, Kg term set to 1.0)',''),
   IPR.finding('PASS','Strength I demand','Mu = '+F(Mu,0)+' kN·m · Vu = '+F(Vu,0)+' kN per girder',''),
   IPR.finding(delLive<=delLim?'PASS':'WARN','Live-load deflection',F(delLive,1)+' mm vs L/800 = '+F(delLim,1)+' mm'+(delLive<=delLim?'':' (increase EI or girder depth)'),'')];
  // required prestress area quick: Mu = As fps (0.9 d)... assume d = 0.85 H
  var Hg=Math.max(0.4,ceilTo(0.045*L,0.05)),d=0.85*Hg+ts*0;
  var fps=1700e3; // kPa
  var Aps=Mu/(0.9*fps*0.9*d)*1e4; // cm2 => m2*1e4
  rows.push(IPR.finding('INFO','Screening reinforcement','At depth '+F(Hg,2)+' m, about '+F(Aps,0)+' cm² of prestressing steel per girder (about '+Math.ceil(Aps/1.4)+' x 15.2 mm strands) before losses. Final design needs a full section analysis.',''));
  var pts=[],xs=[];for(var i=0;i<=20;i++){var x=L*i/20;pts.push([x,(wd*x*(L-x)/2)*1.25/1000]);}
  return {rows:rows,summary:{'Mu':F(Mu,0)+' kN·m','Vu':F(Vu,0)+' kN','DF moment':F(DFm,3),'Dead load':F(wd,1)+' kN/m'},
   charts:[{kind:'line',title:'Factored dead-load moment (MN·m) along span',series:[{name:'1.25 DC',pts:pts,color:'#FFB703'}],xfmt:function(x){return x.toFixed(0)+' m';}}]};
}});

/* ---------- S06 Retaining wall ---------- */
T({id:'S06',tab:'bridge',name:'Cantilever retaining wall',
desc:'Rankine earth pressure, base sized by iteration for overturning, sliding and bearing. Gives dimensions, stability factors, quantities and a drawing.',
inputs:[
 {key:'H',label:'Retained height (m)',type:'number',value:4.5,step:0.1},
 {key:'phi',label:'Backfill friction angle (deg)',type:'number',value:32},
 {key:'g',label:'Backfill unit weight (kN/m³)',type:'number',value:18,step:0.5},
 {key:'q',label:'Surcharge (kPa)',type:'number',value:12,step:1},
 {key:'phib',label:'Foundation soil friction (deg)',type:'number',value:30},
 {key:'qa',label:'Allowable bearing pressure (kPa)',type:'number',value:200,step:10},
 {key:'Df',label:'Embedment depth (m)',type:'number',value:0.8,step:0.1},
 {key:'rebar',label:'Steel (kg/m³)',type:'number',value:90}],
run:function(v){
  var H=N(v.H),phi=IPR.rad(N(v.phi)),g=N(v.g),q=N(v.q),phib=IPR.rad(N(v.phib)),qa=N(v.qa),Df=N(v.Df);
  if(!(H>0.5))throw new Error('Wall height too small');
  var Ka=Math.pow(Math.tan(Math.PI/4-phi/2),2),Kp=1/Ka;
  var tb=Math.max(0.4,ceilTo(H/10,0.05)),ts=Math.max(0.25,ceilTo(H/16,0.05)),tt=ts;  // base thickness, stem top thickness
  var res=null;
  for(var B=ceilTo(0.5*H,0.1);B<=1.2*H+3;B+=0.1){
    var toe=Math.max(0.3,ceilTo(B*0.28,0.05)),heel=B-toe-ts-0.1; if(heel<0.3)continue;
    var Hh=H+tb; // total height of earth pressure
    var Pa=0.5*Ka*g*Hh*Hh,Pq=Ka*q*Hh;
    var Ma=Pa*Hh/3+Pq*Hh/2,Fh=Pa+Pq;
    var Wstem=25*(H)*(ts+0.1)/2*1+0*0; // stem triangle-trapezoid avg width (ts+ (ts+0.1)) ... approximate
    var stemW=25*H*(ts+0.05),stemX=toe+(ts+0.1)/2;
    var baseW=25*B*tb,baseX=B/2;
    var soilW=g*H*heel,soilX=B-heel/2;
    var qW=q*heel,qX=B-heel/2;
    var Wv=stemW+baseW+soilW+qW;
    var Mr=stemW*stemX+baseW*baseX+soilW*soilX+qW*qX;
    var Pp=0.5*Kp*g*Df*Df;
    var FSo=Mr/Ma,FSs=(Wv*Math.tan(phib*0.67)+Pp*0.5)/Fh;
    var xr=(Mr-Ma)/Wv,e=B/2-xr;
    var qmax=Wv/B*(1+6*e/B),qmin=Wv/B*(1-6*e/B);
    var ok=FSo>=2&&FSs>=1.5&&qmax<=qa&&qmin>=0&&Math.abs(e)<=B/6;
    res={B:B,toe:toe,heel:heel,FSo:FSo,FSs:FSs,qmax:qmax,qmin:qmin,e:e,Wv:Wv,Fh:Fh,ok:ok};
    if(ok)break;
  }
  var r=res;
  var conc=(r.B*tb+H*(ts+0.05));
  var shapes=[],texts=[];
  var tx=r.toe,x0=0;
  shapes.push({pts:[[-1.5,-tb-Df+Df*0],[r.B+4,-tb-Df+Df*0],[r.B+4,-tb],[-1.5,-tb]],fill:GROUND,stroke:null});
  shapes.push({pts:[[r.B,tb*0],[r.B+4,tb*0],[r.B+4,H],[r.B,H]],fill:'#4b3d27',stroke:null});
  shapes.push({pts:[[0,-tb],[r.B,-tb],[r.B,0],[0,0]],fill:CONC,stroke:'#cbd6ee',w:1.5});
  shapes.push({pts:[[tx,0],[tx+ts+0.1,0],[tx+ts,H],[tx,H]],fill:CONC,stroke:'#cbd6ee',w:1.5});
  shapes.push({pts:[[tx+ts+0.1,0],[r.B,0],[r.B+4,H],[tx+ts,H]],fill:'#4b3d27',stroke:null});
  texts.push({x:r.B/2,y:-tb-0.5,t:'Base '+F(r.B,2)+' x '+F(tb,2)+' m, toe '+F(r.toe,2)+' m, stem '+F(ts+0.1,2)+' to '+F(ts,2)+' m',color:'#9db3d6'});
  texts.push({x:r.B+2,y:H+0.5,t:'Retained height '+F(H,2)+' m',color:'#FFB703'});
  var spec={kind:'sketch',title:'Cantilever retaining wall',h:260,shapes:shapes,lines:[],texts:texts};
  var rows=[
   IPR.finding(r.ok?'PASS':'FAIL','Result',r.ok?'Base width '+F(r.B,2)+' m satisfies all checks':'No base up to '+F(1.2*H+3,1)+' m satisfies the checks: improve the soil, add a shear key or use counterforts',''),
   IPR.finding(r.FSo>=2?'PASS':'FAIL','Overturning','FS = '+F(r.FSo,2)+' (min 2.0)',''),
   IPR.finding(r.FSs>=1.5?'PASS':'FAIL','Sliding','FS = '+F(r.FSs,2)+' (min 1.5, base friction 2/3 phi)',''),
   IPR.finding(r.qmax<=qa?'PASS':'FAIL','Bearing','q max '+F(r.qmax,0)+' kPa, q min '+F(r.qmin,0)+' kPa, allowable '+F(qa,0)+' kPa',''),
   IPR.finding(Math.abs(r.e)<=r.B/6?'PASS':'WARN','Eccentricity','e = '+F(r.e,3)+' m (limit B/6 = '+F(r.B/6,3)+' m)',''),
   IPR.finding('INFO','Pressure','Ka = '+F(Ka,3)+', total horizontal force '+F(r.Fh,0)+' kN per m. Stem and base reinforcement still need structural design.','')];
  return {rows:rows,summary:{'Base width':F(r.B,2)+' m','Concrete':F(conc,2)+' m³/m','Steel':F(conc*N(v.rebar),0)+' kg/m','FS overturning':F(r.FSo,2),'FS sliding':F(r.FSs,2)},charts:[spec],exports:[svgExport('S06-retaining-wall.svg',spec)]};
}});

})(IPR);
