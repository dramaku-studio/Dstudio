import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// Regresi: app.js mati di top-level saat elemen #sd-provider tidak ada di
// ui.html (TypeError dari $('sd-provider').addEventListener), sehingga
// navigate()/hashchange dan handler submit Ganti Password tidak pernah
// terdaftar dan seluruh navigasi sidebar mati. Tes ini mengevaluasi app.js
// dengan DOM palsu tanpa #sd-provider dan membuktikan navigasi tetap jalan.
// Pola mengikuti tes statis yang sudah ada (video-clean-ui, cp019-fixes):
// baca sumber sebagai teks + evaluasi dengan stub minimal, tanpa DOM asli.
const appSrc=await readFile(new URL('../app.js',import.meta.url),'utf8');
const keysSrc=await readFile(new URL('../admin-keys.js',import.meta.url),'utf8');
const uiSrc=await readFile(new URL('../ui.html',import.meta.url),'utf8');
const internalSrc=await readFile(new URL('../internal.js',import.meta.url),'utf8');
const i18nSrc=await readFile(new URL('../i18n.js',import.meta.url),'utf8');

const VIEWS=['overview','projects','storyboard','image-studio','video-studio','motion-studio','voice-studio','film-studio','workflow','approvals','assets','history','help','credentials','provider-credit','team-password','audit'];

function makeClassList(){
 const set=new Set();
 return {
  toggle(name,force){ if(force===undefined){ if(set.has(name))set.delete(name);else set.add(name); } else if(force)set.add(name);else set.delete(name); },
  add(name){ set.add(name); },
  remove(name){ set.delete(name); },
  contains(name){ return set.has(name); },
 };
}
function makeEl(id){
 const listeners=new Map();
 const el={
  id,value:'',textContent:'',disabled:false,hidden:false,checked:false,
  classList:makeClassList(),dataset:{},style:{},options:[],
  selectedOptions:[{textContent:'Video',disabled:false}],
  addEventListener(type,fn){ if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn); },
  listeners(type){ return listeners.get(type)??[]; },
  removeEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],
  replaceChildren(){},append(){},focus(){},click(){},blur(){},
  setAttribute(){},getAttribute:()=>null,removeAttribute(){},
  scrollIntoView(){},reset(){},submit(){},pause(){},load(){},
  files:[],elements:{namedItem:()=>null},
 };
 return el;
}
function buildSandbox(missing){
 const els=new Map();
 const sections=VIEWS.map(id=>makeEl(id));
 const navLinks=VIEWS.map(view=>{ const el=makeEl('nav-'+view);el.dataset.view=view;return el; });
 const winListeners={};
 const windowStub={
  addEventListener(type,fn){ if(!winListeners[type])winListeners[type]=[];winListeners[type].push(fn); },
  location:{hash:'#team-password'},
  scrollTo(){},
  DramasakuLang:undefined,
 };
 const documentStub={
  title:'',hidden:false,
  getElementById(id){ if(missing.has(id))return null;if(!els.has(id))els.set(id,makeEl(id));return els.get(id); },
  querySelectorAll(selector){
   if(selector==='.view-section')return sections;
   if(selector==='.sidebar nav [data-view]')return navLinks;
   return [];
  },
  querySelector:()=>null,
  createElement:()=>makeEl('created'),
  body:{append(){},classList:makeClassList()},
  documentElement:{lang:'id'},
  addEventListener(){},
 };
 const sandbox={
  window:windowStub,document:documentStub,location:windowStub.location,
  console,setTimeout,clearTimeout,URL,
  fetch:async()=>{ throw Error('fetch tidak boleh dipanggil saat evaluasi top-level'); },
  confirm:()=>true,
 };
 sandbox.globalThis=sandbox;
 return {sandbox,els,sections,winListeners,windowStub,documentStub};
}
const sectionById=(sections,id)=>sections.find(s=>s.id===id);

test('app.js: referensi #sd-provider dijaga, bukan pemanggilan langsung',()=>{
 assert.match(appSrc,/\$\('sd-provider'\)\?\.addEventListener/);
 assert.doesNotMatch(appSrc,/\$\('sd-provider'\)\.addEventListener/);
});

test('admin-keys.js: keyFormState dijaga untuk elemen yang tidak ada di ui.html',()=>{
 assert.match(keysSrc,/if\(providerField\)providerField\.hidden=group==='auto'/);
 assert.match(keysSrc,/if\(ruleTitle\)ruleTitle\.textContent='Aturan untuk kelompok '/);
 assert.doesNotMatch(keysSrc,/\$\('pool-provider-field'\)\.hidden/);
 assert.doesNotMatch(keysSrc,/\$\('pool-rule-title'\)\.textContent/);
});

test('app.js dievaluasi tanpa #sd-provider: navigasi sidebar dan Ganti Password tetap jalan',()=>{
 const {sandbox,els,sections,winListeners,windowStub}=buildSandbox(new Set(['sd-provider']));
 assert.equal(sandbox.document.getElementById('sd-provider'),null);
 assert.doesNotThrow(()=>vm.runInNewContext(appSrc,sandbox));
 // Listener hashchange terdaftar saat load.
 assert.equal((winListeners.hashchange??[]).length,1);
 // navigate() sudah jalan saat load dengan hash awal #team-password.
 assert.equal(sectionById(sections,'team-password').classList.contains('is-active'),true);
 assert.equal(sectionById(sections,'overview').classList.contains('is-active'),false);
 assert.equal(els.get('page-title').textContent,'Ganti Password');
 // Handler submit form Ganti Password terdaftar (baris 728 app.js).
 assert.equal(els.get('change-password').listeners('submit').length,1);
 // Simulasi klik sidebar Buat Video: hash berubah, view ikut berubah.
 windowStub.location.hash='#video-studio';
 for(const fn of winListeners.hashchange)fn();
 assert.equal(sectionById(sections,'video-studio').classList.contains('is-active'),true);
 assert.equal(sectionById(sections,'team-password').classList.contains('is-active'),false);
 assert.equal(els.get('page-title').textContent,'Buat Video AI');
});

test('admin-keys.js keyPoolsLoad jalan tanpa pool-provider-field dan pool-rule-title',async()=>{
 const {sandbox}=buildSandbox(new Set(['sd-provider','pool-provider-field','pool-rule-title']));
 sandbox.$=id=>sandbox.document.getElementById(id);
 sandbox.api=async path=>{
  if(path==='/api/key-pools')return {pools:[{id:'video',keys:[]},{id:'creative',keys:[]}]};
  if(path==='/api/keys')return {slots:{voice:{configured:false}}};
  return {};
 };
 sandbox.loadVideoControl=async()=>{};
 sandbox.sdRenderLiveJobs=async()=>{};
 sandbox.videoText=(id)=>id;
 sandbox.sdText=(id,text)=>{ const el=sandbox.document.getElementById(id);if(el)el.textContent=text; };
 assert.doesNotThrow(()=>vm.runInNewContext(keysSrc,sandbox));
 assert.equal(typeof sandbox.keyPoolsLoad,'function');
 await assert.doesNotReject(()=>sandbox.keyPoolsLoad());
});

// Tugas 1 (spec 3 Des 2026) — menu "Persetujuan" menjadi "Review Karya".
// Isi halaman review tidak berubah; ID/hash/data-view "approvals" tetap
// (deep link lama tetap jalan). Pola asersi teks sumber seperti tes di atas.
test('Tugas 1: menu "Persetujuan" menjadi "Review Karya", isi review tidak berubah',()=>{
 // Sidebar: tautan #approvals berlabel "Review Karya", bukan "Persetujuan".
 assert.match(uiSrc,/data-view="approvals"[^>]*>✓\s+Review Karya</);
 assert.doesNotMatch(uiSrc,/data-view="approvals"[^>]*>✓\s+Persetujuan</);
 // Judul halaman: <h2>Review Karya</h2>; judul lama hilang.
 assert.match(uiSrc,/<h2>Review Karya<\/h2>/);
 assert.doesNotMatch(uiSrc,/<h2>Persetujuan Karya<\/h2>/);
 // Kalimat isi review SENGAJA dipertahankan (artinya persetujuan aset).
 assert.match(uiSrc,/Persetujuan berlaku untuk aset dan versi cerita saat ini\./);
 // pageMeta: judul halaman dari navigate() menjadi "Review Karya".
 assert.match(appSrc,/'approvals':\['Review Karya','Tinjau hasil sebelum melanjutkan\.'\]/);
 assert.doesNotMatch(appSrc,/'approvals':\['Persetujuan Karya'/);
 // Pesan filmRenderHint() dan MEDIA_REVIEW_REQUIRED merujuk halaman baru.
 assert.match(internalSrc,/pada menu Review Karya\./);
 assert.doesNotMatch(internalSrc,/pada menu Persetujuan\./);
 assert.match(internalSrc,/pada Review Karya untuk versi cerita ini\./);
 // i18n: pasangan baru untuk label menu + judul; pasangan lama hilang.
 assert.match(i18nSrc,/\['Review Karya','Work Review'\]/);
 assert.match(i18nSrc,/\['✓\s+Review Karya','✓\s+Work Review'\]/);
 assert.doesNotMatch(i18nSrc,/\['Persetujuan','Approvals'\]/);
 assert.doesNotMatch(i18nSrc,/\['✓\s+Persetujuan','✓\s+Approvals'\]/);
 // ID, hash, dan data-view TIDAK berubah — deep link lama tetap jalan.
 assert.match(uiSrc,/id="approvals"/);
 assert.match(uiSrc,/href="#approvals"/);
});

// Tugas 2 (spec 3 Des 2026) — "Provider & Kredit" jadi menu sendiri.
// #video-central pindah dari #credentials ke halaman #provider-credit;
// semua ID di dalamnya tetap, logika tidak berubah.
test('Tugas 2: sidebar "Provider & Kredit" dan pageMeta halaman baru',()=>{
 // Entri baru di antara Kunci API dan Pengelolaan Kredit.
 const cred=uiSrc.indexOf('data-view="credentials"');
 const prov=uiSrc.indexOf('data-view="provider-credit"');
 const creditAdmin=uiSrc.indexOf('data-view="credit-admin"');
 assert.ok(cred>-1&&prov>cred&&creditAdmin>prov);
 assert.match(uiSrc,/data-view="provider-credit"[^>]*>Provider &amp; Kredit</);
 // Halaman baru: section view + #video-central di dalamnya.
 assert.match(uiSrc,/<section class="panel view-section" id="provider-credit">/);
 // pageMeta: judul halaman dari navigate().
 assert.match(appSrc,/'provider-credit':\['Provider & Kredit','Route, kartu provider, dan rekonsiliasi\.'\]/);
 // i18n: pasangan baru; judul lama "Pemakaian dan rekonsiliasi" hilang.
 assert.match(i18nSrc,/\['Provider & Kredit','Provider & Credit'\]/);
 assert.match(i18nSrc,/\['Pemakaian dan verifikasi biaya','Usage and cost verification'\]/);
 assert.match(uiSrc,/<h3>Pemakaian dan verifikasi biaya<\/h3>/);
 assert.doesNotMatch(uiSrc,/<h3>Pemakaian dan rekonsiliasi<\/h3>/);
});

test('app.js dievaluasi: navigate("provider-credit") membuka halaman baru',()=>{
 const {sandbox,els,sections,winListeners,windowStub}=buildSandbox(new Set(['sd-provider']));
 assert.doesNotThrow(()=>vm.runInNewContext(appSrc,sandbox));
 windowStub.location.hash='#provider-credit';
 for(const fn of winListeners.hashchange)fn();
 assert.equal(sectionById(sections,'provider-credit').classList.contains('is-active'),true);
 assert.equal(sectionById(sections,'credentials').classList.contains('is-active'),false);
 assert.equal(els.get('page-title').textContent,'Provider & Kredit');
});
