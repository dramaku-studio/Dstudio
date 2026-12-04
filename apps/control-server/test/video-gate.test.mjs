import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,createHash} from 'node:crypto';
import {createEncryptedKeyPools} from '../../../packages/security/src/key-pools.mjs';
import {openCredits} from '../credit-ledger.mjs';
import {createVideoEngine} from '../video-engine.mjs';
import {createVideoGate} from '../video-gate.mjs';

// Tugas 5.1 — One Gate server. Prinsip (R3): urutan cek dan kode error
// HARUS sama persis dengan gate inline di videoEngine.submit() hari ini.
// Tes urutan: dua prekondisi gagal sekaligus -> yang dikembalikan adalah
// cek yang LEBIH AWAL (bukan urutan tabel 8 cek di spec — tabel itu urutan
// tampil panel; eksekusi menempatkan konfirmasi SEBELUM prepare, dan
// route/kunci/saldo SESUDAH prepare, di dalam serial).
const bad=(code,status=422)=>Object.assign(new Error(code),{code,status});
const MODEL_S='seedance2.5-S（全参考）';
const VALID_INPUT={model:MODEL_S,mode:'text_to_video',prompt:'A smooth aerial orbit around a lighthouse in fog',duration:5,resolution:'720p',ratio:'9:16',assets:[]};
const PLAN={provider:'hubmodel',model:MODEL_S,input:{...VALID_INPUT},requestHash:'req-hash-1'};
const ESTIMATE=4799; // S 5 dtk: 0,35 x 5 x Rp2.742 = Rp4.799
const intentHashFor=(input)=>createHash('sha256').update(JSON.stringify([
 input?.model,input?.mode,input?.prompt,input?.promptLanguage??'id',
 input?.resolution,input?.ratio,input?.duration,input?.generateAudio,
 input?.watermark,input?.draft,input?.seed,
 input?.assets?.map(r=>[r.assetId,r.role]),
])).digest('hex');
const clipKeyFor=(ownerId,projectId,input)=>createHash('sha256').update(JSON.stringify([
 ownerId,projectId,input.prompt,input.duration,
 input.assets.map(r=>[r.assetId,r.role]),
])).digest('hex');

function makeGate(overrides={}){
  const jobs=overrides.jobs??[];
  const route={id:'hubmodel',enabled:true,contractReady:true,credit:200000,quote:50000,...(overrides.route??{})};
  const routes=overrides.routes??{hubmodel:route};
  const ledger=overrides.creditLedger??{balance:()=>({available:100000,held:0,spent:0}),hold(){},release(){}};
  let prepareCalls=0;
  const prepare=overrides.prepare??(async()=>{prepareCalls++;return PLAN;});
  const gate=createVideoGate({
    prepare,
    keyPool:overrides.keyPool??{preview:async()=>({selected:{id:'key-1'}})},
    creditLedger:ledger,
    estimateFor:overrides.estimateFor??(()=>ESTIMATE),
    checkDispatch:overrides.checkDispatch??(()=>{}),
    enabled:overrides.enabled??true,
    capabilityVerified:overrides.capabilityVerified??true,
    managed:overrides.managed??true,
    control:()=>({mode:'manual',manual:'hubmodel',routes}),
    jobs:()=>jobs,
  });
  return {gate,jobs,route,ledger,prepareCalls:()=>prepareCalls};
}
const request=(overrides={})=>({
  input:{...VALID_INPUT},consent:'I_ACCEPT_PROVIDER_CHARGES',
  source:'local_generation',ownerId:'local-admin',projectId:null,
  ...overrides,
});
const openJob=(overrides={})=>({id:randomBytes(12).toString('hex'),ownerId:'local-admin',projectId:null,source:'local_generation',status:'waiting',requestHash:'other-hash',clipKey:'other-clip',quote:100,released:false,...overrides});

test('5.1 gate lolos: semua cek hijau, tanpa job/hold/panggilan provider',async()=>{
  // prepare ASLI engine (model S — compileVideo saja, tanpa fetch) +
  // fetchImpl yang melempar: bila gate memanggil provider, tes ini gagal.
  let fetchCalls=0;
  const root=await mkdtemp(join(tmpdir(),'ds-gate-pass-'));
  try{
    const keys=createEncryptedKeyPools({file:join(root,'pool.enc.json'),key:randomBytes(32).toString('base64')});
    await keys.add({group:'video',provider:'hubmodel',label:'Hubmodel test',secret:'hubmodel-local-fake-key-for-test'});
    const engine=createVideoEngine({root:join(root,'jobs'),keyPool:keys,managed:false,
      priceVideo:()=>({unitPrice:'0.35',blockSize:1,basis:'per-second',source:'test'}),
      fetchImpl:async()=>{fetchCalls++;throw Error('provider must not be called by the gate');},
      catalogFetch:async()=>Response.json({data:[{id:MODEL_S}]}),
      enabled:true,capabilityVerified:true});
    await engine.init();
    let holdCalls=0;
    const {gate,jobs}=makeGate({
      prepare:(input,opts)=>engine.prepare(input,undefined,opts),
      estimateFor:(p,m,s)=>engine.estimateFor(p,m,s),
      managed:false,
      creditLedger:{balance:()=>({available:100000,held:0,spent:0}),hold(){holdCalls++;},release(){}},
    });
    const result=await gate.check(request());
    assert.equal(result.ok,true);
    assert.equal(result.provider,'hubmodel');
    assert.equal(result.plan.model,MODEL_S);
    assert.equal(result.estimate,ESTIMATE);
    assert.equal(result.quote,ESTIMATE);
    assert.match(result.clipKey,/^[a-f0-9]{64}$/);
    assert.match(result.intentHash,/^[a-f0-9]{64}$/);
    assert.equal(jobs.length,0,'check() tidak boleh membuat job');
    assert.equal(holdCalls,0,'check() tidak boleh hold dana');
    assert.equal(fetchCalls,0,'check() tidak boleh memanggil provider');
    // Panggilan kedua (penjaga TOCTOU di dalam serial) memakai plan yang
    // sudah dihitung — prepare tidak jalan dua kali.
    const again=await gate.check({...request(),plan:result.plan});
    assert.equal(again.ok,true);
    assert.equal(again.quote,ESTIMATE);
  }finally{await rm(root,{recursive:true,force:true});}
});

// Tiap prekondisi gagal SENDIRI -> kode yang sama seperti sebelum konsolidasi.
const singleCases=[
  ['sumber tidak dikenal', {}, 'VIDEO_SOURCE_INVALID', {source:'nope'}],
  ['video dimatikan', {enabled:false}, 'VIDEO_VIDEO_DISABLED'],
  ['profil belum terverifikasi', {capabilityVerified:false}, 'VIDEO_MODEL_PROFILE_UNVERIFIED'],
  ['tanpa konfirmasi biaya', {}, 'VIDEO_COST_CONSENT_REQUIRED', {consent:'NO'}],
  ['actionId cacat', {}, 'VIDEO_ACTION_INVALID', {actionId:'x'}],
  ['prepare: prompt tidak valid', {prepare:async()=>{throw bad('INVALID_PROMPT');}}, 'INVALID_PROMPT'],
  ['prepare: tag tidak terikat', {prepare:async()=>{throw bad('VIDEO_TAG_UNBOUND');}}, 'VIDEO_TAG_UNBOUND'],
  ['prepare: model tidak tersedia', {prepare:async()=>{throw bad('VIDEO_MODEL_NOT_AVAILABLE',409);}}, 'VIDEO_MODEL_NOT_AVAILABLE'],
  ['prepare: referensi lokal tanpa URL publik', {prepare:async()=>{throw bad('VIDEO_LOCAL_ASSETS_NEED_PUBLIC_REFERENCE');}}, 'VIDEO_LOCAL_ASSETS_NEED_PUBLIC_REFERENCE'],
  ['expectedRequestHash berubah', {}, 'VIDEO_REQUEST_CHANGED', {expectedRequestHash:'hash-lain'}],
  ['tidak ada route', {routes:{}}, 'VIDEO_ROUTE_DISABLED'],
  ['route dimatikan', {route:{enabled:false}}, 'VIDEO_ROUTE_DISABLED'],
  ['expectedQuote berubah', {}, 'VIDEO_QUOTE_CHANGED', {expectedQuote:1}],
  ['tidak ada key aktif', {keyPool:{preview:async()=>({selected:null})}}, 'VIDEO_NO_ACTIVE_KEY'],
  ['duplikat unmanaged', {managed:false,checkDispatch:()=>{throw bad('VIDEO_DUPLICATE_JOB',409);}}, 'VIDEO_DUPLICATE_JOB'],
  ['riwayat penuh (unmanaged)', {managed:false,jobs:Array.from({length:500},()=>openJob())}, 'VIDEO_HISTORY_FULL'],
  ['slot akun penuh (2 job terbuka)', {jobs:[openJob(),openJob()]}, 'VIDEO_ACCOUNT_FULL'],
  ['kredit route kurang', {route:{credit:100}}, 'VIDEO_BUDGET_REQUIRED'],
  ['saldo operator kurang', {creditLedger:{balance:()=>({available:100,held:0,spent:0}),hold(){},release(){}}}, 'CREDIT_INSUFFICIENT'],
];
for(const [name,gateOverrides,code,reqOverrides] of singleCases){
  test(`5.1 satu prekondisi gagal: ${name} -> ${code}`,async()=>{
    const {gate}=makeGate(gateOverrides);
    await assert.rejects(gate.check(request(reqOverrides)),{code});
  });
}
test('5.1 satu prekondisi gagal: komitmen klip > plafon -> VIDEO_CLIP_BUDGET',async()=>{
  const {gate,jobs}=makeGate({});
  jobs.push(openJob({clipKey:clipKeyFor('local-admin',null,VALID_INPUT),quote:46000}));
  // 46.000 + 4.799 = 50.799 > 50.000.
  await assert.rejects(gate.check(request()),{code:'VIDEO_CLIP_BUDGET'});
});
test('5.1 idempotent: replay / prior / duplikat terbuka mengembalikan job lama',async()=>{
  const {gate,jobs}=makeGate({});
  const actionId='action-1234567890abcdef';
  const replay=openJob({actionId,intentHash:intentHashFor(VALID_INPUT)});
  jobs.push(replay);
  const viaReplay=await gate.check(request({actionId}));
  assert.equal(viaReplay.duplicate.id,replay.id);
  jobs.length=0;
  const dup=openJob({requestHash:PLAN.requestHash});
  jobs.push(dup);
  const viaDup=await gate.check(request());
  assert.equal(viaDup.duplicate.id,dup.id);
});

// Tes URUTAN: dua prekondisi gagal -> cek yang LEBIH AWAL menang.
const orderCases=[
  ['konfirmasi SEBELUM prepare (cek 8 tabel sebelum cek 4)', {consent:'NO',prepare:async()=>{throw bad('INVALID_PROMPT');}}, 'VIDEO_COST_CONSENT_REQUIRED'],
  ['sumber SEBELUM video dimatikan', {enabled:false}, 'VIDEO_SOURCE_INVALID', {source:'nope'}],
  ['video dimatikan SEBELUM profil', {enabled:false,capabilityVerified:false}, 'VIDEO_VIDEO_DISABLED'],
  ['profil SEBELUM konfirmasi', {capabilityVerified:false,consent:'NO'}, 'VIDEO_MODEL_PROFILE_UNVERIFIED'],
  ['konfirmasi SEBELUM actionId', {consent:'NO',actionId:'x'}, 'VIDEO_COST_CONSENT_REQUIRED'],
  ['replay SEBELUM prepare', {prepare:async()=>{throw bad('INVALID_PROMPT');}}, 'VIDEO_REQUEST_CHANGED', {actionId:'action-1234567890abcdef',jobs:[openJob({actionId:'action-1234567890abcdef',intentHash:'tidak-cocok'})]}],
  ['prepare SEBELUM route dimatikan', {prepare:async()=>{throw bad('INVALID_PROMPT');},route:{enabled:false}}, 'INVALID_PROMPT'],
  ['requestHash SEBELUM route dimatikan', {route:{enabled:false}}, 'VIDEO_REQUEST_CHANGED', {expectedRequestHash:'hash-lain'}],
  ['route tidak ada SEBELUM quote berubah', {routes:{}}, 'VIDEO_ROUTE_DISABLED', {expectedQuote:1}],
  ['quote SEBELUM key tidak ada', {keyPool:{preview:async()=>({selected:null})}}, 'VIDEO_QUOTE_CHANGED', {expectedQuote:1}],
  ['route dimatikan SEBELUM key tidak ada', {route:{enabled:false},keyPool:{preview:async()=>({selected:null})}}, 'VIDEO_ROUTE_DISABLED'],
  ['key tidak ada SEBELUM duplikat unmanaged', {managed:false,keyPool:{preview:async()=>({selected:null})},checkDispatch:()=>{throw bad('VIDEO_DUPLICATE_JOB',409);}}, 'VIDEO_NO_ACTIVE_KEY'],
  ['slot penuh SEBELUM kredit route kurang', {jobs:[openJob(),openJob()],route:{credit:100}}, 'VIDEO_ACCOUNT_FULL'],
  ['kredit route SEBELUM plafon klip', {route:{credit:100}}, 'VIDEO_BUDGET_REQUIRED', {}],
  ['plafon klip SEBELUM saldo operator', {creditLedger:{balance:()=>({available:100,held:0,spent:0}),hold(){},release(){}}}, 'VIDEO_CLIP_BUDGET', {}],
];
for(const [name,gateOverrides,code,extra] of orderCases){
  test(`5.1 urutan: ${name} -> ${code}`,async()=>{
    const overrides={...gateOverrides};
    if(extra?.jobs)overrides.jobs=extra.jobs;
    if(name.includes('plafon klip SEBELUM saldo operator')){
      const {gate,jobs}=makeGate(overrides);
      jobs.push(openJob({clipKey:clipKeyFor('local-admin',null,VALID_INPUT),quote:46000}));
      await assert.rejects(gate.check(request()),{code});
      return;
    }
    const {gate}=makeGate(overrides);
    const reqOverrides={};
    if(extra?.actionId)reqOverrides.actionId=extra.actionId;
    if(extra?.expectedRequestHash)reqOverrides.expectedRequestHash=extra.expectedRequestHash;
    if(extra?.expectedQuote!==undefined)reqOverrides.expectedQuote=extra.expectedQuote;
    if(extra?.source)reqOverrides.source=extra.source;
    if(gateOverrides.consent)reqOverrides.consent=gateOverrides.consent;
    if(gateOverrides.actionId)reqOverrides.actionId=gateOverrides.actionId;
    await assert.rejects(gate.check(request(reqOverrides)),{code});
  });
}

// Tingkat engine: submit() memakai gate — gagal -> tanpa job, tanpa hold.
async function makeManagedEngine(t,operatorFunds){
  const root=await mkdtemp(join(tmpdir(),'ds-gate-engine-'));
  const keys=createEncryptedKeyPools({file:join(root,'pool.enc.json'),key:randomBytes(32).toString('base64')});
  await keys.add({group:'video',provider:'hubmodel',label:'Hubmodel test',secret:'hubmodel-local-fake-key-for-test'});
  const ledger=openCredits(join(root,'credits.sqlite'));
  ledger.fund({owner:'local-admin',kind:'allocation',amount:operatorFunds,reference:'gate-test-alloc-'+operatorFunds});
  const engine=createVideoEngine({root:join(root,'jobs'),keyPool:keys,managed:true,creditLedger:ledger,
    priceVideo:()=>({unitPrice:'0.35',blockSize:1,basis:'per-second',source:'test'}),
    catalogFetch:async()=>Response.json({data:[{id:MODEL_S}]}),
    fetchImpl:async()=>{throw Error('provider must not be called before gate passes');},
    enabled:true,capabilityVerified:true});
  await engine.init();
  await engine.configure({provider:'hubmodel',mode:'manual',manual:'hubmodel',limit:1,priority:1,enabled:true,quote:50000,credit:200000,revision:engine.control().revision});
  t.after(async()=>{ledger.close();await rm(root,{recursive:true,force:true});});
  return {engine,ledger,root};
}
test('5.1 engine: saldo operator kurang -> CREDIT_INSUFFICIENT, tanpa job, tanpa hold, kredit route utuh',async t=>{
  const {engine,ledger}=await makeManagedEngine(t,100);
  await assert.rejects(engine.submit({input:{...VALID_INPUT},consent:'I_ACCEPT_PROVIDER_CHARGES'}),{code:'CREDIT_INSUFFICIENT'});
  assert.equal((await engine.list()).jobs.length,0,'gate gagal tidak boleh membuat job');
  assert.equal(ledger.admin().usage.length,0,'gate gagal tidak boleh hold dana');
  assert.equal(engine.control().routes[0].credit,200000,'kredit route tidak boleh berkurang');
});
test('5.1 engine: saldo cukup -> submit jalan, hold = estimasi, kredit route berkurang',async t=>{
  const {engine,ledger}=await makeManagedEngine(t,100000);
  const job=await engine.submit({input:{...VALID_INPUT},consent:'I_ACCEPT_PROVIDER_CHARGES'});
  assert.equal(job.status,'waiting');
  // pub() tidak menyertakan quote — hold + kredit route adalah buktinya.
  assert.equal(engine.control().routes[0].credit,200000-ESTIMATE);
  assert.equal(ledger.admin().usage.length,1);
  assert.equal(ledger.admin().usage[0].cap,ESTIMATE);
});
test('5.1 engine: urutan di submit — tanpa konfirmasi + prompt rusak -> VIDEO_COST_CONSENT_REQUIRED',async t=>{
  const {engine,ledger}=await makeManagedEngine(t,100000);
  await assert.rejects(
    engine.submit({input:{...VALID_INPUT,prompt:''},consent:'NO'}),
    {code:'VIDEO_COST_CONSENT_REQUIRED'});
  assert.equal((await engine.list()).jobs.length,0);
  assert.equal(ledger.admin().usage.length,0);
});
