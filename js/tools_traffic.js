/* InfraPilot Roads - Traffic & intersections S07-S12, cost estimate S13. Preliminary screening calculators. */
"use strict";
(function(IPR){
var T=IPR.ui.register,F=IPR.fmt,U=IPR.sUtil;
function N(x){return +x;}

/* ---------- S07 Turn lane length ---------- */
T({id:'S07',tab:'traffic',name:'Turn lane length (taper, decel, storage)',
desc:'Auxiliary turn lane: taper, deceleration and queue storage length from speed, volumes and signal cycle.',
inputs:[
 {key:'V',label:'Design speed (km/h)',type:'number',value:80},
 {key:'Vt',label:'Speed at turn (km/h)',type:'number',value:20},
 {key:'a',label:'Comfortable deceleration (m/s²)',type:'number',value:2.5,step:0.1},
 {key:'q',label:'Turning volume (veh/h)',type:'number',value:180},
 {key:'signal',label:'Signalised?',type:'select',options:[{value:'1',label:'Yes'},{value:'0',label:'No (stop/yield)'}],value:'1'},
 {key:'cycle',label:'Cycle length (s)',type:'number',value:90},
 {key:'w',label:'Turn lane width (m)',type:'number',value:3.3,step:0.05},
 {key:'hv',label:'Heavy vehicles (%)',type:'number',value:8}],
run:function(v){
  var V=N(v.V)/3.6,Vt=N(v.Vt)/3.6,a=N(v.a),q=N(v.q);
  if(!(V>Vt&&a>0))throw new Error('Design speed must exceed turn speed');
  var taper=Math.max(15,N(v.w)*(N(v.V)>=70?15:8)); // 1:15 at high speed, 1:8 urban
  var decel=(V*V-Vt*Vt)/(2*a)-taper*0.35; // part of the decel occurs in the taper
  decel=Math.max(decel,0);
  var avgLen=6.5+N(v.hv)/100*(15-6.5)*1.0;
  var stor;
  if(N(v.signal)==1){var perCycle=q*N(v.cycle)/3600;stor=Math.max(2,Math.ceil(2*perCycle))*avgLen;}
  else{var rho=Math.min(q/ 360,0.9);var Q95=Math.max(2,Math.ceil(2.9*rho/(1-rho)));stor=Q95*avgLen;}
  stor=Math.max(stor,15);
  var total=taper+decel+stor;
  var shapes=[{pts:[[0,0],[total+20,0],[total+20,3.65],[0,3.65]],fill:'#222c3d',stroke:'#cbd6ee'},
   {pts:[[0,-N(v.w)],[total-taper+0,-N(v.w)],[total,0]].concat([[0,0]]),fill:'#2a3550',stroke:'#cbd6ee'}];
  shapes.push({pts:[[0,-N(v.w)],[total-taper,-N(v.w)],[total,0],[0,0]],fill:'#2a3550',stroke:'#FFB703',w:1.5});
  var spec={kind:'sketch',title:'Right-turn lane (plan, not to scale vertically)',h:150,shapes:shapes,lines:[{a:[total,-4.5],b:[total-taper,-4.5],color:'#9db3d6'},{a:[total-taper,-4.5],b:[total-taper-decel,-4.5],color:'#34d399'},{a:[total-taper-decel,-4.5],b:[0,-4.5],color:'#FFB703'}],
   texts:[{x:total-taper/2,y:-5.6,t:'Taper '+F(taper,0)+' m',color:'#9db3d6'},{x:total-taper-decel/2,y:-5.6,t:'Decel '+F(decel,0),color:'#34d399'},{x:stor/2,y:-5.6,t:'Storage '+F(stor,0),color:'#FFB703'}]};
  return {rows:[IPR.finding('PASS','Turn lane','Total '+F(total,0)+' m: taper '+F(taper,0)+' + deceleration '+F(decel,0)+' + storage '+F(stor,0),''),
   IPR.finding(q>400?'WARN':'INFO','Volume',q>400?'Above 400 veh/h consider a double turn lane.':'Single lane is enough at this volume.','')],
   summary:{'Taper':F(taper,0)+' m','Deceleration':F(decel,0)+' m','Storage':F(stor,0)+' m','Total':F(total,0)+' m'},charts:[spec],exports:[U.svgExport('S07-turn-lane.svg',spec)]};
}});

/* ---------- S08 Road capacity and lanes required ---------- */
T({id:'S08',tab:'traffic',name:'Road capacity, LOS and lanes required',
desc:'Peak-hour volume from AADT, growth to the design year, v/c per lane and level of service, lanes needed per direction.',
inputs:[
 {key:'aadt',label:'AADT (veh/day, both ways)',type:'number',value:24000},
 {key:'K',label:'K factor (peak hour / AADT, %)',type:'number',value:10,step:0.5},
 {key:'D',label:'Directional split (%)',type:'number',value:60},
 {key:'hv',label:'Heavy vehicles (%)',type:'number',value:10},
 {key:'g',label:'Growth (% per year)',type:'number',value:3.5,step:0.1},
 {key:'yrs',label:'Design life (years)',type:'number',value:20},
 {key:'cap',label:'Capacity per lane (pcu/h)',type:'number',value:1800},
 {key:'ter',label:'Terrain',type:'select',options:[{value:'1.5',label:'Level (PCE 1.5)'},{value:'2.5',label:'Rolling (PCE 2.5)'},{value:'4.5',label:'Mountainous (PCE 4.5)'}],value:'1.5'},
 {key:'lanes',label:'Existing lanes per direction',type:'number',value:1}],
run:function(v){
  var a=N(v.aadt),K=N(v.K)/100,D=N(v.D)/100,hv=N(v.hv)/100,g=N(v.g)/100,yrs=N(v.yrs),cap=N(v.cap),pce=N(v.ter);
  var fhv=1/(1+hv*(pce-1));
  function los(vc){return vc<=0.35?'A':vc<=0.55?'B':vc<=0.75?'C':vc<=0.9?'D':vc<=1?'E':'F';}
  var rows=[],pts=[],lanesNeeded=0,exceed=null;
  for(var y=0;y<=yrs;y++){
    var vol=a*Math.pow(1+g,y)*K*D/fhv;
    var vc=vol/(cap*N(v.lanes));pts.push([y,vc]);
    if(vc>0.9&&exceed==null)exceed=y;
  }
  var vFin=a*Math.pow(1+g,yrs)*K*D/fhv,v0=a*K*D/fhv;
  lanesNeeded=Math.max(1,Math.ceil(vFin/(cap*0.8)));
  rows.push(IPR.finding('INFO','Today','Design hourly volume '+F(v0,0)+' pcu/h per direction, v/c '+F(v0/(cap*N(v.lanes)),2)+' (LOS '+los(v0/(cap*N(v.lanes)))+')',''));
  rows.push(IPR.finding('INFO','Year '+yrs,'Design hourly volume '+F(vFin,0)+' pcu/h per direction, v/c with existing lanes '+F(vFin/(cap*N(v.lanes)),2)+' (LOS '+los(vFin/(cap*N(v.lanes)))+')',''));
  rows.push(IPR.finding(lanesNeeded>N(v.lanes)?'WARN':'PASS','Lanes required',lanesNeeded+' lane(s) per direction keep LOS at D or better in year '+yrs+(exceed!=null?'. Existing lanes pass LOS D limit (v/c 0.9) in year '+exceed+'.':'.'),''));
  return {rows:rows,summary:(function(){var o={'Lanes needed':lanesNeeded+' per direction'};o['Year-'+yrs+' volume']=F(vFin,0)+' pcu/h/dir';o['Heavy vehicle factor']=F(fhv,3);return o;})(),
   charts:[{kind:'line',title:'v/c ratio by year (existing lanes)',series:[{name:'v/c',pts:pts,color:'#FFB703'},{name:'LOS D limit',pts:[[0,0.9],[yrs,0.9]],color:'#f87171',dash:true}],xfmt:function(x){return 'Y'+x.toFixed(0);},y0:0}]};
}});

/* ---------- S09 Signal timing (Webster) ---------- */
T({id:'S09',tab:'traffic',name:'Signal timing (Webster)',
desc:'Optimum cycle, green splits and average delay for a 2 to 4 phase signal from critical lane flows and saturation flows.',
inputs:[
 {key:'f',label:'Critical flows per phase (veh/h, comma separated)',type:'text',value:'650,520,300,240'},
 {key:'s',label:'Saturation flow per lane (veh/h)',type:'number',value:1800},
 {key:'lost',label:'Lost time per phase (s)',type:'number',value:4},
 {key:'amber',label:'Amber + all-red (s)',type:'number',value:4}],
run:function(v){
  var fl=String(v.f).split(/[ ,;]+/).map(parseFloat).filter(function(x){return !isNaN(x)&&x>0;});
  if(fl.length<2||fl.length>6)throw new Error('Enter 2 to 6 phase flows');
  var s=N(v.s),Lp=N(v.lost),n=fl.length,L=n*Lp,y=fl.map(function(f){return f/s;}),Y=y.reduce(function(a,b){return a+b;},0);
  if(Y>=0.95)return {rows:[IPR.finding('FAIL','Capacity','Sum of critical flow ratios Y = '+F(Y,2)+' is at or above 0.95: the junction is over capacity. Add lanes or phases, or consider a grade-separated solution.','')],summary:{'Y':F(Y,2)}};
  var C0=Math.min(150,Math.max(40,(1.5*L+5)/(1-Y)));
  var geff=C0-L,rows=[],tot=0;
  fl.forEach(function(f,i){
    var g=geff*y[i]/Y,x=y[i]*C0/(g*1.0);var lam=g/C0;
    var d=C0*Math.pow(1-lam,2)/(2*(1-lam*Math.min(1,x)))+Math.pow(x,2)/(2*f/3600*(1-x))*0;
    d=C0*Math.pow(1-lam,2)/(2*(1-lam*Math.min(1,x)));
    tot+=d*f;
    var los=d<=10?'A':d<=20?'B':d<=35?'C':d<=55?'D':d<=80?'E':'F';
    rows.push(IPR.finding(x>0.95?'WARN':'PASS','Phase '+(i+1),'Green '+F(g,0)+' s (+ '+F(N(v.amber),0)+' s clearance) · v/c '+F(x,2)+' · delay '+F(d,1)+' s · LOS '+los,''));
  });
  var dAvg=tot/fl.reduce(function(a,b){return a+b;},0);
  return {rows:rows,summary:{'Cycle':F(C0,0)+' s','Y':F(Y,2),'Lost time':F(L,0)+' s','Avg delay':F(dAvg,1)+' s'}};
}});

/* ---------- S10 Roundabout capacity ---------- */
T({id:'S10',tab:'traffic',name:'Roundabout entry capacity',
desc:'Entry capacity vs circulating flow (HCM form), v/c, delay and level of service per approach.',
inputs:[
 {key:'lanes',label:'Entry lanes',type:'select',options:[{value:'1',label:'1 lane'},{value:'2',label:'2 lanes'}],value:'1'},
 {key:'ent',label:'Entry flows N,E,S,W (veh/h)',type:'text',value:'420,380,500,310'},
 {key:'circ',label:'Circulating flows in front of each entry (veh/h)',type:'text',value:'300,420,350,280'},
 {key:'hv',label:'Heavy vehicles (%)',type:'number',value:8}],
run:function(v){
  var en=String(v.ent).split(/[ ,;]+/).map(parseFloat),ci=String(v.circ).split(/[ ,;]+/).map(parseFloat);
  if(en.length!==ci.length||en.some(isNaN)||ci.some(isNaN))throw new Error('Give the same number of entry and circulating flows');
  var two=N(v.lanes)==2,hvf=1/(1+N(v.hv)/100*0.5),rows=[],worst=0;
  en.forEach(function(e,i){
    var vc=ci[i]/hvf,c=(two?1130*Math.exp(-0.0007*vc)*1.0+0:1380*Math.exp(-0.00102*vc));
    if(two)c=1130*Math.exp(-0.0007*vc)*2*0.9;
    var vcr=(e/hvf)/c,T3=3600/c;
    var d=T3+900*0.25*((vcr-1)+Math.sqrt(Math.pow(vcr-1,2)+(3600/c)*vcr/(450*0.25)))+5*Math.min(vcr,1);
    var los=d<=10?'A':d<=15?'B':d<=25?'C':d<=35?'D':d<=50?'E':'F';
    worst=Math.max(worst,vcr);
    rows.push(IPR.finding(vcr>0.85?(vcr>1?'FAIL':'WARN'):'PASS','Entry '+(i+1),'Entry '+F(e,0)+' veh/h vs capacity '+F(c,0)+' pcu/h · v/c '+F(vcr,2)+' · delay '+F(d,1)+' s · LOS '+los,''));
  });
  rows.push(IPR.finding(worst>0.85?'WARN':'PASS','Overall',worst>0.85?'At least one entry is above v/c 0.85. Add an entry lane or flare.':'All entries are below v/c 0.85.',''));
  return {rows:rows,summary:{'Worst v/c':F(worst,2)}};
}});

/* ---------- S11 Intersection geometry ---------- */
var VEH={P:{r:7.3,cr:9},SU:{r:12.8,cr:12},'WB-15':{r:13.7,cr:15},'WB-20':{r:13.7,cr:18},'Bus':{r:12.8,cr:12}};
T({id:'S11',tab:'traffic',name:'Intersection geometry (T / 4-leg)',
desc:'Plan geometry: kerb return radius from the design vehicle, pedestrian crossing width, offsets and a sketch. Checks the angle of the minor road.',
inputs:[
 {key:'legs',label:'Legs',type:'select',options:[{value:'3',label:'T-junction'},{value:'4',label:'4-leg'}],value:'4'},
 {key:'veh',label:'Design vehicle',type:'select',options:Object.keys(VEH).map(function(k){return {value:k,label:k};}),value:'SU'},
 {key:'wm',label:'Major road width each way (m)',type:'number',value:7.3,step:0.1},
 {key:'wn',label:'Minor road width each way (m)',type:'number',value:3.65,step:0.05},
 {key:'ang',label:'Minor road angle with major (deg)',type:'number',value:90},
 {key:'ped',label:'Sidewalk width (m)',type:'number',value:2,step:0.1},
 {key:'rt',label:'Right-turn lanes on major',type:'select',options:[{value:'0',label:'None'},{value:'1',label:'Yes'}],value:'1'}],
run:function(v){
  var vh=VEH[v.veh]||VEH.SU,ang=N(v.ang),wm=N(v.wm),wn=N(v.wn),legs=N(v.legs);
  var cr=vh.cr*(ang<75||ang>105?1.25:1);
  var rows=[IPR.finding('INFO','Kerb return radius','Use R = '+F(cr,1)+' m for '+v.veh+(ang<75||ang>105?' (increased for skew '+F(ang,0)+'°)':'')+'; with a 2.5 m or wider parking or bike lane the radius can be reduced by up to 3 m.','')];
  rows.push(IPR.finding(ang<70||ang>110?'FAIL':(ang<80||ang>100?'WARN':'PASS'),'Angle',F(ang,0)+'° between roads'+(ang<70||ang>110?': realign the minor road to between 70 and 110 degrees (ideally 90).':''),''));
  var cross=wm*2+(N(v.rt)?3.3:0);
  rows.push(IPR.finding(cross>15?'WARN':'INFO','Pedestrian crossing','Crossing length on the major road '+F(cross,1)+' m'+(cross>15?': add a median refuge.':''),''));
  var sw=N(v.ped),R=cr;
  var shapes=[];
  var hw=wm,hn=wn,ext=30;
  // roads
  shapes.push({pts:[[-ext,-hw],[ext,-hw],[ext,hw],[-ext,hw]],fill:'#222c3d',stroke:null});
  shapes.push({pts:[[-hn,-ext],[hn,-ext],[hn,ext*(legs==4?1:0.01)],[-hn,ext*(legs==4?1:0.01)]],fill:'#222c3d',stroke:null});
  if(legs==3)shapes.push({pts:[[-hn,-ext],[hn,-ext],[hn,hw],[-hn,hw]],fill:'#222c3d',stroke:null});
  function arc(cx,cy,a0,a1){var p=[];for(var i=0;i<=10;i++){var a=a0+(a1-a0)*i/10;p.push([cx+R*Math.cos(a),cy+R*Math.sin(a)]);}return p;}
  var lines=[];
  // kerb returns (fillets) in each quadrant
  var q=[[1,1],[-1,1],[1,-1],[-1,-1]];
  q.forEach(function(s,idx){
    if(legs==3&&s[1]===1)return;
    var cx=s[0]*(hn+R),cy=s[1]*(hw+R);
    var a0,a1;
    if(s[0]>0&&s[1]>0){a0=Math.PI;a1=1.5*Math.PI;}
    else if(s[0]<0&&s[1]>0){a0=1.5*Math.PI;a1=2*Math.PI;}
    else if(s[0]>0&&s[1]<0){a0=0.5*Math.PI;a1=Math.PI;}
    else{a0=0;a1=0.5*Math.PI;}
    var pts=arc(cx,cy,a0,a1);
    shapes.push({pts:pts,close:false,fill:null,stroke:'#FFB703',w:1.5});
    shapes.push({pts:[[s[0]*hn,s[1]*hw],[s[0]*hn,s[1]*(hw+R)],[s[0]*(hn+R),s[1]*hw]].concat(pts.slice().reverse()).slice(0,3).concat([[s[0]*hn,s[1]*hw]]),fill:null,stroke:null});
  });
  lines.push({a:[-ext,0],b:[ext,0],color:'#FFB703',dash:true});
  lines.push({a:[0,-ext],b:[0,legs==4?ext:0],color:'#FFB703',dash:true});
  var spec={kind:'sketch',title:'Intersection plan, kerb return R='+F(R,1)+' m',h:300,shapes:shapes,lines:lines,texts:[{x:0,y:-ext-3,t:'Major road '+F(2*hw,1)+' m, minor road '+F(2*hn,2)+' m, sidewalk '+F(sw,1)+' m',color:'#9db3d6'}]};
  return {rows:rows,summary:{'Kerb radius':F(R,1)+' m','Crossing length':F(cross,1)+' m'},charts:[spec],exports:[U.svgExport('S11-intersection-plan.svg',spec)]};
}});

/* ---------- S12 Passing / stopping sight on this design ---------- */
T({id:'S12',tab:'traffic',name:'Stopping & decision sight distance table',
desc:'Required stopping sight distance and decision sight distance for a grade and speed range (AASHTO form), plus minimum K values for crest and sag curves.',
inputs:[
 {key:'g',label:'Grade (%, negative = downhill)',type:'number',value:0,step:0.5},
 {key:'t',label:'Perception-reaction time (s)',type:'number',value:2.5,step:0.1},
 {key:'a',label:'Deceleration (m/s²)',type:'number',value:3.4,step:0.1}],
run:function(v){
  var g=N(v.g)/100,t=N(v.t),a=N(v.a),rows=[];
  [40,50,60,70,80,90,100,110,120].forEach(function(V){
    var u=V/3.6,ssd=u*t+u*u/(2*(a+9.81*g));
    var dsd=u*10+u*u/(2*a);
    var Kcrest=ssd*ssd/(658),Ksag=ssd*ssd/(120+3.5*ssd);
    rows.push(IPR.finding('INFO',V+' km/h','SSD '+F(ssd,0)+' m · decision SD ≈ '+F(dsd,0)+' m · min K crest '+F(Kcrest,0)+' · min K sag '+F(Ksag,0),''));
  });
  return {rows:rows};
}});

/* ---------- S13 Bill of quantities and cost ---------- */
T({id:'S13',tab:'estimate',name:'Bill of quantities and cost estimate',
desc:'Road, drainage and structure quantities with unit rates. Edit the rates, add structure items, get the total with contingency. CSV export.',
inputs:[
 {key:'len',label:'Road length (km)',type:'number',value:5,step:0.1},
 {key:'w',label:'Paved width (m)',type:'number',value:11,step:0.1},
 {key:'cut',label:'Cut (m³)',type:'number',value:60000},
 {key:'fill',label:'Fill (m³)',type:'number',value:48000},
 {key:'t1',label:'Wearing course (mm)',type:'number',value:50},
 {key:'t2',label:'Binder course (mm)',type:'number',value:70},
 {key:'t3',label:'Base (mm)',type:'number',value:200},
 {key:'t4',label:'Subbase (mm)',type:'number',value:250},
 {key:'box',label:'Box culvert concrete (m³)',type:'number',value:0},
 {key:'bridge',label:'Bridge concrete (m³)',type:'number',value:0},
 {key:'steel',label:'Reinforcement + steel (t)',type:'number',value:0},
 {key:'rates',label:'Unit rates (item=rate per unit)',type:'textarea',value:'Excavation m3=6\nEmbankment m3=9\nWearing course m3=210\nBinder course m3=190\nBase m3=60\nSubbase m3=40\nConcrete m3=260\nSteel t=1100\nMarkings and signs km=9000\nDrainage and misc km=45000',ph:'name=rate'},
 {key:'cont',label:'Contingency (%)',type:'number',value:12}],
run:function(v){
  var rate={};String(v.rates).split(/\n/).forEach(function(l){var m=l.split('=');if(m.length==2)rate[m[0].trim()]=parseFloat(m[1]);});
  function r(k){if(rate[k]==null||isNaN(rate[k]))throw new Error('Missing rate: '+k);return rate[k];}
  var area=N(v.len)*1000*N(v.w);
  var items=[
   ['Excavation','m3',N(v.cut),r('Excavation m3')],
   ['Embankment','m3',N(v.fill),r('Embankment m3')],
   ['Wearing course','m3',area*N(v.t1)/1000,r('Wearing course m3')],
   ['Binder course','m3',area*N(v.t2)/1000,r('Binder course m3')],
   ['Base','m3',area*N(v.t3)/1000*1.1,r('Base m3')],
   ['Subbase','m3',area*N(v.t4)/1000*1.15,r('Subbase m3')],
   ['Box culvert concrete','m3',N(v.box),r('Concrete m3')],
   ['Bridge concrete','m3',N(v.bridge),r('Concrete m3')],
   ['Reinforcement and steel','t',N(v.steel),r('Steel t')],
   ['Markings and signs','km',N(v.len),r('Markings and signs km')],
   ['Drainage and misc','km',N(v.len),r('Drainage and misc km')]];
  var sum=0,rows=[],csvRows=[['Item','Unit','Quantity','Rate','Amount']];
  items.forEach(function(it){var amt=it[2]*it[3];sum+=amt;if(it[2]>0){rows.push(IPR.finding('INFO',it[0],F(it[2],1)+' '+it[1]+' x '+F(it[3],0)+' = '+F(amt,0),''));csvRows.push([it[0],it[1],it[2].toFixed(2),it[3],amt.toFixed(0)]);}});
  var cont=sum*N(v.cont)/100,total=sum+cont;
  rows.push(IPR.finding('PASS','Total','Direct cost '+F(sum,0)+' + contingency '+F(cont,0)+' = '+F(total,0)+' (currency of the rates entered)',''));
  csvRows.push(['Contingency','','','',cont.toFixed(0)],['Total','','','',total.toFixed(0)]);
  return {rows:rows,summary:{'Direct cost':F(sum,0),'Contingency':F(cont,0),'Total':F(total,0),'Cost per km':F(total/N(v.len),0)},exports:[{name:'S13-bill-of-quantities.csv',mime:'text/csv',data:U.csv(csvRows)}]};
}});

})(IPR);
