/* InfraPilot Roads - interactive drawing & editing: plan PIs, profile PVIs, placed objects, undo/redo */
"use strict";
(function(IPR){
var D={};IPR.draw=D;

/* ================= state ================= */
D.mode='pan';            // pan | draw | edit | prof | place
D.snap=false;
D.selAlign=null;         // alignment being edited
D.selPI=-1;              // selected PI index
D.selPVI=-1;             // selected PVI index
D.selObj=null;           // selected placed object id
D.placeType='culvert';
D.draft=null;            // in-progress new alignment {pis:[...]}
D.cursor=null;           // last cursor world pos {x,y}
D.profDraft=null;        // in-progress new profile pvis
D._draggingHandle=false;
var undoStack=[],redoStack=[];

function P(){return IPR.app.project;}
function objects(){var p=P();p.objects=p.objects||[];return p.objects;}
function status(t){IPR.ui.status(t);}
function hint(t){var h=document.getElementById('view-hint');if(h)h.textContent=t;}

/* ================= undo / redo ================= */
function snapshot(){return JSON.stringify(P());}
function pushUndo(){undoStack.push(snapshot());if(undoStack.length>60)undoStack.shift();redoStack.length=0;undoUi();}
D.commit=function(fn){pushUndo();fn();IPR.view2d.redraw();};
function restore(json){
  IPR.app.project=Object.assign(IPR.newProject(),JSON.parse(json));
  IPR.app._geo={};IPR.app._pf={};
  D.selAlign=null;D.selPI=-1;D.selPVI=-1;D.selObj=null;D.draft=null;D.profDraft=null;
  IPR.view2d.redraw();
}
D.undo=function(){if(!undoStack.length){status('Nothing to undo.');return;}redoStack.push(snapshot());restore(undoStack.pop());undoUi();status('Undone.');};
D.redo=function(){if(!redoStack.length){status('Nothing to redo.');return;}undoStack.push(snapshot());restore(redoStack.pop());undoUi();status('Redone.');};
function undoUi(){
  var u=document.getElementById('db-undo'),r=document.getElementById('db-redo');
  if(u)u.disabled=!undoStack.length;if(r)r.disabled=!redoStack.length;
}
D.clearHistory=function(){undoStack.length=0;redoStack.length=0;undoUi();};

/* ================= snapping ================= */
function snapPt(q){
  if(!D.snap)return q;
  var st=IPR.view2d.gridStep?IPR.view2d.gridStep():10;
  return {x:Math.round(q.x/st)*st,y:Math.round(q.y/st)*st};
}

/* ================= mode handling ================= */
D.setMode=function(m,arg){
  D.mode=m;D.selPI=-1;D.selPVI=-1;
  if(m==='draw'){D.draft=D.draft||{pis:[]};hint('Click on the plan to place road points. Double-click or press Done to finish the road. Esc cancels.');}
  else if(m==='edit'){hint('Drag the square points to move them. Click a point for curve settings. Click + on a segment to add a point. Delete removes it.');}
  else if(m==='prof'){hint('Click on the profile to add height points. Drag points to move them. Click a point for its vertical curve.');}
  else if(m==='place'){D.placeType=arg||D.placeType;hint('Click near the road to place a '+D.placeType+'. Drag it to move, click it for settings, Delete to remove.');}
  else hint('');
  document.querySelectorAll('#draw-bar button[data-mode]').forEach(function(b){
    b.classList.toggle('active',b.dataset.mode===m&&(m!=='place'||b.dataset.type===D.placeType));
  });
  IPR.view2d.redraw();
};
D.dblclick=function(){
  if(D.mode==='draw')finishDraft();
};

/* ================= alignment drawing ================= */
function finishDraft(){
  if(!D.draft||D.draft.pis.length<2){status('A road needs at least 2 points.');return;}
  var p=P();
  pushUndo();
  var al=D.draft.alignId?IPR.byId(p.alignments,D.draft.alignId):null;
  if(al){al.pis=D.draft.pis.map(function(q){return {x:q.x,y:q.y,r:q.r||0,ls1:q.ls1||0,ls2:q.ls2||0};});}
  else{
    al={id:IPR.uid('al'),name:'Road '+(p.alignments.length+1),designSpeed:80,
      pis:D.draft.pis.map(function(q){return {x:q.x,y:q.y,r:q.r||0,ls1:q.ls1||0,ls2:q.ls2||0};})};
    p.alignments.push(al);
  }
  D.draft=null;D.selAlign=al.id;D.selPI=-1;
  D.setMode('edit');
  IPR.view2d.fit();IPR.view2d.redraw();
  status('Road "'+al.name+'" drawn ('+IPR.fmt(IPR.app.geoCache(al).length,0)+' m). Drag its points to adjust, or click a point to add a curve.');
}

/* ================= profile drawing ================= */
function activeProfile(){
  var p=P(),al=IPR.byId(p.alignments,D.selAlign)||p.alignments[0];
  if(!al)return null;
  var pf=p.profiles.find(function(x){return x.alignmentId===al.id;});
  return {al:al,pf:pf};
}

/* ================= placed objects ================= */
var OBJ_DEF={
  culvert:{label:'Culvert',color:'#34d399',snap:true},
  bridge:{label:'Bridge',color:'#f87171',snap:true},
  intersection:{label:'Intersection',color:'#fbbf24',snap:false},
  roundabout:{label:'Roundabout',color:'#c084fc',snap:false}
};
D.objDef=OBJ_DEF;

function nearestStation(geo,wx,wy){
  var best=null,bd=1e18;
  for(var s=0;s<=geo.length;s+=Math.max(1,geo.length/600)){
    var q=IPR.geom.pointAt(geo,s);if(!q)continue;
    var d=Math.hypot(q.x-wx,q.y-wy);
    if(d<bd){bd=d;best=s;}
  }
  return {sta:best,dist:bd};
}
function nearestAlignment(wx,wy,maxPx){
  var p=P(),scale=IPR.view2d.scale(),best=null;
  p.alignments.forEach(function(al){
    var geo=IPR.app.geoCache(al);if(!geo.length)return;
    var ns=nearestStation(geo,wx,wy);
    if(ns.dist/1*scale< (maxPx||30) && (!best||ns.dist<best.dist)){
      best={al:al,sta:ns.sta,dist:ns.dist};
    }
  });
  return best;
}

/* ================= real geometry for placed junction objects ================= */
function regenObjGeometry(obj){
  var p=P();
  p.featureLines=p.featureLines.filter(function(fl){return fl.ownerId!==obj.id;});
  if(obj.type==='roundabout'){
    var R=(obj.icd||40)/2,Ri=R-(obj.circW||8),ring=[],ri=[];
    for(var a=0;a<=40;a++){var t=a/40*2*Math.PI;
      ring.push({x:obj.x+Math.cos(t)*R,y:obj.y+Math.sin(t)*R,z:0});
      ri.push({x:obj.x+Math.cos(t)*Ri,y:obj.y+Math.sin(t)*Ri,z:0});}
    p.featureLines.push({id:IPR.uid('fl'),name:(obj.name||'Roundabout')+' outer edge',layer:'RAB',pts:ring,ownerId:obj.id});
    p.featureLines.push({id:IPR.uid('fl'),name:(obj.name||'Roundabout')+' central island',layer:'RAB',pts:ri,ownerId:obj.id});
  }
  if(obj.type==='intersection'){
    var R=obj.cornerR||12,pts=[];
    var als=P().alignments;
    for(var i=0;i<als.length;i++)for(var j=i+1;j<als.length;j++){
      var ints=IPR._findIntersections(IPR.app.geoCache(als[i]),IPR.app.geoCache(als[j]));
      ints.forEach(function(pt){
        if(Math.hypot(pt.x-obj.x,pt.y-obj.y)>100)return;
        var dA=IPR.geom.pointAt(IPR.app.geoCache(als[i]),IPR.geom.nearestSta(IPR.app.geoCache(als[i]),pt.x,pt.y).sta).dir;
        var dB=IPR.geom.pointAt(IPR.app.geoCache(als[j]),IPR.geom.nearestSta(IPR.app.geoCache(als[j]),pt.x,pt.y).sta).dir;
        [[dA,dB],[dA,dB+Math.PI],[dA+Math.PI,dB],[dA+Math.PI,dB+Math.PI]].forEach(function(pair){
          var u1={x:Math.cos(pair[0]),y:Math.sin(pair[0])},u2={x:Math.cos(pair[1]),y:Math.sin(pair[1])};
          var cosA=IPR.clamp(u1.x*u2.x+u1.y*u2.y,-1,1);
          var half=Math.acos(cosA)/2;
          if(half<0.12||Math.abs(half-Math.PI/2)<0.001&&half<0.12)return;
          var d=R/Math.tan(half);
          var p1={x:pt.x+u1.x*d,y:pt.y+u1.y*d},p2={x:pt.x+u2.x*d,y:pt.y+u2.y*d};
          var bis={x:u1.x+u2.x,y:u1.y+u2.y};var bl=Math.hypot(bis.x,bis.y);if(bl<1e-6)return;
          bis.x/=bl;bis.y/=bl;
          var c={x:pt.x+bis.x*(R/Math.sin(half)),y:pt.y+bis.y*(R/Math.sin(half))};
          var a1=Math.atan2(p1.y-c.y,p1.x-c.x),a2=Math.atan2(p2.y-c.y,p2.x-c.x);
          var da=a2-a1;while(da>Math.PI)da-=2*Math.PI;while(da<-Math.PI)da+=2*Math.PI;
          var arc=[];
          for(var k=0;k<=8;k++){var t=a1+da*k/8;arc.push({x:c.x+Math.cos(t)*R,y:c.y+Math.sin(t)*R,z:0});}
          pts.push(arc);
        });
      });
    }
    pts.forEach(function(arc,qi){
      p.featureLines.push({id:IPR.uid('fl'),name:(obj.name||'Junction')+' corner '+(qi+1)+' R'+R,layer:'JUNCTION',pts:arc,ownerId:obj.id});
    });
  }
}
D.regenObjGeometry=regenObjGeometry;

/* ================= hit testing (plan) ================= */
function planWorld(e){
  var cv=document.getElementById('cv-plan'),r=cv.getBoundingClientRect();
  var cx=(e.clientX!=null?e.clientX:(e.touches&&e.touches[0].clientX));
  var cy=(e.clientY!=null?e.clientY:(e.touches&&e.touches[0].clientY));
  if(cx==null)return null;
  return {x:IPR.view2d.invX(cx-r.left),y:IPR.view2d.invY(cy-r.top),px:cx-r.left,py:cy-r.top};
}
function hitPI(wx,wy){
  var al=IPR.byId(P().alignments,D.selAlign)||P().alignments[0];
  if(!al)return null;
  var scale=IPR.view2d.scale(),best=-1,bd=12/scale;
  al.pis.forEach(function(pi,i){var d=Math.hypot(pi.x-wx,pi.y-wy);if(d<bd){bd=d;best=i;}});
  if(best<0)return null;
  return {al:al,idx:best};
}
function hitMid(wx,wy){
  var al=IPR.byId(P().alignments,D.selAlign)||P().alignments[0];
  if(!al)return null;
  var scale=IPR.view2d.scale(),best=null,bd=10/scale;
  for(var i=0;i<al.pis.length-1;i++){
    var mx=(al.pis[i].x+al.pis[i+1].x)/2,my=(al.pis[i].y+al.pis[i+1].y)/2;
    var d=Math.hypot(mx-wx,my-wy);if(d<bd){bd=d;best={al:al,seg:i,x:mx,y:my};}
  }
  return best;
}
function objPos(o){
  if(o.x!=null)return {x:o.x,y:o.y};
  var al=IPR.byId(P().alignments,o.alignmentId);if(!al)return null;
  var geo=IPR.app.geoCache(al);if(!geo.length)return null;
  return IPR.geom.staOff(geo,o.sta,o.offset||0);
}
function hitObj(wx,wy){
  var scale=IPR.view2d.scale(),best=null,bd=14/scale;
  objects().forEach(function(o){
    var q=objPos(o);if(!q)return;
    var d=Math.hypot(q.x-wx,q.y-wy);if(d<bd){bd=d;best=o;}
  });
  return best;
}

/* ================= plan mouse / touch ================= */
var downAt=null,dragging=null,moved=0;

D.initPlan=function(){
  var cv=document.getElementById('cv-plan');

  cv.addEventListener('mousedown',function(e){
    if(D.mode==='pan')return;
    var w=planWorld(e);if(!w)return;
    downAt={x:e.clientX,y:e.clientY};moved=0;
    if(D.mode==='edit'){
      var h=hitPI(w.x,w.y);
      if(h){dragging={kind:'pi',al:h.al,idx:h.idx};D._draggingHandle=true;_dragBase=snapshot();D.selAlign=h.al.id;D.selPI=h.idx;showPiPanel(h.al,h.idx,e.clientX,e.clientY);e.stopImmediatePropagation();e.preventDefault();return;}
      var o=hitObj(w.x,w.y);
      if(o){dragging={kind:'obj',obj:o};D._lastDragObj=o;D._draggingHandle=true;_dragBase=snapshot();D.selObj=o.id;showObjPanel(o,e.clientX,e.clientY);e.stopImmediatePropagation();e.preventDefault();return;}
      hidePanels();D.selObj=null;D.selPI=-1;IPR.view2d.redraw();
    }
    if(D.mode==='place'){
      var o2=hitObj(w.x,w.y);
      if(o2){dragging={kind:'obj',obj:o2};D._lastDragObj=o2;D._draggingHandle=true;_dragBase=snapshot();D.selObj=o2.id;showObjPanel(o2,e.clientX,e.clientY);e.stopImmediatePropagation();e.preventDefault();return;}
    }
  },true);

  window.addEventListener('mousemove',function(e){
    if(downAt){moved=Math.max(moved,Math.hypot(e.clientX-downAt.x,e.clientY-downAt.y));}
    var w=planWorld(e);if(w)D.cursor={x:w.x,y:w.y};
    if(dragging&&w){
      if(dragging.kind==='pi'){
        var pi=dragging.al.pis[dragging.idx];var s=snapPt({x:w.x,y:w.y});
        pi.x=s.x;pi.y=s.y;IPR.app.bumpCache(dragging.al);IPR.view2d.redraw();
      }else if(dragging.kind==='obj'){
        if(OBJ_DEF[dragging.obj.type]&&OBJ_DEF[dragging.obj.type].snap===false){
          dragging.obj.x=w.x;dragging.obj.y=w.y;IPR.view2d.redraw();
        }else{
          var na=nearestAlignment(w.x,w.y,1e9);
          if(na){dragging.obj.alignmentId=na.al.id;dragging.obj.sta=IPR.clamp(na.sta,0,IPR.app.geoCache(na.al).length);IPR.view2d.redraw();}
        }
      }
    }else if((D.mode==='draw'||D.mode==='edit'||D.mode==='place')&&w){IPR.view2d.redraw();}
  });

  window.addEventListener('mouseup',function(e){
    if(dragging){
      if(dragging.kind==='pi'){pushUndoMark('pi');}
      if(dragging.kind==='obj'){pushUndoMark('obj');}
      dragging=null;D._draggingHandle=false;downAt=null;IPR.view2d.redraw();return;
    }
    if(D.mode==='pan'||!downAt){downAt=null;return;}
    var wasClick=moved<6;downAt=null;
    if(!wasClick)return;
    var w=planWorld(e);if(!w)return;
    var r=cv.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return;
    if(D.mode==='draw'){
      if(!D._undoBase)D._undoBase=snapshot();
      var s=snapPt({x:w.x,y:w.y});
      D.draft.pis.push({x:s.x,y:s.y,r:0,ls1:0,ls2:0});
      status('Point '+D.draft.pis.length+' placed. '+(D.draft.pis.length<2?'Place at least one more.':'Double-click or Done to finish.'));
      IPR.view2d.redraw();
    }else if(D.mode==='edit'){
      var m=hitMid(w.x,w.y);
      if(m){
        pushUndo();
        m.al.pis.splice(m.seg+1,0,{x:m.x,y:m.y,r:0,ls1:0,ls2:0});
        IPR.app.bumpCache(m.al);D.selAlign=m.al.id;D.selPI=m.seg+1;
        status('Point added. Drag it into place.');
        IPR.view2d.redraw();return;
      }
      var h=hitPI(w.x,w.y);
      if(h){D.selAlign=h.al.id;D.selPI=h.idx;showPiPanel(h.al,h.idx,e.clientX,e.clientY);IPR.view2d.redraw();return;}
      var o=hitObj(w.x,w.y);
      if(o){D.selObj=o.id;showObjPanel(o,e.clientX,e.clientY);IPR.view2d.redraw();return;}
      var na=nearestAlignment(w.x,w.y,24);
      if(na){D.selAlign=na.al.id;D.selPI=-1;hidePanels();status('Editing "'+na.al.name+'".');IPR.view2d.redraw();}
    }else if(D.mode==='place'){
      placeObject(D.placeType,w.x,w.y);
    }
  });

  cv.addEventListener('dblclick',function(e){
    if(D.mode==='draw'){e.stopImmediatePropagation();finishDraft();}
  },true);

  /* touch: tap acts like click in draw/edit/place modes; drag on a handle moves it */
  var tDown=null,tDrag=null,tMoved=0;
  cv.addEventListener('touchstart',function(e){
    if(D.mode==='pan'||e.touches.length!==1)return;
    var w=planWorld(e);if(!w)return;
    tDown={x:e.touches[0].clientX,y:e.touches[0].clientY};tMoved=0;
    if(D.mode==='edit'||D.mode==='place'){
      var h=hitPI(w.x,w.y),o=hitObj(w.x,w.y);
      if(D.mode==='edit'&&h){tDrag={kind:'pi',al:h.al,idx:h.idx};D._draggingHandle=true;_dragBase=snapshot();D.selAlign=h.al.id;D.selPI=h.idx;e.preventDefault();}
      else if(o){tDrag={kind:'obj',obj:o};D._lastDragObj=o;D._draggingHandle=true;_dragBase=snapshot();D.selObj=o.id;e.preventDefault();}
    }
  },{capture:true,passive:false});
  cv.addEventListener('touchmove',function(e){
    if(tDown&&e.touches.length===1)tMoved=Math.max(tMoved,Math.hypot(e.touches[0].clientX-tDown.x,e.touches[0].clientY-tDown.y));
    if(tDrag&&e.touches.length===1){
      var w=planWorld(e);if(!w)return;
      if(tDrag.kind==='pi'){var pi=tDrag.al.pis[tDrag.idx];var s=snapPt({x:w.x,y:w.y});pi.x=s.x;pi.y=s.y;IPR.app.bumpCache(tDrag.al);}
      else if(OBJ_DEF[tDrag.obj.type]&&OBJ_DEF[tDrag.obj.type].snap===false){tDrag.obj.x=w.x;tDrag.obj.y=w.y;}
      else{var na=nearestAlignment(w.x,w.y,1e9);if(na){tDrag.obj.alignmentId=na.al.id;tDrag.obj.sta=IPR.clamp(na.sta,0,IPR.app.geoCache(na.al).length);}}
      IPR.view2d.redraw();e.preventDefault();
    }
  },{passive:false});
  cv.addEventListener('touchend',function(e){
    if(tDrag){pushUndoMark(tDrag.kind);tDrag=null;D._draggingHandle=false;return;}
    if(!tDown||D.mode==='pan'){tDown=null;return;}
    var wasTap=tMoved<12;tDown=null;
    if(!wasTap)return;
    var t=e.changedTouches[0];
    var fake={clientX:t.clientX,clientY:t.clientY};
    var w=planWorld(fake);if(!w)return;
    if(D.mode==='draw'){
      if(!D._undoBase)D._undoBase=snapshot();
      var s=snapPt({x:w.x,y:w.y});
      D.draft.pis.push({x:s.x,y:s.y,r:0,ls1:0,ls2:0});
      status('Point '+D.draft.pis.length+' placed. Tap Done when finished.');
      IPR.view2d.redraw();
    }else if(D.mode==='edit'){
      var m=hitMid(w.x,w.y);
      if(m){pushUndo();m.al.pis.splice(m.seg+1,0,{x:m.x,y:m.y,r:0,ls1:0,ls2:0});IPR.app.bumpCache(m.al);D.selAlign=m.al.id;D.selPI=m.seg+1;IPR.view2d.redraw();return;}
      var h=hitPI(w.x,w.y);
      if(h){D.selAlign=h.al.id;D.selPI=h.idx;showPiPanel(h.al,h.idx,t.clientX,t.clientY);IPR.view2d.redraw();return;}
      var o=hitObj(w.x,w.y);
      if(o){D.selObj=o.id;showObjPanel(o,t.clientX,t.clientY);IPR.view2d.redraw();return;}
      var na=nearestAlignment(w.x,w.y,40);
      if(na){D.selAlign=na.al.id;status('Editing "'+na.al.name+'".');IPR.view2d.redraw();}
    }else if(D.mode==='place'){
      var o2=hitObj(w.x,w.y);
      if(o2){D.selObj=o2.id;showObjPanel(o2,t.clientX,t.clientY);IPR.view2d.redraw();return;}
      placeObject(D.placeType,w.x,w.y);
    }
  },{passive:true});

function placeObject(type,wx,wy){
  var def=OBJ_DEF[type];
  var num=objects().filter(function(o){return o.type===type;}).length+1;
  if(def.snap===false){
    pushUndo();
    var obj={id:IPR.uid('ob'),type:type,x:wx,y:wy,name:def.label+' '+num};
    if(type==='roundabout'){obj.icd=40;obj.circW=8;}
    if(type==='intersection'){obj.cornerR=12;}
    objects().push(obj);
    regenObjGeometry(obj);
    D.selObj=obj.id;
    status(obj.name+' placed with its geometry. Drag to move, click for settings.');
    IPR.view2d.redraw();
    return;
  }
  var na=nearestAlignment(wx,wy,80);
  if(!na){status('Click closer to a road to place the '+type+'.');return;}
  pushUndo();
  var al=na.al,geo=IPR.app.geoCache(al);
  var o2={id:IPR.uid('ob'),type:type,alignmentId:al.id,sta:IPR.clamp(na.sta,0,geo.length),offset:0,name:def.label+' '+num};
  if(type==='bridge'){o2.span=30;o2.width=12;}
  if(type==='culvert'){o2.size='2x2';}
  objects().push(o2);D.selObj=o2.id;
  status(o2.name+' placed at '+IPR.fmtSta(o2.sta)+' on "'+al.name+'". Drag to move it.');
  IPR.view2d.redraw();
}
};

/* deferred undo mark for drags: we snapshot at drag end only if something changed */
var _dragBase=null;
function pushUndoMark(kind){
  if(_dragBase){
    var obj=(kind==='obj'||(dragging&&dragging.kind==='obj'))?D._lastDragObj:null;
    undoStack.push(_dragBase);if(undoStack.length>60)undoStack.shift();redoStack.length=0;undoUi();_dragBase=null;
    if(obj&&OBJ_DEF[obj.type]&&OBJ_DEF[obj.type].snap===false){regenObjGeometry(obj);IPR.view2d.redraw();}
  }
}

/* capture pre-drag state on handle grab */
window.addEventListener('mousedown',function(){_dragBase=null;},true);

/* ================= profile canvas ================= */
function profMapOk(){return IPR.view2d.profMap&&IPR.view2d.profMap.valid;}
D.initProfile=function(){
  var cv=document.getElementById('cv-profile');
  var draggingP=null,movedP=0,downP=null;
  function wpos(e){
    var r=cv.getBoundingClientRect();
    var cx=(e.clientX!=null?e.clientX:(e.touches&&e.touches[0].clientX));
    var cy=(e.clientY!=null?e.clientY:(e.touches&&e.touches[0].clientY));
    if(cx==null)return null;
    return {px:cx-r.left,py:cy-r.top,cx:cx,cy:cy};
  }
  function hitPVI(px,py){
    var ap=activeProfile();if(!ap||!ap.pf||!profMapOk())return null;
    var m=IPR.view2d.profMap,best=-1,bd=12;
    ap.pf.pvis.forEach(function(q,i){
      var d=Math.hypot(m.px(q.sta)-px,m.py(q.elev)-py);if(d<bd){bd=d;best=i;}});
    return best>=0?{pf:ap.pf,idx:best}:null;
  }
  function addPVI(px,py){
    var ap=activeProfile();if(!ap)return;
    var m=IPR.view2d.profMap;if(!m||!m.valid){status('Draw the road first.');return;}
    pushUndo();
    var pf=ap.pf;
    if(!pf){
      pf={id:IPR.uid('pf'),name:ap.al.name+' profile',alignmentId:ap.al.id,pvis:[]};
      P().profiles.push(pf);
    }
    var sta=IPR.clamp(m.staAt(px),0,IPR.app.geoCache(ap.al).length);
    var elev=m.elevAt(py);
    pf.pvis.push({sta:sta,elev:elev,l:0});
    pf.pvis.sort(function(a,b){return a.sta-b.sta;});
    IPR.app.bumpCache(pf);
    D.selAlign=ap.al.id;D.selPVI=pf.pvis.findIndex(function(q){return q.sta===sta&&q.elev===elev;});
    status('Height point added at '+IPR.fmtSta(sta)+'. Drag it to adjust.');
    IPR.view2d.redraw();
  }
  function down(e){
    if(D.mode!=='prof')return;
    var w=wpos(e);if(!w)return;
    downP={x:w.cx,y:w.cy};movedP=0;
    var h=hitPVI(w.px,w.py);
    if(h){draggingP=h;D.selPVI=h.idx;showPviPanel(h.pf,h.idx,w.cx,w.cy);_dragBase=snapshot();e.preventDefault&&e.preventDefault();}
  }
  function move(e){
    if(!downP)return;
    var w=wpos(e);if(!w)return;
    movedP=Math.max(movedP,Math.hypot(w.cx-downP.x,w.cy-downP.y));
    if(draggingP){
      var m=IPR.view2d.profMap;if(!m||!m.valid)return;
      var pf=draggingP.pf,q=pf.pvis[draggingP.idx];
      var ap=activeProfile();
      q.sta=IPR.clamp(m.staAt(w.px),0,ap?IPR.app.geoCache(ap.al).length:1e9);
      q.elev=m.elevAt(w.py);
      IPR.app.bumpCache(pf);IPR.view2d.redraw();
      e.preventDefault&&e.preventDefault();
    }
  }
  function up(e){
    if(D.mode!=='prof'){downP=null;return;}
    if(draggingP){
      var pf=draggingP.pf;
      pf.pvis.sort(function(a,b){return a.sta-b.sta;});
      IPR.app.bumpCache(pf);
      if(_dragBase){undoStack.push(_dragBase);redoStack.length=0;_dragBase=null;undoUi();}
      draggingP=null;IPR.view2d.redraw();downP=null;return;
    }
    var wasClick=downP&&movedP<6;downP=null;
    if(!wasClick)return;
    var w=wpos(e.changedTouches?{clientX:e.changedTouches[0].clientX,clientY:e.changedTouches[0].clientY}:e);
    if(!w)return;
    var r=cv.getBoundingClientRect();
    if(w.cx<r.left||w.cx>r.right||w.cy<r.top||w.cy>r.bottom)return;
    var h=hitPVI(w.px,w.py);
    if(h){D.selPVI=h.idx;showPviPanel(h.pf,h.idx,w.cx,w.cy);IPR.view2d.redraw();return;}
    hidePanels();addPVI(w.px,w.py);
  }
  cv.addEventListener('mousedown',down);
  window.addEventListener('mousemove',move);
  window.addEventListener('mouseup',up);
  cv.addEventListener('touchstart',down,{passive:false});
  cv.addEventListener('touchmove',function(e){if(draggingP)e.preventDefault();move(e);},{passive:false});
  cv.addEventListener('touchend',up,{passive:true});
};

/* ================= selection panels ================= */
function panel(id){
  var host=document.getElementById('view-host');
  var el=document.getElementById(id);
  if(!el){el=document.createElement('div');el.id=id;el.className='sel-panel';host.appendChild(el);}
  return el;
}
function hidePanels(){['pi-panel','pvi-panel','obj-panel'].forEach(function(id){var e=document.getElementById(id);if(e)e.remove();});}
D.hidePanels=hidePanels;
function placePanel(el,cx,cy){
  var host=document.getElementById('view-host'),r=host.getBoundingClientRect();
  var x=IPR.clamp(cx-r.left+12,4,Math.max(4,r.width-260));
  var y=IPR.clamp(cy-r.top-10,4,Math.max(4,r.height-170));
  el.style.left=x+'px';el.style.top=y+'px';
}
function numRow(label,key,val,step){
  return '<label>'+label+'</label><input data-k="'+key+'" type="number" step="'+(step||1)+'" value="'+val+'">';
}

function showPiPanel(al,idx,cx,cy){
  hidePanels();D.selAlign=al.id;D.selPI=idx;
  var pi=al.pis[idx];
  var el=panel('pi-panel');
  el.innerHTML='<div class="sp-head">Road point '+(idx+1)+' of '+al.pis.length+' <button class="sp-x">✕</button></div>'+
    '<div class="sp-body">'+
    numRow('Curve radius R (m, 0 = none)','r',pi.r||0,10)+
    numRow('Spiral in (m)','ls1',pi.ls1||0,5)+
    numRow('Spiral out (m)','ls2',pi.ls2||0,5)+
    (idx===0?numRow('Design speed (km/h)','speed',al.designSpeed||80,5):'')+
    '<div class="sp-actions"><button class="sp-del">Delete point</button></div></div>';
  placePanel(el,cx,cy);
  el.querySelector('.sp-x').onclick=function(){hidePanels();D.selPI=-1;IPR.view2d.redraw();};
  el.querySelector('.sp-del').onclick=function(){
    if(al.pis.length<=2){status('A road keeps at least 2 points.');return;}
    pushUndo();al.pis.splice(idx,1);IPR.app.bumpCache(al);hidePanels();D.selPI=-1;IPR.view2d.redraw();status('Point deleted.');
  };
  el.querySelectorAll('input').forEach(function(inp){
    inp.onchange=function(){
      pushUndo();
      var v=+inp.value||0;
      if(inp.dataset.k==='speed')al.designSpeed=v;else pi[inp.dataset.k]=Math.max(0,v);
      IPR.app.bumpCache(al);IPR.view2d.redraw();
    };
  });
}

function showPviPanel(pf,idx,cx,cy){
  hidePanels();
  var q=pf.pvis[idx];
  var el=panel('pvi-panel');
  el.innerHTML='<div class="sp-head">Height point '+(idx+1)+' of '+pf.pvis.length+' <button class="sp-x">✕</button></div>'+
    '<div class="sp-body">'+
    numRow('Station','sta',+q.sta.toFixed(2),1)+
    numRow('Elevation (m)','elev',+q.elev.toFixed(3),0.1)+
    numRow('Vertical curve length (m, 0 = none)','l',q.l||0,10)+
    '<div class="sp-actions"><button class="sp-del">Delete point</button></div></div>';
  placePanel(el,cx,cy);
  el.querySelector('.sp-x').onclick=function(){hidePanels();D.selPVI=-1;IPR.view2d.redraw();};
  el.querySelector('.sp-del').onclick=function(){
    if(pf.pvis.length<=2){status('A profile keeps at least 2 points.');return;}
    pushUndo();pf.pvis.splice(idx,1);IPR.app.bumpCache(pf);hidePanels();D.selPVI=-1;IPR.view2d.redraw();status('Point deleted.');
  };
  el.querySelectorAll('input').forEach(function(inp){
    inp.onchange=function(){
      pushUndo();
      var v=+inp.value||0;
      if(inp.dataset.k==='sta')q.sta=Math.max(0,v);
      else if(inp.dataset.k==='elev')q.elev=v;
      else q.l=Math.max(0,v);
      pf.pvis.sort(function(a,b){return a.sta-b.sta;});
      IPR.app.bumpCache(pf);IPR.view2d.redraw();
    };
  });
}

function showObjPanel(o,cx,cy){
  hidePanels();D.selObj=o.id;
  var el=panel('obj-panel');
  var def=OBJ_DEF[o.type]||{label:o.type};
  var extra='';
  if(o.type==='bridge')extra=numRow('Total length (m)','span',o.span||30,5)+numRow('Width (m)','width',o.width||12,1);
  if(o.type==='culvert')extra='<label>Barrel size</label><select data-k="size">'+['1x1','1.5x1.5','2x2','3x2','3x3'].map(function(s){return '<option'+(s===o.size?' selected':'')+'>'+s+'</option>';}).join('')+'</select>';
  if(o.type==='roundabout')extra=numRow('Inscribed circle Ø (m)','icd',o.icd||40,2)+numRow('Circulatory width (m)','circW',o.circW||8,1);
  if(o.type==='intersection')extra=numRow('Corner radius (m)','cornerR',o.cornerR||12,1);
  if(o.x==null)extra+=numRow('Side offset (m, + right)','offset',o.offset||0,0.5);
  el.innerHTML='<div class="sp-head" style="color:'+def.color+'">'+def.label+' <button class="sp-x">✕</button></div>'+
    '<div class="sp-body"><label>Name</label><input data-k="name" type="text" value="'+(o.name||'')+'">'+extra+
    (o.x==null?'<div class="sp-note">Station '+IPR.fmtSta(o.sta)+' · drag it along the road to move</div>':'<div class="sp-note">Drag it to move · the geometry follows</div>')+
    '<div class="sp-actions">'+(o.type==='intersection'?'<button class="sp-conv" title="Replace this intersection with a roundabout">Convert to roundabout</button>':'')+'<button class="sp-del">Delete</button></div></div>';
  placePanel(el,cx,cy);
  var cvb=el.querySelector('.sp-conv');
  if(cvb)cvb.onclick=function(){
    try{var res=IPR.ops.convertToRoundabout(o.id,{icd:40,circW:8,entryR:25});hidePanels();IPR.ui.showResult(res);status('Converted to a roundabout. Undo brings the intersection back.');IPR.view2d.redraw();}
    catch(e){status('Convert failed: '+e.message);alert('Convert failed: '+e.message);}
  };
  el.querySelector('.sp-x').onclick=function(){hidePanels();D.selObj=null;IPR.view2d.redraw();};
  el.querySelector('.sp-del').onclick=function(){
    pushUndo();var arr=objects();var i=arr.findIndex(function(x){return x.id===o.id;});if(i>=0)arr.splice(i,1);
    P().featureLines=P().featureLines.filter(function(fl){return fl.ownerId!==o.id;});
    hidePanels();D.selObj=null;IPR.view2d.redraw();status('Deleted.');
  };
  el.querySelectorAll('input,select').forEach(function(inp){
    inp.onchange=function(){
      pushUndo();
      var k=inp.dataset.k;
      if(k==='name')o.name=inp.value;
      else if(k==='size')o.size=inp.value;
      else o[k]=+inp.value||0;
      if(o.x!=null)regenObjGeometry(o);
      IPR.view2d.redraw();
    };
  });
}

/* ================= canvas decorations ================= */
D.drawPlanOverlay=function(ctx,X,Y,scale){
  var p=P();
  /* draft rubber-band */
  if(D.mode==='draw'&&D.draft&&D.draft.pis.length){
    ctx.strokeStyle=IPR.theme.good;ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.beginPath();
    D.draft.pis.forEach(function(q,i){if(i===0)ctx.moveTo(X(q.x),Y(q.y));else ctx.lineTo(X(q.x),Y(q.y));});
    if(D.cursor)ctx.lineTo(X(D.cursor.x),Y(D.cursor.y));
    ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle=IPR.theme.good;
    D.draft.pis.forEach(function(q){ctx.beginPath();ctx.arc(X(q.x),Y(q.y),4,0,7);ctx.fill();});
  }
  /* edit handles */
  if(D.mode==='edit'){
    var al=IPR.byId(p.alignments,D.selAlign)||p.alignments[0];
    if(al){
      al.pis.forEach(function(pi,i){
        ctx.fillStyle=(i===D.selPI)?IPR.theme.accent:IPR.theme.ink;
        ctx.strokeStyle=IPR.theme.halo;
        var x=X(pi.x),y=Y(pi.y);
        ctx.fillRect(x-5,y-5,10,10);ctx.strokeRect(x-5,y-5,10,10);
        if(i===D.selPI&&(pi.r||0)>0){ctx.fillStyle=IPR.theme.dim;ctx.font='10px Segoe UI';ctx.fillText('R='+pi.r,x+8,y-8);}
      });
      ctx.fillStyle=IPR.theme.good;ctx.font='bold 14px Segoe UI';ctx.textAlign='center';
      for(var i=0;i<al.pis.length-1;i++){
        var mx=(al.pis[i].x+al.pis[i+1].x)/2,my=(al.pis[i].y+al.pis[i+1].y)/2;
        ctx.fillText('+',X(mx),Y(my)+5);
      }
      ctx.textAlign='left';
    }
  }
  /* placed objects */
  objects().forEach(function(o){
    var q=objPos(o);if(!q)return;
    var def=OBJ_DEF[o.type]||{color:'#fff'};
    var x=X(q.x),y=Y(q.y);
    ctx.strokeStyle=def.color;ctx.fillStyle=def.color;ctx.lineWidth=2;
    if(o.type==='bridge'){
      var bal=IPR.byId(p.alignments,o.alignmentId);if(!bal)return;
      var t=IPR.geom.pointAt(IPR.app.geoCache(bal),o.sta);
      var dx=Math.cos(t.dir),dy=Math.sin(t.dir),half=(o.span||30)/2*scale;
      ctx.beginPath();ctx.moveTo(x-dx*half,y+dy*half);ctx.lineTo(x+dx*half,y-dy*half);ctx.stroke();
      ctx.beginPath();ctx.moveTo(x-dx*half,y+dy*half);ctx.lineTo(x-dx*half+dy*6,y+dy*half+dx*6);ctx.moveTo(x+dx*half,y-dy*half);ctx.lineTo(x+dx*half+dy*6,y-dy*half+dx*6);ctx.stroke();
    }else if(o.type==='culvert'){
      ctx.strokeRect(x-5,y-5,10,10);
      ctx.beginPath();ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.stroke();
    }else if(o.type==='roundabout'){
      var rr=Math.max(10,((o.icd||40)/2)*scale);
      ctx.beginPath();ctx.arc(x,y,rr,0,7);ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,3,0,7);ctx.fill();
    }else{ /* intersection */
      ctx.beginPath();ctx.moveTo(x-7,y-7);ctx.lineTo(x+7,y+7);ctx.moveTo(x-7,y+7);ctx.lineTo(x+7,y-7);ctx.stroke();
    }
    ctx.font='10px Segoe UI';
    if(D.selObj===o.id){ctx.strokeStyle=IPR.theme.accent;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(x,y,15,0,7);ctx.stroke();}
    ctx.fillText(o.name||def.label,x+12,y-8);
    ctx.lineWidth=1;
  });
  /* place-mode preview */
  if(D.mode==='place'&&D.cursor){
    ctx.strokeStyle=OBJ_DEF[D.placeType].color;ctx.setLineDash([4,4]);
    if(OBJ_DEF[D.placeType].snap===false){
      var pr=D.placeType==='roundabout'?Math.max(12,20*scale):14;
      ctx.beginPath();ctx.arc(X(D.cursor.x),Y(D.cursor.y),pr,0,7);ctx.stroke();
    }else{
      var na=nearestAlignment(D.cursor.x,D.cursor.y,60);
      if(na){
        var q=IPR.geom.pointAt(IPR.app.geoCache(na.al),na.sta);
        ctx.beginPath();ctx.arc(X(q.x),Y(q.y),12,0,7);ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }
};

D.drawProfileOverlay=function(ctx,m){
  if(D.mode!=='prof')return;
  var ap=activeProfile();if(!ap||!ap.pf)return;
  ap.pf.pvis.forEach(function(q,i){
    var x=m.px(q.sta),y=m.py(q.elev);
    ctx.fillStyle=(i===D.selPVI)?IPR.theme.accent:IPR.theme.ink;ctx.strokeStyle=IPR.theme.halo;
    ctx.fillRect(x-5,y-5,10,10);ctx.strokeRect(x-5,y-5,10,10);
    if(i===D.selPVI&&(q.l||0)>0){ctx.fillStyle=IPR.theme.dim;ctx.font='10px Segoe UI';ctx.fillText('L='+q.l,x+8,y-8);}
  });
};

/* ================= toolbar ================= */
D.buildBar=function(){
  var host=document.getElementById('workspace');
  var bar=document.createElement('div');bar.id='draw-bar';
  function ic(p){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+p+'</svg>';}
  var I={
   draw:ic('<path d="M3 20l5-1 11-11-4-4L4 15z"/><path d="M13 6l4 4"/>'),
   edit:ic('<circle cx="5" cy="18" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="19" cy="15" r="2"/><path d="M6.5 16.5L10.5 7.5M13.5 7l4.5 6.5"/>'),
   prof:ic('<path d="M3 20V4M3 20h18"/><path d="M6 15l4-5 4 3 5-7"/>'),
   culvert:ic('<rect x="3" y="8" width="18" height="10" rx="1"/><rect x="7" y="11" width="10" height="7"/>'),
   bridge:ic('<path d="M2 9h20M4 9v9M20 9v9M4 18c3-6 13-6 16 0"/>'),
   inter:ic('<path d="M12 2v20M2 12h20"/>'),
   round:ic('<circle cx="12" cy="12" r="5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>'),
   snap:ic('<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>'),
   undo:ic('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
   redo:ic('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
   done:ic('<path d="M5 12l5 5 9-10"/>')};
  bar.innerHTML=
    '<span class="db-grp-label">Road</span><div class="db-grp">'+
    '<button data-mode="draw" title="Draw a new road: click points on the plan, double-click to finish">'+I.draw+'Draw road</button>'+
    '<button data-mode="edit" title="Edit the road: drag points, click a point for its curve, + adds a point">'+I.edit+'Edit road</button>'+
    '<button data-mode="prof" title="Draw the road heights: switch to Profile view, click to add points">'+I.prof+'Edit profile</button>'+
    '<button id="db-setgrade" title="Set one straight grade between two stations">'+I.prof+'Set grade</button></div>'+
    '<span class="db-grp-label">Place</span><div class="db-grp">'+
    '<button data-mode="place" data-type="culvert" title="Place a culvert on the road">'+I.culvert+'Culvert</button>'+
    '<button data-mode="place" data-type="bridge" title="Place a bridge on the road">'+I.bridge+'Bridge</button>'+
    '<button data-mode="place" data-type="intersection" title="Place an intersection with real corner geometry">'+I.inter+'Intersection</button>'+
    '<button data-mode="place" data-type="roundabout" title="Place a roundabout with real geometry">'+I.round+'Roundabout</button></div>'+
    '<div class="db-grp"><button id="db-snap" title="Snap new points to the grid">'+I.snap+'Snap</button>'+
    '<button id="db-undo" title="Undo (Ctrl+Z)">'+I.undo+'Undo</button>'+
    '<button id="db-redo" title="Redo (Ctrl+Y)">'+I.redo+'Redo</button></div>'+
    '<button id="db-done" title="Back to pan/zoom">'+I.done+'Done</button>';
  var vt=document.getElementById('view-tabs');
  vt.parentNode.insertBefore(bar,vt.nextSibling);
  bar.querySelectorAll('button[data-mode]').forEach(function(b){
    b.onclick=function(){
      var m=b.dataset.mode;
      if(m==='prof'){
        document.querySelector('#view-tabs button[data-view="profile"]').click();
        D.setMode('prof');return;
      }
      document.querySelector('#view-tabs button[data-view="plan"]').click();
      if(D.mode===m&&m!=='place'){D.setMode('pan');D.draft=null;IPR.view2d.redraw();return;}
      if(m==='place')D.setMode('place',b.dataset.type);else D.setMode(m);
    };
  });
  document.getElementById('db-setgrade').onclick=function(){
    document.querySelector('#view-tabs button[data-view="profile"]').click();
    var t=IPR.ui.tools.find(function(x){return x.id==='R50';});if(t){IPR.ui.showTab(t.tab);IPR.ui.openTool(t);document.body.classList.add('tool-open');}
  };
  document.getElementById('db-snap').onclick=function(){
    D.snap=!D.snap;this.classList.toggle('active',D.snap);
    status(D.snap?'Snap to grid on.':'Snap off.');
  };
  document.getElementById('db-undo').onclick=function(){D.undo();};
  document.getElementById('db-redo').onclick=function(){D.redo();};
  document.getElementById('db-done').onclick=function(){
    if(D.mode==='draw'&&D.draft&&D.draft.pis.length>=2){finishDraft();return;}
    D.setMode('pan');D.draft=null;hidePanels();IPR.view2d.redraw();status('Pan and zoom mode.');
  };
  undoUi();
};

/* ================= start-here tool ================= */
IPR.ui.register({id:'G00',tab:'start',name:'Start a new road',
desc:'The friendly way in: name your road, press Run, then click points on the plan to draw it. Double-click to finish.',
inputs:[
  {key:'name',label:'Road name',type:'text',value:'My first road'},
  {key:'speed',label:'Design speed (km/h)',type:'number',value:80,step:5},
  {key:'fresh',label:'Clear the demo content first',type:'checkbox',value:false}],
run:function(v,p){
  if(v.fresh){pushUndo();p.alignments.length=0;p.profiles.length=0;p.surfaces.length=0;p.corridors.length=0;p.assemblies.length=0;p.objects=[];IPR.app._geo={};IPR.app._pf={};}
  var al={id:IPR.uid('al'),name:v.name||'Road '+(p.alignments.length+1),designSpeed:+v.speed||80,pis:[]};
  p.alignments.push(al);
  D.draft={pis:[],alignId:al.id,name:al.name,speed:al.designSpeed};
  document.querySelector('#view-tabs button[data-view="plan"]').click();
  D.setMode('draw');
  return {rows:[IPR.finding('INFO','Draw your road','Click points on the plan to lay out "'+al.name+'". Double-click or Done to finish. The points become the road\u2019s centre line.','')],
    note:'Drawing mode is on: the plan is waiting for your clicks.'};
}});

/* keyboard */
window.addEventListener('keydown',function(e){
  var tag=(e.target&&e.target.tagName)||'';
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.shiftKey){e.preventDefault();D.undo();}
  else if((e.ctrlKey||e.metaKey)&&(e.key.toLowerCase()==='y'||(e.key.toLowerCase()==='z'&&e.shiftKey))){e.preventDefault();D.redo();}
  else if(e.key==='Escape'){
    if(D.mode==='draw'&&D.draft&&D.draft.pis.length){D.draft.pis.pop();IPR.view2d.redraw();status('Last point removed. Esc again to cancel, double-click to finish.');if(!D.draft.pis.length){D.draft=null;D.setMode('pan');}}
    else{hidePanels();D.setMode('pan');}
  }
  else if((e.key==='Delete'||e.key==='Backspace')){
    if(D.mode==='edit'&&D.selPI>=0){
      var al=IPR.byId(P().alignments,D.selAlign);
      if(al&&al.pis.length>2){pushUndo();al.pis.splice(D.selPI,1);IPR.app.bumpCache(al);D.selPI=-1;hidePanels();IPR.view2d.redraw();status('Point deleted.');}
    }else if(D.mode==='prof'&&D.selPVI>=0){
      var ap=activeProfile();
      if(ap&&ap.pf&&ap.pf.pvis.length>2){pushUndo();ap.pf.pvis.splice(D.selPVI,1);IPR.app.bumpCache(ap.pf);D.selPVI=-1;hidePanels();IPR.view2d.redraw();status('Point deleted.');}
    }else if(D.selObj){
      pushUndo();var arr=objects();var i=arr.findIndex(function(x){return x.id===D.selObj;});
      if(i>=0)arr.splice(i,1);D.selObj=null;hidePanels();IPR.view2d.redraw();status('Deleted.');
    }
  }
  else if(e.key==='Enter'&&D.mode==='draw'&&D.draft&&D.draft.pis.length>=2){finishDraft();}
});

})(IPR);
