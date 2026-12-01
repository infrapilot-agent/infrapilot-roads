/* InfraPilot Roads - Section 08 Compare: R40-R41 */
"use strict";
(function(IPR){
var T=IPR.ui.register, G=IPR.geom, IO=IPR.io;

/* R40 Design revision compare */
T({id:'R40',tab:'compare',name:'Design revision compare',
desc:'See what really changed between two project files: change list + changes on the plan.',
inputs:[{key:'file',label:'Earlier project (.iproads/.json)',type:'file',accept:'.iproads,.json'}],
run:function(v,p){
  if(!v.file)throw new Error('Choose the earlier project file');
  return IPR.readText(v.file).then(function(txt){
    var old=JSON.parse(txt);
    var rows=[],overlays=[];
    function mapByName(arr){var m={};(arr||[]).forEach(function(o){m[o.name]=o;});return m;}
    var oldA=mapByName(old.alignments),newA=mapByName(p.alignments);
    Object.keys(newA).forEach(function(n){
      var o=oldA[n],w=newA[n];
      if(!o){rows.push(IPR.finding('INFO',n,'New alignment in the revision',''));
        var geo=IPR.app.geoCache(w);var pts=[];for(var s=0;s<=geo.length;s+=10)pts.push(G.pointAt(geo,s));
        overlays.push({kind:'poly',pts:pts,color:'#34d399',w:2.5});return;}
      var gOld=IPR.geom.buildAlignment(o),gNew=IPR.app.geoCache(w);
      if(Math.abs(gOld.length-gNew.length)>1)rows.push(IPR.finding('WARN',n,'Length changed '+IPR.fmt(gOld.length,0)+' → '+IPR.fmt(gNew.length,0)+' m',''));
      // max offset between centerlines
      var maxOff=0;
      for(var s2=0;s2<=gOld.length;s2+=10){var q=G.pointAt(gOld,s2);var nn=G.nearestSta(gNew,q.x,q.y);if(nn.dist<200)maxOff=Math.max(maxOff,nn.dist);}
      if(maxOff>0.5){
        rows.push(IPR.finding('WARN',n,'Alignment shifted up to '+IPR.fmt(maxOff,2)+' m',''));
        var pts2=[];for(var s3=0;s3<=gOld.length;s3+=10)pts2.push(G.pointAt(gOld,s3));
        overlays.push({kind:'poly',pts:pts2,color:'#f87171',w:2});
      }
      // profiles
      var pfo=(old.profiles||[]).find(function(x){return x.name===n+' profile';});
      var pfn=(p.profiles||[]).find(function(x){return x.alignmentId===w.id;});
      if(pfo&&pfn){
        var gOldP=IPR.geom.buildProfile(pfo),gNewP=IPR.app.pfCache(pfn);
        var maxDz=0,at=0;
        var L=IPR.geom.buildAlignment(o).length;
        for(var s4=0;s4<=L;s4+=10){var e1=G.elevAt(gOldP,s4),e2=G.elevAt(gNewP,s4);if(e1!=null&&e2!=null&&Math.abs(e2-e1)>maxDz){maxDz=Math.abs(e2-e1);at=s4;}}
        if(maxDz>0.05)rows.push(IPR.finding('WARN',n,'Profile changed up to '+IPR.fmt(maxDz,2)+' m at sta '+IPR.fmtSta(at),''));
      }
      if(!rows.some(function(r){return r.subject===n;}))rows.push(IPR.finding('PASS',n,'No change detected',''));
    });
    Object.keys(oldA).forEach(function(n){if(!newA[n])rows.push(IPR.finding('WARN',n,'Alignment removed in the revision',''));});
    IPR.view2d.overlays.push.apply(IPR.view2d.overlays,overlays);
    var csv='Object,Change\n'+rows.map(function(r){return '"'+r.subject+'","'+r.message+'"';}).join('\n');
    return {rows:rows,exports:[{name:'R40-changes.csv',data:csv,mime:'text/csv'}],
      note:'Red = earlier alignment, green = new alignment.'};
  });
}});

/* R41 PDF compare (beta) */
T({id:'R41',tab:'compare',name:'PDF compare',beta:true,
desc:'What changed between drawing sets: text-level page comparison with a change report.',
inputs:[
  {key:'oldF',label:'Old set (PDF)',type:'file',accept:'.pdf',multi:true},
  {key:'newF',label:'New set (PDF)',type:'file',accept:'.pdf',multi:true}],
run:function(v,p){
  if(!v.oldF||!v.newF)throw new Error('Choose both sets');
  var oldFs=Array.isArray(v.oldF)?v.oldF:[v.oldF],newFs=Array.isArray(v.newF)?v.newF:[v.newF];
  function pdfText(f){
    return new Promise(function(res,rej){
      var r=new FileReader();
      r.onload=function(){
        try{
          var bin=new Uint8Array(r.result);
          // extract text streams: find (...) Tj and [...] TJ patterns (naive but useful)
          var s='';var latin='';
          for(var i=0;i<bin.length;i++)latin+=String.fromCharCode(bin[i]);
          var m,re=/\((?:[^()\\]|\\.)*\)\s*Tj/g;
          while((m=re.exec(latin))&&s.length<400000){s+=m[0].slice(1,m[0].lastIndexOf(')'))+' ';}
          var re2=/\[(?:[^\[\]])*\]\s*TJ/g;
          while((m=re2.exec(latin))&&s.length<800000){
            var inner=m[0];
            var parts=inner.match(/\((?:[^()\\]|\\.)*\)/g)||[];
            s+=parts.map(function(q){return q.slice(1,-1);}).join('')+' ';
          }
          res(s.replace(/\\([()\\])/g,'$1'));
        }catch(e){rej(e);}
      };
      r.readAsArrayBuffer(f);
    });
  }
  return Promise.all(oldFs.map(pdfText)).then(function(oldTxts){
    return Promise.all(newFs.map(pdfText)).then(function(newTxts){
      var rows=[];
      function words(t){var w={};t.split(/\s+/).forEach(function(x){if(x.length>2)w[x]=(w[x]||0)+1;});return w;}
      var maxLen=Math.max(oldTxts.length,newTxts.length);
      for(var i=0;i<maxLen;i++){
        var on=oldFs[i]?oldFs[i].name:'(missing)',nn=newFs[i]?newFs[i].name:'(missing)';
        if(i>=oldTxts.length){rows.push(IPR.finding('INFO',nn,'New sheet added in the revision',''));continue;}
        if(i>=newTxts.length){rows.push(IPR.finding('WARN',on,'Sheet removed in the revision',''));continue;}
        var wo=words(oldTxts[i]),wn=words(newTxts[i]);
        var added=0,removed=0,changed=[];
        Object.keys(wn).forEach(function(k){if(!wo[k])added++;});
        Object.keys(wo).forEach(function(k){if(!wn[k])removed++;});
        // spot numeric changes (dimensions)
        var numsO=(oldTxts[i].match(/\d+\.\d+|\d{3,}/g)||[]).sort();
        var numsN=(newTxts[i].match(/\d+\.\d+|\d{3,}/g)||[]).sort();
        var j=0,changedNums=[];
        var setO={},setN={};numsO.forEach(function(x){setO[x]=(setO[x]||0)+1;});numsN.forEach(function(x){setN[x]=(setN[x]||0)+1;});
        Object.keys(setN).forEach(function(k){if(!setO[k]&&changedNums.length<8)changedNums.push(k);});
        if(added+removed===0)rows.push(IPR.finding('PASS',on,'No text change detected',''));
        else rows.push(IPR.finding('WARN',on+' → '+nn,(added+removed)+' changed text items'+(changedNums.length?'; new/changed numbers: '+changedNums.join(', '):''),''));
      }
      var csv='Sheet,Change\n'+rows.map(function(r){return '"'+r.subject+'","'+r.message+'"';}).join('\n');
      return {rows:rows,exports:[{name:'R41-pdf-changes.csv',data:csv,mime:'text/csv'}],
        note:'Beta: text-level comparison. Sheets pair by order in the two selections.'};
    });
  });
}});
})(IPR);
