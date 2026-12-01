import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// Kartu model premium (Mas Ardi, 1 Des 2026): deskripsi model di Buat Video
// JANGAN menumpuk — hanya model yang sedang dipilih yang tampil, dalam satu
// kartu ringkas (judul + harga 30 dtk + dukungan), dengan aksen merah
// Dramasaku. Sebelumnya #sd-model-info diisi SEMUA model aktif sekaligus
// (satu div per model), sehingga tampilannya bertumpuk dan merusak UI.
// Data harga/dukungan tetap dari shortInfo server (modelShortInfo) —
// parser di sini hanya memecah tampilan, tidak mengubah angka.
const appSrc=await readFile(new URL('../app.js',import.meta.url),'utf8');
const uiHtml=await readFile(new URL('../ui.html',import.meta.url),'utf8');
const css=await readFile(new URL('../app.css',import.meta.url),'utf8');

const SHORTINFOS={
 route3:'Route 3 — ¥0,468/dtk · 30 dtk ≈ Rp38.498 · 720p · 4–30 detik · rasio 9:16/16:9/1:1 · ref 30 gambar/10 video/10 audio · referensi penuh, bisa mulai 4 detik',
 stable:'Stable 720p — ¥0,43/dtk · 30 dtk ≈ Rp35.372 · 720p · 5–30 detik · rasio 9:16/16:9/1:1/4:3/3:4/21:9 · ref 30 gambar/10 video/10 audio · tarif per detik, rasio paling lengkap',
 s:'Full Reference S 720p — ¥0,35/dtk · 30 dtk ≈ Rp28.791 · 720p · 5–30 detik · rasio 9:16/16:9/1:1/4:3/3:4/21:9 · ref 30 gambar/10 video/10 audio · referensi penuh, termurah per detik',
 lanchi:'Lanchi B 720p — flat ¥7,5/video · 30 dtk ≈ Rp20.565 · 720p · 5–30 detik · rasio 9:16/16:9/1:1 · ref 30 gambar/10 video/10 audio · harga sama untuk semua durasi',
 auto:'Otomatis — model dipilih dari route aktif; harga mengikuti model terpilih.',
};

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
  className:'',children:[],
  classList:makeClassList(),dataset:{},style:{},options:[],
  selectedOptions:[{textContent:'Video',disabled:false}],
  addEventListener(type,fn){ if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn); },
  listeners(type){ return listeners.get(type)??[]; },
  removeEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],
  replaceChildren(...kids){ this.children=kids; },
  append(...kids){ this.children.push(...kids); },
  focus(){},click(){},blur(){},
  setAttribute(){},getAttribute:()=>null,removeAttribute(){},
  scrollIntoView(){},reset(){},submit(){},pause(){},load(){},
  files:[],elements:{namedItem:()=>null},
 };
 return el;
}
function buildSandbox(){
 const els=new Map();
 const sections=['overview','video-studio','team-password'].map(id=>makeEl(id));
 const winListeners={};
 const windowStub={
  addEventListener(type,fn){ if(!winListeners[type])winListeners[type]=[];winListeners[type].push(fn); },
  location:{hash:'#video-studio'},
  scrollTo(){},
  DramasakuLang:undefined,
 };
 const documentStub={
  title:'',hidden:false,
  getElementById(id){ if(!els.has(id))els.set(id,makeEl(id));return els.get(id); },
  querySelectorAll(selector){
   if(selector==='.view-section')return sections;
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
 return {sandbox,els,sections,winListeners,windowStub};
}

test('model-card: parser shortInfo memecah judul + harga 30 dtk + dukungan + catatan',()=>{
 const {sandbox}=buildSandbox();
 assert.doesNotThrow(()=>vm.runInNewContext(appSrc,sandbox));
 assert.equal(typeof sandbox.sdParseModelInfo,'function');
 const parsed=(key)=>JSON.stringify(sandbox.sdParseModelInfo(SHORTINFOS[key]));
 assert.equal(parsed('route3'),JSON.stringify({
  title:'Route 3',price:'30 dtk ≈ Rp38.498',
  support:'720p · 4–30 detik · rasio 9:16/16:9/1:1 · ref 30 gambar/10 video/10 audio',
  note:'referensi penuh, bisa mulai 4 detik',
 }));
 assert.equal(parsed('stable'),JSON.stringify({
  title:'Stable 720p',price:'30 dtk ≈ Rp35.372',
  support:'720p · 5–30 detik · rasio 9:16/16:9/1:1/4:3/3:4/21:9 · ref 30 gambar/10 video/10 audio',
  note:'tarif per detik, rasio paling lengkap',
 }));
 assert.equal(parsed('s'),JSON.stringify({
  title:'Full Reference S 720p',price:'30 dtk ≈ Rp28.791',
  support:'720p · 5–30 detik · rasio 9:16/16:9/1:1/4:3/3:4/21:9 · ref 30 gambar/10 video/10 audio',
  note:'referensi penuh, termurah per detik',
 }));
 assert.equal(parsed('lanchi'),JSON.stringify({
  title:'Lanchi B 720p',price:'30 dtk ≈ Rp20.565',
  support:'720p · 5–30 detik · rasio 9:16/16:9/1:1 · ref 30 gambar/10 video/10 audio',
  note:'harga sama untuk semua durasi',
 }));
 // Model Otomatis: tanpa harga, kalimat penjelasan jadi isi kartu.
 assert.equal(parsed('auto'),JSON.stringify({
  title:'Otomatis',price:null,support:'',note:'model dipilih dari route aktif; harga mengikuti model terpilih.',
 }));
 // Input bukan shortInfo -> null, kartu disembunyikan.
 assert.equal(sandbox.sdParseModelInfo(null),null);
 assert.equal(sandbox.sdParseModelInfo(''),null);
 assert.equal(sandbox.sdParseModelInfo('tanpa pemisah'),null);
});

test('model-card: hanya SATU kartu model terpilih yang tampil, berganti saat model dipilih',()=>{
 const {sandbox}=buildSandbox();
 assert.doesNotThrow(()=>vm.runInNewContext(appSrc,sandbox));
 const info=sandbox.document.getElementById('sd-model-info');
 assert.equal(typeof sandbox.sdRenderModelCard,'function');
 // Pilih Route 3: satu kartu, judul + pill harga + dukungan + catatan.
 sandbox.sdRenderModelCard({id:'Seedance2.5 · 720P（全参考）',shortInfo:SHORTINFOS.route3});
 assert.equal(info.hidden,false);
 assert.equal(info.children.length,3);
 const [head,support,note]=info.children;
 assert.equal(head.className,'model-card-head');
 assert.equal(head.children.length,2);
 assert.equal(head.children[0].className,'model-card-title');
 assert.equal(head.children[0].textContent,'Route 3');
 assert.equal(head.children[1].className,'model-card-price');
 assert.equal(head.children[1].textContent,'30 dtk ≈ Rp38.498');
 assert.equal(support.className,'model-card-support');
 assert.equal(support.textContent,'720p · 4–30 detik · rasio 9:16/16:9/1:1 · ref 30 gambar/10 video/10 audio');
 assert.equal(note.className,'model-card-note');
 assert.equal(note.textContent,'referensi penuh, bisa mulai 4 detik');
 // Ganti pilihan ke S: kartu DIGANTI (bukan ditambah) — tetap satu kartu.
 sandbox.sdRenderModelCard({id:'seedance2.5-S（全参考）',shortInfo:SHORTINFOS.s});
 assert.equal(info.hidden,false);
 assert.equal(info.children.length,3);
 assert.equal(info.children[0].children[0].textContent,'Full Reference S 720p');
 assert.equal(info.children[0].children[1].textContent,'30 dtk ≈ Rp28.791');
 assert.equal(info.children[1].textContent,'720p · 5–30 detik · rasio 9:16/16:9/1:1/4:3/3:4/21:9 · ref 30 gambar/10 video/10 audio');
 // Model Otomatis: tanpa pill harga, hanya judul + kalimat penjelasan.
 sandbox.sdRenderModelCard({id:'dramasaku-seedance-2.5',shortInfo:SHORTINFOS.auto});
 assert.equal(info.hidden,false);
 assert.equal(info.children[0].children.length,1);
 assert.equal(info.children[0].children[0].textContent,'Otomatis');
 assert.equal(info.children[1].textContent,'model dipilih dari route aktif; harga mengikuti model terpilih.');
 // Model tanpa shortInfo: kartu disembunyikan, tidak ada sisa tampilan.
 sandbox.sdRenderModelCard({id:'tidak-ada'});
 assert.equal(info.hidden,true);
 assert.equal(info.children.length,0);
 sandbox.sdRenderModelCard(null);
 assert.equal(info.hidden,true);
});

test('model-card: markup + CSS premium, satu kartu di bawah dropdown, tidak menumpuk',()=>{
 // Satu penampung kartu, tepat setelah dropdown model, sebelum label prompt.
 assert.match(uiHtml,/<div id="sd-model-info" class="model-card" hidden><\/div>/);
 assert.ok(uiHtml.indexOf('id="sd-model-info"')>uiHtml.indexOf('id="sd-model"'));
 assert.ok(uiHtml.indexOf('id="sd-model-info"')<uiHtml.indexOf('for="sd-prompt"'));
 assert.equal((uiHtml.match(/id="sd-model-info"/g)??[]).length,1);
 // CSS kartu: latar gelap bergradasi, garis aksen merah #fc7982, sudut
 // membulat, pill harga membulat penuh — konsisten tema hitam-merah.
 assert.match(css,/#video-studio \.model-card\{[^}]*background:linear-gradient\(135deg,#221619,#151215\)/);
 assert.match(css,/#video-studio \.model-card\{[^}]*border-left:3px solid #fc7982/);
 assert.match(css,/#video-studio \.model-card\{[^}]*border-radius:12px/);
 assert.match(css,/#video-studio \.model-card-price\{[^}]*color:#fc7982/);
 assert.match(css,/#video-studio \.model-card-price\{[^}]*border-radius:999px/);
 // app.js tidak lagi merender daftar semua model ke #sd-model-info.
 assert.doesNotMatch(appSrc,/choices\.filter\(c=>c\.id&&!c\.disabled&&c\.shortInfo\)\.map\(c=>c\.shortInfo\)/);
 assert.doesNotMatch(appSrc,/lines\.length<2/);
 assert.match(appSrc,/sdRenderModelCard\(sdCatalog\.models\.find\(m=>m\.id===\$\('sd-model'\)\.value\)\)/);
 assert.match(appSrc,/sdRenderModelCard\(sdCatalog\?\.models\.find\(m=>m\.id===model\.id\)\)/);
});
