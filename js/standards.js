/* InfraPilot Roads - design standards rule tables (AASHTO 2018, ECP 104-2020, SHC 301, Dubai RTA 2018)
   Values are formula-based with per-standard parameter tables; every check cites its clause. */
"use strict";
(function(IPR){
var S={};IPR.standards=S;

/* Side friction factors f by speed (km/h) - AASHTO Green Book 2018 Table 3-7 style */
var F_AASHTO={30:0.20,40:0.17,50:0.16,60:0.15,70:0.14,80:0.14,90:0.13,100:0.12,110:0.11,120:0.09,130:0.09};
/* ECP 104-2020 (Egypt) similar to AASHTO */
var F_ECP={20:0.21,30:0.18,40:0.16,50:0.15,60:0.14,70:0.13,80:0.12,90:0.12,100:0.11,110:0.10,120:0.09};
/* SHC 301 (Saudi) mirrors AASHTO */
var F_SHC=F_AASHTO;
/* Dubai RTA 2018 */
var F_RTA={30:0.18,40:0.17,50:0.16,60:0.15,70:0.14,80:0.13,90:0.12,100:0.11,110:0.10,120:0.09,140:0.08};

var STANDARDS={
  AASHTO_2018:{label:'AASHTO 2018', emax:{low:0.04,normal:0.06,high:0.08,snow:0.10}, emaxDefault:0.08,
    f:F_AASHTO, tReact:2.5, aDecel:3.4,
    maxGrade:{rural:{60:8,70:7,80:7,90:6,100:5,110:5,120:4},urban:{60:9,70:8,80:8,90:7,100:6,110:6,120:5}},
    minGrade:0.5, KcrestMult:1, KsagHeadlight:true,
    clauseRadius:'GB2018 §3.3 (Table 3-13)', clauseSSD:'GB2018 §3.2 (Table 3-1)',
    clauseGrade:'GB2018 §3.4 (Table 3-2)', clauseK:'GB2018 §3.4.6 (Tables 3-34/3-36)',
    clauseSuper:'GB2018 §3.3.5', clauseRunoff:'GB2018 §3.3.8', climLaneSpeedDrop:15,
    laneWidth:3.6, intersectionAngleMin:60},
  ECP_104_2020:{label:'ECP 104-2020', emax:{low:0.04,normal:0.06,high:0.08}, emaxDefault:0.08,
    f:F_ECP, tReact:2.5, aDecel:3.4,
    maxGrade:{rural:{60:8,70:7,80:7,90:6,100:5,110:5,120:4},urban:{60:9,70:8,80:8,90:7,100:6,110:6,120:5}},
    minGrade:0.5, KcrestMult:1, KsagHeadlight:true,
    clauseRadius:'ECP 104-2020 §4.3', clauseSSD:'ECP 104-2020 §4.2',
    clauseGrade:'ECP 104-2020 §4.5', clauseK:'ECP 104-2020 §4.6',
    clauseSuper:'ECP 104-2020 §4.4', clauseRunoff:'ECP 104-2020 §4.4.3', climLaneSpeedDrop:15,
    laneWidth:3.65, intersectionAngleMin:60},
  SHC_301:{label:'SHC 301', emax:{low:0.04,normal:0.06,high:0.08,snow:0.10}, emaxDefault:0.08,
    f:F_SHC, tReact:2.5, aDecel:3.4,
    maxGrade:{rural:{60:8,70:7,80:7,90:6,100:5,110:5,120:4,130:4,140:3},urban:{60:9,70:8,80:8,90:7,100:6,110:6,120:5,130:5,140:4}},
    minGrade:0.5, KcrestMult:1, KsagHeadlight:true,
    clauseRadius:'SHC 301 §4.4', clauseSSD:'SHC 301 §4.3',
    clauseGrade:'SHC 301 §4.5', clauseK:'SHC 301 §4.6',
    clauseSuper:'SHC 301 §4.4.4', clauseRunoff:'SHC 301 §4.4.5', climLaneSpeedDrop:15,
    laneWidth:3.65, intersectionAngleMin:60},
  RTA_2018:{label:'Dubai RTA 2018', emax:{low:0.04,normal:0.06}, emaxDefault:0.06,
    f:F_RTA, tReact:2.5, aDecel:3.4,
    maxGrade:{rural:{60:8,70:7,80:6,90:6,100:5,110:5,120:4,140:4},urban:{60:8,70:7,80:7,90:6,100:6,110:5,120:5,140:4}},
    minGrade:0.3, KcrestMult:1, KsagHeadlight:true,
    clauseRadius:'RTA DM §4', clauseSSD:'RTA DM §4.3',
    clauseGrade:'RTA DM §4.5', clauseK:'RTA DM §4.6',
    clauseSuper:'RTA DM §4.4', clauseRunoff:'RTA DM §4.4.4', climLaneSpeedDrop:15,
    laneWidth:3.65, intersectionAngleMin:70}
};
S.get=function(id){return STANDARDS[id]||STANDARDS.AASHTO_2018;};
S.list=function(){return Object.keys(STANDARDS).map(function(k){return {id:k,label:STANDARDS[k].label};});};

function fAt(std,V){
  var speeds=Object.keys(std.f).map(Number).sort(function(a,b){return a-b;});
  var best=speeds[0];
  for(var i=0;i<speeds.length;i++){if(Math.abs(speeds[i]-V)<Math.abs(best-V))best=speeds[i];}
  return std.f[best];
}
/* minimum horizontal radius, m. R = V^2 / (127*(e+f)) */
S.minRadius=function(stdId,V,emax){
  var std=S.get(stdId);var e=emax||std.emaxDefault;var f=fAt(std,V);
  return {Rmin:V*V/(127*(e+f)), e:e, f:f, clause:std.clauseRadius};
};
/* design superelevation % for given R and V (simplified proportional method) */
S.designSuper=function(stdId,V,R,emax){
  var std=S.get(stdId);var e=emax||std.emaxDefault;var f=fAt(std,V);
  var Rmin=V*V/(127*(e+f));
  var ed=Math.min(e, Math.max(0.02, e*Rmin/R));
  return {e:ed, pct:ed*100, clause:std.clauseSuper};
};
/* stopping sight distance, m: SSD = 0.278*V*t + V^2/(254*(a/9.81 ± G)) */
S.ssd=function(stdId,V,grade){
  var std=S.get(stdId);var G=grade||0;var a=std.aDecel;
  var d=0.278*V*std.tReact + V*V/(254*(a/9.81+G));
  return {SSD:d, clause:std.clauseSSD};
};
/* minimum K for crest (SSD) and sag (headlight) vertical curves */
S.minK=function(stdId,V,type){
  var std=S.get(stdId);
  var ssd=S.ssd(stdId,V).SSD;
  var K;
  if(type==='crest'){var h1=1.08,h2=0.6;
    K=ssd>=(Math.sqrt(2*h1)+Math.sqrt(2*h2))? ssd*ssd/(200*Math.pow(Math.sqrt(h1)+Math.sqrt(h2),2)) : 2*ssd-200*Math.pow(Math.sqrt(h1)+Math.sqrt(h2),2);
    K=ssd*ssd/(200*Math.pow(Math.sqrt(h1)+Math.sqrt(h2),2));
  }else{var h=0.6,beam=IPR.rad(1);
    K=ssd*ssd/(200*(h+ssd*Math.tan(beam)));}
  return {K:Math.max(0,K), clause:std.clauseK};
};
/* max grade % by speed and context */
S.maxGrade=function(stdId,V,context){
  var std=S.get(stdId);var tbl=std.maxGrade[context||'rural']||std.maxGrade.rural;
  var speeds=Object.keys(tbl).map(Number).sort(function(a,b){return a-b;});
  var best=speeds[0];speeds.forEach(function(s){if(Math.abs(s-V)<Math.abs(best-V))best=s;});
  return {max:tbl[best], clause:std.clauseGrade};
};
/* superelevation runoff length (m): Lr = (w*n1*ed)*bw / delta */
S.runoff=function(stdId,V,ed,laneW,nLanes){
  var std=S.get(stdId);var w=(laneW||std.laneWidth)*(nLanes||1);
  var delta=Math.max(0.0035, 0.0086 - 0.0000357*V); // max relative gradient ~ AASHTO Table 3-17 approx
  var bw=0.75;
  var Lr=w*ed*bw/delta;
  return {Lr:Lr, delta:delta, clause:std.clauseRunoff};
};
/* relative speed consistency: V85 estimate on curve from radius (Lamm-style) */
S.v85curve=function(R){
  var v=Math.sqrt(127*R*(0.06+0.12)); // e=6%, f=0.12 nominal
  return Math.min(140,Math.max(20,v));
};
/* intersection sight distance (passenger car, stop control): ISD = 0.278*Vmajor*tg */
S.isd=function(stdId,V,tg){return {ISD:0.278*V*(tg||7.5), clause:'AASHTO GB2018 §9.5.3 (Case B1)'};};
/* passing sight distance approx (AASHTO Table 3-4) */
S.psd=function(V){
  var tbl={30:200,40:270,50:345,60:410,70:485,80:540,90:615,100:670,110:730,120:775};
  var ks=Object.keys(tbl).map(Number);var best=ks[0];ks.forEach(function(k){if(Math.abs(k-V)<Math.abs(best-V))best=k;});
  return {PSD:tbl[best], clause:'AASHTO GB2018 §3.2.4 (Table 3-4)'};
};
/* critical length of grade: simplified truck speed reduction model */
S.truckSpeedProfile=function(gradePct,len,V0){
  // heavy truck 120 kg/kW, integrate dv on grade
  var g=gradePct/100, v=V0/3.6, out=[{s:0,v:V0}];
  var P=75000/1000, m=15000, dt=1, s=0; // 75 kW effective, 15t truck
  for(var t=0;t<2000;t++){
    var a=P/(m*Math.max(3,v)) - 9.81*(g+0.01) - 0.0004*v*v;
    v=Math.max(5/3.6, v+a*dt); s+=v*dt;
    if(s>=len)break;
    out.push({s:s,v:v*3.6});
  }
  return out;
};
})(IPR);
