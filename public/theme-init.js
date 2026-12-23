/* Nexus theme init: runs before CSS paint to avoid flash. CSP-safe external file. */
(function(){
  var pref="system";
  try{var saved=localStorage.getItem("nexus-ai-theme");if(saved==="dark"||saved==="light"||saved==="system")pref=saved;}catch(e){}
  var dark=true;
  try{dark=window.matchMedia("(prefers-color-scheme: dark)").matches;}catch(e){}
  var theme=pref==="system"?(dark?"dark":"light"):pref;
  document.documentElement.dataset.theme=theme;
  document.documentElement.dataset.themePref=pref;
})();
