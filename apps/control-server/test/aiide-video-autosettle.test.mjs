import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createLocalConsole} from '../server.mjs';

// Item E (auto-settle) — mock transport saja, TIDAK ADA POST ke provider.
// Model S Hubmodel: ¥0,35/dtk (katalog live, terbukti Tes 02). Fixture MP4
// berdurasi 2 detik (FFprobe) -> biaya aktual 2 dtk x ¥0,35 = ¥0,70.
// Lot 30 CNY pokok Rp82.260 (kurs Rp2.742): pro-rata Rp = 1.919.
// ACC Rp50.000 -> sisa lot 11,765135 CNY (Rp32.260).
const MODEL_S='seedance2.5-S（全参考）';
const MODEL_A='dreamina-seedance-2-5-hc';
const fixture=new URL('../../../fixtures/fixture-video.mp4',import.meta.url);

async function harness(){
  const root=await mkdtemp(join(tmpdir(),'aragi-autosettle-'));
  const clip=await readFile(fixture);
  let mode='completed';
  const provider=async(url,opts={})=>{
    const u=new URL(url);
    if(u.pathname.endsWith('/models')){
      const id=u.hostname==='huatianli.cc'?MODEL_S:MODEL_A;
      return Response.json({data:[{id}]});
    }
    if(u.hostname==='cdn.example.test')
      return new Response(clip,{headers:{'content-type':'video/mp4','content-length':String(clip.length)}});
    if(opts.method==='POST')
      return Response.json({id:u.hostname==='huatianli.cc'?'task_hub_1':'task_aiide_1'});
    if(u.pathname.endsWith('/content'))
      return new Response(clip,{headers:{'content-type':'video/mp4','content-length':String(clip.length)}});
    if(mode==='failed')
      return Response.json({status:'failed',error:{message:'mock provider failure'}});
    if(u.hostname==='huatianli.cc')
      return Response.json({status:'completed',url:'https://cdn.example.test/out.mp4'});
    if(u.hostname==='api.aiide.com')
      return Response.json({status:'completed',data:{video_url:'https://cdn.example.test/out.mp4'}});
    return Response.json({status:'completed'});
  };
  const app=createLocalConsole({port:44000+Math.floor(Math.random()*9000),managedVideo:true,
    adminToken:'test-autosettle-admin-token-123456',vaultKey:randomBytes(32).toString('base64'),
    vaultFile:join(root,'secret.enc.json'),aiideVideoEnabled:true,aiideVideoCapabilityVerified:true,
    aiideVideoFetchImpl:provider,aiideMediaHosts:['cdn.example.test'],
    channelFetch:provider,keyTestFetchImpl:provider,channelMediaHosts:{hubmodel:['cdn.example.test']}});
  await app.listen();
  const base=`http://127.0.0.1:${app.server.address().port}`;
  let cookie='',csrf='';
  async function call(path,method='GET',body){
    const r=await fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),origin:base,
      ...(method!=='GET'?{'x-dramasaku-csrf':csrf,'content-type':'application/json'}:{})},
      body:method==='GET'?undefined:JSON.stringify(body||{})});
    const set=r.headers.get('set-cookie');
    if(set?.startsWith('ds_session='))cookie=set.split(';')[0];
    const data=await r.json().catch(()=>({}));
    if(data.csrf)csrf=data.csrf;
    return {status:r.status,data};
  }
  const login=await call('/api/login','POST',{token:'test-autosettle-admin-token-123456'});
  assert.equal(login.status,200);
  const close=async()=>{
    await new Promise(resolve=>app.server.close(resolve));
    await app.aiideVideo.close();
    await rm(root,{recursive:true,force:true});
  };
  return {app,call,close,setMode:m=>{mode=m}};
}

async function hubmodelFunded(h){
  await h.app.keyPools.add({label:'Hubmodel mock',provider:'hubmodel',group:'video',secret:'mock-hubmodel-key'});
  assert.equal((await h.call('/api/credits/lot','POST',{provider:'hubmodel',unit:'CNY',units:30,principal:82260,fee:0,reference:'HUBMODEL-QA-30CNY'})).status,200);
  const lots=(await h.call('/api/credits/lots')).data.lots;
  assert.equal(lots.length,1);
  const lot=lots[0];
  assert.equal(lot.remainingCny,30);
  assert.equal((await h.call('/api/credits/request','POST',{id:'req-qa-50000',amount:50000})).status,201);
  assert.equal((await h.call('/api/credits/fund','POST',{owner:'local-admin',kind:'topup',amount:50000,reference:'ACC-qa-50000',related:'req-qa-50000',lot:lot.id})).status,200);
  const after=(await h.call('/api/credits/lots')).data.lots[0];
  assert.equal(after.remainingRp,32260);
  return lot;
}

async function configure(h,provider,quote,credit){
  const revision=(await h.call('/api/video-control')).data.revision;
  const res=await h.call('/api/video-control','POST',{provider,manual:provider,mode:'manual',priority:1,limit:1,enabled:true,quote,credit,revision});
  assert.equal(res.status,200,res.data?.error||'');
  return res.data;
}

function submitInput(model,duration=10,resolution='720p'){
  return {model,mode:'text_to_video',prompt:'Uji auto-settle: satu klip pendek.',ratio:'9:16',resolution,duration,assets:[]};
}

async function runJob(h,input,expectedQuote){
  const submit=await h.call('/api/aiide-video/submit','POST',{input,consent:'I_ACCEPT_PROVIDER_CHARGES',expectedQuote});
  assert.equal(submit.status,201,JSON.stringify(submit.data));
  const id=submit.data.job.id;
  await h.app.aiideVideo.pump();
  const job=await h.app.aiideVideo.check(id);
  return {id,job};
}

test('auto-settle: sukses + MP4 terverifikasi -> settle measured, sisa hold dilepas',async t=>{
  const h=await harness();
  t.after(h.close);
  const lot=await hubmodelFunded(h);
  await configure(h,'hubmodel',30000,32260);
  assert.equal((await h.call('/api/credits/me')).data.available,50000);
  const {id,job}=await runJob(h,submitInput(MODEL_S),30000);
  assert.equal(job.status,'ready');
  assert.equal(Math.round(job.mediaDuration),2);
  assert.equal(job.needsSettlement,false);
  assert.equal(job.settleError,null);
  const me=(await h.call('/api/credits/me')).data;
  assert.equal(me.held,0);
  assert.equal(me.spent,1919);
  assert.equal(me.available,48081);
  const admin=(await h.call('/api/credits/admin')).data;
  const row=admin.usage.find(u=>u.job===id);
  assert.equal(row.state,'settled');
  assert.equal(row.method,'measured');
  assert.equal(row.evidence,'task_hub_1');
  assert.equal(row.lot,lot.id);
  assert.equal(row.units,700000);
  assert.equal(row.actual,1919);
  assert.equal(row.charged,1919);
  assert.equal(row.measurement,JSON.stringify({quantity:2,unitPrice:'0.35',blockSize:1}));
  assert.equal(row.needsSettlement,false);
  const lots=(await h.call('/api/credits/lots')).data.lots[0];
  assert.equal(lots.remainingRp,30341);
  // Idempotensi: settle ulang dengan bukti yang sama = no-op, saldo tetap.
  const again=await h.call('/api/credits/settle','POST',{job:id,method:'measured',evidence:'task_hub_1',lot:lot.id,quantity:2,unitPrice:'0.35',blockSize:1});
  assert.equal(again.status,200);
  assert.equal(again.data.balance.available,48081);
  assert.equal((await h.call('/api/credits/me')).data.spent,1919);
});

test('overrun: biaya aktual > cap -> status overrun + approve admin via settle',async t=>{
  const h=await harness();
  t.after(h.close);
  const lot=await hubmodelFunded(h);
  await configure(h,'hubmodel',500,32260);
  const {id,job}=await runJob(h,submitInput(MODEL_S),500);
  assert.equal(job.status,'ready');
  assert.equal(job.needsSettlement,false);
  const admin=(await h.call('/api/credits/admin')).data;
  const row=admin.usage.find(u=>u.job===id);
  assert.equal(row.state,'overrun');
  assert.equal(row.actual,1919);
  assert.equal(row.charged,null);
  const me=(await h.call('/api/credits/me')).data;
  assert.equal(me.held,500);
  assert.equal(me.available,49500);
  // Settle tanpa approve tetap overrun (tidak diam-diam menagih lebih).
  const keep=await h.call('/api/credits/settle','POST',{job:id,method:'measured',evidence:'task_hub_1',lot:lot.id,quantity:2,unitPrice:'0.35',blockSize:1});
  assert.equal(keep.status,200);
  assert.equal(keep.data.state,'overrun');
  assert.equal(keep.data.balance.available,49500);
  // Admin approve: hanya cap yang dibebankan ke user (selisih beban studio).
  const approved=await h.call('/api/credits/settle','POST',{job:id,method:'measured',evidence:'task_hub_1',lot:lot.id,quantity:2,unitPrice:'0.35',blockSize:1,approveOverrun:true});
  assert.equal(approved.status,200);
  assert.equal(approved.data.state,'settled');
  assert.equal(approved.data.charged,500);
  assert.equal(approved.data.balance.available,49500);
  assert.equal(approved.data.balance.held,0);
  assert.equal(approved.data.balance.spent,500);
});

test('provider gagal -> release() terpanggil, saldo kembali penuh',async t=>{
  const h=await harness();
  t.after(h.close);
  await hubmodelFunded(h);
  await configure(h,'hubmodel',30000,32260);
  const submit=await h.call('/api/aiide-video/submit','POST',{input:submitInput(MODEL_S),consent:'I_ACCEPT_PROVIDER_CHARGES',expectedQuote:30000});
  assert.equal(submit.status,201);
  const id=submit.data.job.id;
  assert.equal((await h.call('/api/credits/me')).data.held,30000);
  assert.equal((await h.call('/api/video-control')).data.routes.find(r=>r.id==='hubmodel').credit,2260);
  h.setMode('failed');
  await h.app.aiideVideo.pump();
  const job=await h.app.aiideVideo.check(id);
  assert.equal(job.status,'failed');
  const me=(await h.call('/api/credits/me')).data;
  assert.equal(me.held,0);
  assert.equal(me.spent,0);
  assert.equal(me.available,50000);
  const admin=(await h.call('/api/credits/admin')).data;
  assert.equal(admin.usage.find(u=>u.job===id).state,'released');
  assert.equal((await h.call('/api/video-control')).data.routes.find(r=>r.id==='hubmodel').credit,32260);
});

test('needs_settlement: provider tanpa tarif -> job terlihat di admin, settle manual jalan',async t=>{
  const h=await harness();
  t.after(h.close);
  await h.app.keyPools.add({label:'AIIDE mock',provider:'aiide',group:'video',secret:'mock-aiide-key'});
  assert.equal((await h.call('/api/credits/fund','POST',{owner:'local-admin',kind:'allocation',amount:100000,reference:'QA-alloc-aiide'})).status,200);
  await configure(h,'aiide',15000,90000);
  const {id,job}=await runJob(h,submitInput(MODEL_A,10,'480p'),15000);
  assert.equal(job.status,'ready');
  assert.equal(job.needsSettlement,true);
  assert.equal(job.settleError,'VIDEO_PRICE_UNAVAILABLE');
  const admin=(await h.call('/api/credits/admin')).data;
  const row=admin.usage.find(u=>u.job===id);
  assert.equal(row.state,'pending');
  assert.equal(row.needsSettlement,true);
  assert.equal(row.settleError,'VIDEO_PRICE_UNAVAILABLE');
  assert.equal((await h.call('/api/credits/me')).data.held,15000);
  const settled=await h.call('/api/credits/settle','POST',{job:id,method:'invoice',evidence:'task_aiide_1',rupiah:12000});
  assert.equal(settled.status,200);
  assert.equal(settled.data.state,'settled');
  assert.equal(settled.data.charged,12000);
  assert.equal(settled.data.balance.available,88000);
  assert.equal(settled.data.balance.held,0);
});
