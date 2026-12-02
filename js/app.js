/* InfraPilot Roads - app bootstrap: project state, import/export, report */
"use strict";
(function(IPR){
var app={project:IPR.newProject(),results:[],_geo:{},_pf:{}};
IPR.app=app;

app.geoCache=function(al){
  if(!app._geo[al.id]||app._geo[al.id]._v!==(al._v||0)){
    var g=IPR.geom.buildAlignment(al);g._v=al._v||0;app._geo[al.id]=g;
  }
  return app._geo[al.id];
};
app.pfCache=function(pf){
  if(!app._pf[pf.id]||app._pf[pf.id]._v!==(pf._v||0)){
    var g=IPR.geom.buildProfile(pf);g._v=pf._v||0;app._pf[pf.id]=g;
  }
  return app._pf[pf.id];
};
app.bumpCache=function(o){o._v=(o._v||0)+1;};

function setProjName(){document.getElementById('proj-name').textContent=app.project.name;}
function refreshToolPanel(){
  var cur=document.querySelector('#tool-panel h3');
  if(cur){var t=IPR.ui.tools.find(function(x){return cur.textContent.indexOf(x.id)===0;});if(t)IPR.ui.openTool(t);}
}

/* ----- top bar ----- */
window.addEventListener('DOMContentLoaded',function(){
  var sel=document.getElementById('std-select');
  IPR.standards.list().forEach(function(s){var o=document.createElement('option');o.value=s.id;o.textContent=s.label;sel.appendChild(o);});
  sel.value=app.project.standard;
  sel.onchange=function(){app.project.standard=sel.value;IPR.ui.status('Standard: '+sel.options[sel.selectedIndex].textContent);};

  document.getElementById('btn-new').onclick=function(){
    if(!confirm('Start a new empty project? Unsaved work is lost.'))return;
    app.project=IPR.newProject();app.results=[];app._geo={};app._pf={};
    if(IPR.draw){IPR.draw.setMode('pan');IPR.draw.clearHistory();IPR.draw.hidePanels();}
    IPR.view2d.overlays.length=0;sel.value=app.project.standard;setProjName();
    IPR.view2d.redraw();IPR.ui.status('New project.');
    document.getElementById('results-body').innerHTML='<div class="empty-hint">Tool results land here.</div>';
    refreshToolPanel();
  };
  document.getElementById('btn-open').onclick=function(){
    IPR.openFile('.iproads,.json').then(function(fs){
      if(!fs.length)return;
      IPR.readText(fs[0]).then(function(txt){
        app.project=Object.assign(IPR.newProject(),JSON.parse(txt));
        app._geo={};app._pf={};IPR.view2d.overlays.length=0;
        if(IPR.draw){IPR.draw.setMode('pan');IPR.draw.clearHistory();IPR.draw.hidePanels();}
        sel.value=app.project.standard;setProjName();IPR.view2d.fit();IPR.view2d.redraw();
        IPR.ui.status('Opened '+app.project.name);refreshToolPanel();
      });
    });
  };
  document.getElementById('btn-save').onclick=async function(){
    await IPR.saveLocal(app.project).catch(function(){});
    var name=(app.project.name||'project').replace(/[^\w\- ]/g,'')+'.iproads';
    IPR.download(name,JSON.stringify(app.project),'application/json');
    IPR.ui.status('Saved locally and downloaded as '+name);
  };
  document.getElementById('btn-import').onclick=function(){
    IPR.openFile('.xml,.landxml,.dxf,.csv,.txt,.xyz',true).then(async function(fs){
      var added=[];
      for(var i=0;i<fs.length;i++){
        var f=fs[i],txt=await IPR.readText(f);
        try{
          if(/\.dxf$/i.test(f.name)){
            var parsed=IPR.io.parseDXF(txt);
            var layers=IPR.io.dxfLayers(parsed);
            var layer=layers.length===1?layers[0]:prompt('DXF layers:\n'+layers.join('\n')+'\n\nLayer to import as feature lines (Cancel = skip):',layers[0]||'0');
            if(layer){
              var cnt=0;
              parsed.entities.forEach(function(e){
                if(e.layer!==layer)return;
                if(e.type==='LWPOLYLINE'||e.type==='POLYLINE'||e.type==='LINE'){
                  app.project.featureLines.push({id:IPR.uid('fl'),name:f.name+'@'+layer,layer:layer,
                    pts:e.pts.map(function(q){return {x:q.x,y:q.y,z:q.z||0};})});
                  cnt++;
                }else if(e.type==='POINT'){
                  app.project.cogoPoints.push({id:IPR.uid('pt'),num:app.project.cogoPoints.length+1,x:e.pts[0].x,y:e.pts[0].y,z:e.pts[0].z||0,desc:'DXF',group:'import'});
                }
              });
              added.push(f.name+': '+cnt+' feature lines');
            }
          }else if(/\.(xml|landxml)$/i.test(f.name)){
            var r=IPR.io.parseLandXML(txt);
            r.alignments.forEach(function(a){
              app.project.alignments.push(a);
              if(a.profile){a.profile.alignmentId=a.id;app.project.profiles.push(a.profile);}
            });
            r.surfaces.forEach(function(s){app.project.surfaces.push(s);});
            r.featureLines.forEach(function(fl){app.project.featureLines.push(fl);});
            added.push(f.name+': '+r.alignments.length+' alignments, '+r.surfaces.length+' surfaces, '+r.featureLines.length+' feature lines');
          }else{
            var pts=IPR.io.parsePointsCSV(txt);
            if(pts.length){
              var surf={id:IPR.uid('sf'),name:f.name,points:pts.map(function(q){return {x:q.x,y:q.y,z:q.z};}),tris:[]};
              IPR.geom.buildTIN(surf);
              app.project.surfaces.push(surf);
              added.push(f.name+': surface from '+pts.length+' points');
            }
          }
        }catch(e){added.push(f.name+': FAILED ('+e.message+')');}
      }
      IPR.view2d.fit();IPR.view2d.redraw();refreshToolPanel();
      IPR.ui.status('Import: '+added.join(' | '));
      alert(added.join('\n')||'Nothing imported');
    });
  };
  document.getElementById('btn-export').onclick=function(){
    var p=app.project;
    var inner='';
    p.alignments.forEach(function(al){
      var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
      inner+=IPR.io.landxmlAlignment(al,app.geoCache(al),pf?app.pfCache(pf):null,al.name);
    });
    if(inner)IPR.download((p.name||'project')+'-alignments.xml',IPR.io.buildLandXML(inner,p.name),'application/xml');
    if(p.surfaces.length){
      var sx=p.surfaces.map(function(s){return IPR.io.landxmlSurface(s);}).join('');
      IPR.download((p.name||'project')+'-surfaces.xml','<?xml version="1.0" encoding="UTF-8"?>\n<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Units><Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter"/></Units><Surfaces>'+sx+'</Surfaces></LandXML>','application/xml');
    }
    var dxf=[];
    p.featureLines.forEach(function(fl){dxf.push(IPR.io.dxfPolyline(fl.pts,false,'FL-'+(fl.layer||'GEN')));});
    p.cogoPoints.forEach(function(q){dxf.push(IPR.io.dxfPoint(q.x,q.y,q.z,'COGO'));});
    if(dxf.length)IPR.download((p.name||'project')+'-objects.dxf',IPR.io.buildDXF(dxf),'application/dxf');
    if(p.cogoPoints.length)IPR.download((p.name||'project')+'-cogo.csv',IPR.io.pointsCSV(p.cogoPoints),'text/csv');
    IPR.ui.status('Exported LandXML / DXF / CSV for Civil 3D.');
  };
  document.getElementById('btn-report').onclick=function(){
    var p=app.project,res=app.results||[];
    var html='<!DOCTYPE html><html><head><meta charset="utf-8"><title>InfraPilot Roads - report</title>'+
      '<style>body{font:13px Segoe UI,Arial;margin:32px;color:#111}h1{color:#0B1F3A}h2{color:#0B1F3A;border-bottom:2px solid #FFB703;padding-bottom:4px;margin-top:28px}'+
      'table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left;font-size:12px}'+
      '.PASS{color:#047857;font-weight:700}.WARN{color:#b45309;font-weight:700}.FAIL{color:#b91c1c;font-weight:700}.INFO{color:#555}</style></head><body>'+
      '<h1>InfraPilot Roads - design report</h1>'+
      '<p><b>Project:</b> '+esc(p.name)+' &nbsp; <b>Standard:</b> '+IPR.standards.get(p.standard).label+' &nbsp; <b>Date:</b> '+new Date().toLocaleString()+'</p>'+
      '<p><b>Contents:</b> '+p.alignments.length+' alignments · '+p.profiles.length+' profiles · '+p.surfaces.length+' surfaces · '+p.corridors.length+' corridors · '+p.cogoPoints.length+' COGO points</p>';
    res.forEach(function(r){
      html+='<h2>'+esc(r.title||r.toolId)+'</h2>';
      if(r.summary){html+='<p>'+Object.keys(r.summary).map(function(k){return '<b>'+esc(k)+':</b> '+esc(r.summary[k]);}).join(' &nbsp; ')+'</p>';}
      if(r.rows&&r.rows.length){
        html+='<table><tr><th>Status</th><th>Subject</th><th>Finding</th><th>Clause</th></tr>';
        r.rows.forEach(function(x){html+='<tr><td class="'+(x.status||'')+'">'+(x.status||'')+'</td><td>'+esc(x.subject)+'</td><td>'+esc(x.message)+'</td><td>'+esc(x.clause)+'</td></tr>';});
        html+='</table>';
      }
    });
    html+='<p style="margin-top:28px;color:#666">Results support, and do not replace, the engineer\'s judgement. Verify against the governing standard of your project. Generated by InfraPilot Roads.</p></body></html>';
    IPR.download('InfraPilotRoads-report.html',html,'text/html');
  };
  function esc(t){return String(t==null?'':t).replace(/[&<>]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c];});}

  /* sample starter content: one demo road so every tool is usable immediately */
  seedDemo();
  IPR.ui.buildRibbon();
  IPR.draw.buildBar();IPR.draw.initPlan();IPR.draw.initProfile();
  IPR.view2d.init();
  setProjName();
  IPR.view2d.fit();IPR.view2d.redraw();
  IPR.ui.status('Ready. Draw a road with the Draw road button, or open the guide from the ? button.');
  var bg=document.getElementById('btn-guide');if(bg)bg.onclick=function(){IPR.ui.showGuide();};
  var noGuide='';try{noGuide=localStorage.getItem('infrapilot.noguide');}catch(e){}
  if(!noGuide)IPR.ui.showGuide();
});

function seedDemo(){
  var p=app.project;
  var al={id:IPR.uid('al'),name:'Demo road',designSpeed:80,pis:[
    {x:0,y:0,r:0,ls1:0,ls2:0},{x:300,y:10,r:250,ls1:50,ls2:50},{x:600,y:150,r:0,ls1:0,ls2:0},{x:850,y:120,r:180,ls1:40,ls2:40},{x:1100,y:-40,r:0,ls1:0,ls2:0}]};
  p.alignments.push(al);
  var geo=app.geoCache(al);
  var pf={id:IPR.uid('pf'),name:'Demo road profile',alignmentId:al.id,pvis:[
    {sta:0,elev:100,l:0},{sta:geo.length*0.3,elev:103.5,l:120},{sta:geo.length*0.62,elev:99.8,l:150},{sta:geo.length,elev:102.4,l:0}]};
  p.profiles.push(pf);
  // ground surface around the alignment
  var pts=[];var rnd=mulberry(7);
  for(var s=0;s<=geo.length;s+=40){
    var c=IPR.geom.pointAt(geo,s);
    for(var o=-40;o<=40;o+=20){
      var q=IPR.geom.staOff(geo,s,o);
      pts.push({x:q.x,y:q.y,z:100+s*0.008+Math.sin(s/90)*1.5+o*0.02+(rnd()-0.5)*0.6});
    }
  }
  var surf={id:IPR.uid('sf'),name:'Demo ground',points:pts,tris:[]};
  IPR.geom.buildTIN(surf);
  p.surfaces.push(surf);
}
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
})(IPR);
