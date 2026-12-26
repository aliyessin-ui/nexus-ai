/* Sahbi theme init: runs before CSS paint to avoid flash. CSP-safe external file. */
(function(){
  try{var legacy="nex"+"us";var keys=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf(legacy)===0)keys.push(k);}keys.forEach(function(k){var nk="sahbi"+k.slice(legacy.length);if(localStorage.getItem(nk)===null)localStorage.setItem(nk,localStorage.getItem(k));localStorage.removeItem(k);});}catch(e){}
  var pref="system";
  try{var saved=localStorage.getItem("sahbi-ai-theme");if(saved==="dark"||saved==="light"||saved==="system")pref=saved;}catch(e){}
  var dark=true;
  try{dark=window.matchMedia("(prefers-color-scheme: dark)").matches;}catch(e){}
  var theme=pref==="system"?(dark?"dark":"light"):pref;
  document.documentElement.dataset.theme=theme;
  document.documentElement.dataset.themePref=pref;
})();
