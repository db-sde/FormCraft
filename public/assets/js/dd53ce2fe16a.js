(function(){var f=document.getElementById('cookie-panel'),m=document.getElementById('cookie-msg'),a=f.analytics,k='hf_consent';
try{var c=JSON.parse(localStorage.getItem(k)||'null');if(c)a.checked=!!c.analytics}catch(x){}
function save(v){a.checked=v;localStorage.setItem(k,JSON.stringify({analytics:v,date:new Date().toISOString(),version:1}));m.textContent='Your cookie choices are saved.'}
f.addEventListener('submit',function(e){e.preventDefault();save(a.checked)});f.querySelector('[data-all]').onclick=function(){save(true)};f.querySelector('[data-none]').onclick=function(){save(false)}})();