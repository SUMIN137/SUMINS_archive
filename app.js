import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, updateDoc, writeBatch } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

var LS_KEY = 'jangham-fb-v1';
var CAT_ORDER = ['캐나다 이민·PR·워홀','캐나다 정착·생활','취업 노하우 (캐나다·해외)','한국 청년 지원금·인턴','자격증·강의·취업 준비','AI·Claude 활용','건강·운동','부업·창업·수익화','해외살이·커리어 마인드','책·영어·글귀','여행·전시·명소','맛집·술집·카페','뷰티·약국템','패션·쇼핑','사진·SNS 꾸미기','생활·기타','밈·감성 (참고)','지난 일정 (보관)'];
var URG_LABEL = {1:'상',2:'중',3:'하'};
var S = {cards:[], done:{}, urg:{}, tab:'', q:'', hide:false, sync:'connecting', sigs:{}, loaded:false};
var els = {};
var app, auth, db, uid = null, unsub = null;

function $(id){return document.getElementById(id)}
function h(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}

/* ---------- view preferences only (data lives in Firestore) ---------- */
function prefGet(){try{return JSON.parse(localStorage.getItem(LS_KEY)||'{}')}catch(e){return {}}}
function prefSave(){try{localStorage.setItem(LS_KEY,JSON.stringify({hide:S.hide,tab:S.tab}))}catch(e){}}

/* ---------- helpers ---------- */
function effU(c){return S.urg[c.id]||c.urg||3}
function isDone(c){return !!S.done[c.id]}
function todayKST(){return new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'})}
function daysTo(iso){return Math.round((Date.parse(iso)-Date.parse(todayKST()))/864e5)}
function catRank(c){var i=CAT_ORDER.indexOf(c);return i<0?99:i}
function toast(t){var e=els.toast;e.textContent=t;e.classList.add('on');clearTimeout(toast._t);toast._t=setTimeout(function(){e.classList.remove('on')},2400)}
function setSync(s){
  S.sync=s;var e=els.sync;e.dataset.s=s==='ok'?'ok':(s==='error'?'error':'local');
  e.textContent={ok:'동기화됨',pending:'저장 중…',connecting:'연결 중…',offline:'오프라인 · 연결되면 반영',error:'동기화 실패'}[s]||'';
}
function safeHref(u){return typeof u==='string'&&/^https:\/\//.test(u)?u:null}
function inline(parent,text){
  String(text).split(/(`[^`]+`|\*\*[^*]+\*\*)/).forEach(function(p){
    if(!p)return;
    if(p.charAt(0)==='`'&&p.length>2)parent.appendChild(h('code',null,p.slice(1,-1)));
    else if(p.slice(0,2)==='**'&&p.length>4)parent.appendChild(h('strong',null,p.slice(2,-2)));
    else parent.appendChild(document.createTextNode(p));
  });
}

/* ---------- card ---------- */
var CIRC=/^[①-⑩➊-➓]/;
function cardEl(c){
  var el=h('article','card');el.dataset.id=c.id;
  var chk=h('button','chk');chk.type='button';chk.setAttribute('role','checkbox');
  chk.innerHTML='<span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8"/></svg></span>';
  chk.setAttribute('aria-label','소화 완료로 표시: '+c.title);
  chk.addEventListener('click',function(){toggleDone(c.id)});
  el.appendChild(chk);
  var b=h('div','body');
  var r1=h('div','row1');r1.appendChild(h('h3','t',c.title));
  var u=h('button','urg');u.type='button';u.title='눌러서 긴급도 변경';u.addEventListener('click',function(){cycleUrg(c.id)});
  r1.appendChild(u);b.appendChild(r1);
  var m=h('div','meta');
  if(c.acct)m.appendChild(h('span',null,'@'+c.acct));
  if(c.date)m.appendChild(h('span',null,c.date));
  else if(c.sec===13)m.appendChild(h('span',null,'DM 자료'));
  m.appendChild(h('span','cat',c.cat));
  var srcT={'릴스확인':'릴스 직접 확인','DM자료':'DM 원본 자료 확인','캡션':'캡션 기준'}[c.src];
  if(srcT)m.appendChild(h('span',null,srcT));
  b.appendChild(m);
  if(c.deadline||c.deadlineNote){
    var d=h('div','dl');
    if(c.deadline){var n=daysTo(c.deadline);d.appendChild(h('b',null,n>0?'D-'+n:(n===0?'D-day':'마감 지남')));if(n>14)d.classList.add('calm')}
    var t=c.deadlineNote||c.deadlineLabel||'';if(t)d.appendChild(h('span',null,t));
    b.appendChild(d);
  }
  if(c.purpose){var p=h('div','purpose');p.appendChild(h('em',null,c.purposeInferred?'저장 목적 · 추정':'저장 목적'));p.appendChild(h('span',null,c.purpose));b.appendChild(p)}
  var core=c.core||[];
  if(core.length){
    var ul=h('ul','core');var LIM=7;
    core.forEach(function(line,i){
      var sub=line.indexOf('› ')===0;var txt=sub?line.slice(2):line;
      var li=h('li',sub?'sub':(CIRC.test(txt)?'mk':''));inline(li,txt);
      if(i>=LIM)li.hidden=true;ul.appendChild(li);
    });
    b.appendChild(ul);
    if(core.length>LIM+1){
      var mb=h('button','more','나머지 '+(core.length-LIM)+'줄 보기');mb.type='button';
      mb.addEventListener('click',function(){var hid=ul.querySelectorAll('li[hidden]');if(hid.length){hid.forEach(function(x){x.hidden=false});mb.textContent='접기'}else{ul.querySelectorAll('li').forEach(function(x,i){if(i>=LIM)x.hidden=true});mb.textContent='나머지 '+(core.length-LIM)+'줄 보기'}});
      b.appendChild(mb);
    }else if(core.length===LIM+1){ul.lastChild.hidden=false}
  }
  var F={needsOriginal:['원본 확인 필요',0],thin:['노트에 요약 없음 · 원본 확인',0],lowinfo:['정보성 낮음',1],ad:['광고',1]};
  var fw=h('div','flags');(c.flags||[]).forEach(function(k){if(F[k])fw.appendChild(h('span','flag'+(F[k][1]?' soft':''),F[k][0]))});
  if(fw.childNodes.length)b.appendChild(fw);
  var acts=h('div','acts');var ph=safeHref(c.post);
  if(ph){var a=h('a','btn main','원본 열기 ↗');a.href=ph;a.target='_blank';a.rel='noopener noreferrer';acts.appendChild(a)}
  (c.links||[]).forEach(function(l){var hr=safeHref(l.u);if(!hr)return;var a=h('a','btn',(l.l||'링크')+' ↗');a.href=hr;a.target='_blank';a.rel='noopener noreferrer';acts.appendChild(a)});
  if(acts.childNodes.length)b.appendChild(acts);
  el.appendChild(b);paint(el,c);return el;
}
function paint(el,c){
  var d=isDone(c),u=effU(c);
  el.classList.toggle('done',d);el.dataset.u=String(u);
  el.querySelector('.chk').setAttribute('aria-checked',d?'true':'false');
  var ub=el.querySelector('.urg');ub.dataset.u=String(u);ub.textContent='긴급도 '+URG_LABEL[u];
  el.hidden=!!(S.hide&&d&&S.tab!=='done');
}

/* ---------- list ---------- */
function visible(){
  var q=S.q.trim().toLowerCase(),tab=S.tab;
  return S.cards.filter(function(c){
    if(q){var hay=(c.title+' '+(c.acct||'')+' '+c.cat+' '+(c.purpose||'')+' '+(c.core||[]).join(' ')).toLowerCase();return hay.indexOf(q)>=0}
    if(tab==='now')return effU(c)===1&&!isDone(c);
    if(tab==='done')return isDone(c);
    if(tab==='all')return true;
    return c.cat===tab;
  });
}
function cmp(a,b){
  var da=isDone(a)?1:0,db_=isDone(b)?1:0;if(da!==db_)return da-db_;
  var ua=effU(a),ub=effU(b);if(ua!==ub)return ua-ub;
  var xa=a.deadline||'9999',xb=b.deadline||'9999';if(xa!==xb)return xa<xb?-1:1;
  return (b.sort||0)-(a.sort||0)||(a.n||0)-(b.n||0);
}
function render(){
  var list=els.list;list.textContent='';
  renderTabs();renderProgress();
  if(!S.cards.length){
    list.appendChild(h('p','empty',S.loaded?'아직 카드가 없습니다. 아래 "가져오기"에서 cards.json을 올려 주세요.':'불러오는 중…'));
    if(S.loaded)els.foot.open=true;
    return;
  }
  var items=visible().sort(cmp);
  if(!items.length){
    list.appendChild(h('p','empty',S.q?'검색 결과가 없습니다.':(S.tab==='now'?'지금 챙길 항목을 모두 처리했습니다.':(S.tab==='done'?'아직 완료한 항목이 없습니다.':'이 카테고리에 항목이 없습니다.'))));return;
  }
  var showGroups=S.q||S.tab==='all'||S.tab==='done'||S.tab==='now';
  if(!showGroups){var g=h('div','grid');items.forEach(function(c){g.appendChild(cardEl(c))});list.appendChild(g);return}
  var by={};items.forEach(function(c){(by[c.cat]=by[c.cat]||[]).push(c)});
  Object.keys(by).sort(function(a,b){return catRank(a)-catRank(b)||(a<b?-1:1)}).forEach(function(cat){
    var arr=by[cat];var tot=S.cards.filter(function(c){return c.cat===cat}).length;
    var left=S.cards.filter(function(c){return c.cat===cat&&!isDone(c)}).length;
    var sec=h('section','grp');var hh=h('h2',null,cat);hh.appendChild(h('small',null,'남은 '+left+' / 전체 '+tot));sec.appendChild(hh);
    var g=h('div','grid');arr.forEach(function(c){g.appendChild(cardEl(c))});sec.appendChild(g);list.appendChild(sec);
  });
}
function renderTabs(){
  var t=els.tabs;t.textContent='';
  var left=S.cards.filter(function(c){return !isDone(c)});
  var now=left.filter(function(c){return effU(c)===1}).length;
  function tab(id,label,n,hot){
    var b=h('button','tab'+(hot?' hot':''));b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',S.tab===id&&!S.q?'true':'false');
    b.appendChild(document.createTextNode(label));b.appendChild(h('b',null,String(n)));
    b.addEventListener('click',function(){S.q='';els.q.value='';S.tab=id;prefSave();render();window.scrollTo(0,0)});
    t.appendChild(b);
  }
  tab('now','지금 챙길 것',now,now>0);tab('all','전체',left.length,false);
  var cats={};S.cards.forEach(function(c){cats[c.cat]=cats[c.cat]||0;if(!isDone(c))cats[c.cat]++});
  Object.keys(cats).sort(function(a,b){return catRank(a)-catRank(b)}).forEach(function(k){tab(k,k,cats[k],false)});
  tab('done','완료',S.cards.length-left.length,false);
}
function renderProgress(){
  var n=S.cards.length,d=S.cards.filter(isDone).length;
  els.progTxt.textContent=n?'소화 '+d+' / '+n:'카드 없음';els.progPct.textContent=n?Math.round(d/n*100)+'%':'';
  els.progBar.style.width=(n?d/n*100:0)+'%';
}
function refreshInPlace(){
  var byId={};S.cards.forEach(function(c){byId[c.id]=c});
  document.querySelectorAll('.card').forEach(function(el){var c=byId[el.dataset.id];if(c)paint(el,c)});
  renderTabs();renderProgress();
}
function pickTab(){
  if(S.tab&&(S.tab==='all'||S.tab==='now'||S.tab==='done'||S.cards.some(function(c){return c.cat===S.tab})))return;
  S.tab=S.cards.some(function(c){return effU(c)===1&&!isDone(c)})?'now':'all';
}

/* ---------- Firestore ---------- */
function cardRef(id){return doc(db,'users',uid,'cards',id)}
function toggleDone(id){
  var on=!S.done[id];
  if(on)S.done[id]=Date.now();else delete S.done[id];
  refreshInPlace();setSync('pending');
  updateDoc(cardRef(id),{done:on,doneAt:on?Date.now():0}).catch(function(){setSync('error');toast('저장하지 못했습니다. 연결을 확인해 주세요.')});
}
function cycleUrg(id){
  var c=S.cards.find(function(x){return x.id===id});if(!c)return;
  var n=effU(c)%3+1;S.urg[id]=n;refreshInPlace();setSync('pending');
  updateDoc(cardRef(id),{urgO:n}).catch(function(){setSync('error')});
}
function sigOf(c){
  var o={};Object.keys(c).sort().forEach(function(k){if(k!=='done'&&k!=='doneAt'&&k!=='urgO')o[k]=c[k]});return JSON.stringify(o);
}
function subscribe(){
  if(unsub)unsub();
  S.loaded=false;setSync('connecting');
  var failT=setTimeout(function(){if(!S.loaded)setSync(navigator.onLine?'error':'offline')},12000);
  unsub=onSnapshot(collection(db,'users',uid,'cards'),{includeMetadataChanges:true},function(snap){
    clearTimeout(failT);
    var cards=[],done={},urg={},sigs={},changed=!S.loaded;
    snap.docs.forEach(function(d){
      var o=d.data();o.id=d.id;cards.push(o);
      if(o.done)done[o.id]=o.doneAt||1;
      if(o.urgO)urg[o.id]=o.urgO;
      var sg=sigOf(o);sigs[o.id]=sg;if(S.sigs[o.id]!==sg)changed=true;
    });
    if(Object.keys(S.sigs).length!==Object.keys(sigs).length)changed=true;
    S.cards=cards;S.done=done;S.urg=urg;S.sigs=sigs;S.loaded=true;
    pickTab();
    if(changed)render();else refreshInPlace();
    var md=snap.metadata;
    setSync(!navigator.onLine?'offline':(md.hasPendingWrites?'pending':(md.fromCache&&cards.length===0?'connecting':'ok')));
  },function(){setSync('error')});
}

/* ---------- import / export ---------- */
function str(v){return typeof v==='string'?v:(v==null?'':String(v))}
function hash(s){var x=5381;for(var i=0;i<s.length;i++)x=((x<<5)+x+s.charCodeAt(i))>>>0;return x.toString(36)}
function norm(x){
  var o={};
  var post=safeHref(x.post);
  var m=post&&post.match(/instagram\.com\/(?:p|reel)\/([A-Za-z0-9_\-]+)/);
  var id=str(x.id).replace(/[^A-Za-z0-9_\-]/g,'');
  if(!id)id=m?'ig_'+m[1]:'n_'+hash(str(x.acct)+'|'+str(x.title));
  o.id=id;
  o.cat=str(x.cat)||'생활·기타';
  o.urg=[1,2,3].indexOf(x.urg)>=0?x.urg:3;
  o.title=str(x.title)||'(제목 없음)';
  o.acct=str(x.acct);o.date=str(x.date);o.purpose=str(x.purpose);o.purposeInferred=x.purposeInferred!==false;
  o.sort=typeof x.sort==='number'?x.sort:0;o.n=typeof x.n==='number'?x.n:Date.now();o.sec=typeof x.sec==='number'?x.sec:0;
  o.core=Array.isArray(x.core)?x.core.map(str).filter(Boolean):[];
  o.post=post||null;
  o.links=Array.isArray(x.links)?x.links.map(function(l){return {l:str(l&&l.l),u:str(l&&l.u)}}).filter(function(l){return safeHref(l.u)}):[];
  o.flags=Array.isArray(x.flags)?x.flags.map(str):[];
  o.src=str(x.src);
  if(x.deadline)o.deadline=str(x.deadline);
  if(x.deadlineNote)o.deadlineNote=str(x.deadlineNote);
  if(x.deadlineLabel)o.deadlineLabel=str(x.deadlineLabel);
  if(x.expired)o.expired=true;
  return o;
}
async function importText(text){
  var data;
  try{data=JSON.parse(text)}catch(e){throw new Error('JSON 형식이 올바르지 않습니다.')}
  if(data&&!Array.isArray(data)&&Array.isArray(data.cards))data=data.cards;
  if(!Array.isArray(data)||!data.length)throw new Error('카드 목록(배열)이 필요합니다.');
  var items=data.map(function(x){return {raw:x,card:norm(x)}});
  var done=0;
  for(var i=0;i<items.length;i+=400){
    var batch=writeBatch(db);
    items.slice(i,i+400).forEach(function(it){
      var ref=cardRef(it.card.id);
      if(it.raw&&it.raw.deleted)batch.delete(ref);else batch.set(ref,it.card,{merge:true});
    });
    await batch.commit();done+=Math.min(400,items.length-i);
  }
  return done;
}

/* ---------- auth + boot ---------- */
function configured(){return firebaseConfig&&firebaseConfig.apiKey&&!/YOUR_|^$/.test(firebaseConfig.apiKey)&&firebaseConfig.projectId&&!/YOUR_/.test(firebaseConfig.projectId)}
function showGate(msg,err){
  $('gate').hidden=false;if(msg)$('gateMsg').textContent=msg;$('gateErr').textContent=err||'';
}
function boot(){
  els={list:$('list'),tabs:$('tabs'),q:$('q'),hide:$('hideDone'),sync:$('sync'),progTxt:$('progTxt'),progPct:$('progPct'),progBar:$('progBar'),toast:$('toast'),foot:$('foot')};
  var p=prefGet();S.hide=!!p.hide;S.tab=p.tab||'';els.hide.checked=S.hide;
  els.q.addEventListener('input',function(){S.q=els.q.value;render()});
  els.hide.addEventListener('change',function(){S.hide=els.hide.checked;prefSave();refreshInPlace()});
  window.addEventListener('online',function(){if(S.loaded)setSync('pending')});
  window.addEventListener('offline',function(){setSync('offline')});
  if('serviceWorker' in navigator){navigator.serviceWorker.register('sw.js').catch(function(){})}
  if(!configured()){
    $('gate').hidden=false;$('loginBtn').hidden=true;
    $('gateMsg').textContent='firebase-config.js에 Firebase 웹 앱 설정값을 붙여넣어야 합니다. 설정 방법은 SETUP.md를 참고하세요.';
    return;
  }
  app=initializeApp(firebaseConfig);
  auth=getAuth(app);
  db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
  $('loginBtn').addEventListener('click',function(){
    $('gateErr').textContent='';
    signInWithPopup(auth,new GoogleAuthProvider()).catch(function(e){
      $('gateErr').textContent='로그인하지 못했습니다.\n'+(e&&e.code?e.code:'')+'\nFirebase 콘솔의 승인된 도메인에 이 사이트 주소가 있는지 확인하세요.';
    });
  });
  $('logoutBtn').addEventListener('click',function(){signOut(auth)});
  $('exportBtn').addEventListener('click',function(){
    var out=JSON.stringify(S.cards.map(function(c){return c}),null,1);
    try{navigator.clipboard.writeText(out).then(function(){toast('JSON을 복사했습니다')},function(){toast('복사하지 못했습니다')})}catch(e){toast('복사하지 못했습니다')}
  });
  $('impFile').addEventListener('change',function(ev){
    var f=ev.target.files&&ev.target.files[0];if(!f)return;
    var r=new FileReader();r.onload=function(){$('impText').value=String(r.result)};r.readAsText(f,'utf-8');
  });
  $('impBtn').addEventListener('click',async function(){
    var msg=$('impMsg'),btn=$('impBtn');msg.textContent='';
    var text=$('impText').value.trim();if(!text){msg.textContent='JSON을 붙여넣거나 파일을 선택해 주세요.';return}
    btn.disabled=true;msg.textContent='가져오는 중…';
    try{var n=await importText(text);msg.textContent=n+'개 카드를 반영했습니다.';$('impText').value='';$('impFile').value='';toast(n+'개 반영');if(S.loaded&&!S.tab)pickTab()}
    catch(e){msg.textContent=e&&e.message?e.message:'가져오지 못했습니다.'}
    btn.disabled=false;
  });
  onAuthStateChanged(auth,function(user){
    if(user){
      uid=user.uid;$('gate').hidden=true;$('whoTxt').textContent=user.email||'';
      subscribe();
    }else{
      uid=null;if(unsub){unsub();unsub=null}
      S.cards=[];S.sigs={};S.done={};S.urg={};S.loaded=false;els.list.textContent='';renderTabs();renderProgress();
      showGate('Google 계정으로 로그인하면 폰과 PC에서 같은 목록과 체크 상태를 볼 수 있습니다.');
    }
  });
}
boot();
