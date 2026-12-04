import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import vm from 'node:vm';
import {createLocalConsole} from '../server.mjs';

// Port panel Provider & Kredit dari Aragi (head e7a3b729): ui.html Dramasaku
// tidak pernah punya #video-central form route maupun #credit-admin —
// padahal admin-keys.js, credits.js, dan provider-cards.mjs mengandalkannya.
// Akibat di lapangan: keyPoolsLoad() mati di loadVideoControl() (route-id
// tidak ada) sehingga daftar kunci + Periksa Koneksi tidak pernah tampil,
// dan Sync Deposit tidak punya form sama sekali (hash #credit-admin jatuh
// kembali ke Beranda). Tes ini membuktikan panelnya ada, ter-wiring, dan
// Sync Deposit jalan sampai ke ledger.
// Halaman dompet user (#wallet) SENGAJA tidak ada: UI Dramasaku admin saja,
// tidak ada user — saldo hanya tampil di header (tombol "Saldo saya" ->
// Pengelolaan Kredit), tanpa baris pemakaian per-studio di halaman studio.
const ui=await readFile(new URL('../ui.html',import.meta.url),'utf8');
const app=await readFile(new URL('../app.js',import.meta.url),'utf8');
const serverSrc=await readFile(new URL('../server.mjs',import.meta.url),'utf8');
const creditsSrc=await readFile(new URL('../credits.js',import.meta.url),'utf8');
const providerCardsSrc=await readFile(new URL('../provider-cards.mjs',import.meta.url),'utf8');
const i18nSrc=await readFile(new URL('../i18n.js',import.meta.url),'utf8');

const REQUIRED_IDS=['credit-admin','credit-admin-balance','route-form','route-id','route-mode','route-manual','route-enabled','route-auto-approve','route-models','route-limit','route-priority','route-quote','route-credit','route-message','route-reconcile-banner','route-refresh','route-sync','route-add-lot','route-jobs','route-recovery','credit-balance-link','credits-refresh','credit-admin-msg','admin-requests','fund-form','admin-reconcile-banner','admin-usage','settle-form','lot-details','lot-form','admin-lots','rate-form','admin-rates','admin-funds'];

test('ui.html: semua elemen panel Provider & Kredit ada',()=>{
 for(const id of REQUIRED_IDS)assert.ok(ui.includes(`id="${id}"`),`#${id} hilang dari ui.html`);
 assert.ok(ui.includes('data-view="credit-admin"'),'tautan nav Pengelolaan Kredit hilang');
 assert.ok(ui.includes('data-go="credit-admin"'),'tombol Saldo saya di header harus membuka Pengelolaan Kredit');
 assert.ok(ui.includes('<h2>Pengelolaan Kredit</h2>'),'halaman Pengelolaan Kredit harus punya judul');
 assert.ok(ui.includes('Saldo admin dalam rupiah'),'hint saldo harus menyebut admin, bukan pengguna');
 assert.doesNotMatch(ui,/Saldo pengguna/,'tidak ada lagi bahasa dompet pengguna di Pengelolaan Kredit');
 assert.match(creditsSrc,/api\/credits\/me/,'management() harus membaca saldo aktif untuk baris saldo');
 assert.match(creditsSrc,/credit-admin-balance/,'baris saldo aktif harus ditulis ke #credit-admin-balance');
 assert.doesNotMatch(ui,/id="wallet"/,'halaman dompet user #wallet harus sudah dihapus');
 assert.doesNotMatch(ui,/id="studio-credit-summary"/,'ringkasan pemakaian per-studio harus sudah dihapus');
 assert.doesNotMatch(ui,/id="route-accounts"/,'blok Akun pengguna (endpoint-nya tidak ada di server) harus sudah dihapus');
 assert.doesNotMatch(app,/'wallet':\[/,'pageMeta tidak boleh lagi punya halaman wallet');
 assert.match(app,/'credit-admin':\['Pengelolaan Kredit'/);
 assert.match(app,/window\.dramasakuCredits\?\.session\(session\)/);
 assert.match(serverSrc,/creditEnabled:internalTeam\?false:!!credits,internalTeam,role:s\?'admin':null,interfaceMode:s\?'admin':null/);
 assert.doesNotMatch(ui,/aiide|Aragi/i,'ui.html tidak boleh membawa nama AIIDE/Aragi');
});

test('live: session membawa creditEnabled+role admin, Sync Deposit hubmodel masuk ledger',async t=>{
 const root=await mkdtemp(join(tmpdir(),'ds-credit-admin-'));
 const port=40000+Math.floor(Math.random()*10000),origin='http://127.0.0.1:'+port;
 const app=createLocalConsole({port,teamLogin:true,managedVideo:true,adminToken:'local-credit-admin-operator-12345',vaultKey:randomBytes(32).toString('base64'),vaultFile:join(root,'vault.enc.json')});
 t.after(async()=>{if(app.server.listening)await new Promise(r=>app.server.close(r));await rm(root,{recursive:true,force:true});});
 await app.listen();
 const home=await fetch(origin+'/');
 assert.equal(home.status,200);
 const html=await home.text();
 for(const id of ['credit-admin','route-form','lot-form'])assert.ok(html.includes(`id="${id}"`),`#${id} tidak ter-serve`);
 assert.ok(!html.includes('id="wallet"'),'halaman dompet user tidak boleh ter-serve');
 const session=await (await fetch(origin+'/api/session')).json();
 assert.equal(session.creditEnabled,true);
 assert.equal(session.role,null,'belum login: role null');
 assert.equal(session.interfaceMode,null);
 const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({token:'654321'})});
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0],csrf=(await login.json()).csrf;
 const auth=async(path,body)=>{
  const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json',cookie,'x-dramasaku-csrf':csrf},body:body?JSON.stringify(body):undefined});
  return {status:r.status,json:await r.json()};
 };
 const authed=(await auth('/api/session')).json;
 assert.equal(authed.role,'admin');
 assert.equal(authed.interfaceMode,'admin');
 assert.equal(authed.creditEnabled,true);
 const lot=await auth('/api/credits/lot',{provider:'hubmodel',unit:'CNY',units:30,principal:82260,fee:0,reference:'TES-AUDIT-001'});
 assert.equal(lot.status,200,JSON.stringify(lot.json));
 const lots=(await auth('/api/credits/lots')).json;
 assert.equal(lots.lots.length,1);
 assert.equal(lots.lots[0].provider,'hubmodel');
 assert.equal(lots.lots[0].remainingCny,30);
 const control=(await auth('/api/video-control')).json;
 assert.ok(Array.isArray(control.routes)&&control.routes.length>0,'route video tidak ada');
 const hubmodel=control.routes.find(r=>r.id==='hubmodel');
 assert.ok(hubmodel,'route hubmodel tidak ada');
 assert.ok((hubmodel.credit??0)>0,'kredit route hubmodel 0 setelah Sync Deposit: '+JSON.stringify(hubmodel));
});

// Evaluasi credits.js dengan DOM palsu dari id-id ui.html ASLI: session()
// admin harus menjalankan wallet() + management() tanpa throw.
function makeClassList(){
 const set=new Set();
 return {toggle(n,f){ if(f===undefined){ set.has(n)?set.delete(n):set.add(n); } else if(f)set.add(n);else set.delete(n); },add(n){ set.add(n); },remove(n){ set.delete(n); },contains(n){ return set.has(n); }};
}
function makeEl(id){
 const listeners=new Map();
 const children=[];
 const el={
  id,value:'',textContent:'',disabled:false,hidden:false,checked:false,open:false,className:'',
  classList:makeClassList(),dataset:{},style:{},options:[],selectedOptions:[{textContent:'Video',disabled:false}],
  children,
  addEventListener(t,fn){ if(!listeners.has(t))listeners.set(t,[]);listeners.get(t).push(fn); },
  listeners(t){ return listeners.get(t)??[]; },
  removeEventListener(){},querySelector:()=>makeEl('queried'),querySelectorAll:()=>[],
  replaceChildren(...c){ children.length=0;children.push(...c); },
  append(...c){ children.push(...c); },appendChild(c){ children.push(c);return c; },
  focus(){},click(){},blur(){},scrollIntoView(){},reset(){},submit(){},pause(){},load(){},
  setAttribute(){},getAttribute:()=>null,removeAttribute(){},
  createTHead(){ const r={insertRow:()=>rowStub()};return r; },
  createTBody(){ return {insertRow:()=>rowStub()}; },
  insertRow(){ return rowStub(); },insertCell(){ return makeEl('cell'); },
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
 if(!__selectCache.has(name)){ const s=makeSelect();s.name=name;__selectCache.set(name,s); }
 return __selectCache.get(name);
}
function rowStub(){ return {append(){},insertCell(){ return makeEl('cell'); }}; }
function makeSelect(){
 const el=makeEl('select');
 el.options=[];
 el.add=function(o){ el.options.push(o); };
 return el;
}

test('credits.js dievaluasi dengan id ui.html asli: session admin menjalankan wallet + management',async()=>{
 const ids=[...ui.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);
 const els=new Map(ids.map(id=>[id,makeEl(id)]));
 const winListeners={};
 const windowStub={
  addEventListener(t,fn){ if(!winListeners[t])winListeners[t]=[];winListeners[t].push(fn); },
  location:{hash:'#credit-admin'},
  scrollTo(){},
 };
 const rowStub2=()=>rowStub();
 const documentStub={
  title:'',hidden:false,
  getElementById(id){ return els.get(id)??null; },
  querySelectorAll:()=>[],
  querySelector:()=>null,
  createElement(tag){
   const el=makeEl(tag);
   el.createTHead=()=>({insertRow:()=>rowStub2()});
   el.createTBody=()=>({insertRow:()=>rowStub2()});
   el.insertRow=()=>rowStub2();
   el.insertCell=()=>makeEl('cell');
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
  console,setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},
  URL,Node:NodeStub,Option:OptionStub,confirm:()=>true,
  MutationObserver:class{ constructor(){ } observe(){ } disconnect(){ } },
  FormData:class{ constructor(){ this.map=new Map(); } },
  crypto:{randomUUID:()=>'00000000-0000-0000-0000-000000000000'},
  api:async path=>{
   if(path==='/api/credits/me')return {available:82260,held:0,spent:0,usage:[],requests:[],funds:[]};
   if(path==='/api/credits/prices')return null;
   if(path==='/api/credits/admin')return {requests:[],usage:[],lots:[{id:'lot1',reference:'TES-1',unit:'CNY',units:30000000,principal:82260,fee:0}],funds:[],rates:[],users:[{id:'local-admin',label:'Admin'}]};
   if(path==='/api/credits/lots')return {lots:[{id:'lot1',reference:'TES-1',unit:'CNY',units:30000000,principal:82260,fee:0,remainingCny:30,remainingRp:82260,rate:2742000}]};
   if(path==='/api/video-control')return {routes:[{id:'hubmodel',label:'Hubmodel',enabled:true,contractReady:true}],mode:'manual',manual:'hubmodel',unknown:[],jobs:[],accounts:[]};
   throw Error('api tak terduga: '+path);
  },
 };
 sandbox.globalThis=sandbox;
 assert.doesNotThrow(()=>vm.runInNewContext(creditsSrc,sandbox));
 assert.equal(typeof sandbox.window.dramasakuCredits.session,'function');
 await assert.doesNotReject(()=>sandbox.window.dramasakuCredits.session({authenticated:true,creditEnabled:true,role:'admin',interfaceMode:'admin'}));
 assert.equal(sandbox.window.dramasakuCredits.enabled,true);
 assert.match(els.get('credit-balance-link').textContent,/Saldo Rp/,'saldo header harus tampil di tombol Saldo saya');
 assert.ok(els.get('admin-lots').children.length>0,'tabel admin-lots tidak terisi');
 // Saldo aktif (Sync Deposit + pemakaian) tampil di Pengelolaan Kredit,
 // sama dengan yang tampil otomatis di header.
 assert.equal(els.get('credit-admin-balance').textContent,'Saldo tersedia Rp82.260 · Dana ditahan Rp0 · Terpakai Rp0');
});

// Regresi TDZ "Cannot access 'lots' before initialization" (2 Des 2026,
// PC Mas 16:14 WIB): management() di credits.js memakai `lots` di blok
// Router B Fase 2 (aksi 'acc' dari strip Tugas admin, tombol "4 · ACC")
// SEBELUM `const lots = lotsRes?.lots || null;` dideklarasikan —
// ReferenceError itu mematikan management() sehingga tabel lot/dana/
// permintaan tidak ter-render dan pesannya muncul di #credit-admin-msg
// (saldo di atas sempat tampil karena di-set sebelum blok itu). Tes ini
// menyetel aksi kartu provider 'acc' lalu menjalankan session admin:
// harus selesai tanpa error, fund-form terisi, dan tabel lot ter-render.
test("regresi TDZ lots: aksi ACC kartu provider tidak boleh mati sebelum deklarasi lots", async () => {
  __selectCache.clear();
  const ids = [...ui.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  const els = new Map(ids.map((id) => [id, makeEl(id)]));
  const winListeners = {};
  const windowStub = {
    addEventListener(t, fn) { if (!winListeners[t]) winListeners[t] = []; winListeners[t].push(fn); },
    location: { hash: "#credit-admin" },
    scrollTo() {},
    dramasakuProviderCardAction: { task: "acc", provider: "hubmodel" },
  };
  const documentStub = {
    title: "", hidden: false,
    getElementById(id) { return els.get(id) ?? null; },
    querySelectorAll: () => [],
    querySelector: () => null,
    createElement(tag) {
      const el = makeEl(tag);
      el.createTHead = () => ({ insertRow: () => rowStub() });
      el.createTBody = () => ({ insertRow: () => rowStub() });
      el.insertRow = () => rowStub();
      el.insertCell = () => makeEl("cell");
      return el;
    },
    body: { append() {}, classList: makeClassList() },
    documentElement: { lang: "id" },
    addEventListener() {},
  };
  class NodeStub {}
  function OptionStub(label, value) { this.textContent = label; this.value = value; }
  const sandbox = {
    window: windowStub, document: documentStub, location: windowStub.location,
    console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    URL, Node: NodeStub, Option: OptionStub, confirm: () => true,
    MutationObserver: class { constructor() {} observe() {} disconnect() {} },
    FormData: class { constructor() { this.map = new Map(); } },
    crypto: { randomUUID: () => "00000000-0000-0000-0000-000000000000" },
    api: async (path) => {
      if (path === "/api/credits/me") return { available: 82260, held: 0, spent: 0, usage: [], requests: [], funds: [] };
      if (path === "/api/credits/prices") return null;
      if (path === "/api/credits/admin") return {
        requests: [{ id: "req1", owner: "local-admin", amount: 5000, status: "requested" }],
        usage: [], lots: [{ id: "lot1", reference: "TES-1", unit: "CNY", units: 30000000, principal: 82260, fee: 0, provider: "hubmodel" }],
        funds: [], rates: [], users: [{ id: "local-admin", label: "Admin" }],
      };
      if (path === "/api/credits/lots") return { lots: [{ id: "lot1", reference: "TES-1", unit: "CNY", units: 30000000, principal: 82260, fee: 0, remainingCny: 30, remainingRp: 82260, rate: 2742000, provider: "hubmodel" }] };
      if (path === "/api/video-control") return { routes: [{ id: "hubmodel", label: "Hubmodel", enabled: true, contractReady: true }], mode: "manual", manual: "hubmodel", unknown: [], jobs: [], accounts: [] };
      throw Error("api tak terduga: " + path);
    },
  };
  sandbox.globalThis = sandbox;
  assert.doesNotThrow(() => vm.runInNewContext(creditsSrc, sandbox));
  await assert.doesNotReject(
    () => sandbox.window.dramasakuCredits.session({ authenticated: true, creditEnabled: true, role: "admin", interfaceMode: "admin" }),
    "management() tidak boleh throw saat aksi kartu provider 'acc' aktif — TDZ lots?",
  );
  // Aksi ACC mengisi fund-form dari permintaan + lot yang menutupi nominalnya.
  assert.equal(selectFor("lot").value, "lot1", "fund-form harus terisi lot yang menutupi permintaan ACC");
  assert.equal(selectFor("related").value, "req1", "fund-form harus terisi ID permintaan ACC");
  assert.ok(els.get("admin-lots").children.length > 0, "tabel admin-lots tidak terisi setelah aksi ACC");
  assert.equal(windowStub.dramasakuProviderCardAction, null, "aksi kartu provider harus dikonsumsi sekali jalan");
});

// Tugas 2 (spec 3 Des 2026) — "Provider & Kredit" jadi menu sendiri:
// #video-central pindah dari #credentials ke halaman #provider-credit.
// Semua ID di dalamnya tetap; logika tidak berubah.
test('Tugas 2: #video-central di dalam halaman #provider-credit, bukan di #credentials',()=>{
 assert.ok(ui.includes('data-view="provider-credit"'),'tautan nav Provider & Kredit hilang');
 const credentials=ui.indexOf('id="credentials"');
 const providerCredit=ui.indexOf('id="provider-credit"');
 const central=ui.indexOf('id="video-central"');
 const centralClose=ui.indexOf('</section>',central);
 const listHead=ui.indexOf('Daftar Kunci Tersimpan');
 assert.ok(credentials>-1&&credentials<providerCredit,'#provider-credit harus sesudah #credentials');
 assert.ok(providerCredit>-1&&providerCredit<central,'#video-central harus di dalam #provider-credit');
 assert.ok(central>listHead,'#video-central tidak lagi di dalam #credentials');
 // Semua isi lama #video-central tetap di dalamnya (bukan dipindah terpisah).
 for(const id of ['route-form','route-reconcile-banner','provider-tasks','provider-cards','route-jobs','route-recovery']){
  const idx=ui.indexOf(`id="${id}"`);
  assert.ok(idx>central&&idx<centralClose,`#${id} harus tetap di dalam #video-central`);
 }
 // Kunci API tinggal berisi form key + daftar key.
 for(const id of ['keypool-form','pool-list']){
  const idx=ui.indexOf(`id="${id}"`);
  assert.ok(idx>credentials&&idx<providerCredit,`#${id} harus tetap di dalam #credentials`);
 }
 // Tombol "Buka rekonsiliasi" dari Pengelolaan Kredit mendarat di halaman baru.
 assert.match(creditsSrc,/location\.hash='#provider-credit'/,'Buka rekonsiliasi harus ke #provider-credit');
 assert.doesNotMatch(creditsSrc,/location\.hash='#credentials'/,'Buka rekonsiliasi tidak boleh lagi ke #credentials');
 // Judul seksi settle sudah benar.
 assert.ok(ui.includes('<h3>Pemakaian dan verifikasi biaya</h3>'));
 assert.ok(!ui.includes('<h3>Pemakaian dan rekonsiliasi</h3>'));
});

// Tugas 4 (spec 3 Des 2026) — label autoApprove + banner: label checkbox
// route menyatakan tepat apa yang disetujui (permintaan top-up, bukan
// generate); kartu provider memakai kata yang sama; banner menjelaskan
// hitungannya sendiri ("2 profil cocok + Otomatis").
test('Tugas 4: label autoApprove + banner — teks baru, label lama hilang',()=>{
 assert.ok(ui.includes('Setujui otomatis permintaan top-up (maks. Rp50.000)'),'label checkbox route harus menyebut permintaan top-up');
 assert.ok(ui.includes('Generate tetap minta konfirmasi biaya tiap kali.'),'sub-teks harus menyatakan generate tetap minta konfirmasi');
 assert.doesNotMatch(ui,/Persetujuan otomatis \(saldo langsung aktif/,'label lama tidak boleh ada di ui.html');
 assert.ok(providerCardsSrc.includes('Top-up otomatis: '),'kartu provider harus menyebut Top-up otomatis');
 assert.doesNotMatch(providerCardsSrc,/Persetujuan otomatis/,'label lama tidak boleh ada di provider-cards.mjs');
 assert.ok(ui.includes('<span id="engine-auto-note"'),'banner harus punya note + Otomatis');
 assert.ok(ui.includes('profil cocok'),'banner harus menyebut profil cocok');
 assert.doesNotMatch(ui,/model video didukung/,'teks banner lama tidak boleh ada');
 // Pasangan i18n untuk label + sub-teks + banner (aturan R4: tiap teks
 // sumber muncul sekali dengan satu arti — diverifikasi grep sebelum edit).
 for(const [id,en] of [['profil cocok','matching profiles'],['+ Otomatis','+ Automatic'],['Setujui otomatis permintaan top-up (maks. Rp50.000)','Auto-approve top-up requests (max. Rp50,000)'],['Generate tetap minta konfirmasi biaya tiap kali.','Generation still asks for cost confirmation every time.']]){
  assert.ok(i18nSrc.includes(`['${id}','${en}']`),`pasangan i18n ${id} hilang`);
 }
 assert.doesNotMatch(i18nSrc,/model video didukung/,'pasangan banner lama harus diganti');
});

// Tugas 4 — banner: hitung profil cocok tanpa pseudo-model Otomatis.
// showEngineState() diuji lewat evaluasi app.js di vm dengan DOM palsu
// (pola model-card.test.mjs): availableModels berisi 2 profil + id
// pseudo-model 'dramasaku-seedance-2.5' -> count "2", note terlihat.
test('Tugas 4: banner — 2 profil cocok + Otomatis, tanpa automaticFormat note tersembunyi',()=>{
 const els=new Map();
 const windowStub={addEventListener(){},location:{hash:'#provider-credit'},scrollTo(){},DramasakuLang:undefined};
 const documentStub={
  title:'',hidden:false,
  getElementById(id){ if(!els.has(id))els.set(id,makeEl(id));return els.get(id); },
  querySelectorAll:()=>[],
  querySelector:()=>null,
  createElement:(tag)=>makeEl(tag),
  body:{append(){},classList:makeClassList()},
  documentElement:{lang:'id'},
  addEventListener(){},
 };
 const sandbox={window:windowStub,document:documentStub,location:windowStub.location,console,setTimeout,clearTimeout,URL,fetch:async()=>{ throw Error('fetch tidak boleh dipanggil saat evaluasi top-level'); },confirm:()=>true};
 sandbox.globalThis=sandbox;
 assert.doesNotThrow(()=>vm.runInNewContext(app,sandbox));
 assert.equal(typeof sandbox.showEngineState,'function');
 const route3='Seedance2.5 · 720P（全参考）',s='seedance2.5-S（全参考）',auto='dramasaku-seedance-2.5';
 const live=(availableModels,automaticFormat)=>({enabled:true,configured:true,credentialVerified:true,availableModels,automaticFormat});
 // (1) 2 profil + Otomatis -> "2", note terlihat, banner tampil.
 sandbox.showEngineState(live([route3,s,auto],{id:auto}));
 assert.equal(els.get('engine-model-count').textContent,'2');
 assert.equal(els.get('engine-auto-note').hidden,false);
 assert.equal(els.get('engine-matches').hidden,false);
 // (2) tanpa automaticFormat -> "2", note tersembunyi, banner tampil.
 sandbox.showEngineState(live([route3,s],null));
 assert.equal(els.get('engine-model-count').textContent,'2');
 assert.equal(els.get('engine-auto-note').hidden,true);
 assert.equal(els.get('engine-matches').hidden,false);
 // (3) tidak ada model -> banner tidak menampilkan angka (perilaku lama).
 sandbox.showEngineState(live([],null));
 assert.equal(els.get('engine-matches').hidden,true);
});
