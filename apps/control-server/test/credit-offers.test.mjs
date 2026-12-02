import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createLocalConsole} from '../server.mjs';

// S1 (di-port 1 Des 2026): GET /api/credits/prices + POST /api/credits/estimate.
// Tarif dari rates ledger (seedRates) + tarif video Hubmodel per-detik/flat.
const harness=async()=>{
 const root=await mkdtemp(join(tmpdir(),'ds-credit-offers-'));
 const app=createLocalConsole({port:42000+Math.floor(Math.random()*10000),teamLogin:true,managedVideo:true,adminToken:'local-credit-offers-operator-12345',vaultKey:randomBytes(32).toString('base64'),vaultFile:join(root,'vault.enc.json')});
 await app.listen();
 const origin=`http://127.0.0.1:${app.server.address().port}`;
 const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({token:'654321'})});
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0],csrf=(await login.json()).csrf;
 const auth=async(path,body)=>{
  const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json',cookie,'x-dramasaku-csrf':csrf},body:body?JSON.stringify(body):undefined});
  return {status:r.status,json:await r.json()};
 };
 return {root,app,auth,close:async()=>{if(app.server.listening)await new Promise(r=>app.server.close(r));await rm(root,{recursive:true,force:true});}};
};
test('S1: prices berisi penawaran video Hubmodel + gambar + workflow; tanpa TTS',async()=>{
 const h=await harness();try{
  const res=await h.auth('/api/credits/prices');
  assert.equal(res.status,200);
  const offers=res.json.offers;
  const video=offers.filter(o=>o.studio==='video');
  assert.ok(video.length>=3,'penawaran video Hubmodel tidak lengkap: '+JSON.stringify(offers.map(o=>o.studio+':'+o.model)));
  assert.equal(video.find(o=>o.model==='Seedance2.5 · 720P稳定（301按秒）'),undefined,'Stable dihapus 2 Des 2026 — tidak ada penawaran');
  const s=video.find(o=>o.model==='seedance2.5-S（全参考）');
  assert.equal(s.provider,'hubmodel');assert.equal(s.priceBasis,'per-second');assert.equal(s.estimateCny,0.35);assert.equal(s.idrPerCny,2742);
  assert.equal(s.estimate,28791,'30 dtk S = ¥10,50 ≈ Rp28.791');
  assert.equal(s.cap,50000,'plafon per klip Rp50.000');
  const lanchi=video.find(o=>o.model==='seedance-2.5 · 720P · 澜驰B(¥7.5)');
  assert.equal(lanchi.priceBasis,'per-submit');assert.equal(lanchi.estimate,20565,'flat ¥7,5 ≈ Rp20.565');
  const image=offers.find(o=>o.studio==='image');
  assert.equal(image.model,'gpt-image-2');assert.equal(image.cap,548);assert.equal(image.estimate,548);
  const workflow=offers.find(o=>o.studio==='workflow');
  assert.equal(workflow.model,'deepseek-v4-flash');assert.equal(workflow.cap,1000);assert.equal(workflow.estimate,1000);
  assert.equal(offers.some(o=>o.studio==='voice'),false,'TTS tidak punya penawaran: tidak ada model TTS Hubmodel terverifikasi');
  assert.ok(offers.every(o=>o.provider==='hubmodel'),'semua penawaran harus Hubmodel');
 }finally{await h.close();}
});
test('S1: estimate gambar/workflow + fallback workflow ke deepseek-v4-flash',async()=>{
 const h=await harness();try{
  const image=await h.auth('/api/credits/estimate',{studio:'image',model:'gpt-image-2'});
  assert.equal(image.status,200);assert.equal(image.json.cap,548);assert.equal(image.json.provider,'hubmodel');
  const workflow=await h.auth('/api/credits/estimate',{studio:'workflow',model:'deepseek-v4-flash'});
  assert.equal(workflow.status,200);assert.equal(workflow.json.cap,1000);
  const fallback=await h.auth('/api/credits/estimate',{studio:'workflow',model:'model-llm-lain-yang-belum-ada-tarif'});
  assert.equal(fallback.status,200);assert.equal(fallback.json.model,'deepseek-v4-flash');assert.equal(fallback.json.cap,1000);
  const unknown=await h.auth('/api/credits/estimate',{studio:'image',model:'model-gambar-tidak-ada'});
  assert.equal(unknown.status,409);assert.equal(unknown.json.error,'CREDIT_RATE_MISSING');
 }finally{await h.close();}
});
test('S1: estimate menolak studio/provider tidak valid (termasuk voice/TTS yang dihapus)',async()=>{
 const h=await harness();try{
  // TTS dihapus dari UI (keputusan Mas 2 Des 2026): estimate voice kini 422.
  assert.equal((await h.auth('/api/credits/estimate',{studio:'voice',input:{text:'Halo dari Dramasaku.'}})).status,422);
  assert.equal((await h.auth('/api/credits/estimate',{studio:'voice',input:{text:''}})).status,422);
  assert.equal((await h.auth('/api/credits/estimate',{studio:'image',provider:'openai',model:'gpt-image-2'})).status,422);
  assert.equal((await h.auth('/api/credits/estimate',{studio:'video',model:'x'})).status,422);
 }finally{await h.close();}
});
