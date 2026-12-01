/* InfraPilot Roads - core project model & utilities */
"use strict";
window.IPR = window.IPR || {};
(function(IPR){
let _uid=1;
IPR.uid=function(p){return (p||'id')+'-'+(_uid++);};
IPR.fmt=function(n,d){if(n==null||isNaN(n))return'-';d=(d==null?2:d);return Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});};
IPR.fmtSta=function(sta,plus){if(sta==null||isNaN(sta))return'-';plus=(plus==null?3:plus);var km=Math.floor(sta/Math.pow(10,plus));var rest=sta-km*Math.pow(10,plus);return km+'+'+rest.toFixed(3).padStart(6+ (plus-3), '0');};
IPR.deg=function(r){return r*180/Math.PI;};
IPR.rad=function(d){return d*Math.PI/180;};
IPR.clamp=function(v,a,b){return Math.max(a,Math.min(b,v));};

/* ---------- Project ---------- */
IPR.newProject=function(name){
  return {
    format:'infrapilot-roads', version:1, name:name||'Untitled project',
    units:'m', standard:'AASHTO_2018',
    alignments:[],   // {id,name,style, pis:[{x,y,r,ls1,ls2}], designSpeed}
    profiles:[],     // {id,name,alignmentId,pvis:[{sta,elev,l}], source}
    surfaces:[],     // {id,name,points:[{x,y,z}],tris:[[i,j,k]],source}
    featureLines:[], // {id,name,layer,pts:[{x,y,z}]}
    corridors:[],    // {id,name,alignmentId,profileId,assemblyId,startSta,endSta,freq,targets:{}}
    assemblies:[],   // {id,name,layers:[{name,thickness,slopes...}], lanes...}
    cogoPoints:[],   // {id,num,x,y,z,desc,group}
    markings:[],     // generated marking entities
    signs:[],        // generated signs
    drainage:{structures:[],pipes:[]},
    notes:[]
  };
};

/* ---------- Events ---------- */
var listeners={};
IPR.on=function(ev,fn){(listeners[ev]=listeners[ev]||[]).push(fn);};
IPR.emit=function(ev,data){(listeners[ev]||[]).forEach(function(f){try{f(data);}catch(e){console.error(e);}});};

/* ---------- finders ---------- */
IPR.byId=function(arr,id){return (arr||[]).find(function(o){return o.id===id;})||null;};

/* ---------- local save/load (IndexedDB) ---------- */
var DB_NAME='infrapilot-roads', STORE='projects';
function idb(){return new Promise(function(res,rej){var r=indexedDB.open(DB_NAME,1);
  r.onupgradeneeded=function(){r.result.createObjectStore(STORE,{keyPath:'name'});};
  r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error);};});}
IPR.saveLocal=async function(p){var db=await idb();return new Promise(function(res,rej){
  var tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(JSON.parse(JSON.stringify(p)));
  tx.oncomplete=res;tx.onerror=function(){rej(tx.error);};});};
IPR.loadLocal=async function(name){var db=await idb();return new Promise(function(res,rej){
  var q=db.transaction(STORE).objectStore(STORE).get(name);
  q.onsuccess=function(){res(q.result||null);};q.onerror=function(){rej(q.error);};});};
IPR.listLocal=async function(){var db=await idb();return new Promise(function(res,rej){
  var q=db.transaction(STORE).objectStore(STORE).getAll();
  q.onsuccess=function(){res(q.result||[]);};q.onerror=function(){rej(q.error);};});};
IPR.deleteLocal=async function(name){var db=await idb();return new Promise(function(res,rej){
  var tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(name);
  tx.oncomplete=res;tx.onerror=function(){rej(tx.error);};});};

/* ---------- file download ---------- */
IPR.download=function(filename,content,mime){
  var blob=(content instanceof Blob)?content:new Blob([content],{type:mime||'application/octet-stream'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;
  document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);
};
IPR.openFile=function(accept,multi){return new Promise(function(res){
  var inp=document.createElement('input');inp.type='file';if(accept)inp.accept=accept;if(multi)inp.multiple=true;
  inp.onchange=function(){res(Array.from(inp.files));};inp.click();});};
IPR.readText=function(f){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(r.result);};r.onerror=rej;r.readAsText(f);});};

/* ---------- results bus: every tool returns a result object ---------- */
// {toolId,title,rows:[finding],entities:[],exports:[{name,kind,data}],summary}
IPR.finding=function(status,subject,message,clause,extra){
  return Object.assign({status:status,subject:subject||'',message:message||'',clause:clause||''},extra||{});
};
})(IPR);
