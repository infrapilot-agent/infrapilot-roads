/* InfraPilot Roads - 3D view (three.js, bundled locally) */
"use strict";
(function(IPR){
var V={};IPR.view3d=V;
var scene,camera,renderer,group,vex=3;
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
  scene=new THREE.Scene();scene.background=new THREE.Color(0x081426);
  camera=new THREE.PerspectiveCamera(55,host.clientWidth/Math.max(1,host.clientHeight),0.1,100000);
  renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.setSize(host.clientWidth,host.clientHeight);
  host.appendChild(renderer.domElement);
  scene.add(new THREE.AmbientLight(0xffffff,0.75));
  var d=new THREE.DirectionalLight(0xffffff,0.7);d.position.set(1,1,2);scene.add(d);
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
V.redraw=function(){
  if(!renderer||document.getElementById('cv-3d').classList.contains('hidden'))return;
  while(group.children.length)group.remove(group.children[0]);
  var p=IPR.app.project;
  var layers={}; // name -> visible
  // surfaces
  p.surfaces.forEach(function(su){
    if(!su.tris||!su.tris.length)return;
    var pos=[];
    su.tris.forEach(function(t){
      [t[0],t[1],t[2]].forEach(function(i){var q=su.points[i];pos.push(q.x,q.y,q.z*vex);});
    });
    var g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.computeVertexNormals();
    var m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({color:0x2b4d80,side:THREE.DoubleSide}));
    m.userData.layer='Ground';group.add(m);
    var w=new THREE.Mesh(g.clone(),new THREE.MeshBasicMaterial({color:0x4c78c9,wireframe:true,transparent:true,opacity:0.15}));
    w.userData.layer='Ground mesh';group.add(w);
  });
  // corridors as ribbons
  p.corridors.forEach(function(cor){
    var al=IPR.byId(p.alignments,cor.alignmentId);if(!al)return;
    var geo=IPR.app.geoCache(al);
    var pf=IPR.byId(p.profiles,cor.profileId);var pg=pf?IPR.app.pfCache(pf):null;
    var asm=IPR.byId(p.assemblies,cor.assemblyId);
    var pos=[],idx=[],rowN=0;
    for(var st=cor.startSta||0;st<=(cor.endSta!=null?cor.endSta:geo.length);st+=(cor.freq||25)){
      var sec=IPR.geom.sectionAt(cor,geo,pg,asm,st);
      var pt=IPR.geom.pointAt(geo,st);
      if(!sec||!pt)continue;
      var ord=sec.slice().sort(function(a,b){return a.off-b.off;});
      ord.forEach(function(s2){
        var wx=pt.x-Math.sin(pt.dir)*s2.off, wy=pt.y+Math.cos(pt.dir)*s2.off;
        pos.push(wx,wy,s2.z*vex);
      });
      if(rowN>0){var w0=ord.length;
        for(var k=0;k<w0-1;k++){var a=(rowN-1)*w0+k,b=rowN*w0+k;idx.push(a,b,a+1,a+1,b,b+1);}}
      rowN++;
    }
    if(pos.length){
      var g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      g.setIndex(idx);g.computeVertexNormals();
      var m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({color:0xFFB703,side:THREE.DoubleSide}));
      m.userData.layer='Corridors';group.add(m);
    }
  });
  // alignments
  p.alignments.forEach(function(a){
    var geo=IPR.app.geoCache(a);var pts=[];
    for(var st=0;st<=geo.length;st+=Math.max(2,geo.length/300)){var q=IPR.geom.pointAt(geo,st);pts.push(new THREE.Vector3(q.x,q.y,1));}
    if(pts.length>1){
      var g=new THREE.BufferGeometry().setFromPoints(pts);
      var l=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xffffff}));
      l.userData.layer='Alignments';group.add(l);
    }
  });
  // fit camera roughly
  var bb=new THREE.Box3().setFromObject(group);
  if(!bb.isEmpty()){
    var c=bb.getCenter(new THREE.Vector3()),sz=bb.getSize(new THREE.Vector3());
    orbit.cx=c.x;orbit.cy=c.y;orbit.cz=c.z;orbit.r=Math.max(sz.x,sz.y,sz.z)*1.2+50;
  }
  place();
  // layer toggle buttons
  var hint=document.getElementById('view-hint');
  hint.innerHTML='Height x<select id="vex"><option>1</option><option>2</option><option selected>3</option><option>5</option><option>10</option></select> ';
  var seen={};
  group.children.forEach(function(ch){seen[ch.userData.layer]=1;});
  Object.keys(seen).forEach(function(l){
    var b=document.createElement('button');b.textContent=l;b.style.marginLeft='4px';
    b.onclick=function(){
      group.children.forEach(function(ch){if(ch.userData.layer===l)ch.visible=!ch.visible;});
      place();
    };
    hint.appendChild(b);
  });
  var img=document.createElement('button');img.textContent='Save image';
  img.onclick=function(){
    renderer.render(scene,camera);
    renderer.domElement.toBlob(function(bl){IPR.download('InfraPilotRoads-3D.png',bl,'image/png');});
  };
  hint.appendChild(img);
  document.getElementById('vex').onchange=function(e){V.setExaggeration(parseFloat(e.target.value));};
};
})(IPR);
