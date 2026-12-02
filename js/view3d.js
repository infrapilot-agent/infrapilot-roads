/* InfraPilot Roads - 3D view (three.js, bundled locally) */
"use strict";
(function(IPR){
var V={};IPR.view3d=V;
var scene,camera,renderer,group,vex=3,hemi,sun,first=true,hidden={'Ground mesh':true};
var orbit={theta:0.8,phi:1.0,r:500,cx:0,cy:0,cz:0,drag:null};
V.setExaggeration=function(v){vex=v;V.redraw();};
V.show=function(){
  if(renderer){V.redraw();return;}
  if(typeof THREE==='undefined'){
    Promise.all(['js/vendor_three_0','js/vendor_three_1','js/vendor_three_2','js/vendor_three_3','js/vendor_three_4','js/vendor_three_5','js/vendor_three_6'].map(function(u){return fetch(u).then(function(r){return r.text().then(function(x){return x.slice(0,-1);});});})).then(function(a){
      var s=document.createElement('script');s.text=a.join('');document.head.appendChild(s);init3d();V.redraw();});
  }else init3d();
};
function init3d(){
  var host=document.getElementById('cv-3d');
  scene=new THREE.Scene();
  camera=new THREE.PerspectiveCamera(55,host.clientWidth/Math.max(1,host.clientHeight),0.1,100000);
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setClearColor(0x000000,0);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.setSize(host.clientWidth,host.clientHeight);
  host.appendChild(renderer.domElement);
  camera.up.set(0,0,1);
  hemi=new THREE.HemisphereLight(0xffffff,0x6b7b94,0.85);scene.add(hemi);
  sun=new THREE.DirectionalLight(0xffffff,0.8);sun.position.set(-1,-0.6,1.6);scene.add(sun);
  group=new THREE.Group();scene.add(group);
  var el=renderer.domElement;
  el.addEventListener('mousedown',function(e){orbit.drag={x:e.clientX,y:e.clientY,b:e.button};});
  window.addEventListener('mousemove',function(e){
    if(!orbit.drag)return;
    if(orbit.drag.b===0){orbit.theta-=(e.clientX-orbit.drag.x)*0.008;orbit.phi=IPR.clamp(orbit.phi-(e.clientY-orbit.drag.y)*0.008,0.15,1.5);}
    else{var f=orbit.r/500;orbit.cx-=(e.clientX-orbit.drag.x)*f;orbit.cy+=(e.clientY-orbit.drag.y)*f;}
    orbit.drag.x=e.clientX;orbit.drag.y=e.clientY;place();
  });
  window.addEventListener('mouseup',function(){orbit.drag=null;});
  el.addEventListener('wheel',function(e){e.preventDefault();orbit.r=IPR.clamp(orbit.r*(e.deltaY<0?0.9:1.1),10,50000);place();},{passive:false});
  var tp=null;
  function td(t){var dx=t[0].clientX-t[1].clientX,dy=t[0].clientY-t[1].clientY;return Math.sqrt(dx*dx+dy*dy);}
  el.style.touchAction='none';
  el.addEventListener('touchstart',function(e){e.preventDefault();
    if(e.touches.length===1)tp={x:e.touches[0].clientX,y:e.touches[0].clientY,d:0};
    else if(e.touches.length===2)tp={d:td(e.touches),x:(e.touches[0].clientX+e.touches[1].clientX)/2,y:(e.touches[0].clientY+e.touches[1].clientY)/2};
  },{passive:false});
  el.addEventListener('touchmove',function(e){
    if(!tp)return;e.preventDefault();
    if(e.touches.length===1&&!tp.d){orbit.theta-=(e.touches[0].clientX-tp.x)*0.008;orbit.phi=IPR.clamp(orbit.phi-(e.touches[0].clientY-tp.y)*0.008,0.15,1.5);tp.x=e.touches[0].clientX;tp.y=e.touches[0].clientY;place();}
    else if(e.touches.length===2){var d=td(e.touches);if(tp.d){orbit.r=IPR.clamp(orbit.r*tp.d/d,10,50000);place();}tp.d=d;}
  },{passive:false});
  el.addEventListener('touchend',function(){tp=null;});
  window.addEventListener('resize',function(){
    var h2=document.getElementById('cv-3d');
    camera.aspect=h2.clientWidth/Math.max(1,h2.clientHeight);camera.updateProjectionMatrix();
    renderer.setSize(h2.clientWidth,h2.clientHeight);place();
  });
  place();
}
function place(){
  if(!camera)return;
  var sp=Math.sin(orbit.phi),cp=Math.cos(orbit.phi);
  camera.position.set(orbit.cx+orbit.r*sp*Math.cos(orbit.theta),orbit.cy+orbit.r*sp*Math.sin(orbit.theta),orbit.cz+orbit.r*cp);
  camera.lookAt(orbit.cx,orbit.cy,orbit.cz);
  if(renderer)renderer.render(scene,camera);
}

function hex(n){return '#'+('000000'+n.toString(16)).slice(-6);}
V.zoom=function(f,phi){orbit.r*=f;if(phi)orbit.phi=phi;place();};
V.retheme=function(){V.redraw();};
V.view=function(kind){
  var sp=orbit.r;
  if(kind==='top'){orbit.phi=0.15;orbit.theta=-Math.PI/2;}
  else if(kind==='iso'){orbit.phi=1.0;orbit.theta=0.8;}
  else if(kind==='side'){orbit.phi=1.45;orbit.theta=-Math.PI/2;}
  place();
};
function elevAt(p,x,y){
  for(var i=0;i<p.surfaces.length;i++){var z=IPR.geom.elevOnSurface(p.surfaces[i],x,y);if(z!=null)return z;}
  return null;
}
V.redraw=function(){
  var host=document.getElementById('cv-3d');
  if(!renderer||host.classList.contains('hidden'))return;
  var TH=IPR.theme;
  host.style.background='linear-gradient(180deg,'+hex(TH.sky1)+' 0%,'+hex(TH.sky2)+' 100%)';
  scene.fog=new THREE.Fog(TH.sky2,orbit.r*2.2,orbit.r*9);
  hemi.groundColor.set(TH.name==='dark'?0x2a3550:0x8b97ad);hemi.intensity=TH.name==='dark'?0.8:0.6;sun.intensity=TH.name==='dark'?0.8:0.55;
  while(group.children.length)group.remove(group.children[0]);
  var p=IPR.app.project;
  var zmin=1e9,zmax=-1e9;
  p.surfaces.forEach(function(su){(su.points||[]).forEach(function(q){if(q.z<zmin)zmin=q.z;if(q.z>zmax)zmax=q.z;});});
  if(zmin>zmax){zmin=0;zmax=1;}
  var cLow=new THREE.Color(TH.ground),cHigh=new THREE.Color(TH.groundHi),cc=new THREE.Color();
  // ground with elevation colours
  p.surfaces.forEach(function(su){
    if(!su.tris||!su.tris.length)return;
    var pos=[],col=[];
    su.tris.forEach(function(t){
      [t[0],t[1],t[2]].forEach(function(i){var q=su.points[i];pos.push(q.x,q.y,q.z*vex);
        cc.copy(cLow).lerp(cHigh,(q.z-zmin)/Math.max(0.001,zmax-zmin));col.push(cc.r,cc.g,cc.b);});
    });
    var g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    g.computeVertexNormals();
    var m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
    m.userData.layer='Ground';group.add(m);
    var w=new THREE.Mesh(g.clone(),new THREE.MeshBasicMaterial({color:TH.name==='dark'?0x8fb0e8:0x3b5f9e,wireframe:true,transparent:true,opacity:0.22}));
    w.userData.layer='Ground mesh';group.add(w);
  });
  // roads: asphalt ribbon, edge lines, centre line
  p.corridors.forEach(function(cor){
    var al=IPR.byId(p.alignments,cor.alignmentId);if(!al)return;
    var geo=IPR.app.geoCache(al);
    var pf=IPR.byId(p.profiles,cor.profileId);var pg=pf?IPR.app.pfCache(pf):null;
    var asm=IPR.byId(p.assemblies,cor.assemblyId);
    var pos=[],idx=[],rowN=0,cl=[],le=[],re=[];
    var end=(cor.endSta!=null?cor.endSta:geo.length),step=Math.min(cor.freq||25,10);
    for(var st=cor.startSta||0;st<=end+1e-6;st+=step){
      var sec=IPR.geom.sectionAt(cor,geo,pg,asm,st);
      var pt=IPR.geom.pointAt(geo,st);
      if(!sec||!pt)continue;
      var ord=sec.slice().sort(function(a,b){return a.off-b.off;});
      ord.forEach(function(s2){
        pos.push(pt.x-Math.sin(pt.dir)*s2.off,pt.y+Math.cos(pt.dir)*s2.off,s2.z*vex);
      });
      var f=ord[0],l=ord[ord.length-1],c0=ord.filter(function(o){return o.code==='CL';})[0]||ord[0];
      function P3(o){return new THREE.Vector3(pt.x-Math.sin(pt.dir)*o.off,pt.y+Math.cos(pt.dir)*o.off,o.z*vex+0.06);}
      le.push(P3(f));re.push(P3(l));cl.push(P3(c0));
      if(rowN>0){var w0=ord.length;
        for(var k=0;k<w0-1;k++){var a2=(rowN-1)*w0+k,b2=rowN*w0+k;idx.push(a2,b2,a2+1,a2+1,b2,b2+1);}}
      rowN++;
    }
    if(pos.length){
      var g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      g.setIndex(idx);g.computeVertexNormals();
      var m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({color:TH.asphalt,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
      m.userData.layer='Roads';group.add(m);
      [[le,0xf4f6fa],[re,0xf4f6fa],[cl,0xFFB703]].forEach(function(ln,i){
        var l3=new THREE.Line(new THREE.BufferGeometry().setFromPoints(ln[0]),i===2?new THREE.LineDashedMaterial({color:ln[1],dashSize:3,gapSize:3}):new THREE.LineBasicMaterial({color:ln[1]}));
        if(i===2)l3.computeLineDistances();
        l3.userData.layer='Road markings';group.add(l3);
      });
    }
  });
  // alignments without a corridor: draped lines
  p.alignments.forEach(function(a){
    var hasCor=p.corridors.some(function(c){return c.alignmentId===a.id;});
    if(hasCor)return;
    var geo=IPR.app.geoCache(a);var pts=[];
    for(var st=0;st<=geo.length;st+=Math.max(2,geo.length/300)){var q=IPR.geom.pointAt(geo,st);var z=elevAt(p,q.x,q.y);pts.push(new THREE.Vector3(q.x,q.y,(z==null?0:z*vex)+0.8));}
    if(pts.length>1){var l=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:TH.name==='dark'?0xffffff:0x14213a}));l.userData.layer='Alignments';group.add(l);}
  });
  // feature lines (roundabout rings, junction corners)
  p.featureLines.forEach(function(f){
    var pts=f.pts.map(function(q){var z=q.z!=null&&q.z!==0?q.z:elevAt(p,q.x,q.y);return new THREE.Vector3(q.x,q.y,(z||0)*vex+0.4);});
    if(pts.length>1){var l=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:f.layer==='RAB'?0xc084fc:0x5b8de8}));l.userData.layer='Junctions';group.add(l);}
  });
  // placed objects
  (p.objects||[]).forEach(function(o){
    var c=null,z0=0,dir=0;
    if(o.x!=null){c={x:o.x,y:o.y};var ez=elevAt(p,o.x,o.y);z0=ez==null?0:ez*vex;}
    else{
      var al=IPR.byId(p.alignments,o.alignmentId);if(!al)return;
      var geo=IPR.app.geoCache(al);c=IPR.geom.pointAt(geo,o.sta);if(!c)return;dir=c.dir;
      var cor=p.corridors.filter(function(k){return k.alignmentId===al.id;})[0];
      var pf=cor&&IPR.byId(p.profiles,cor.profileId),pg=pf?IPR.app.pfCache(pf):null;
      var zz=pg?IPR.geom.elevAt(pg,o.sta):elevAt(p,c.x,c.y);z0=(zz==null?0:zz)*vex;
    }
    if(o.type==='roundabout'){
      var R=(o.icd||40)/2,Ri=R-(o.circW||8);
      var ring=new THREE.Mesh(new THREE.RingGeometry(Ri,R,48),new THREE.MeshLambertMaterial({color:TH.asphalt,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));
      ring.position.set(o.x,o.y,z0+0.1);ring.userData.layer='Junctions';group.add(ring);
      var isl=new THREE.Mesh(new THREE.CircleGeometry(Ri,40),new THREE.MeshLambertMaterial({color:0x5fa86f,side:THREE.DoubleSide}));
      isl.position.set(o.x,o.y,z0+0.5);isl.userData.layer='Junctions';group.add(isl);
    }else if(o.type==='bridge'){
      var span=o.span||30,wd=o.width||12;
      var deck=new THREE.Mesh(new THREE.BoxGeometry(span,wd,1.4),new THREE.MeshLambertMaterial({color:0xb8c2d6}));
      deck.position.set(c.x,c.y,z0-0.8);deck.rotation.z=dir;deck.userData.layer='Structures';group.add(deck);
      var n=Math.max(1,Math.round(span/25));
      for(var i=0;i<=n;i++){
        var off=-span/2+span*i/n,pier=new THREE.Mesh(new THREE.CylinderGeometry(0.7,0.7,Math.max(4,z0-(zmin*vex)+2),16),new THREE.MeshLambertMaterial({color:0x9aa7bf}));
        pier.rotation.x=Math.PI/2;
        var px=c.x+Math.cos(dir)*off,py=c.y+Math.sin(dir)*off;
        pier.position.set(px,py,z0-1.5-Math.max(4,z0-(zmin*vex)+2)/2);pier.userData.layer='Structures';group.add(pier);
      }
    }else if(o.type==='culvert'){
      var bx=new THREE.Mesh(new THREE.BoxGeometry(3,14,2.4),new THREE.MeshLambertMaterial({color:0x34d399,transparent:true,opacity:0.8}));
      bx.position.set(c.x,c.y,z0-2.2);bx.rotation.z=dir;bx.userData.layer='Structures';group.add(bx);
    }else if(o.type==='intersection'){
      var disc=new THREE.Mesh(new THREE.CircleGeometry(o.cornerR||12,32),new THREE.MeshLambertMaterial({color:0xfbbf24,transparent:true,opacity:0.35,side:THREE.DoubleSide}));
      disc.position.set(o.x,o.y,z0+0.3);disc.userData.layer='Junctions';group.add(disc);
    }
  });
  // reference grid under the model
  var bb=new THREE.Box3().setFromObject(group);
  if(!bb.isEmpty()){
    var sz=bb.getSize(new THREE.Vector3()),ctr=bb.getCenter(new THREE.Vector3());
    var size=Math.max(sz.x,sz.y)*1.6,gh=new THREE.GridHelper(size,Math.max(10,Math.round(size/50)),TH.grid3d,TH.grid3d);
    gh.rotation.x=Math.PI/2;gh.position.set(ctr.x,ctr.y,bb.min.z-1);gh.material.transparent=true;gh.material.opacity=0.45;gh.userData.layer='Grid';group.add(gh);
    if(first){
      var fb=new THREE.Box3(),any=false;
      group.children.forEach(function(ch){if(ch.visible&&/Roads|Junctions|Structures/.test(ch.userData.layer)){fb.expandByObject(ch);any=true;}});
      if(!any||fb.isEmpty())fb=bb;
      var fc=fb.getCenter(new THREE.Vector3()),fs=fb.getSize(new THREE.Vector3());
      orbit.cx=fc.x;orbit.cy=fc.y;orbit.cz=fc.z;orbit.r=Math.max(fs.x,fs.y,fs.z*2)*1.15+60;first=false;
    }
  }
  group.children.forEach(function(ch){if(hidden[ch.userData.layer])ch.visible=false;});
  place();
  buildBar(host);
};
function buildBar(host){
  var old=host.querySelector('.v3-bar');if(old)old.remove();
  var old2=host.querySelector('.v3-legend');if(old2)old2.remove();
  var bar=document.createElement('div');bar.className='v3-bar';
  function btn(t,fn,cls){var b=document.createElement('button');b.textContent=t;if(cls)b.className=cls;b.onclick=fn;bar.appendChild(b);return b;}
  btn('Perspective',function(){V.view('iso');});
  btn('Top',function(){V.view('top');});
  btn('Side',function(){V.view('side');});
  btn('Fit',function(){first=true;V.redraw();});
  var sel=document.createElement('select');sel.title='Height exaggeration';
  [1,2,3,5,10].forEach(function(v){var o=document.createElement('option');o.value=v;o.textContent='Height x'+v;if(v===vex)o.selected=true;sel.appendChild(o);});
  sel.onchange=function(){V.setExaggeration(parseFloat(sel.value));};bar.appendChild(sel);
  var seen={};group.children.forEach(function(ch){if(ch.userData.layer!=='Grid')seen[ch.userData.layer]=1;});
  Object.keys(seen).forEach(function(l){
    var b=btn(l,function(){
      hidden[l]=!hidden[l];
      group.children.forEach(function(ch){if(ch.userData.layer===l)ch.visible=!hidden[l];});
      b.classList.toggle('off',!!hidden[l]);place();},hidden[l]?'off':'');
  });
  btn('Save image',function(){renderer.render(scene,camera);renderer.domElement.toBlob(function(bl){IPR.download('InfraPilotRoads-3D.png',bl,'image/png');});});
  host.appendChild(bar);
  var lg=document.createElement('div');lg.className='v3-legend';
  lg.innerHTML='<i style="background:#'+('000000'+IPR.theme.ground.toString(16)).slice(-6)+'"></i>Low ground <i style="background:#'+('000000'+IPR.theme.groundHi.toString(16)).slice(-6)+'"></i>High ground <i style="background:#'+('000000'+IPR.theme.asphalt.toString(16)).slice(-6)+'"></i>Road <i style="background:#FFB703"></i>Centre line · drag to orbit, right-drag to pan, wheel to zoom';
  host.appendChild(lg);
  document.getElementById('view-hint').textContent='';
}
})(IPR);
