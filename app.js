import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, updateDoc, writeBatch, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

var LS_KEY = 'jangham-fb-v1';
var CAT_ORDER = ['캐나다 이민·PR·워홀','캐나다 정착·생활','취업 노하우 (캐나다·해외)','한국 청년 지원금·인턴','자격증·강의·취업 준비','AI·Claude 활용','건강·운동','부업·창업·수익화','해외살이·커리어 마인드','책·영어·글귀','여행·전시·명소','맛집·술집·카페','뷰티·약국템','패션·쇼핑','사진·SNS 꾸미기','생활·기타','밈·감성 (참고)','지난 일정 (보관)'];
var URG_LABEL = {1:'상',2:'중',3:'하'};
var S = {cards:[], done:{}, urg:{}, tab:'', q:'', hide:false, sync:'connecting', sigs:{}, badThumb:{}, loaded:false, openId:null, openSig:''};
var els = {};
var app, auth, db, uid = null, unsub = null, locks = 0;

function $(id){return document.getElementById(id)}
function h(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}

/* ---------- view preferences only (data lives in Firestore) ---------- */
function prefGet(){try{return JSON.parse(localStorage.getItem(LS_KEY)||'{}')}catch(e){return {}}}
function prefSave(){try{localStorage.setItem(LS_KEY,JSON.stringify({hide:S.hide,tab:S.tab}))}catch(e){}}

/* ---------- helpers ---------- */
function byId(id){for(var i=0;i<S.cards.length;i++)if(S.cards[i].id===id)return S.cards[i];return null}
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
/* auto-emphasis for lines that carry no explicit **bold**: a short "label:" lead, money, dates, counts (max 3 per line) */
var EM_RE=/("[^"\n]{2,20}"|[“][^”\n]{2,20}[”]|\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:CAD|USD|[kKmM만천억]))?|₩\s?\d[\d,]*|\d[\d,.]*\s?(?:만\s?원|천\s?원|원|달러)|\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}월(?:\s?\d{1,2}일)?|\d{1,2}\/\d{1,2}|\d+(?:\.\d+)?\s?(?:%|개월|주간|주(?!년)|시간|명|곳|편|일))/g;
function emph(line,preview){
  if(line.indexOf('**')>=0)return line;
  var txt=line,out='',n=0;
  var cm=/^([①-⑩➊-➓]\s?)(.{1,18})$/.exec(txt);
  if(cm&&cm[2].indexOf(':')<0&&!preview)return cm[1]+'**'+cm[2]+'**';
  var m=/^([^:：`*]{2,14})([:：])\s/.exec(txt);
  if(m){out='**'+m[1].trim()+'**'+m[2]+' ';txt=txt.slice(m[0].length);n=1}
  txt=txt.split(/(`[^`]*`)/).map(function(seg,i){
    if(i%2||n>=3)return seg;
    return seg.replace(EM_RE,function(x){if(n>=3)return x;n++;return '**'+x+'**'});
  }).join('');
  return out+txt;
}
var TRASH='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
var CHECK='<span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8"/></svg></span>';
var FLAGS={needsOriginal:['원본 확인 필요',0],thin:['노트에 요약 없음 · 원본 확인',0],lowinfo:['정보성 낮음',1],ad:['광고',1]};
var SRC={'릴스확인':'릴스 직접 확인','DM자료':'DM 원본 자료 확인','캡션':'캡션 기준'};
var CIRC=/^[①-⑩➊-➓]/;

/* ---------- light / dark theme ---------- */
var THEME_BG={light:'#f1f2f4',dark:'#111316'};
function curTheme(){return document.documentElement.dataset.theme==='dark'?'dark':'light'}
function applyTheme(t,save){
  document.documentElement.dataset.theme=t;
  var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=THEME_BG[t];
  var b=$('themeBtn');if(b){var to=t==='dark'?'라이트':'다크';b.setAttribute('aria-label',to+' 모드로 전환');b.title=to+' 모드로 전환'}
  if(save){try{localStorage.setItem('archive-theme',t)}catch(e){}}
}
function initTheme(){
  applyTheme(curTheme(),false);
  $('themeBtn').addEventListener('click',function(){applyTheme(curTheme()==='dark'?'light':'dark',true)});
  try{
    var mq=window.matchMedia('(prefers-color-scheme: dark)');
    var on=function(e){var saved=null;try{saved=localStorage.getItem('archive-theme')}catch(x){}if(saved!=='light'&&saved!=='dark')applyTheme(e.matches?'dark':'light',false)};
    if(mq.addEventListener)mq.addEventListener('change',on);
  }catch(e){}
}

/* ---------- scroll lock for dialogs ---------- */
function lock(){locks++;document.body.classList.add('lock')}
function unlock(){locks=Math.max(0,locks-1);if(!locks)document.body.classList.remove('lock')}

/* ---------- shared pieces ---------- */
function metaEl(c){
  var m=h('div','meta');
  if(c.acct)m.appendChild(h('span',null,'@'+c.acct));
  if(c.date)m.appendChild(h('span',null,c.date));
  else if(c.sec===13)m.appendChild(h('span',null,'DM 자료'));
  m.appendChild(h('span','cat',c.cat));
  if(SRC[c.src])m.appendChild(h('span',null,SRC[c.src]));
  return m;
}
function deadlineEl(c){
  if(!(c.deadline||c.deadlineNote))return null;
  var d=h('div','dl');
  if(c.deadline){var n=daysTo(c.deadline);d.appendChild(h('b',null,n>0?'D-'+n:(n===0?'D-day':'마감 지남')));if(n>14)d.classList.add('calm')}
  var t=c.deadlineNote||c.deadlineLabel||'';if(t)d.appendChild(h('span',null,t));
  return d;
}
function purposeEl(c){
  if(!c.purpose)return null;
  var p=h('div','purpose');p.appendChild(h('em',null,c.purposeInferred?'저장 목적 · 추정':'저장 목적'));p.appendChild(h('span',null,c.purpose));return p;
}
function urgBtn(id){
  var u=h('button','urg');u.type='button';u.title='눌러서 긴급도 변경';u.addEventListener('click',function(){cycleUrg(id)});return u;
}
function delBtn(id){
  var d=h('button','del');d.type='button';d.setAttribute('aria-label','카드 삭제');d.title='삭제';d.innerHTML=TRASH;
  d.addEventListener('click',function(){askDelete(id)});return d;
}
function linkBtn(label,href,main){
  var hr=safeHref(href);if(!hr)return null;
  var a=h('a','btn'+(main?' main':''),label+' ↗');a.href=hr;a.target='_blank';a.rel='noopener noreferrer';return a;
}

/* ---------- thumbnails (optional field `thumbnailUrl`: https URL or small data:image URL) ---------- */
var PH_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l4.5-4.5 3.5 3.5 2.5-2.5L20 17"/></svg>';
function safeThumb(u){
  if(typeof u!=='string')return '';
  if(/^https:\/\//.test(u)&&u.length<2000)return u;
  if(/^data:image\/(jpeg|png|webp|gif);base64,/.test(u)&&u.length<420000)return u;
  return '';
}
function thumbEl(c){
  var w=h('div','thumb'),u=safeThumb(c.thumbnailUrl);
  function ph(){w.classList.add('ph');w.textContent='';w.innerHTML=PH_ICON}
  if(u&&!S.badThumb[c.id+'|'+u]){
    var im=document.createElement('img');im.alt='';im.decoding='async';im.loading='lazy';im.referrerPolicy='no-referrer';
    im.addEventListener('error',function(){S.badThumb[c.id+'|'+u]=1;ph()});  /* expired / blocked image -> neutral placeholder */
    im.src=u;w.appendChild(im);
  }else ph();
  return w;
}
function fileToThumb(file){
  return new Promise(function(res,rej){
    var url=URL.createObjectURL(file),im=new Image();
    im.onload=function(){
      var max=640,r=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight));
      var cw=Math.max(1,Math.round(im.naturalWidth*r)),ch=Math.max(1,Math.round(im.naturalHeight*r));
      var cv=document.createElement('canvas');cv.width=cw;cv.height=ch;
      var cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,cw,ch);cx.drawImage(im,0,0,cw,ch);
      URL.revokeObjectURL(url);
      var d=cv.toDataURL('image/jpeg',.74);if(d.length>300000)d=cv.toDataURL('image/jpeg',.55);
      res(d);
    };
    im.onerror=function(){URL.revokeObjectURL(url);rej(new Error('bad image'))};
    im.src=url;
  });
}
function setThumb(id,url){
  setSync('pending');
  updateDoc(cardRef(id),{thumbnailUrl:url}).catch(function(){setSync('error');toast('썸네일을 저장하지 못했습니다.')});
}
function handleImageFile(id,file){
  if(!file||!/^image\//.test(file.type)){toast('이미지 파일을 선택해 주세요');return}
  toast('이미지 처리 중…');
  fileToThumb(file).then(function(d){setThumb(id,d);toast('썸네일을 저장했습니다')},function(){toast('이미지를 읽지 못했습니다')});
}
function openLightbox(src){
  var im=els.lb.querySelector('img');im.src=src;
  if(!els.lb.open){els.lb.showModal();lock()}
}
function missingBox(broken){
  var m=h('div','mph');m.innerHTML=PH_ICON;
  m.appendChild(h('span',null,broken?'이미지를 불러오지 못했습니다 (주소가 만료됐을 수 있어요)':'썸네일이 없습니다'));
  return m;
}
function thumbBlock(c){
  var id=c.id,u=safeThumb(c.thumbnailUrl),wrap=h('div','mthumb'),box;
  if(u&&!S.badThumb[id+'|'+u]){
    box=h('button','mimg');box.type='button';box.setAttribute('aria-label','썸네일 크게 보기');
    var im=document.createElement('img');im.alt='';im.decoding='async';im.referrerPolicy='no-referrer';
    im.addEventListener('error',function(){S.badThumb[id+'|'+u]=1;box.replaceWith(missingBox(true))});
    im.src=u;box.appendChild(im);box.addEventListener('click',function(){openLightbox(u)});
  }else box=missingBox(!!u);
  wrap.appendChild(box);
  var row=h('div','mt-acts');
  var fi=document.createElement('input');fi.type='file';fi.accept='image/*';fi.hidden=true;
  fi.addEventListener('change',function(){var f=fi.files&&fi.files[0];fi.value='';if(f)handleImageFile(id,f)});
  var pick=h('button','btn',u?'이미지 변경':'이미지 추가');pick.type='button';pick.addEventListener('click',function(){fi.click()});
  row.appendChild(pick);row.appendChild(fi);
  if(c.thumbnailUrl){var rm=h('button','btn','제거');rm.type='button';rm.addEventListener('click',function(){setThumb(id,'')});row.appendChild(rm)}
  row.appendChild(h('small',null,'PC에서는 캡처한 이미지를 Ctrl+V로 붙여넣을 수도 있어요'));
  wrap.appendChild(row);
  return wrap;
}

/* ---------- card (fixed size; text is clamped, full text lives in the dialog) ---------- */
function cardEl(c){
  var id=c.id;
  var el=h('article','card');el.dataset.id=id;el.tabIndex=0;
  var chk=h('button','chk');chk.type='button';chk.setAttribute('role','checkbox');chk.innerHTML=CHECK;
  chk.setAttribute('aria-label','소화 완료로 표시: '+c.title);
  chk.addEventListener('click',function(){toggleDone(id)});
  el.appendChild(chk);
  var b=h('div','body');
  var hd=h('div','head');hd.appendChild(thumbEl(c));
  var hc=h('div','hc');hc.appendChild(h('h3','t',c.title));hc.appendChild(urgBtn(id));hd.appendChild(hc);b.appendChild(hd);
  b.appendChild(metaEl(c));
  var dl=deadlineEl(c);if(dl){b.appendChild(dl);el.classList.add('hasdl')}
  var pu=purposeEl(c);if(pu)b.appendChild(pu);
  var lines=(c.core||[]).map(function(l){return l.indexOf('› ')===0?l.slice(2):l}).filter(Boolean);
  var pv=h('p','prev'+(lines.length?'':' none'));
  if(lines.length)lines.forEach(function(l,i){if(i)pv.appendChild(document.createTextNode('  ·  '));inline(pv,emph(l,true))});
  else pv.textContent='요약이 없습니다. 원본에서 확인하세요.';
  b.appendChild(pv);
  var acts=h('div','acts');
  var o=linkBtn('원본 열기',c.post,true);if(o)acts.appendChild(o);
  var more=h('button','btn','자세히');more.type='button';more.addEventListener('click',function(){openDetail(id)});acts.appendChild(more);
  (c.flags||[]).some(function(k){if(k==='needsOriginal'||k==='thin'){acts.appendChild(h('span','flag','원본 확인'));return true}return false});
  acts.appendChild(h('span','sp'));
  acts.appendChild(delBtn(id));
  b.appendChild(acts);
  el.appendChild(b);
  el.addEventListener('click',function(e){if(e.target.closest('button,a'))return;openDetail(id)});
  el.addEventListener('keydown',function(e){if(e.target===el&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openDetail(id)}});
  paint(el,c);return el;
}
function paint(el,c){
  var d=isDone(c),u=effU(c);
  el.classList.toggle('done',d);el.dataset.u=String(u);
  el.querySelector('.chk').setAttribute('aria-checked',d?'true':'false');
  var ub=el.querySelector('.urg');ub.dataset.u=String(u);ub.textContent='긴급도 '+URG_LABEL[u];
  el.hidden=!!(S.hide&&d&&S.tab!=='done');
}

/* ---------- detail dialog ---------- */
function openDetail(id){
  var c=byId(id);if(!c)return;
  S.openId=id;S.openSig=S.sigs[id]||'';
  buildDetail(c);
  if(!els.dlg.open){els.dlg.showModal();lock()}
  var sb=els.dlg.querySelector('.sh-b');if(sb)sb.scrollTop=0;
}
function closeDetail(){if(els.dlg.open)els.dlg.close()}
function buildDetail(c){
  var id=c.id,d=els.dlg;
  var old=d.querySelector('.sh-b'),top=old?old.scrollTop:0;
  d.textContent='';
  var inn=h('div','sh-in');
  var hd=h('div','sh-h');var t=h('h2','sh-t',c.title);t.id='dlgT';hd.appendChild(t);
  var x=h('button','sh-x','×');x.type='button';x.setAttribute('aria-label','닫기');x.addEventListener('click',closeDetail);hd.appendChild(x);
  inn.appendChild(hd);
  var b=h('div','sh-b');
  b.appendChild(thumbBlock(c));
  b.appendChild(metaEl(c));
  var dl=deadlineEl(c);if(dl)b.appendChild(dl);
  var pu=purposeEl(c);if(pu)b.appendChild(pu);
  var core=c.core||[];
  if(core.length){
    var ul=h('ul','core');
    core.forEach(function(line){
      var sub=line.indexOf('› ')===0;var txt=sub?line.slice(2):line;
      var li=h('li',sub?'sub':(CIRC.test(txt)?'mk':''));inline(li,emph(txt));ul.appendChild(li);
    });
    b.appendChild(ul);
  }else b.appendChild(h('p','cf-msg','요약이 없습니다. 원본에서 확인하세요.'));
  var fw=h('div','flags');(c.flags||[]).forEach(function(k){if(FLAGS[k])fw.appendChild(h('span','flag'+(FLAGS[k][1]?' soft':''),FLAGS[k][0]))});
  if(fw.childNodes.length)b.appendChild(fw);
  var acts=h('div','acts');
  var o=linkBtn('원본 열기',c.post,true);if(o)acts.appendChild(o);
  (c.links||[]).forEach(function(l){var a=linkBtn(l.l||'링크',l.u,false);if(a)acts.appendChild(a)});
  if(acts.childNodes.length)b.appendChild(acts);
  inn.appendChild(b);
  var ft=h('div','sh-f');
  var dn=h('button','btn sh-done');dn.type='button';dn.addEventListener('click',function(){toggleDone(id)});ft.appendChild(dn);
  ft.appendChild(urgBtn(id));
  ft.appendChild(h('span','sp'));
  var dbtn=h('button','btn danger','삭제');dbtn.type='button';dbtn.addEventListener('click',function(){askDelete(id)});ft.appendChild(dbtn);
  inn.appendChild(ft);
  d.appendChild(inn);
  paintDetail(c);
  b.scrollTop=top;
}
function paintDetail(c){
  var d=els.dlg,dn=isDone(c);
  var t=d.querySelector('.sh-t');if(t)t.classList.toggle('done',dn);
  var bt=d.querySelector('.sh-done');if(bt){bt.textContent=dn?'완료 취소':'✓ 소화 완료';bt.setAttribute('aria-pressed',dn?'true':'false')}
  var u=effU(c),ub=d.querySelector('.sh-f .urg');if(ub){ub.dataset.u=String(u);ub.textContent='긴급도 '+URG_LABEL[u]}
}
function syncDetail(){
  if(!S.openId||!els.dlg.open)return;
  var c=byId(S.openId);
  if(!c){closeDetail();return}
  if((S.sigs[c.id]||'')!==S.openSig){S.openSig=S.sigs[c.id]||'';buildDetail(c)}else paintDetail(c);
}

/* ---------- confirm dialog ---------- */
var cfAction=null;
function askConfirm(o){
  cfAction=o.onYes;
  $('cfH').textContent=o.title;$('cfMsg').textContent=o.msg||'';$('cfYes').textContent=o.yes||'확인';
  els.cf.showModal();lock();$('cfNo').focus();
}
function askDelete(id){
  var c=byId(id);if(!c)return;
  askConfirm({title:'이 카드를 삭제할까요?',msg:'「'+c.title+'」\n삭제하면 복구할 수 없습니다.',yes:'삭제',onYes:function(){doDelete(id)}});
}
function doDelete(id){
  if(S.openId===id)closeDetail();
  setSync('pending');
  var b=writeBatch(db);
  b.delete(cardRef(id));
  b.set(doc(db,'users',uid,'deleted',id),{at:Date.now()});
  b.commit().catch(function(){setSync('error');toast('삭제하지 못했습니다. 연결을 확인해 주세요.')});
  toast('삭제했습니다');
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
function tabSpecs(){
  var left=S.cards.filter(function(c){return !isDone(c)});
  var now=left.filter(function(c){return effU(c)===1}).length;
  var specs=[{id:'now',label:'지금 챙길 것',n:now,hot:now>0},{id:'all',label:'전체',n:left.length,hot:false}];
  var cats={};S.cards.forEach(function(c){cats[c.cat]=cats[c.cat]||0;if(!isDone(c))cats[c.cat]++});
  Object.keys(cats).sort(function(a,b){return catRank(a)-catRank(b)}).forEach(function(k){specs.push({id:k,label:k,n:cats[k],hot:false})});
  specs.push({id:'done',label:'완료',n:S.cards.length-left.length,hot:false});
  return specs;
}
function renderTabs(){
  var t=els.tabs,specs=tabSpecs();
  var sig=specs.map(function(x){return x.id}).join('|');
  if(t.dataset.sig===sig&&t.children.length===specs.length){
    /* same tabs: only update state in place, so scroll position is kept and CSS transitions can play */
    specs.forEach(function(sp,i){
      var b=t.children[i];
      b.setAttribute('aria-selected',S.tab===sp.id&&!S.q?'true':'false');
      b.classList.toggle('hot',!!sp.hot);b.lastChild.textContent=String(sp.n);
    });
    return;
  }
  var sl=t.scrollLeft;t.textContent='';t.dataset.sig=sig;
  specs.forEach(function(sp){
    var b=h('button','tab'+(sp.hot?' hot':''));b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',S.tab===sp.id&&!S.q?'true':'false');
    b.appendChild(document.createTextNode(sp.label));b.appendChild(h('b',null,String(sp.n)));
    b.addEventListener('click',function(){tabClick(sp.id)});
    t.appendChild(b);
  });
  t.scrollLeft=sl;
}
/* ---------- tab navigation: click / swipe (finger-following, animated) ---------- */
function tabIds(){return tabSpecs().map(function(x){return x.id})}
function revealTab(smooth){
  var sel=els.tabs.querySelector('[aria-selected="true"]');if(!sel)return;
  try{sel.scrollIntoView({inline:'center',block:'nearest',behavior:smooth?'smooth':'auto'})}catch(e){sel.scrollIntoView()}
}
function goTab(id){
  S.q='';els.q.value='';S.tab=id;prefSave();render();window.scrollTo(0,0);revealTab(true);
}
function reducedMotion(){return !!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)}
function fadeAt(x){return 1-Math.min(.6,Math.abs(x)/Math.max(1,window.innerWidth)*1.1)}
/* slide the current list out, swap the category while it is invisible, slide the new one in */
function transitionTo(id,dir,fromX){
  var m=els.list;
  if(S.busy)return;
  if(reducedMotion()||!m.animate){goTab(id);return}
  S.busy=true;
  var W=window.innerWidth,x0=fromX||0;
  m.style.transform='';m.style.opacity='';m.style.willChange='transform,opacity';
  var out=m.animate([{transform:'translateX('+x0+'px)',opacity:fadeAt(x0)},{transform:'translateX('+(-dir*W*.45)+'px)',opacity:0}],{duration:150,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'});
  var done=function(){S.busy=false;m.style.willChange=''};
  out.finished.then(function(){
    goTab(id);out.cancel();
    var inn=m.animate([{transform:'translateX('+(dir*W*.3)+'px)',opacity:0},{transform:'translateX(0)',opacity:1}],{duration:260,easing:'cubic-bezier(.22,.9,.3,1)'});
    inn.finished.then(done,done);
  },done);
}
function springBack(x){
  var m=els.list;m.style.transform='';m.style.opacity='';
  if(!reducedMotion()&&m.animate&&x)m.animate([{transform:'translateX('+x+'px)',opacity:fadeAt(x)},{transform:'translateX(0)',opacity:1}],{duration:260,easing:'cubic-bezier(.22,.9,.3,1)'});
}
function tabClick(id){
  var ids=tabIds(),i=ids.indexOf(S.tab),j=ids.indexOf(id);
  if(id===S.tab&&!S.q.trim())return;
  transitionTo(id,j>=i?1:-1,0);
}
function initSwipe(){
  var st=null,m=els.list;
  function end(cancelled,e){
    if(!st)return;var s0=st;st=null;
    if(s0.axis!=='x'){return}
    var x=s0.x;
    if(cancelled||S.busy){springBack(x);return}
    var dx=x/s0.k,dt=Math.max(1,Date.now()-s0.t),v=dx/dt,W=window.innerWidth;
    var go=!s0.edge&&(Math.abs(dx)>Math.max(70,W*.22)||(Math.abs(dx)>40&&Math.abs(v)>.45));
    try{if(String(window.getSelection()).length)go=false}catch(err){}
    if(!go){springBack(x);return}
    transitionTo(s0.ids[s0.i+(dx<0?1:-1)],dx<0?1:-1,x);
  }
  m.addEventListener('touchstart',function(e){
    if(e.touches.length!==1||S.busy||els.dlg.open||els.cf.open||S.q.trim()){st=null;return}
    var t=e.touches[0];
    if(t.clientX<24||t.clientX>window.innerWidth-24){st=null;return} /* screen edges belong to the system back gesture */
    var ids=tabIds(),i=ids.indexOf(S.tab);if(i<0){st=null;return}
    st={x0:t.clientX,y0:t.clientY,t:Date.now(),axis:null,x:0,ids:ids,i:i,k:1,edge:false};
  },{passive:true});
  m.addEventListener('touchmove',function(e){
    if(!st)return;
    var t=e.touches[0],dx=t.clientX-st.x0,dy=t.clientY-st.y0;
    if(!st.axis){
      if(Math.abs(dx)<8&&Math.abs(dy)<8)return;
      st.axis=Math.abs(dx)>Math.abs(dy)*1.25?'x':'y';  /* lock the direction once: vertical scroll is never hijacked */
      if(st.axis==='y'){st=null;return}
      m.style.willChange='transform,opacity';
    }
    st.edge=(dx<0&&st.i>=st.ids.length-1)||(dx>0&&st.i<=0);
    st.k=st.edge?.25:1;                                /* rubber-band resistance at the first/last category */
    st.x=dx*st.k;
    m.style.transform='translateX('+st.x+'px)';m.style.opacity=String(fadeAt(st.x));
  },{passive:true});
  m.addEventListener('touchend',function(e){end(false,e)},{passive:true});
  m.addEventListener('touchcancel',function(e){end(true,e)},{passive:true});
}
function renderProgress(){
  var n=S.cards.length,d=S.cards.filter(isDone).length;
  els.progTxt.textContent=n?'소화 '+d+' / '+n:'카드 없음';els.progPct.textContent=n?Math.round(d/n*100)+'%':'';
  els.progBar.style.width=(n?d/n*100:0)+'%';
}
function refreshInPlace(){
  document.querySelectorAll('.card').forEach(function(el){var c=byId(el.dataset.id);if(c)paint(el,c)});
  renderTabs();renderProgress();syncDetail();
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
  var c=byId(id);if(!c)return;
  var n=effU(c)%3+1;S.urg[id]=n;refreshInPlace();setSync('pending');
  updateDoc(cardRef(id),{urgO:n}).catch(function(){setSync('error')});
}
function fp(v){var n=v.length;return n+':'+v.slice(Math.floor(n/3),Math.floor(n/3)+24)+v.slice(Math.floor(n*2/3),Math.floor(n*2/3)+24)+v.slice(-24)}
function sigOf(c){
  var o={};Object.keys(c).sort().forEach(function(k){if(k==='done'||k==='doneAt'||k==='urgO')return;var v=c[k];o[k]=(k==='thumbnailUrl'&&typeof v==='string')?fp(v):v});return JSON.stringify(o);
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
    var first=!S.loadedOnce;S.loadedOnce=true;
    if(changed)render();else refreshInPlace();
    if(first)revealTab(false);
    syncDetail();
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
  var th=safeThumb(x.thumbnailUrl);if(th)o.thumbnailUrl=th;   /* optional; absent = keep whatever is stored */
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
  var dead={};
  (await getDocs(collection(db,'users',uid,'deleted'))).docs.forEach(function(d){dead[d.id]=1});
  var skipped=0,items=[];
  data.forEach(function(x){
    var c=norm(x),del=!!(x&&x.deleted);
    if(!del&&dead[c.id]){skipped++;return}
    items.push({card:c,del:del});
  });
  for(var i=0;i<items.length;i+=200){
    var batch=writeBatch(db);
    items.slice(i,i+200).forEach(function(it){
      var ref=cardRef(it.card.id);
      if(it.del){batch.delete(ref);batch.set(doc(db,'users',uid,'deleted',it.card.id),{at:Date.now()})}
      else batch.set(ref,it.card,{merge:true});
    });
    await batch.commit();
  }
  return {n:items.length,skipped:skipped};
}
async function clearDeleted(){
  var snap=await getDocs(collection(db,'users',uid,'deleted')),ds=snap.docs;
  for(var i=0;i<ds.length;i+=400){
    var b=writeBatch(db);ds.slice(i,i+400).forEach(function(d){b.delete(doc(db,'users',uid,'deleted',d.id))});await b.commit();
  }
  return ds.length;
}

/* ---------- auth + boot ---------- */
function configured(){return firebaseConfig&&firebaseConfig.apiKey&&!/YOUR_|^$/.test(firebaseConfig.apiKey)&&firebaseConfig.projectId&&!/YOUR_/.test(firebaseConfig.projectId)}
function showGate(msg,err){
  $('gate').hidden=false;if(msg)$('gateMsg').textContent=msg;$('gateErr').textContent=err||'';
}
function boot(){
  els={list:$('list'),tabs:$('tabs'),q:$('q'),hide:$('hideDone'),sync:$('sync'),progTxt:$('progTxt'),progPct:$('progPct'),progBar:$('progBar'),toast:$('toast'),foot:$('foot'),dlg:$('dlg'),cf:$('cf'),lb:$('lb')};
  initTheme();
  initSwipe();
  var p=prefGet();S.hide=!!p.hide;S.tab=p.tab||'';els.hide.checked=S.hide;
  els.q.addEventListener('input',function(){S.q=els.q.value;render()});
  els.hide.addEventListener('change',function(){S.hide=els.hide.checked;prefSave();refreshInPlace()});
  window.addEventListener('online',function(){if(S.loaded)setSync('pending')});
  window.addEventListener('offline',function(){setSync('offline')});
  // dialogs: click on the dimmed backdrop closes; scroll lock is released on close
  els.dlg.addEventListener('click',function(e){if(e.target===els.dlg)closeDetail()});
  els.dlg.addEventListener('close',function(){S.openId=null;unlock()});
  els.cf.addEventListener('click',function(e){if(e.target===els.cf)els.cf.close()});
  els.lb.addEventListener('click',function(){els.lb.close()});
  els.lb.addEventListener('close',function(){unlock()});
  document.addEventListener('paste',function(e){
    if(!els.dlg.open||!S.openId||els.cf.open)return;
    var its=(e.clipboardData&&e.clipboardData.items)||[];
    for(var i=0;i<its.length;i++){if(its[i].kind==='file'&&/^image\//.test(its[i].type)){e.preventDefault();handleImageFile(S.openId,its[i].getAsFile());return}}
  });
  els.cf.addEventListener('close',function(){cfAction=null;unlock()});
  $('cfNo').addEventListener('click',function(){els.cf.close()});
  $('cfYes').addEventListener('click',function(){var f=cfAction;els.cf.close();if(f)f()});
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
    var out=JSON.stringify(S.cards.map(function(c){if(typeof c.thumbnailUrl==='string'&&c.thumbnailUrl.indexOf('data:')===0){var o=Object.assign({},c);delete o.thumbnailUrl;return o}return c}),null,1);
    try{navigator.clipboard.writeText(out).then(function(){toast('JSON을 복사했습니다')},function(){toast('복사하지 못했습니다')})}catch(e){toast('복사하지 못했습니다')}
  });
  $('clrBtn').addEventListener('click',function(){
    askConfirm({title:'삭제 기록을 비울까요?',msg:'지금까지 삭제한 카드가 다음 가져오기 때 다시 들어올 수 있게 됩니다. 현재 카드에는 영향이 없습니다.',yes:'비우기',onYes:function(){
      clearDeleted().then(function(n){toast('삭제 기록 '+n+'개를 비웠습니다')},function(){toast('비우지 못했습니다')});
    }});
  });
  $('impFile').addEventListener('change',function(ev){
    var f=ev.target.files&&ev.target.files[0];if(!f)return;
    var r=new FileReader();r.onload=function(){$('impText').value=String(r.result)};r.readAsText(f,'utf-8');
  });
  $('impBtn').addEventListener('click',async function(){
    var msg=$('impMsg'),btn=$('impBtn');msg.textContent='';
    var text=$('impText').value.trim();if(!text){msg.textContent='JSON을 붙여넣거나 파일을 선택해 주세요.';return}
    btn.disabled=true;msg.textContent='가져오는 중…';
    try{
      var r=await importText(text);
      msg.textContent=r.n+'개 카드를 반영했습니다.'+(r.skipped?' (삭제한 카드 '+r.skipped+'개는 건너뜀)':'');
      $('impText').value='';$('impFile').value='';toast(r.n+'개 반영');if(S.loaded&&!S.tab)pickTab();
    }catch(e){msg.textContent=e&&e.message?e.message:'가져오지 못했습니다.'}
    btn.disabled=false;
  });
  onAuthStateChanged(auth,function(user){
    if(user){
      uid=user.uid;$('gate').hidden=true;$('whoTxt').textContent=user.email||'';
      subscribe();
    }else{
      uid=null;if(unsub){unsub();unsub=null}
      closeDetail();if(els.cf.open)els.cf.close();
      S.cards=[];S.sigs={};S.done={};S.urg={};S.loaded=false;S.loadedOnce=false;els.list.textContent='';renderTabs();renderProgress();
      showGate('Google 계정으로 로그인하면 폰과 PC에서 같은 목록과 체크 상태를 볼 수 있습니다.');
    }
  });
}
boot();
