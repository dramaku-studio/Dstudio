import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// Tugas 5.4 — Gerbang manusia di UI (fake-DOM, pola seedance-controls):
// label "Belum direview QC" di Riwayat + timeline, tombol "Siapkan Paket"
// di Alur Produksi. Gate 1/2 tetap checklist manual, bukan blokir.
// filmRenderHint() TIDAK diubah perilakunya — dites lewat hint yang sama.
const src=await readFile(new URL('../internal.js',import.meta.url),'utf8');
const slice=src.slice(src.indexOf('function filmRenderHint(){'),
  src.indexOf('async function internalReload(){'));
function makeEl(tag='div'){
  const el={tagName:tag.toUpperCase(),children:[],dataset:{},style:{},
    textContent:'',hidden:false,disabled:false,checked:false,value:'',className:'',id:'',
    append(...nodes){for(const n of nodes){if(n)this.children.push(n);}},
    replaceChildren(...nodes){this.children=nodes.filter(Boolean);},
    setAttribute(){},getAttribute(){return null;},addEventListener(){},focus(){},click(){},
    scrollIntoView(){},querySelector:()=>null,querySelectorAll:()=>[],load(){},pause(){},removeAttribute(){},dispatchEvent(){}};
  return el;
}
function setup(){
  const els=new Map();
  const get=id=>{if(!els.has(id)){const el=makeEl();el.id=id;els.set(id,el);}return els.get(id);};
  const ctx={
    document:{createElement:(tag)=>makeEl(tag),body:makeEl('body')},
    console,setTimeout,clearTimeout,
    $:(id)=>get(id),
    videoText:(id)=>id,
    internalNode:(tag,text,className)=>{const el=makeEl(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;},
    internalButton:(label,action)=>{const b=makeEl('button');b.textContent=label;b.className='ghost';b.onclick=action;return b;},
    openView:()=>{},sdShowPlayer:()=>{},sdOpenDraft:()=>{},
    sdPollable:new Set(['waiting','sending','submitted','queued','running','download_pending']),
    sdAssets:[],sdCatalog:{models:[{id:'seedance2.5-S（全参考）',label:'Full Reference S 720p'}]},
    sdLiveConfiguration:{jobs:[]},
    internalState:null,internalTimeline:[],internalAudio:null,internalDirty:false,internalSystem:null,
  };
  vm.createContext(ctx);
  vm.runInContext(slice,ctx);
  return {ctx,get};
}
const hasQcLabel=(row)=>row.children.some(c=>c.className==='qc-pending'&&c.textContent==='Belum direview QC');
const approvedReview=(assetId,sha='sha1',projectHash='ph1')=>({assetId,sha256:sha,projectHash,decision:'approved'});

test('5.4 Riwayat: job ready tanpa QC -> label; job ready sudah QC -> tanpa label',()=>{
  const {ctx,get}=setup();
  ctx.sdAssets=[{id:'a1',kind:'video',sha256:'sha1',name:'klip-a.mp4'},{id:'a2',kind:'video',sha256:'sha2',name:'klip-b.mp4'}];
  ctx.internalState={projectHash:'ph1',projectId:'p1',reviews:[approvedReview('a1')],renders:[],events:[],briefs:[],approvedAssets:1,timeline:{clips:[]}};
  ctx.sdLiveConfiguration={jobs:[
    {id:'j1',model:'seedance2.5-S（全参考）',mode:'reference',status:'ready',assetId:'a1',createdAt:'2026-12-03T06:00:00.000Z'},
    {id:'j2',model:'seedance2.5-S（全参考）',mode:'reference',status:'ready',assetId:'a2',createdAt:'2026-12-03T06:05:00.000Z'},
    {id:'j3',model:'seedance2.5-S（全参考）',mode:'reference',status:'ready',assetId:null,createdAt:'2026-12-03T06:10:00.000Z'},
  ]};
  get('history-search').value='';get('history-job-filter').value='';
  vm.runInContext('internalPaintHistory()',ctx);
  const rows=get('history-jobs').children;
  assert.equal(rows.length,3);
  assert.equal(hasQcLabel(rows[0]),false,'job a1 sudah direview QC -> tanpa label');
  assert.equal(hasQcLabel(rows[1]),true,'job a2 belum direview -> label tampil');
  assert.equal(hasQcLabel(rows[2]),true,'job tanpa assetId (belum diarsipkan) dihitung belum direview');
});
test('5.4 Riwayat: review versi cerita lama tidak dihitung QC',()=>{
  const {ctx,get}=setup();
  ctx.sdAssets=[{id:'a1',kind:'video',sha256:'sha1',name:'klip-a.mp4'}];
  ctx.internalState={projectHash:'ph2',projectId:'p1',reviews:[approvedReview('a1','sha1','ph1')],renders:[],events:[],briefs:[],approvedAssets:0,timeline:{clips:[]}};
  ctx.sdLiveConfiguration={jobs:[{id:'j1',model:'seedance2.5-S（全参考）',mode:'reference',status:'ready',assetId:'a1',createdAt:'2026-12-03T06:00:00.000Z'}]};
  get('history-search').value='';get('history-job-filter').value='';
  vm.runInContext('internalPaintHistory()',ctx);
  assert.equal(hasQcLabel(get('history-jobs').children[0]),true,'review projectHash lama -> tetap label');
});
test('5.4 Timeline: klip tanpa QC -> label; klip sudah QC -> tanpa label',()=>{
  const {ctx,get}=setup();
  ctx.sdAssets=[{id:'a1',kind:'image',sha256:'sha1',name:'gambar-a.png'},{id:'a2',kind:'image',sha256:'sha2',name:'gambar-b.png'}];
  ctx.internalState={projectHash:'ph1',projectId:'p1',reviews:[approvedReview('a1')],renders:[],events:[],briefs:[],approvedAssets:1,timeline:{clips:[]}};
  ctx.internalTimeline=[{assetId:'a1',start:0,duration:3},{assetId:'a2',start:3,duration:3}];
  vm.runInContext('internalPaintTimeline()',ctx);
  const rows=get('film-timeline').children;
  assert.equal(rows.length,2);
  assert.equal(hasQcLabel(rows[0]),false,'klip a1 sudah QC -> tanpa label');
  assert.equal(hasQcLabel(rows[1]),true,'klip a2 belum QC -> label tampil');
});
test('5.4 Siapkan Paket: disabled bila ada klip belum QC; enabled bila semua QC',()=>{
  const {ctx,get}=setup();
  ctx.sdAssets=[{id:'a1',kind:'image',sha256:'sha1',name:'gambar-a.png'},{id:'a2',kind:'image',sha256:'sha2',name:'gambar-b.png'}];
  ctx.internalState={projectHash:'ph1',projectId:'p1',reviews:[approvedReview('a1')],renders:[],events:[],briefs:[],approvedAssets:1,timeline:{clips:[]}};
  ctx.internalTimeline=[{assetId:'a1',start:0,duration:3},{assetId:'a2',start:3,duration:3}];
  ctx.internalSystem={tools:[{name:'ffmpeg',available:true}]};
  vm.runInContext('internalRenderReadiness()',ctx);
  assert.equal(get('wf-package').disabled,true,'1 klip belum QC -> tombol mati');
  assert.match(get('wf-package-status').textContent,/Ada 1 klip belum direview QC/);
  // filmRenderHint TIDAK berubah: alasan yang sama, film-generate tetap mati.
  assert.equal(vm.runInContext('filmRenderHint()',ctx),'Tinjau 1 aset pada menu Review Karya.');
  assert.equal(get('film-generate').disabled,true);
  // Setujui klip kedua -> paket aktif, status bersih.
  ctx.internalState.reviews.push(approvedReview('a2','sha2'));
  vm.runInContext('internalRenderReadiness()',ctx);
  assert.equal(get('wf-package').disabled,false,'semua klip QC -> tombol aktif');
  assert.equal(get('wf-package-status').textContent,'');
  assert.equal(vm.runInContext('filmRenderHint()',ctx),'','semua QC + alat siap -> tidak ada hint');
  assert.equal(get('film-generate').disabled,false);
});
test('5.4 wiring statis: tombol + status + ekspor paket dipakai dua tempat',async()=>{
  const ui=await readFile(new URL('../ui.html',import.meta.url),'utf8');
  const internal=await readFile(new URL('../internal.js',import.meta.url),'utf8');
  const i18n=await readFile(new URL('../i18n.js',import.meta.url),'utf8');
  assert.match(ui,/id="wf-package"/,'ui.html punya tombol Siapkan Paket');
  assert.match(ui,/id="wf-package-status"/,'ui.html punya baris status paket');
  assert.ok(ui.indexOf('id="wf-package"')>ui.indexOf('id="workflow-app"'),'tombol tepat setelah #workflow-app');
  assert.match(internal,/function internalIsQcApproved\(assetId\)/,'helper QC ada');
  assert.match(internal,/function internalExportPackage\(statusEl\)/,'ekspor paket diekstrak sekali');
  assert.match(internal,/\$\('team-export'\)\.onclick=\(\)=>internalExportPackage\(\$\('team-status'\)\)/,'team-export memakai fungsi yang sama');
  assert.match(internal,/\$\('wf-package'\)\.onclick/,'wf-package memakai fungsi yang sama');
  assert.match(internal,/internalQcPendingIds\(\)/,'penegakan paket memakai aturan Gate 2');
  assert.match(i18n,/\['Siapkan Paket','Prepare Package'\]/,'pasangan i18n Siapkan Paket ada');
});
