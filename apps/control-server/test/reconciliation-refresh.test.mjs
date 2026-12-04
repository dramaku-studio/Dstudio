import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// Tugas 3 (spec 3 Des 2026) — bug rekonsiliasi: #route-recovery dirender
// dari snapshot saat login; semua tombol "Buka rekonsiliasi" hanya pindah
// hash + scroll tanpa memuat ulang, sehingga job submission_unknown yang
// dibuat sesudah halaman dimuat tidak muncul sampai hard refresh.
// Perbaikan: keempat pintu refresh dulu (loadVideoControl + kartu
// provider), pindah ke #provider-credit refresh, interval 30 dtk, dan
// stempel "Data per HH:MM:SS" supaya "tidak ada job" bisa dibedakan dari
// data basi. Server TIDAK diubah (sudah benar) — perilaku server dikunci
// tes baru di video-control.test.mjs.
const keysSrc=await readFile(new URL('../admin-keys.js',import.meta.url),'utf8');
const creditsSrc=await readFile(new URL('../credits.js',import.meta.url),'utf8');
const uiSrc=await readFile(new URL('../ui.html',import.meta.url),'utf8');

function makeClassList(){
 const set=new Set();
 return {
  toggle(name,force){ if(force===undefined){ if(set.has(name))set.delete(name);else set.add(name); } else if(force)set.add(name);else set.delete(name); },
  add(name){ set.add(name); },
  remove(name){ set.delete(name); },
  contains(name){ return set.has(name); },
 };
}
function rowStub(events){ return {append(){},insertCell(){ return makeEl('cell',events); }}; }
function makeEl(id,events){
 const listeners=new Map();
 const children=[];
 const el={
  id,value:'',textContent:'',disabled:false,hidden:false,checked:false,open:false,className:'',
  classList:makeClassList(),dataset:{},style:{},options:[],selectedOptions:[{textContent:'Video',disabled:false}],
  children,
  addEventListener(type,fn){ if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn); },
  listeners(type){ return listeners.get(type)??[]; },
  removeEventListener(){},querySelector:()=>makeEl('queried',events),querySelectorAll:()=>[],
  replaceChildren(...c){ children.length=0;children.push(...c); },
  append(...c){ children.push(...c); },appendChild(c){ children.push(c);return c; },
  focus(){},click(){},blur(){},scrollIntoView(){ events.push('scroll:'+id); },reset(){},submit(){},pause(){},load(){},
  setAttribute(){},getAttribute:()=>null,removeAttribute(){},
  createTHead(){ const r={insertRow:()=>rowStub(events)};return r; },
  createTBody(){ return {insertRow:()=>rowStub(events)}; },
  insertRow(){ return rowStub(events); },insertCell(){ return makeEl('cell',events); },
  elements:new Proxy({},{get(t,p){
   if(p==='namedItem')return (name)=>selectFor(String(name));
   if(typeof p==='string')return selectFor(p);
   return t[p];
  }}),
  files:[],
 };
 return el;
}
const __selectCache=new Map();
function selectFor(name){
 if(!__selectCache.has(name)){ const s=makeEl('select',[]);s.name=name;s.options=[];s.add=function(o){ s.options.push(o); };__selectCache.set(name,s); }
 return __selectCache.get(name);
}

// --- Sandbox admin-keys.js -------------------------------------------------
const routeHub={id:'hubmodel',label:'Hubmodel',enabled:true,contractReady:true,catalogModel:'seedance2.5-S',limit:1,priority:1,quote:50000,credit:18262,autoApprove:false,modelList:[]};
const stuckJob={id:'aabbccddeeff001122334455',provider:'hubmodel',model:'seedance2.5-S',status:'submission_unknown',providerTaskId:null};
const baseSnapshot={managed:true,mode:'manual',manual:'hubmodel',revision:1,routes:[routeHub],jobs:[],unknown:[],accounts:[]};

function buildKeysSandbox(snapshot){
 const events=[];
 const els=new Map();
 const winListeners={};
 const windowStub={
  addEventListener(type,fn){ if(!winListeners[type])winListeners[type]=[];winListeners[type].push(fn); },
  location:{hash:'#provider-credit'},
  scrollTo(){},
  DramasakuLang:undefined,
 };
 const documentStub={
  title:'',hidden:false,
  getElementById(id){ if(!els.has(id))els.set(id,makeEl(id,events));return els.get(id); },
  querySelectorAll:()=>[],
  querySelector:()=>null,
  createElement:(tag)=>makeEl(tag,events),
  body:{append(){},classList:makeClassList()},
  documentElement:{lang:'id'},
  addEventListener(){},
 };
 let snapshotState=snapshot;
 const apiCalls=[];
 const sandbox={
  window:windowStub,document:documentStub,location:windowStub.location,
  console,setTimeout,clearTimeout,URL,confirm:()=>true,
  $:id=>documentStub.getElementById(id),
  api:async(path)=>{
   apiCalls.push(path);
   if(path==='/api/credits/sync-route-credit')return {};
   if(path==='/api/video-control')return snapshotState;
   if(path==='/api/key-pools')return {pools:[{id:'video',keys:[]},{id:'creative',keys:[]}]};
   return {};
  },
  videoText:(id)=>id,
  videoMessage:(code)=>code,
  sdText:()=>{},
  sdOptions:()=>{},
  sdRenderLiveJobs:async()=>{},
  internalNode:(tag,text,className)=>{const el=documentStub.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;},
  internalButton:(label,action)=>{const b=documentStub.createElement('button');b.type='button';b.className='ghost';b.textContent=label;b.onclick=action;return b;},
  videoProgress:()=>documentStub.createElement('div'),
  accounts:[],
 };
 sandbox.globalThis=sandbox;
 assert.doesNotThrow(()=>vm.runInNewContext(keysSrc,sandbox));
 // Bungkus loadVideoControl (hitung + urutan) dan stub kartu provider
 // (render aslinya butuh dynamic import — tidak ada di vm).
 const realLoad=sandbox.loadVideoControl;
 sandbox.loadVideoControl=async(...a)=>{events.push('loadVideoControl');return realLoad(...a);};
 sandbox.refreshProviderCards=async()=>{events.push('refreshProviderCards');};
 return {sandbox,els,events,winListeners,windowStub,documentStub,apiCalls,
  setSnapshot:(s)=>{snapshotState=s;},
  recoveryTexts:()=>els.get('route-recovery').children.map(c=>c.textContent)};
}

test('Tugas 3: muat awal tanpa job nyangkut — stempel jam + teks kosong, bukan seksi kosong',async()=>{
 const t=buildKeysSandbox({...baseSnapshot});
 t.sandbox.document.getElementById('route-id').value='hubmodel';
 await t.sandbox.loadVideoControl();
 const texts=t.recoveryTexts();
 assert.equal(texts.length,2,'recovery harus berisi stempel + teks kosong');
 assert.match(texts[0],/^Data per \d\d:\d\d:\d\d — klik Muat ulang untuk memperbarui$/);
 assert.match(texts[1],/^Tidak ada job yang pengirimannya belum jelas \(data per \d\d:\d\d:\d\d\)\.$/);
 assert.equal(t.events.filter(e=>e==='loadVideoControl').length,1);
});

test('Tugas 3: tombol "Buka rekonsiliasi" di banner form route — refresh dulu, baru scroll; job baru muncul',async()=>{
 // Skenario: banner sudah tampil karena snapshot saat load berisi 1 job
 // nyangkut; lalu job ke-2 muncul di server. Klik banner harus memuat
 // ulang dulu (job ke-2 ikut tampil), baru scroll — tanpa hard refresh.
 const stuckJob2={...stuckJob,id:'00112233445566778899aabb'};
 const t=buildKeysSandbox({...baseSnapshot,unknown:[stuckJob]});
 t.sandbox.document.getElementById('route-id').value='hubmodel';
 await t.sandbox.loadVideoControl();
 const banner=t.els.get('route-reconcile-banner');
 assert.equal(banner.hidden,false,'banner harus tampil saat ada job nyangkut');
 assert.ok(t.recoveryTexts().some(x=>x.includes(stuckJob.id)),'job pertama harus tampil setelah load');
 assert.ok(!t.recoveryTexts().some(x=>x.includes(stuckJob2.id)),'job kedua belum ada sebelum dibuat');
 const open=banner.children.find(c=>c.textContent==='Buka rekonsiliasi');
 assert.ok(open,'tombol Buka rekonsiliasi tidak ada di banner');
 t.setSnapshot({...baseSnapshot,unknown:[stuckJob,stuckJob2]});
 t.events.length=0;
 await open.onclick();
 const loadIdx=t.events.indexOf('loadVideoControl');
 const scrollIdx=t.events.indexOf('scroll:route-recovery');
 assert.ok(loadIdx>-1&&scrollIdx>-1&&loadIdx<scrollIdx,'loadVideoControl harus terpanggil SEBELUM scrollIntoView');
 assert.ok(t.recoveryTexts().some(x=>x.includes(stuckJob2.id)),'job baru harus muncul di #route-recovery tanpa hard refresh');
});

test('Tugas 3: strip "5 · Rekonsiliasi" — refresh dulu, baru scroll',async()=>{
 const t=buildKeysSandbox({...baseSnapshot});
 t.sandbox.document.getElementById('route-id').value='hubmodel';
 await t.sandbox.loadVideoControl();
 t.setSnapshot({...baseSnapshot,unknown:[stuckJob]});
 t.events.length=0;
 const listeners=t.els.get('task-reconcile').listeners('click');
 assert.equal(listeners.length,1);
 await listeners[0]();
 const loadIdx=t.events.indexOf('loadVideoControl');
 const scrollIdx=t.events.indexOf('scroll:route-recovery');
 assert.ok(loadIdx>-1&&scrollIdx>-1&&loadIdx<scrollIdx,'loadVideoControl harus terpanggil SEBELUM scrollIntoView');
 assert.ok(t.recoveryTexts().some(x=>x.includes(stuckJob.id)),'job baru harus muncul di #route-recovery tanpa hard refresh');
});

test('Tugas 3: pindah ke #provider-credit memuat ulang snapshot; halaman lain tidak',async()=>{
 const t=buildKeysSandbox({...baseSnapshot});
 t.sandbox.document.getElementById('route-id').value='hubmodel';
 await t.sandbox.loadVideoControl();
 assert.equal(t.winListeners.hashchange.length,1,'satu listener hashchange dari admin-keys.js');
 const loadsBefore=t.events.filter(e=>e==='loadVideoControl').length;
 t.windowStub.location.hash='#provider-credit';
 for(const fn of t.winListeners.hashchange)fn();
 await new Promise(r=>setTimeout(r,50));
 assert.equal(t.events.filter(e=>e==='loadVideoControl').length,loadsBefore+1,'pindah ke #provider-credit harus refresh');
 t.windowStub.location.hash='#credentials';
 for(const fn of t.winListeners.hashchange)fn();
 await new Promise(r=>setTimeout(r,50));
 assert.equal(t.events.filter(e=>e==='loadVideoControl').length,loadsBefore+1,'pindah ke halaman lain tidak boleh refresh');
});

test('Tugas 3: jembatan window.dramasakuVideoControl.refresh — dua panggilan bersamaan hanya satu refresh',async()=>{
 const t=buildKeysSandbox({...baseSnapshot});
 assert.equal(typeof t.sandbox.window.dramasakuVideoControl.refresh,'function','jembatan untuk credits.js harus ada');
 t.sandbox.document.getElementById('route-id').value='hubmodel';
 await t.sandbox.loadVideoControl();
 t.events.length=0;
 const p1=t.sandbox.window.dramasakuVideoControl.refresh();
 const p2=t.sandbox.window.dramasakuVideoControl.refresh();
 assert.equal(p1,p2,'panggilan bersamaan harus memakai promise yang sama (guard R2)');
 await p1;
 assert.equal(t.events.filter(e=>e==='loadVideoControl').length,1,'hanya satu loadVideoControl');
 assert.equal(t.events.filter(e=>e==='refreshProviderCards').length,1,'hanya satu refreshProviderCards');
});

// Kartu provider (onOpenRecovery) tidak bisa dieksekusi di vm karena
// refreshProviderCards memakai dynamic import — asersi pola sumber.
test('Tugas 3: pola sumber — keempat pintu refresh sebelum scroll; stempel + teks kosong ada',()=>{
 assert.match(keysSrc,/onOpenRecovery:async\(\)=>\{await refreshVideoControl\(\);\$\("route-recovery"\)\.scrollIntoView\(\);?\}/,'kartu provider harus refresh sebelum scroll');
 assert.match(keysSrc,/open\.onclick = async \(\) => \{ await refreshVideoControl\(\); \$\("route-recovery"\)\.scrollIntoView\(\); \};/,'banner form route harus refresh sebelum scroll');
 assert.match(keysSrc,/task==="reconcile"\)\{await refreshVideoControl\(\);\$\("route-recovery"\)\.scrollIntoView\(\);?\}/,'strip harus refresh sebelum scroll');
 assert.match(keysSrc,/window\.dramasakuVideoControl=\{refresh:refreshVideoControl\}/,'jembatan untuk credits.js harus ada');
 assert.match(keysSrc,/controlSnapshotLoadedAt\s*=\s*new Date\(\)/,'stempel waktu harus diisi tiap snapshot dimuat');
 assert.match(keysSrc,/Tidak ada job yang pengirimannya belum jelas \(data per /,'teks kosong harus menyebut jam data');
 assert.match(keysSrc,/Data per \$\{time\} — klik Muat ulang untuk memperbarui/,'stempel harus menyebut tombol Muat ulang');
 assert.match(keysSrc,/window\.addEventListener\("hashchange",\(\)=>\{\s*if\(location\.hash==="#provider-credit"\)refreshVideoControl\(\);/,'hashchange ke #provider-credit harus refresh');
 assert.match(creditsSrc,/await window\.dramasakuVideoControl\?\.refresh\?\.\(\)/,'banner Pengelolaan Kredit harus refresh jembatan dulu');
 assert.match(creditsSrc,/setInterval\(\(\)=>\{if\(!document\.hidden&&active&&location\.hash==='#provider-credit'\)window\.dramasakuVideoControl\?\.refresh\?\.\(\);\},30000\)/,'interval 30 dtk hanya saat #provider-credit terlihat');
});

// --- Sandbox credits.js ----------------------------------------------------
function buildCreditsSandbox({unknown}){
 __selectCache.clear();
 const events=[];
 const intervals=[];
 const timeouts=[];
 const ids=[...uiSrc.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);
 const els=new Map(ids.map(id=>[id,makeEl(id,events)]));
 let bridgeCalls=0;
 const winListeners={};
 const windowStub={
  addEventListener(t,fn){ if(!winListeners[t])winListeners[t]=[];winListeners[t].push(fn); },
  location:{hash:'#credit-admin'},
  scrollTo(){},
  dramasakuVideoControl:{refresh:async()=>{bridgeCalls++;}},
 };
 const documentStub={
  title:'',hidden:false,
  getElementById(id){ return els.get(id)??null; },
  querySelectorAll:()=>[],
  querySelector:()=>null,
  createElement(tag){
   const el=makeEl(tag,events);
   el.createTHead=()=>({insertRow:()=>rowStub(events)});
   el.createTBody=()=>({insertRow:()=>rowStub(events)});
   el.insertRow=()=>rowStub(events);
   el.insertCell=()=>makeEl('cell',events);
   return el;
  },
  body:{append(){},classList:makeClassList()},
  documentElement:{lang:'id'},
  addEventListener(){},
 };
 class NodeStub{}
 function OptionStub(label,value){ this.textContent=label;this.value=value; }
 const sandbox={
  window:windowStub,document:documentStub,location:windowStub.location,
  console,setTimeout:(fn,ms)=>{timeouts.push({fn,ms});return 0;},clearTimeout:()=>{},
  setInterval:(fn,ms)=>{intervals.push({fn,ms});return intervals.length;},clearInterval:()=>{},
  URL,Node:NodeStub,Option:OptionStub,confirm:()=>true,
  videoText:(id)=>id,
  MutationObserver:class{ constructor(){} observe(){} disconnect(){} },
  FormData:class{ constructor(){ this.map=new Map(); } },
  crypto:{randomUUID:()=>'00000000-0000-0000-0000-000000000000'},
  api:async(path)=>{
   if(path==='/api/credits/me')return {available:82260,held:0,spent:0,usage:[],requests:[],funds:[]};
   if(path==='/api/credits/prices')return null;
   if(path==='/api/credits/admin')return {requests:[],usage:[],lots:[{id:'lot1',reference:'TES-1',unit:'CNY',units:30000000,principal:82260,fee:0}],funds:[],rates:[],users:[{id:'local-admin',label:'Admin'}]};
   if(path==='/api/credits/lots')return {lots:[{id:'lot1',reference:'TES-1',unit:'CNY',units:30000000,principal:82260,fee:0,remainingCny:30,remainingRp:82260,rate:2742000}]};
   if(path==='/api/video-control')return {routes:[{id:'hubmodel',label:'Hubmodel',enabled:true,contractReady:true}],mode:'manual',manual:'hubmodel',unknown,jobs:[],accounts:[]};
   throw Error('api tak terduga: '+path);
  },
 };
 sandbox.globalThis=sandbox;
 return {sandbox,els,events,intervals,timeouts,windowStub,documentStub,
  bridgeCalls:()=>bridgeCalls};
}

test('Tugas 3: banner Pengelolaan Kredit — refresh jembatan dulu, baru scroll',async()=>{
 const t=buildCreditsSandbox({unknown:[stuckJob]});
 assert.doesNotThrow(()=>vm.runInNewContext(creditsSrc,t.sandbox));
 await t.sandbox.window.dramasakuCredits.session({authenticated:true,creditEnabled:true,role:'admin',interfaceMode:'admin'});
 const banner=t.els.get('admin-reconcile-banner');
 assert.equal(banner.hidden,false,'banner harus tampil saat ada job nyangkut');
 const button=banner.children.find(c=>c.textContent==='Buka rekonsiliasi');
 assert.ok(button,'tombol Buka rekonsiliasi tidak ada di banner');
 await button.onclick();
 assert.equal(t.windowStub.location.hash,'#provider-credit','harus pindah ke halaman Provider & Kredit');
 assert.equal(t.bridgeCalls(),1,'refresh jembatan harus dipanggil sekali sebelum scroll');
 assert.equal(t.timeouts.length,1,'scroll ditunda 300ms seperti sebelumnya');
 assert.equal(t.timeouts[0].ms,300);
 t.timeouts[0].fn();
 assert.ok(t.events.includes('scroll:route-recovery'),'scroll ke #route-recovery setelah refresh');
});

test('Tugas 3: interval 30 dtk — refresh jembatan hanya saat #provider-credit terlihat',async()=>{
 const t=buildCreditsSandbox({unknown:[]});
 assert.doesNotThrow(()=>vm.runInNewContext(creditsSrc,t.sandbox));
 await t.sandbox.window.dramasakuCredits.session({authenticated:true,creditEnabled:true,role:'admin',interfaceMode:'admin'});
 const thirties=t.intervals.filter(i=>i.ms===30000);
 assert.ok(thirties.length>=1,'harus ada interval 30 dtk');
 let bridgeIntervals=0;
 for(const iv of thirties){
  const before=t.bridgeCalls();
  t.windowStub.location.hash='#provider-credit';
  t.documentStub.hidden=false;
  await iv.fn();
  if(t.bridgeCalls()>before)bridgeIntervals++;
 }
 assert.equal(bridgeIntervals,1,'tepat satu interval 30 dtk harus memanggil refresh jembatan');
 const before=t.bridgeCalls();
 t.windowStub.location.hash='#credit-admin';
 for(const iv of thirties)await iv.fn();
 assert.equal(t.bridgeCalls(),before,'hash lain tidak boleh refresh');
 t.windowStub.location.hash='#provider-credit';
 t.documentStub.hidden=true;
 for(const iv of thirties)await iv.fn();
 assert.equal(t.bridgeCalls(),before,'halaman tersembunyi tidak boleh refresh');
});
