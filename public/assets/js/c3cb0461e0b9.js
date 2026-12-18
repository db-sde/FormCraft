
(()=>{const $=id=>document.getElementById(id),$$=s=>[...document.querySelectorAll(s)],fmt=n=>'$'+Math.round(n).toLocaleString('en-US');
/* header */
const n=$('nav'),b=$('ddb'),dim=$('dim'),dr=$('drawer'),bu=$('burger');
const close=()=>{n.classList.remove('open');b.setAttribute('aria-expanded','false');dim.classList.remove('on')};
b.onclick=e=>{e.stopPropagation();const o=n.classList.toggle('open');b.setAttribute('aria-expanded',o);dim.classList.toggle('on',o)};
document.addEventListener('click',e=>{if(!e.target.closest('.mega-panel')&&!e.target.closest('#ddb'))close()});
const od=o=>{dr.classList.toggle('on',o);dim.classList.toggle('on',o);bu.setAttribute('aria-expanded',o);if(o)$('dx').focus();else bu.focus()};
bu.onclick=()=>od(true);$('dx').onclick=()=>od(false);dim.onclick=()=>{close();if(dr.classList.contains('on'))od(false)};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(n.classList.contains('open')){close();b.focus()}if(dr.classList.contains('on'))od(false)}});
const sc=()=>n.classList.toggle('scrolled',scrollY>40);addEventListener('scroll',sc,{passive:true});sc();

/* demo form */
const steps=$$('.step'),rail=$('rail'),last=steps.length-1;let cur=0,visited=new Set([0]);
steps.slice(0,last).forEach((s,i)=>{const li=document.createElement('li');li.innerHTML='<button><i>'+(i+1)+'</i>'+s.dataset.t+'</button>';li.firstChild.onclick=()=>go(i);rail.appendChild(li)});
const st={type:900,typeN:'Business site',pages:8,extras:[],rush:1};
const total=()=>{const pages=Math.max(0,st.pages-5)*60,ex=st.extras.reduce((a,x)=>a+x.v,0);return {pages,ex,sub:st.type+pages+ex,tot:(st.type+pages+ex)*st.rush}};
const paint=()=>{const t=total();$('est').textContent='Estimate '+fmt(t.tot);
 $('calc').innerHTML='<div><span>'+st.typeN+'</span><span>'+fmt(st.type)+'</span></div><div><span>'+st.pages+' pages ('+Math.max(0,st.pages-5)+' extra × $60)</span><span>'+fmt(t.pages)+'</span></div>'+st.extras.map(x=>'<div><span>'+x.n+'</span><span>'+fmt(x.v)+'</span></div>').join('')+(st.rush>1?'<div><span>Rush (+15%)</span><span>'+fmt(t.sub*.15)+'</span></div>':'')+'<div class="tot"><span>Estimate</span><span>'+fmt(t.tot)+'</span></div><small>A calculated field. Use it for quotes, scores, BMI, ROI or anything with a formula.</small>';
 $('dep').textContent=fmt(t.tot*.1);$('bal').textContent=fmt(t.tot*.9)};
const go=i=>{cur=Math.max(0,Math.min(last,i));visited.add(cur);steps.forEach((s,j)=>s.classList.toggle('on',j===cur));
 [...rail.children].forEach((li,j)=>{const x=li.firstChild;x.classList.toggle('cur',j===cur);x.classList.toggle('done',visited.has(j)&&j!==cur&&j<cur)});
 $('prog').style.width=(cur/last*100)+'%';$('navrow').style.display=cur===last?'none':'flex';$('back').style.visibility=cur?'visible':'hidden';
 if(cur===last){const t=total();$('sum').innerHTML='<span>Site</span><span>'+st.typeN+', '+st.pages+' pages</span><span>Extras</span><span>'+(st.extras.map(x=>x.n).join(', ')||'None')+'</span><span>Estimate</span><span>'+fmt(t.tot)+'</span><span>Deposit</span><span>'+fmt(t.tot*.1)+' paid</span>'}
 const f=steps[cur].querySelector('input.inp');if(f&&matchMedia('(min-width:821px)').matches&&$('demo').getBoundingClientRect().top<innerHeight)f.focus({preventScroll:true});
 const r=rail.children[cur];if(r&&rail.scrollWidth>rail.clientWidth)rail.scrollTo({left:r.offsetLeft-20,behavior:'smooth'})};
$('ok').onclick=()=>go(cur+1);$('back').onclick=()=>go(cur-1);$('again').onclick=()=>{visited=new Set([0]);go(0)};
$('stage').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName!=='BUTTON'&&e.target.tagName!=='SELECT'){e.preventDefault();go(cur+1)}});
$('nm').addEventListener('input',e=>$$('.who').forEach(w=>w.textContent=e.target.value.trim().split(' ')[0]||'friend'));
$$('.pic').forEach(p=>p.onclick=()=>{$$('.pic').forEach(x=>x.classList.toggle('sel',x===p));st.type=+p.dataset.v;st.typeN=p.dataset.n;paint();setTimeout(()=>go(cur+1),350)});
$('pg').oninput=e=>{st.pages=+e.target.value;$('pgv').textContent=st.pages;paint()};
$$('.chk input').forEach(c=>c.onchange=()=>{st.extras=$$('.chk input').filter(x=>x.checked).map(x=>({n:x.dataset.n,v:+x.dataset.v}));paint()});
$('rush').onchange=e=>{st.rush=+e.target.value;paint()};
/* calendar: Jan 2027 starts Friday */
const cal=$('cal');cal.innerHTML='MTWTFSS'.split('').map(d=>'<b>'+d+'</b>').join('')+'<span></span>'.repeat(4);
for(let d=1;d<=31;d++){const wd=(4+d-1)%7,bt=document.createElement('button');bt.textContent=d;if(wd>4)bt.disabled=true;if(d===4)bt.classList.add('sel');bt.onclick=()=>{$$('#cal button').forEach(x=>x.classList.remove('sel'));bt.classList.add('sel')};cal.appendChild(bt)}
$$('#days button').forEach(d=>d.onclick=()=>$$('#days button').forEach(x=>x.classList.toggle('sel',x===d)));
$$('#slots button').forEach(s=>s.onclick=()=>$$('#slots button').forEach(x=>x.classList.toggle('sel',x===s)));
const up=()=>{$('file').classList.add('on');setTimeout(()=>$('fb').style.width='100%',50)};$('drop').onclick=up;$('drop').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();up()}};
const scale=$('scale');for(let i=0;i<=10;i++){const bt=document.createElement('button');bt.textContent=i;bt.onclick=()=>{$$('#scale button').forEach(x=>x.classList.toggle('sel',x===bt))};scale.appendChild(bt)}
/* signature */
const cv=$('sig'),cx=cv.getContext('2d');let drawing=false;const fit=()=>{const r=cv.getBoundingClientRect();if(!r.width)return;cv.width=r.width*devicePixelRatio;cv.height=r.height*devicePixelRatio;cx.scale(devicePixelRatio,devicePixelRatio);cx.lineWidth=2.2;cx.lineCap='round';cx.strokeStyle='#17181C'};
const pos=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
cv.onpointerdown=e=>{if(!cv.width||cv.width===300)fit();drawing=true;cx.beginPath();cx.moveTo(...pos(e));cv.setPointerCapture(e.pointerId)};
cv.onpointermove=e=>{if(!drawing)return;cx.lineTo(...pos(e));cx.stroke()};cv.onpointerup=()=>drawing=false;
$('clr').onclick=()=>fit();new ResizeObserver(()=>{if(steps[11].classList.contains('on'))fit()}).observe(cv);
paint();go(0);

/* tabs, carousel, filters */
const tabs=$$('[data-tab]'),panes=$$('.pane');tabs.forEach(t=>t.onclick=()=>{tabs.forEach(x=>x.setAttribute('aria-selected',x===t));panes.forEach((p,i)=>p.classList.toggle('on',i==t.dataset.tab))});
const tr=$('track');$('nx').onclick=()=>tr.scrollBy({left:316,behavior:'smooth'});$('pv').onclick=()=>tr.scrollBy({left:-316,behavior:'smooth'});
const fb=$$('[data-f]');fb.forEach(f=>f.onclick=()=>{fb.forEach(x=>x.setAttribute('aria-pressed',x===f));$$('.t').forEach(t=>t.style.display=f.dataset.f==='all'||t.dataset.c===f.dataset.f?'':'none')});
/* qr pattern */
const q='111111101100000101101110101101110101100000101111111101000000000110101011010110100110101101001010111111100',qr=$('qr');for(let i=0;i<81;i++){const c=document.createElement('i');if(q[i%q.length]!=='1')c.className='o';qr.appendChild(c)}
/* pricing toggle */
const bb=$$('.tog [data-b]');bb.forEach(x=>x.onclick=()=>{bb.forEach(y=>y.setAttribute('aria-pressed',y===x));$$('.p[data-y]').forEach(p=>p.textContent=p.dataset[x.dataset.b])});

/* plan finder */
const RESP=[100,250,500,1000,2500,5000,7500,10000,25000,50000,75000,100000,150000];
const HP=[['Free','$0','Free for good. All 30 question types, logic, payments and bookings.',5000,1],['Starter','$15','a month. No badge, a custom domain and 3 seats.',10000,3],['Pro','$39','a month. CRM sync, cross-tabs and 10 seats.',25000,10],['Business','$69','a month. SSO, SCIM, audit log and unlimited seats.',50000,1e9],['Agency','$119','a month. 10 client workspaces and full white-label.',150000,1e9]];
const finder=()=>{const r=RESP[+$('fresp').value],s=+$('fseat').value;$('frv').textContent=r.toLocaleString('en-US');$('fsv').textContent=s>=15?'15+':s;
 let i=HP.findIndex(p=>r<=p[3]&&s<=p[4]);if(i<0)i=4;if($('fbrand').checked)i=Math.max(i,1);if($('fsso').checked)i=Math.max(i,3);if($('fcli').checked)i=4;
 $('fpn').textContent=HP[i][0]+' · '+HP[i][1];$('fpd').textContent=HP[i][2]+(i>0?' Billed yearly.':'');[...$('fpl').children].forEach((x,j)=>x.classList.toggle('on',i===j))};
['fresp','fseat','fbrand','fsso','fcli'].forEach(id=>$(id).addEventListener('input',finder));finder();

/* switch calculator (list prices read 11 Dec 2026; [name, responses, seats, yearly $/mo, monthly $/mo, removes branding]) */
const SR=[100,250,500,1000,2500,5000,7500,10000],SF=[1,5,10,25,50,75,100,150];let bill='y';
/* [plan, responses a month, users, forms, $/mo billed yearly, $/mo billed monthly, removes branding] read 11 Dec 2026 */
const U=1e9,TF=[['Basic',100,1,U,28,39,false],['Plus',1000,3,U,56,79,true],['Business',10000,5,U,91,129,true]];
const JF=[['Starter',100,1,5,0,0,false],['Bronze',1000,1,25,34,39,true],['Silver',2500,1,50,39,49,true],['Gold',10000,1,100,99,129,true]];
const HF=[['Free',5000,1,U,0,0,false],['Starter',10000,3,U,15,19,true],['Pro',25000,10,U,39,49,true]];
const pick=(L,r,f,s,br)=>L.find(p=>r<=p[1]&&s<=p[2]&&f<=p[3]&&(!br||p[6]));
const sw=()=>{const r=SR[+$('sresp').value],f=SF[+$('sform').value],s=+$('sseat').value,br=$('sbrand').checked;
 $('srv').textContent=r.toLocaleString('en-US');$('sfv').textContent=f;$('ssv').textContent=s;
 const yr=p=>p?(bill==='y'?p[4]:p[5])*12:null;const t=pick(TF,r,f,s,br),j=pick(JF,r,f,s,br),h=pick(HF,r,f,s,br);const ty=yr(t),jy=yr(j),hy=yr(h);
 const why=who=>who==='Jotform'?(s>1?'Enterprise: paid plans are 1 user':f>100?'Enterprise: over 100 forms':'Enterprise plan'):'Enterprise plan';
 const lab=(p,y,who)=>p?fmt(y)+'<small>'+who+' '+p[0]+'</small>':'Custom<small>'+why(who)+'</small>';
 $('tfp').innerHTML=lab(t,ty,'Typeform');$('jfp').innerHTML=lab(j,jy,'Jotform');$('hfp').innerHTML=lab(h,hy,'Haikuform');
 const max=Math.max(ty||0,jy||0,hy||0,1);
 [['tfb',t,ty],['jfb',j,jy]].forEach(([id,p,y])=>{const el=$(id);el.style.width=(p?y/max*100:100)+'%';el.classList.toggle('cu',!p)});
 $('hfb').style.width=Math.max(2,hy/max*100)+'%';
 const known=[ty,jy].filter(x=>x!==null);
 if(known.length){$('svl').textContent="You'd save at least";$('sv').textContent=fmt(Math.max(0,Math.min(...known)-hy))}
 else{$('svl').textContent="Both need custom quotes. Haikuform costs";$('sv').textContent=fmt(hy)}};
['sresp','sform','sseat','sbrand'].forEach(id=>$(id).addEventListener('input',sw));
$$('#sbill button').forEach(x=>x.onclick=()=>{bill=x.dataset.b;$$('#sbill button').forEach(y=>y.setAttribute('aria-pressed',y===x));sw()});sw();
})();
