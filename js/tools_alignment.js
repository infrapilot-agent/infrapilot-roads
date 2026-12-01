/* InfraPilot Roads - Section 02 Alignment: R06-R08 */
"use strict";
(function(IPR){
var T=IPR.ui.register, G=IPR.geom, IO=IPR.io, S=IPR.standards;

/* R06 Alignment design review */
T({id:'R06',tab:'alignment',name:'Alignment design review',
desc:'Audit every curve of the network against the active standard: pass / warning / fail with the clause.',
inputs:[{key:'als',label:'Roads',type:'alignments',multi:true}],
run:function(v,p){
  var als=v.als.length?v.als.map(function(id){return IPR.byId(p.alignments,id);}):p.alignments;
  var rows=[],overlays=[];
  als.forEach(function(al){
    var geo=IPR.app.geoCache(al), V=al.designSpeed||80;
    var curves=G.curvesOf(geo);
    curves.forEach(function(c,i){
      var chk=S.minRadius(p.standard,V);
      var st=c.r>=chk.Rmin?'PASS':(c.r>=chk.Rmin*0.85?'WARN':'FAIL');
      rows.push(IPR.finding(st,al.name+' · Curve '+(i+1),'R='+IPR.fmt(c.r,0)+' m vs minimum '+IPR.fmt(chk.Rmin,0)+' m at '+V+' km/h (e='+ (chk.e*100).toFixed(0) +'%)',IPR.standards.get(p.standard).clauseRadius));
      if(st!=='PASS'){var pt=G.pointAt(geo,(c.s0+c.s1)/2);overlays.push({kind:'circle',x:pt.x,y:pt.y,r:15,color:st==='FAIL'?'#f87171':'#fbbf24'});}
      // spiral check
      if(c.r<600&&(c.spIn===0||c.spOut===0))
        rows.push(IPR.finding('WARN',al.name+' · Curve '+(i+1),'No transition spiral on R='+IPR.fmt(c.r,0)+' m (recommended below 600 m)',IPR.standards.get(p.standard).clauseSuper));
    });
    // broken-back / short tangents
    var tans=G.tangentsOf(geo);
    tans.forEach(function(t,i){
      if(i>0&&i<tans.length-1||tans.length>1){
        var minLen=2*V*0.278*6; // ~6s rule for broken-back
        if(t.len<minLen&&i<tans.length-1)
          rows.push(IPR.finding(t.len<V?'FAIL':'WARN',al.name+' · Tangent '+(i+1),'Short tangent '+IPR.fmt(t.len,0)+' m between curves (broken-back risk, 6 s = '+IPR.fmt(minLen,0)+' m)','AASHTO GB2018 §3.3.2'));
      }
    });
    if(!curves.length)rows.push(IPR.finding('PASS',al.name,'Tangent-only alignment',''));
  });
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  return {rows:rows,summary:{Alignments:als.length,'Findings':rows.length}};
}});

/* R07 Intersection angles */
T({id:'R07',tab:'alignment',name:'Intersection angles',
desc:'Catch skewed junctions and drafting gaps; every crossing checked and shown on the plan.',
inputs:[{key:'als',label:'Roads',type:'alignments',multi:true},{key:'gapTol',label:'Drafting gap tolerance (mm)',type:'number',value:2}],
run:function(v,p){
  var als=v.als.length?v.als.map(function(id){return IPR.byId(p.alignments,id);}):p.alignments;
  var rows=[],overlays=[];
  var minAng=IPR.standards.get(p.standard).intersectionAngleMin;
  for(var i=0;i<als.length;i++)for(var j=i+1;j<als.length;j++){
    var g1=IPR.app.geoCache(als[i]),g2=IPR.app.geoCache(als[j]);
    var ints=IPR._findIntersections(g1,g2);
    ints.forEach(function(pt){
      var d1=G.pointAt(g1,G.nearestSta(g1,pt.x,pt.y).sta).dir;
      var d2=G.pointAt(g2,G.nearestSta(g2,pt.x,pt.y).sta).dir;
      var ang=Math.abs(IPR.deg(G.normAng(d2-d1)));
      if(ang>90)ang=180-ang;
      var st=ang>=minAng?'PASS':(ang>=minAng-10?'WARN':'FAIL');
      rows.push(IPR.finding(st,als[i].name+' × '+als[j].name,'Intersection angle '+IPR.fmt(ang,1)+'° (minimum '+minAng+'°)','AASHTO GB2018 §9.4.2'));
      overlays.push({kind:'circle',x:pt.x,y:pt.y,r:10,color:st==='PASS'?'#34d399':(st==='WARN'?'#fbbf24':'#f87171')});
      overlays.push({kind:'text',x:pt.x,y:pt.y,text:IPR.fmt(ang,0)+'°',color:'#e8eefb'});
    });
    if(!ints.length){
      // drafting gap check: endpoint proximity
      [0,g1.length].forEach(function(s1){[0,g2.length].forEach(function(s2){
        var a=G.pointAt(g1,s1),b=G.pointAt(g2,s2),d=G.dist(a,b);
        if(d>0.0005&&d<0.05){
          rows.push(IPR.finding('WARN',als[i].name+' ↔ '+als[j].name,'Drafting gap '+IPR.fmt(d*1000,1)+' mm near E '+IPR.fmt(a.x,1)+' N '+IPR.fmt(a.y,1),''));
          overlays.push({kind:'circle',x:(a.x+b.x)/2,y:(a.y+b.y)/2,r:3,color:'#fbbf24'});
        }
      });});
    }
  }
  IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
  if(!rows.length)rows.push(IPR.finding('INFO','Network','No crossings or gaps found among selected roads',''));
  return {rows:rows};
}});

/* R08 Best-fit alignment */
T({id:'R08',tab:'alignment',name:'Best-fit alignment',
desc:'Rebuild an existing road from survey points, feature lines or alignments: alignment + profile.',
inputs:[
  {key:'src',label:'Source',type:'select',options:[{value:'points',label:'Survey points (CSV/XYZ)'},{value:'fline',label:'Feature line'},{value:'al',label:'Existing alignment (refit)'}]},
  {key:'file',label:'Points file',type:'file',accept:'.csv,.txt,.xyz'},
  {key:'fline',label:'Feature line',type:'featureLines',allowEmpty:true},
  {key:'al',label:'Alignment',type:'alignments',allowEmpty:true},
  {key:'nseg',label:'Curve detection sensitivity (1-5)',type:'number',value:3}],
run:function(v,p){
  var pts=[];
  if(v.src==='points'){
    if(!v.file)throw new Error('Choose a points file');
    return IPR.readText(v.file).then(function(txt){
      pts=IO.parsePointsCSV(txt);
      return finish(v,p,pts);
    });
  }else if(v.src==='fline'){
    var f=IPR.byId(p.featureLines,v.fline);if(!f)throw new Error('Pick a feature line');
    pts=f.pts;return finish(v,p,pts);
  }else{
    var al=IPR.byId(p.alignments,v.al);if(!al)throw new Error('Pick an alignment');
    var geo=IPR.app.geoCache(al);
    for(var st=0;st<=geo.length;st+=10){var q=G.pointAt(geo,st);pts.push({x:q.x,y:q.y});}
    return finish(v,p,pts);
  }
}});
function finish(v,p,pts){
  if(pts.length<3)throw new Error('Need at least 3 points');
  var G=IPR.geom,S=IPR.standards,rows=[];
  // segment into straights and curves by local direction change
  var dirs=[];for(var i=1;i<pts.length;i++)dirs.push(Math.atan2(pts[i].y-pts[i-1].y,pts[i].x-pts[i-1].x));
  var thresh=IPR.rad(2+(5-+v.nseg));
  var segs=[],cur=[pts[0]];
  for(var i2=1;i2<pts.length;i2++){
    cur.push(pts[i2]);
    if(i2<dirs.length&&Math.abs(IPR.geom.normAng(dirs[i2]-dirs[i2-1]))>thresh){
      segs.push(cur);cur=[pts[i2]];
    }
  }
  if(cur.length>1)segs.push(cur);
  var pis=[{x:pts[0].x,y:pts[0].y,r:0,ls1:0,ls2:0}];
  segs.forEach(function(sg){
    if(sg.length<4)return;
    var c=G.bestFitCircle(sg);
    var line=G.bestFitLine(sg);
    var dev=0;sg.forEach(function(q){if(c)dev=Math.max(dev,Math.abs(Math.hypot(q.x-c.cx,q.y-c.cy)-c.r));});
    if(c&&dev<Math.max(2,sg.length*0.05)&&c.r<5000&&c.r>10){
      // curve: PI at circle-tangent intersection approximated by midpoint pulled to arc
      var mx=(sg[0].x+sg[sg.length-1].x)/2,my=(sg[0].y+sg[sg.length-1].y)/2;
      var dxc=mx-c.cx,dyc=my-c.cy,dd=Math.hypot(dxc,dyc)||1;
      var h=c.r-Math.sqrt(Math.max(1,c.r*c.r-Math.pow(G.dist(sg[0],sg[sg.length-1])/2,2)));
      pis.push({x:mx-dxc/dd*h*2,y:my-dyc/dd*h*2,r:Math.round(c.r),ls1:0,ls2:0});
      rows.push(IPR.finding('INFO','Curve','Best-fit R='+IPR.fmt(c.r,0)+' m, max residual '+IPR.fmt(dev,2)+' m',''));
    }
  });
  pis.push({x:pts[pts.length-1].x,y:pts[pts.length-1].y,r:0,ls1:0,ls2:0});
  var al={id:IPR.uid('al'),name:'Best-fit '+new Date().toLocaleTimeString(),pis:dedupePIs(pis),designSpeed:80};
  p.alignments.push(al);
  // best-fit profile if z present
  var hasZ=pts.some(function(q){return q.z!=null&&!isNaN(q.z);});
  var exports=[];
  if(hasZ){
    var geo=IPR.app.geoCache(al);
    var samples=pts.map(function(q){var n=G.nearestSta(geo,q.x,q.y);return {sta:n.sta,elev:q.z};}).filter(function(q){return q.elev!=null;});
    samples.sort(function(a,b){return a.sta-b.sta;});
    var pv=G.bestFitProfile(samples);
    var pf={id:IPR.uid('pf'),name:al.name+' profile',alignmentId:al.id,pvis:pv};
    p.profiles.push(pf);
    rows.push(IPR.finding('INFO','Profile','Best-fit profile with '+pv.length+' PVIs',''));
    exports.push({name:'R08-bestfit.xml',data:IPR.io.buildLandXML(IPR.io.landxmlAlignment(al,IPR.app.geoCache(al),IPR.app.pfCache(pf),'Best-fit'),p.name),mime:'application/xml'});
  }
  rows.push(IPR.finding('PASS','Alignment','New alignment "'+al.name+'" with '+al.pis.length+' PIs added to the project',''));
  return {rows:rows,exports:exports};
}
function dedupePIs(pis){
  var out=[];pis.forEach(function(q){if(!out.length||IPR.geom.dist(q,out[out.length-1])>1)out.push(q);});
  return out;
}
})(IPR);
