import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createEncryptedKeyPools} from '../../../packages/security/src/key-pools.mjs';
import {createVideoEngine,approvedVideoResultUrl} from '../video-engine.mjs';
const MODEL='Seedance2.5 · 720P（全参考）';
const input={model:MODEL,mode:'text_to_video',prompt:'A smooth aerial orbit around a lighthouse in fog',duration:5,resolution:'720p',ratio:'9:16',assets:[]};
const catalogFetch=async()=>Response.json({data:[{id:MODEL}]});
const make=async({enabled=true,capabilityVerified=true,fetchImpl=async()=>{throw Error('network must not run')},hosts=[]}={})=>{
 const root=await mkdtemp(join(tmpdir(),'ds-video-test-'));
 const keys=createEncryptedKeyPools({file:join(root,'pool.enc.json'),key:randomBytes(32).toString('base64')});
 await keys.add({group:'video',provider:'hubmodel',label:'Hubmodel test',secret:'hubmodel-local-fake-key-for-test'});
 const makeEngine=()=>createVideoEngine({root:join(root,'jobs'),keyPool:keys,enabled,capabilityVerified,fetchImpl,allowedMediaHosts:hosts});
 const engine=makeEngine();await engine.init();return {root,engine,makeEngine,keys,close:()=>rm(root,{recursive:true,force:true})};
};
test('Hubmodel refuses paid submit when disabled or unverified',async()=>{
 for(const config of [{enabled:false,capabilityVerified:true},{enabled:true,capabilityVerified:false}]){
  const t=await make(config);try{await assert.rejects(t.engine.submit({input,consent:'I_ACCEPT_PROVIDER_CHARGES'}));}finally{await t.close();}
 }
});
test('uses saved Hubmodel key, persists same key id, polls by GET and blocks duplicate job',async()=>{
 let count=0;const fetchImpl=async(url,opts)=>{count++;if(String(url).endsWith('/v1/models'))return catalogFetch();if(opts.method==='POST')return Response.json({task_id:'cgt-20261106000100-xyzz'});return Response.json({data:{status:'QUEUED'}});};
 const t=await make({fetchImpl});try{
  const created=await t.engine.submit({input,consent:'I_ACCEPT_PROVIDER_CHARGES'});assert.equal(created.status,'submitted');assert.equal(count,2);
  assert.equal((await t.engine.check(created.id)).status,'queued');assert.equal(count,3);
  await assert.rejects(t.engine.submit({input,consent:'I_ACCEPT_PROVIDER_CHARGES'}),{code:'VIDEO_DUPLICATE_JOB'});
  const restarted=t.makeEngine();await restarted.init();assert.equal((await restarted.list()).jobs[0].providerTaskId,'cgt-20261106000100-xyzz');
  assert.equal((await restarted.check(created.id)).status,'queued');assert.equal(count,5);
  const saved=JSON.parse(await readFile(join(t.root,'jobs','video-jobs.json')));assert.equal(saved.jobs[0].providerTaskId,'cgt-20261106000100-xyzz');
  assert.ok(!JSON.stringify(saved).includes('hubmodel-local-fake-key'));
 }finally{await t.close();}
});
test('tanpa batas harian: job kedua dengan input berbeda diizinkan di hari yang sama',async()=>{
 // Kunci dibuat TANPA dailyLimit (default pool = 100) — di bawah aturan
 // lama, cap harian maxDaily=1 menolak submit ke-2 dengan
 // VIDEO_ONE_JOB_PER_DAY. Perintah Mas 3 Des 2026 08:54 WIB: tidak ada
 // batasan job per hari; yang membatasi hanyalah saldo.
 let n=0;const fetchImpl=async(url,opts)=>{if(String(url).endsWith('/v1/models'))return catalogFetch();if(opts.method==='POST')return Response.json({task_id:'cgt-nodaily-'+(++n)});return Response.json({data:{status:'QUEUED'}});};
 const t=await make({fetchImpl});try{
  const first=await t.engine.submit({input,consent:'I_ACCEPT_PROVIDER_CHARGES'});
  assert.equal(first.status,'submitted');
  const second=await t.engine.submit({input:{...input,prompt:'A quiet harbour at dawn, fishing boats rocking gently'},consent:'I_ACCEPT_PROVIDER_CHARGES'});
  assert.equal(second.status,'submitted');
  assert.notEqual(second.id,first.id);
 }finally{await t.close();}
});
test('tanpa batas harian: pengaman konkurensi tetap — job ketiga yang masih terbuka ditolak VIDEO_ACCOUNT_FULL',async()=>{
 // Mode managed (konsol live): 2 job terbuka = penuh. Setelah satu job
 // dibatalkan, slot terbuka lagi — batasnya konkurensi, bukan harian.
 const MODEL_S='seedance2.5-S（全参考）';
 const root=await mkdtemp(join(tmpdir(),'ds-video-nodaily-'));
 try{
  const keys=createEncryptedKeyPools({file:join(root,'pool.enc.json'),key:randomBytes(32).toString('base64')});
  await keys.add({group:'video',provider:'hubmodel',label:'Hubmodel test',secret:'hubmodel-local-fake-key-for-test'});
  const catalogFetch=async()=>Response.json({data:[{id:MODEL_S}]});
  const ledger={canSend:()=>true,hold(){},release(){},settle(){},lotForOwner:()=>null};
  const engine=createVideoEngine({root:join(root,'jobs'),keyPool:keys,managed:true,creditLedger:ledger,
   priceVideo:()=>({unitPrice:'0.35',blockSize:1,basis:'per-second',source:'test'}),
   catalogFetch,enabled:true,capabilityVerified:true});
  await engine.init();
  await engine.configure({provider:'hubmodel',mode:'manual',manual:'hubmodel',limit:1,priority:1,enabled:true,quote:50000,credit:200000,revision:engine.control().revision});
  const prompt=n=>({model:MODEL_S,mode:'text_to_video',prompt:'Klip uji konkurensi nomor '+n,ratio:'9:16',resolution:'720p',duration:5,assets:[]});
  const j1=await engine.submit({input:prompt(1),consent:'I_ACCEPT_PROVIDER_CHARGES'});
  const j2=await engine.submit({input:prompt(2),consent:'I_ACCEPT_PROVIDER_CHARGES'});
  assert.equal(j1.status,'waiting');assert.equal(j2.status,'waiting');
  await assert.rejects(engine.submit({input:prompt(3),consent:'I_ACCEPT_PROVIDER_CHARGES'}),{code:'VIDEO_ACCOUNT_FULL'});
  await engine.cancel(j1.id,'local-admin');
  const j3=await engine.submit({input:prompt(3),consent:'I_ACCEPT_PROVIDER_CHARGES'});
  assert.equal(j3.status,'waiting');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('uncertain submit leaves a durable, non-retryable task',async()=>{
 let hits=0;const fetchImpl=async(url,opts)=>{hits++;if(String(url).endsWith('/v1/models'))return catalogFetch();throw Error('network lost after provider accepted');};
 const t=await make({fetchImpl});
 try{const j=await t.engine.submit({input,consent:'I_ACCEPT_PROVIDER_CHARGES'});assert.equal(j.status,'submission_unknown');assert.equal(hits,2);await assert.rejects(t.engine.check(j.id),{code:'VIDEO_MANUAL_RECONCILIATION_REQUIRED'});assert.equal(hits,2);}finally{await t.close();}
});
test('never download URLs without an explicitly approved HTTPS host',()=>{
 assert.equal(approvedVideoResultUrl('https://cdn.example.com/video.mp4?sig=x',['cdn.example.com']).hostname,'cdn.example.com');
 for(const u of ['http://cdn.example.com/x.mp4','https://127.0.0.1/x.mp4','https://localhost/x.mp4','https://cdn.example.com.attacker.net/x.mp4'])assert.throws(()=>approvedVideoResultUrl(u,['cdn.example.com']));
});
