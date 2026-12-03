/* InfraPilot Roads - UI framework: ribbon, tool forms, results panel */
"use strict";
(function(IPR){
var UI={};IPR.ui=UI;
UI.tools=[]; // registry
UI.register=function(tool){UI.tools.push(tool);};

var TABS=[
  {id:'start',name:'00 Start here'},
  {id:'planning',name:'01 Planning'},
  {id:'alignment',name:'02 Alignment'},
  {id:'profile',name:'03 Profile'},
  {id:'fixes',name:'04 Design fixes'},
  {id:'super',name:'05 Superelevation'},
  {id:'flines',name:'06 Feature lines'},
  {id:'corridor',name:'07 Corridor'},
  {id:'cogo',name:'08 COGO points'},
  {id:'grading',name:'09 Grading & Drainage'},
  {id:'quant',name:'10 Quantities'},
  {id:'asbuilt',name:'11 As-built'},
  {id:'pavement',name:'12 Pavement'},
  {id:'safety',name:'13 Safety'},
  {id:'sight',name:'14 Sight distance'},
  {id:'compare',name:'15 Compare'},
  {id:'hydro',name:'16 Hydrology & culverts'},
  {id:'bridge',name:'17 Bridges & walls'},
  {id:'traffic',name:'18 Traffic & intersections'},
  {id:'estimate',name:'19 Cost estimate'}
];

UI.buildRibbon=function(){
  var nav=document.getElementById('ribbon');
  nav.innerHTML='';
  var body=document.createElement('div');body.className='ribbon-body';body.id='ribbon-body';
  var tabs=document.createElement('div');tabs.id='ribbon-tabs';nav.appendChild(tabs);
  TABS.forEach(function(t,i){
    var b=document.createElement('div');b.className='ribbon-tab'+(i===0?' active':'');b.textContent=t.name;
    b.onclick=function(){
      nav.querySelectorAll('.ribbon-tab').forEach(function(x){x.classList.remove('active');});
      b.classList.add('active');UI.showTab(t.id);
      if(b.scrollIntoView)b.scrollIntoView({inline:'center',block:'nearest'});
    };
    tabs.appendChild(b);
  });
  nav.appendChild(body);
  UI.showTab(TABS[0].id);
};
UI.showTab=function(tabId){
  var body=document.getElementById('ribbon-body');body.innerHTML='';
  UI.tools.filter(function(t){return t.tab===tabId;}).forEach(function(t){
    var b=document.createElement('button');b.className='tool-btn';
    b.innerHTML='<span class="tid">'+t.id+'</span><span class="tname">'+t.name+'</span>'+(t.beta?'<span class="beta">BETA</span>':'');
    b.onclick=function(){UI.openTool(t);document.querySelectorAll('.tool-btn').forEach(function(x){x.classList.remove('sel');});b.classList.add('sel');document.body.classList.add('tool-open');};
    body.appendChild(b);
  });
};

/* ---------- tool panel ---------- */
/* inputs spec: [{key,label,type:'number'|'select'|'text'|'checkbox'|'alignments'|'profiles'|'surfaces'|'featureLines'|'corridors'|'file',...}] */
UI.openTool=function(tool){
  var p=document.getElementById('tool-panel');
  p.innerHTML='<h3>'+tool.id+' · '+tool.name+'</h3><div class="tdesc">'+tool.desc+'</div>';p.classList.remove('collapsed');p.querySelector('h3').onclick=function(){p.classList.toggle('collapsed');};
  var form=document.createElement('div');
  var ctrls={};
  (tool.inputs||[]).forEach(function(inp){
    var row=document.createElement('div');row.className='frm-row';
    var lab=document.createElement('label');lab.textContent=inp.label;row.appendChild(lab);
    var el;
    if(inp.type==='select'||inp.type==='alignments'||inp.type==='profiles'||inp.type==='surfaces'||inp.type==='featureLines'||inp.type==='corridors'||inp.type==='objects'){
      el=document.createElement('select');
      var opts=inp.options||UI.listOptions(inp.type,inp.objFilter);
      if(inp.allowEmpty){var o0=document.createElement('option');o0.value='';o0.textContent='(none)';el.appendChild(o0);}
      opts.forEach(function(o){var op=document.createElement('option');op.value=o.value;op.textContent=o.label;el.appendChild(op);});
      if(inp.multi)el.multiple=true;
      if(inp.value!=null&&!inp.multi)el.value=inp.value;
    }else if(inp.type==='checkbox'){el=document.createElement('input');el.type='checkbox';if(inp.value)el.checked=true;}
    else if(inp.type==='textarea'){el=document.createElement('textarea');el.rows=5;if(inp.value)el.value=inp.value;if(inp.ph)el.placeholder=inp.ph;}
    else if(inp.type==='file'){el=document.createElement('button');el.textContent=inp.label2||'Choose file';el._file=null;
      el.onclick=function(){IPR.openFile(inp.accept,inp.multi).then(function(fs){el._file=inp.multi?fs:fs[0];el.textContent=inp.multi?fs.length+' file(s)':fs[0].name;});};}
    else{el=document.createElement('input');el.type=inp.type||'text';if(inp.value!=null)el.value=inp.value;if(inp.step)el.step=inp.step;}
    ctrls[inp.key]=el;row.appendChild(el);form.appendChild(row);
  });
  var act=document.createElement('div');act.className='frm-actions';
  var run=document.createElement('button');run.className='run-btn';run.textContent='Run';
  run.onclick=async function(){
    var vals={};
    for(var k in ctrls){var c=ctrls[k];
      vals[k]=(c.type==='checkbox')?c.checked:(c._file!==undefined&&c._file!==null?c._file:(c.multiple?Array.from(c.selectedOptions).map(function(o){return o.value;}):c.value));}
    UI.status('Running '+tool.id+' ...');
    try{
      var res=await tool.run(vals,IPR.app.project);
      res.toolId=tool.id;res.title=tool.id+' · '+tool.name;
      UI.showResult(res);UI.status(tool.id+' done.');p.classList.add('collapsed');if(window.matchMedia('(max-width:820px)').matches){document.getElementById('results-panel').scrollIntoView({behavior:'smooth',block:'start'});}
      IPR.view2d.redraw();
    }catch(e){console.error(e);UI.status(tool.id+' error: '+e.message);alert(tool.id+' failed: '+e.message);}
  };
  act.appendChild(run);
  if(tool.extraActions)tool.extraActions.forEach(function(a){
    var b=document.createElement('button');b.textContent=a.label;b.onclick=function(){a.fn(ctrls);};act.appendChild(b);
  });
  form.appendChild(act);p.appendChild(form);
};
UI.listOptions=function(kind,filter){
  var p=IPR.app.project;if(!p)return [];
  if(kind==='objects'){
    return (p.objects||[]).filter(function(o){return !filter||o.type===filter;}).map(function(o){
      var lbl=o.name||o.type;
      if(o.sta!=null){var al=IPR.byId(p.alignments,o.alignmentId);lbl+=' · '+(al?al.name:'')+' '+IPR.fmtSta(o.sta);}
      return {value:o.id,label:lbl};
    });
  }
  var map={alignments:p.alignments,profiles:p.profiles,surfaces:p.surfaces,featureLines:p.featureLines,corridors:p.corridors};
  return (map[kind]||[]).map(function(o){return {value:o.id,label:o.name};});
};


/* ---------- caveats on structural / hydraulic results ---------- */
UI.CAVEATS={
 S01:'Rational method with Kirpich time of concentration and a user IDF curve. Suitable for small catchments (about 200 ha or less).',
 S02:'Inlet control uses approximate FHWA HDS-5 coefficients (not the full nomographs); outlet control uses Ke 0.4 and full-flow friction. Wall and slab thickness and steel quantity are rules of thumb, not a structural design. No scour, buoyancy or settlement check.',
 S03:'Manning full-flow capacity with approximate HDS-5 inlet-control form for concrete pipe with headwall. No outlet-control, scour or structural (pipe class) check.',
 S04:'Layout and quantities from typical depth ratios and rules of thumb, accurate to about +/-20%. Not a structural design. No seismic, bearing, joint or foundation design.',
 S05:'Simple span, interior girder only. HL-93 with impact 1.33, distribution factors with the Kg term set to 1.0, prestress area at 0.9 x 0.85 depth lever arm. Not a section analysis: no losses, shear design, stresses or fatigue.',
 S06:'Rankine active pressure, level backfill, no seismic or water pressure, base friction at 2/3 phi, passive pressure at 50%. Stem and base reinforcement not designed. Global slope stability not checked.',
 S14:'CSU pier-scour equation with simplified K2 and K3, rough contraction scour allowance, simple afflux estimate. HEC-18 and a hydraulic model are needed for final foundation levels.',
 S15:'Rational method with inlet time and Manning full-flow pipe capacity. No hydraulic grade line, inlet capacity, cover or structure losses.',
 S16:'Terzaghi/Meyerhof-type bearing, alpha/beta pile methods with simplified factors. Needs site investigation data, settlement and group checks.',
 S18:'One-moment curvature magnification with cracked-section 0.7Ig, linear interaction between axial and flexural capacity points, no biaxial analysis, no shear or confinement design. Load factors LRFD 1.25/1.75 approx.',
 S19:'Rankine active pressure, level backfill, no seismic or water, base friction tan(2phi/3), passive ignored. Stem steel from cantilever moment only; heel/toe, counterforts and pile foundations not designed. Global stability not checked.',
 S20:'Closed-frame moments with approximate fixed-base coefficients, HL-93 lane load spread through fill at 1:1, impact reducing with depth, one-way strip method. Corner haunches, shear and crack control not checked.'
};
UI.CAVEAT_HEAD='PRELIMINARY SCREENING ONLY. Check against the governing code and have a licensed engineer verify before use in design or construction.';
function stampExport(ex,id){
  var note=UI.CAVEAT_HEAD+' Assumptions: '+UI.CAVEATS[id];
  if(typeof ex.data!=='string')return ex;
  var d=ex.data;
  if(/svg/.test(ex.mime||'')){
    var m=d.match(/height="(\d+)"/);var h=m?+m[1]:300;
    var esc=function(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;');};
    var words=note.split(' '),lines=[],cur='';words.forEach(function(w){if((cur+' '+w).length>110){lines.push(cur);cur=w;}else cur=cur?cur+' '+w:w;});lines.push(cur);
    var ext=14*lines.length+14;
    d=d.replace(/height="\d+"/,'height="'+(h+ext)+'"').replace(/viewBox="0 0 (\d+) \d+"/,function(a,w){return 'viewBox="0 0 '+w+' '+(h+ext)+'"';});
    d=d.replace('</svg>',lines.map(function(l,i){return '<text x="8" y="'+(h+16+i*14)+'" font-size="10" font-family="sans-serif" fill="#a00">'+esc(l)+'</text>';}).join('')+'</svg>');
  }else if(/csv/.test(ex.mime||'')){
    d=d+'\n"'+note.replace(/"/g,'""')+'"\n';
  }
  return {name:ex.name,data:d,mime:ex.mime};
}

/* ---------- guided start ---------- */
UI.showGuide=function(){
  var old=document.getElementById('guide-overlay');if(old)old.remove();
  var ov=document.createElement('div');ov.id='guide-overlay';
  var steps=[
    {t:'1. Draw your road',d:'Click points on the plan map. Double-click to finish. Drag points later to adjust.',fn:function(){goView('plan');IPR.draw.setMode('draw');}},
    {t:'2. Set the heights',d:'Open the Profile view and click to place height points (up/down along the road).',fn:function(){goView('profile');IPR.draw.setMode('prof');}},
    {t:'3. Build the road section',d:'Lanes, shoulders and pavement layers - the cross section of your road.',fn:function(){openToolById('R22');}},
    {t:'4. Place structures',d:'Put culverts, bridges, intersections and roundabouts on the road with one click.',fn:function(){goView('plan');IPR.draw.setMode('place','culvert');}},
    {t:'5. Check the design',d:'Run the automatic reviews. They flag what breaks the design standard and suggest fixes.',fn:function(){openToolById('R16');}}
  ];
  function goView(v){document.querySelector('#view-tabs button[data-view="'+v+'"]').click();}
  function openToolById(id){var t=UI.tools.find(function(x){return x.id===id;});if(t){UI.showTab(t.tab);UI.openTool(t);document.body.classList.add('tool-open');}}
  var html='<div class="guide-card"><div class="guide-head"><img src="assets/logo.svg" alt="InfraPilot"><b>Welcome to InfraPilot Roads</b><button class="sp-x" id="guide-x">\u2715</button></div>'+
    '<div class="guide-sub">Five steps from an empty map to a checked road design:</div>';
  steps.forEach(function(s,i){html+='<button class="guide-step" data-i="'+i+'"><b>'+s.t+'</b><span>'+s.d+'</span></button>';});
  html+='<label class="guide-skip"><input type="checkbox" id="guide-noshow"> Don\u2019t show this again</label></div>';
  ov.innerHTML=html;document.body.appendChild(ov);
  document.getElementById('guide-x').onclick=function(){ov.remove();};
  ov.addEventListener('click',function(e){if(e.target===ov)ov.remove();});
  document.getElementById('guide-noshow').onchange=function(){try{localStorage.setItem('infrapilot.noguide',this.checked?'1':'');}catch(e){}};
  ov.querySelectorAll('.guide-step').forEach(function(b){
    b.onclick=function(){ov.remove();steps[+b.dataset.i].fn();};
  });
};

/* ---------- results ---------- */
UI.showResult=function(res){
  IPR.app.lastResult=res;
  (IPR.app.results=IPR.app.results||[]).push(res);
  var body=document.getElementById('results-body');body.innerHTML='';
  document.getElementById('results-count').textContent=res.toolId+' · '+(res.rows?res.rows.length:0)+' rows';
  if(UI.CAVEATS[res.toolId]){
    var cb=document.createElement('div');cb.className='caveat';
    cb.innerHTML='<b>Preliminary screening, check against the governing code.</b> '+UI.CAVEATS[res.toolId];
    body.appendChild(cb);
    if(res.exports)res.exports=res.exports.map(function(ex){return stampExport(ex,res.toolId);});
  }
  if(res.summary){
    var kv=document.createElement('div');kv.className='kv';
    for(var k in res.summary){kv.innerHTML+='<b>'+k+'</b><span>'+res.summary[k]+'</span>';}
    body.appendChild(kv);
  }
  if(res.charts)res.charts.forEach(function(ch){IPR.charts.render(body,ch);});
  if(res.rows&&res.rows.length){
    var cols=res.columns||['status','subject','message','clause'];
    var t=document.createElement('table');t.className='res';
    t.innerHTML='<tr>'+cols.map(function(c){return '<th>'+c+'</th>';}).join('')+'</tr>';
    res.rows.forEach(function(r){
      var tr=document.createElement('tr');
      cols.forEach(function(c){
        var td=document.createElement('td');
        var v=(r[c]!=null?r[c]:'');
        if(c==='status'){td.innerHTML='<span class="st-'+v+'">'+v+'</span>';}
        else td.textContent=v;
        tr.appendChild(td);
      });
      t.appendChild(tr);
    });
    body.appendChild(t);
  }
  if(res.fixes&&res.fixes.length){
    var fh=document.createElement('h4');fh.textContent='Design fixes';fh.style.color='var(--amber)';body.appendChild(fh);
    res.fixes.forEach(function(f,i){
      var row=document.createElement('div');row.className='fix-row';
      row.innerHTML='<span class="grow"><b>'+f.problem+'</b> → '+f.fix+'</span>';
      ['OK','No','Mine'].forEach(function(ch){
        var b=document.createElement('button');b.textContent=ch;
        b.onclick=function(){f.choice=(ch==='Mine'?prompt('Your value:',f.fix):ch);row.style.opacity=.55;};
        row.appendChild(b);
      });
      body.appendChild(row);
    });
    var ap=document.createElement('button');ap.className='run-btn';ap.textContent='Apply chosen fixes';
    ap.onclick=function(){if(res.applyFixes)res.applyFixes();};
    body.appendChild(ap);
  }
  if(res.exports&&res.exports.length){
    var bar=document.createElement('div');bar.className='exp-bar';
    bar.appendChild(document.createTextNode('Exports:'));
    res.exports.forEach(function(ex){
      var b=document.createElement('button');b.textContent=ex.name;
      b.onclick=function(){IPR.download(ex.name,ex.data,ex.mime);};
      bar.appendChild(b);
    });
    body.appendChild(bar);
  }
  if(res.note){var n=document.createElement('div');n.className='empty-hint';n.textContent=res.note;body.appendChild(n);}
};

UI.status=function(t){document.getElementById('status').textContent=t;};
})(IPR);
