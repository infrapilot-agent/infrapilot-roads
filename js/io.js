/* InfraPilot Roads - file IO: DXF read/write, LandXML read/write, CSV/XYZ points */
"use strict";
(function(IPR){
var IO={};IPR.io=IO;

/* ================= DXF reader (ASCII R12+ group codes) ================= */
IO.parseDXF=function(text){
  var lines=text.split(/\r?\n/), pairs=[];
  for(var i=0;i+1<lines.length;i+=2){pairs.push({c:parseInt(lines[i],10),v:lines[i+1]});}
  var entities=[], layers={}, i2=0;
  function skipToEntity(){while(i2<pairs.length&&pairs[i2].v!=='AcDbEntity'&&!(pairs[i2].c===0))i2++;}
  // find ENTITIES section
  var inEnt=false;
  for(i2=0;i2<pairs.length;i2++){
    if(pairs[i2].c===2&&pairs[i2].v==='ENTITIES'){inEnt=true;i2++;break;}
  }
  if(!inEnt)return {entities:[],layers:{}};
  var cur=null;
  function flush(){if(cur){entities.push(cur);if(cur.layer)layers[cur.layer]=1;cur=null;}}
  for(;i2<pairs.length;i2++){
    var p=pairs[i2];
    if(p.c===0){
      if(p.v==='ENDSEC'){flush();break;}
      flush();
      if(['LINE','LWPOLYLINE','POLYLINE','VERTEX','SEQEND','CIRCLE','ARC','POINT','TEXT','MTEXT','INSERT','3DFACE','SPLINE'].indexOf(p.v)>=0)
        cur={type:p.v,layer:'0',pts:[],extra:{}};
      continue;
    }
    if(!cur)continue;
    var v=p.v;
    switch(p.c){
      case 8: cur.layer=v;break;
      case 10: case 11: case 12: case 13:
        cur.pts.push({x:parseFloat(v),y:null,z:null,_slot:p.c});break;
      case 20: case 21: case 22: case 23:
        if(cur.pts.length){var last=cur.pts[cur.pts.length-1];if(last.y==null)last.y=parseFloat(v);}break;
      case 30: case 31: case 32: case 33:
        if(cur.pts.length){var l2=cur.pts[cur.pts.length-1];if(l2.z==null)l2.z=parseFloat(v);}break;
      case 40: cur.extra.r=cur.extra.r||parseFloat(v);cur.extra.h=parseFloat(v);break;
      case 50: cur.extra.a0=parseFloat(v);break;
      case 51: cur.extra.a1=parseFloat(v);break;
      case 1: cur.extra.text=(cur.extra.text||'')+v;break;
      case 2: cur.extra.name=v;break;
      case 70: cur.extra.flags=parseInt(v,10);break;
    }
  }
  flush();
  // normalize: merge POLYLINE/VERTEX/SEQEND
  var out=[],stack=null;
  entities.forEach(function(e){
    if(e.type==='POLYLINE'){stack=e;stack.pts=[];return;}
    if(e.type==='VERTEX'&&stack){stack.pts.push(e.pts[0]);return;}
    if(e.type==='SEQEND'){if(stack)out.push(stack);stack=null;return;}
    if(stack){out.push(stack);stack=null;}
    out.push(e);
  });
  entities=out;
  entities.forEach(function(e){e.pts=(e.pts||[]).filter(function(q){return q&&q.x!=null&&q.y!=null;});});
  return {entities:entities,layers:layers};
};
IO.dxfLayers=function(parsed){return Object.keys(parsed.layers).sort();};

/* ================= DXF writer (R12 ASCII) ================= */
function dxfPair(c,v){return c+'\n'+v+'\n';}
IO.dxfHeader=function(){
  return dxfPair(0,'SECTION')+dxfPair(2,'HEADER')+dxfPair(9,'$ACADVER')+dxfPair(1,'AC1009')+dxfPair(0,'ENDSEC')+
    dxfPair(0,'SECTION')+dxfPair(2,'ENTITIES');
};
IO.dxfFooter=function(){return dxfPair(0,'ENDSEC')+dxfPair(0,'EOF');};
IO.dxfLine=function(x1,y1,x2,y2,layer){
  return dxfPair(0,'LINE')+dxfPair(8,layer||'0')+dxfPair(10,x1)+dxfPair(20,y1)+dxfPair(30,0)+dxfPair(11,x2)+dxfPair(21,y2)+dxfPair(31,0);
};
IO.dxfPolyline=function(pts,closed,layer){
  var s=dxfPair(0,'POLYLINE')+dxfPair(8,layer||'0')+dxfPair(66,1)+dxfPair(70,closed?1:0)+dxfPair(10,0)+dxfPair(20,0)+dxfPair(30,0);
  pts.forEach(function(p){s+=dxfPair(0,'VERTEX')+dxfPair(8,layer||'0')+dxfPair(10,p.x)+dxfPair(20,p.y)+dxfPair(30,p.z||0);});
  s+=dxfPair(0,'SEQEND');return s;
};
IO.dxfPoint=function(x,y,z,layer){return dxfPair(0,'POINT')+dxfPair(8,layer||'0')+dxfPair(10,x)+dxfPair(20,y)+dxfPair(30,z||0);};
IO.dxfText=function(x,y,h,text,layer){return dxfPair(0,'TEXT')+dxfPair(8,layer||'0')+dxfPair(10,x)+dxfPair(20,y)+dxfPair(30,0)+dxfPair(40,h||2)+dxfPair(1,text);};
IO.dxfCircle=function(x,y,r,layer){return dxfPair(0,'CIRCLE')+dxfPair(8,layer||'0')+dxfPair(10,x)+dxfPair(20,y)+dxfPair(30,0)+dxfPair(40,r);};
IO.buildDXF=function(bodyFns){return IO.dxfHeader()+bodyFns.join('')+IO.dxfFooter();};

/* ================= LandXML reader ================= */
IO.parseLandXML=function(text){
  var doc=new DOMParser().parseFromString(text,'application/xml');
  if(doc.querySelector('parsererror'))throw new Error('Invalid XML');
  var out={alignments:[],surfaces:[],featureLines:[],parcels:[]};
  doc.querySelectorAll('Alignment').forEach(function(a){
    var al={id:IPR.uid('al'),name:a.getAttribute('name')||'Alignment',length:parseFloat(a.getAttribute('length'))||0,pis:[],designSpeed:80,profile:null};
    var coord=a.querySelector('CoordGeom');
    if(coord){
      var x=null,y=null,r=0,sta=0;
      var seq=[];
      coord.childNodes.forEach(function(el){
        if(!el.tagName)return;
        var t=el.tagName;
        if(t==='Line'){
          var s=el.querySelector('Start'),e=el.querySelector('End');
          var sxy=parseCoord(s.textContent),exy=parseCoord(e.textContent);
          seq.push({type:'line',x0:sxy.y,y0:sxy.x,x1:exy.y,y1:exy.x,sta:parseFloat(el.getAttribute('staStart'))||0});
        }else if(t==='Curve'){
          var s2=el.querySelector('Start'),e2=el.querySelector('End'),c=el.querySelector('Center');
          var sxy2=parseCoord(s2.textContent),exy2=parseCoord(e2.textContent),cxy=c?parseCoord(c.textContent):null;
          seq.push({type:'curve',x0:sxy2.y,y0:sxy2.x,x1:exy2.y,y1:exy2.x,
            cx:cxy?cxy.y:null,cy:cxy?cxy.x:null,rot:el.getAttribute('rot')||'cw',
            r:parseFloat(el.getAttribute('radius'))||0,sta:parseFloat(el.getAttribute('staStart'))||0,
            chord:parseFloat(el.getAttribute('chord'))||0});
        }else if(t==='Spiral'){
          var s3=el.querySelector('Start'),e3=el.querySelector('End');
          seq.push({type:'spiral',x0:parseCoord(s3.textContent).y,y0:parseCoord(s3.textContent).x,
            x1:parseCoord(e3.textContent).y,y1:parseCoord(e3.textContent).x,
            r0:parseFloat(el.getAttribute('radiusStart'))||0,r1:parseFloat(el.getAttribute('radiusEnd'))||0,
            len:parseFloat(el.getAttribute('length'))||0,sta:parseFloat(el.getAttribute('staStart'))||0,
            spiType:el.getAttribute('spiType')||'clothoid'});
        }
      });
      al.coordSeq=seq;
      al.pis=seqToPIs(seq);
    }
    var profEl=a.querySelector('Profile > ProfAlign');
    if(profEl){
      var pvis=[];
      profEl.childNodes.forEach(function(el){
        if(el.tagName!=='PVI')return;
        var m=el.textContent.trim().split(/\s+/);
        pvis.push({sta:parseFloat(m[0]),elev:parseFloat(m[1]),l:0});
      });
      if(pvis.length)al.profile={id:IPR.uid('pf'),name:al.name+' profile',pvis:pvis};
    }
    out.alignments.push(al);
  });
  doc.querySelectorAll('Surface').forEach(function(su){
    var surf={id:IPR.uid('sf'),name:su.getAttribute('name')||'Surface',points:[],tris:[]};
    su.querySelectorAll('Pnts > P').forEach(function(p){
      var m=p.textContent.trim().split(/\s+/);surf.points.push({x:parseFloat(m[1]),y:parseFloat(m[0]),z:parseFloat(m[2])});
    });
    su.querySelectorAll('Faces > F').forEach(function(f){
      var m=f.textContent.trim().split(/\s+/).map(function(v){return parseInt(v,10)-1;});
      if(m.length===3)surf.tris.push(m);
    });
    if(surf.points.length&&!surf.tris.length)IPR.geom.buildTIN(surf);
    out.surfaces.push(surf);
  });
  doc.querySelectorAll('PlanFeature > CoordGeom > *').forEach(function(el){
    var pts=[];
    el.querySelectorAll('Start,End').forEach(function(n){var c=parseCoord(n.textContent);pts.push({x:c.y,y:c.x,z:0});});
    if(pts.length>1)out.featureLines.push({id:IPR.uid('fl'),name:'PlanFeature',layer:'PlanFeature',pts:pts});
  });
  return out;
};
function parseCoord(t){var m=t.trim().split(/\s+/);return {x:parseFloat(m[0]),y:parseFloat(m[1])};}
/* convert LandXML coord sequence to PI list */
function seqToPIs(seq){
  var pis=[];
  seq.forEach(function(el,i){
    if(i===0)pis.push({x:el.x0,y:el.y0,r:0,ls1:0,ls2:0});
    if(el.type==='curve'){
      // PI approx at intersection of tangents: use curve start/end bearings
      var brg0=Math.atan2(el.y1-el.y0,el.x1-el.x0);
      // place a PI at midpoint offset outward
      var mx=(el.x0+el.x1)/2,my=(el.y0+el.y1)/2;
      if(el.cx!=null){
        var dx=mx-el.cx,dy=my-el.cy,dd=Math.hypot(dx,dy)||1;
        var apothem=Math.sqrt(Math.max(1,el.r*el.r-Math.pow(IPR.geom.dist({x:el.x0,y:el.y0},{x:el.x1,y:el.y1})/2,2)));
        var h=el.r-apothem;if(el.rot==='ccw')h=h;
        var sign=(el.rot==='cw')?1:-1;
        pis.push({x:mx-dx/dd*h*2,y:my-dy/dd*h*2,r:el.r,ls1:0,ls2:0});
      }else pis.push({x:mx,y:my,r:el.r,ls1:0,ls2:0});
    }
    if(el.type==='spiral'){
      var mid={x:(el.x0+el.x1)/2,y:(el.y0+el.y1)/2};
      var r=el.r0===0?el.r1:(el.r1===0?el.r0:Math.min(el.r0,el.r1));
      if(pis.length&&!pis[pis.length-1]._sp){pis[pis.length-1].r=r; pis[pis.length-1].ls1=el.len; pis[pis.length-1].ls2=el.len; pis[pis.length-1]._sp=true;}
      else pis.push({x:mid.x,y:mid.y,r:r,ls1:el.len,ls2:el.len,_sp:true});
    }
    if(el.type==='line'&&i===seq.length-1)pis.push({x:el.x1,y:el.y1,r:0,ls1:0,ls2:0});
    if(el.type==='curve'&&i===seq.length-1)pis.push({x:el.x1,y:el.y1,r:0,ls1:0,ls2:0});
  });
  if(seq.length&&seq[seq.length-1].type!=='line'&&seq[seq.length-1].type!=='curve')pis.push({x:seq[seq.length-1].x1,y:seq[seq.length-1].y1,r:0,ls1:0,ls2:0});
  pis.forEach(function(p){delete p._sp;});
  // ensure last point present
  var last=seq[seq.length-1];
  if(pis.length&&IPR.geom.dist(pis[pis.length-1],{x:last.x1,y:last.y1})>0.5)pis.push({x:last.x1,y:last.y1,r:0,ls1:0,ls2:0});
  return pis;
}

/* ================= LandXML writer ================= */
IO.landxmlAlignment=function(al,geo,pfGeom,name){
  var s='<Alignment name="'+esc(name||al.name)+'" length="'+geo.length.toFixed(3)+'" staStart="0">\n<CoordGeom>\n';
  geo.elements.forEach(function(el){
    var end=IPR.geom.pointAt(geo,el.s0+el.len);
    if(el.type==='tan'){
      s+='<Line staStart="'+el.s0.toFixed(3)+'" length="'+el.len.toFixed(3)+'" dir="'+el.dir+'"><Start>'+el.y0.toFixed(4)+' '+el.x0.toFixed(4)+'</Start><End>'+end.y.toFixed(4)+' '+end.x.toFixed(4)+'</End></Line>\n';
    }else if(el.type==='arc'){
      var cx=el.x0-Math.sin(el.dir)*el.r*el.sign, cy=el.y0+Math.cos(el.dir)*el.r*el.sign;
      s+='<Curve rot="'+(el.sign>0?'ccw':'cw')+'" radius="'+el.r+'" staStart="'+el.s0.toFixed(3)+'" chord="'+el.len.toFixed(3)+'"><Start>'+el.y0.toFixed(4)+' '+el.x0.toFixed(4)+'</Start><Center>'+cy.toFixed(4)+' '+cx.toFixed(4)+'</Center><End>'+end.y.toFixed(4)+' '+end.x.toFixed(4)+'</End></Curve>\n';
    }else if(el.type==='sp'){
      s+='<Spiral staStart="'+el.s0.toFixed(3)+'" length="'+el.len.toFixed(3)+'" radiusStart="'+(isFinite(el.r0)?el.r0:0)+'" radiusEnd="'+(isFinite(el.r1)?el.r1:0)+'" spiType="clothoid"><Start>'+el.y0.toFixed(4)+' '+el.x0.toFixed(4)+'</Start><End>'+end.y.toFixed(4)+' '+end.x.toFixed(4)+'</End></Spiral>\n';
    }
  });
  s+='</CoordGeom>\n';
  if(pfGeom&&pfGeom.pvis&&pfGeom.pvis.length){
    s+='<Profile><ProfAlign name="'+(name||al.name)+' profile">\n';
    pfGeom.pvis.forEach(function(p){s+='<PVI>'+p.sta.toFixed(3)+' '+p.elev.toFixed(4)+'</PVI>\n';});
    s+='</ProfAlign></Profile>\n';
  }
  s+='</Alignment>\n';
  return s;
};
IO.buildLandXML=function(inner,projName){
  return '<?xml version="1.0" encoding="UTF-8"?>\n<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2">\n<Units><Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter"/></Units>\n<Project name="'+esc(projName||'InfraPilot Roads')+'"/>\n<Alignments name="">\n'+inner+'</Alignments>\n</LandXML>\n';
};
IO.landxmlSurface=function(surf){
  var s='<Surface name="'+esc(surf.name)+'"><Definition surfType="TIN"><Pnts>\n';
  surf.points.forEach(function(p){s+='<P>'+p.y.toFixed(4)+' '+p.x.toFixed(4)+' '+p.z.toFixed(4)+'</P>\n';});
  s+='</Pnts><Faces>\n';
  (surf.tris||[]).forEach(function(t){s+='<F>'+(t[0]+1)+' '+(t[1]+1)+' '+(t[2]+1)+'</F>\n';});
  s+='</Faces></Definition></Surface>\n';
  return s;
};
function esc(t){return String(t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}

/* ================= CSV / XYZ points ================= */
IO.parsePointsCSV=function(text){
  var pts=[];var lines=text.split(/\r?\n/);
  lines.forEach(function(l){
    var m=l.trim().split(/[,\s;\t]+/).map(parseFloat).filter(function(v){return !isNaN(v);});
    if(m.length>=3)pts.push({x:m[1],y:m[2]===undefined?0:m[2],z:m[3]===undefined?m[2]:m[3],_raw:m});
  });
  // Heuristic: if 4+ cols treat as PN,E,N,Z ; else X,Y,Z
  if(pts.length&&pts[0]._raw.length>=4){
    pts=pts.map(function(p){return {num:p._raw[0],x:p._raw[1],y:p._raw[2],z:p._raw[3]};});
  }else if(pts.length&&pts[0]._raw.length===3){
    pts=pts.map(function(p){return {x:p._raw[0],y:p._raw[1],z:p._raw[2]};});
  }
  return pts;
};
IO.pointsCSV=function(pts,header){
  var s=header||'Point,Easting,Northing,Elevation\n';
  pts.forEach(function(p,i){s+=(p.num!=null?p.num:(i+1))+','+p.x.toFixed(4)+','+p.y.toFixed(4)+','+(p.z!=null?p.z.toFixed(4):'')+(p.desc?','+p.desc:'')+'\n';});
  return s;
};
})(IPR);
