/* Haikuform site script: menus, scene play/pause, pricing toggle, tabs, template filter. No libraries. */
(function(){
  var d=document;
  /* Pill header: Product menu, phone drawer, shrink on scroll */
  var ph=d.getElementById('ph');
  if(ph){
    var dd=d.getElementById('ph-dd'),dim=d.getElementById('ph-dim'),dr=d.getElementById('ph-drawer'),bu=d.getElementById('ph-burger'),dx=d.getElementById('ph-x');
    var shut=function(){ph.classList.remove('open');if(dd)dd.setAttribute('aria-expanded','false');if(!dr.classList.contains('on'))dim.classList.remove('on')};
    if(dd)dd.addEventListener('click',function(e){e.stopPropagation();var o=ph.classList.toggle('open');dd.setAttribute('aria-expanded',o);dim.classList.toggle('on',o)});
    d.addEventListener('click',function(e){if(ph.classList.contains('open')&&!e.target.closest('.ph-panel')&&!e.target.closest('#ph-dd'))shut()});
    var od=function(o){dr.classList.toggle('on',o);dim.classList.toggle('on',o);bu.setAttribute('aria-expanded',o);if(o)dx.focus();else bu.focus()};
    bu.addEventListener('click',function(){od(true)});dx.addEventListener('click',function(){od(false)});
    dim.addEventListener('click',function(){shut();if(dr.classList.contains('on'))od(false)});
    d.addEventListener('keydown',function(e){if(e.key==='Escape'){shut();if(dr.classList.contains('on'))od(false)}});
    var onS=function(){ph.classList.toggle('scrolled',window.scrollY>40)};window.addEventListener('scroll',onS,{passive:true});onS();
  }
  /* Scenes play only while on screen */
  var scenes=d.querySelectorAll('.scene');
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(en){en.target.classList.toggle('play',en.isIntersecting);var f=en.target.closest('figure');if(f)f.classList.toggle('play',en.isIntersecting)})},{threshold:.25});
    scenes.forEach(function(s){io.observe(s)});
  }else scenes.forEach(function(s){s.classList.add('play');var f=s.closest('figure');if(f)f.classList.add('play')});
  /* Older browsers without CSS trig: scale scenes from script */
  if(!(window.CSS&&CSS.supports('width','calc(1px*tan(atan2(1px,2px)))'))){
    var fit=function(){d.querySelectorAll('.sfit,.sfit-phone').forEach(function(f){var w=f.clientWidth,ph=f.classList.contains('sfit-phone'),el=f.querySelector(ph?'.phone':'.scene');if(el)el.style.setProperty('--s',Math.min(ph?1:1.2,w/(ph?300:960)))})};
    fit();window.addEventListener('resize',fit);
  }
  /* Pricing toggle */
  var tg=d.querySelectorAll('[data-billing]');
  tg.forEach(function(btn){btn.addEventListener('click',function(){
    var m=btn.getAttribute('data-billing');
    tg.forEach(function(x){x.setAttribute('aria-pressed',x===btn)});
    d.querySelectorAll('[data-yearly]').forEach(function(el){el.textContent=el.getAttribute(m==='yearly'?'data-yearly':'data-monthly')});
  })});
  /* Feature tabs (auto-advance like fomr) */
  d.querySelectorAll('[data-tabs]').forEach(function(box){
    var tabs=box.querySelectorAll('.tab'),panels=box.querySelectorAll('.panel'),i=0,timer;
    var show=function(n){i=n;tabs.forEach(function(t,k){t.setAttribute('aria-selected',k===n)});panels.forEach(function(p,k){p.hidden=k!==n})};
    var auto=function(){clearInterval(timer);if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;timer=setInterval(function(){show((i+1)%tabs.length)},7000)};
    tabs.forEach(function(t,k){t.addEventListener('click',function(){show(k);auto()})});
    show(0);auto();
  });
  /* Template search on hub and category pages */
  var q=d.getElementById('tpl-q');
  if(q){
    var cards=d.querySelectorAll('[data-tpl]'),cnt=d.getElementById('tpl-count');
    q.addEventListener('input',function(){var all=d.getElementById('tpl-all');if(all&&q.value)all.open=true;
      var v=q.value.trim().toLowerCase(),n=0;
      cards.forEach(function(c){var ok=!v||c.getAttribute('data-tpl').indexOf(v)>-1;c.style.display=ok?'':'none';if(ok)n++});
      if(cnt)cnt.textContent=n;
    });
  }
  /* Year in footer */
  var y=d.getElementById('yr');if(y)y.textContent=new Date().getFullYear();
})();
