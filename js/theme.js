/* InfraPilot Roads - light / dark theme. Palette for canvases + CSS variables via data-theme. */
"use strict";
(function(IPR){
var PAL={
 dark:{bg:'#081426',grid:'#12233f',grid2:'#1b3560',dim:'#9db3d6',ink:'#e8eefb',mid:'#33507f',line2:'#5b7fb8',accent:'#FFB703',halo:'#0B1F3A',
       road:'#27324a',roadEdge:'#cfd9ee',feat:'#4c78c9',good:'#34d399',sky1:0x0b1f3a,sky2:0x1d3b6b,ground:0x2b4d80,groundHi:0x4f8a6a,asphalt:0x2a3140,grid3d:0x2a4476},
 light:{bg:'#f3f6fb',grid:'#e0e7f1',grid2:'#cfd9e8',dim:'#55678a',ink:'#14213a',mid:'#8aa0c4',line2:'#5d7fb5',accent:'#d48a00',halo:'#ffffff',
       road:'#b9c3d4',roadEdge:'#5a6b86',feat:'#2f63b8',good:'#0f9f6e',sky1:0xdfe9f7,sky2:0xf7fafe,ground:0x7f9cc8,groundHi:0x86b98a,asphalt:0x56607a,grid3d:0xb9c8de}
};
var T={name:'dark',pal:PAL.dark};IPR.theme=T;
function apply(n){
  T.name=n;T.pal=PAL[n];
  Object.keys(PAL[n]).forEach(function(k){T[k]=PAL[n][k];});
  document.documentElement.setAttribute('data-theme',n);
  var m=document.querySelector('meta[name=theme-color]');if(m)m.setAttribute('content',n==='dark'?'#0B1F3A':'#ffffff');
  var b=document.getElementById('btn-theme');
  if(b){b.innerHTML=n==='dark'?ICON_SUN+'<span>Light</span>':ICON_MOON+'<span>Dark</span>';b.title='Switch to '+(n==='dark'?'light':'dark')+' mode';}
}
var ICON_SUN='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
var ICON_MOON='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/></svg>';
T.set=function(n){
  apply(n);try{localStorage.setItem('ipr-theme',n);}catch(e){}
  if(IPR.view2d&&IPR.view2d.redraw)IPR.view2d.redraw();
  if(IPR.view3d&&IPR.view3d.retheme)IPR.view3d.retheme();
};
T.toggle=function(){T.set(T.name==='dark'?'light':'dark');};
var saved=null;try{saved=localStorage.getItem('ipr-theme');}catch(e){}
apply(saved==='light'?'light':'dark');
window.addEventListener('DOMContentLoaded',function(){
  var b=document.getElementById('btn-theme');if(b)b.onclick=T.toggle;apply(T.name);
});
})(window.IPR);
