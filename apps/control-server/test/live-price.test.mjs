import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createLocalConsole} from '../server.mjs';
import {createEncryptedKeyPools} from '../../../packages/security/src/key-pools.mjs';
import {createVideoEngine} from '../video-engine.mjs';

// Patch live-price (2 Des 2026): hold = estimasi live model+durasi, bukan
// plafon Rp50.000. Nilai nyata dari mesin Mas (2 Des 2026 08:45 WIB):
// route hubmodel {quote:50000, credit:22261} — lot 22260 IDR + lot 6,66 CNY
// (Rp1). Estimasi Tes A: S 10 dtk = ¥0,35 x 10 x Rp2.742 = Rp9.597.
const MODEL_S='seedance2.5-S（全参考）';
const MODEL_ROUTE3='Seedance2.5 · 720P（全参考）';
const MODEL_STABLE='Seedance2.5 · 720P稳定（301按秒）';
const MODEL_LANCHI='seedance-2.5 · 720P · 澜驰B(¥7.5)';
const ALL_MODELS=[MODEL_ROUTE3,MODEL_STABLE,MODEL_LANCHI,MODEL_S];
const fixture=new URL('../../../fixtures/fixture-video.mp4',import.meta.url);
const rootDir=join(dirname(fileURLToPath(import.meta.url)),'..');
const loadSrc=name=>readFile(join(rootDir,name),'utf8');

async function harness(){
  const root=await mkdtemp(join(tmpdir(),'dramasaku-live-price-'));
  const clip=await readFile(fixture);
  const provider=async(url,opts={})=>{
    const u=new URL(url);
    if(u.pathname.endsWith('/models'))return Response.json({data:ALL_MODELS.map(id=>({id}))});
    if(u.hostname==='cdn.example.test')return new Response(clip,{headers:{'content-type':'video/mp4','content-length':String(clip.length)}});
    if(opts.method==='POST')return Response.json({id:'task_hub_1'});
    if(u.hostname==='huatianli.cc')return Response.json({status:'completed',url:'https://cdn.example.test/out.mp4'});
    return Response.json({status:'completed'});
  };
  const app=createLocalConsole({port:44000+Math.floor(Math.random()*9000),managedVideo:true,
    adminToken:'test-live-price-admin-token-12345',vaultKey:randomBytes(32).toString('base64'),
    vaultFile:join(root,'secret.enc.json'),videoEnabled:true,videoCapabilityVerified:true,
    videoFetchImpl:provider,videoMediaHosts:['cdn.example.test'],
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
  const login=await call('/api/login','POST',{token:'test-live-price-admin-token-12345'});
  assert.equal(login.status,200);
  const close=async()=>{
    await new Promise(resolve=>app.server.close(resolve));
    await app.videoEngine.close();
    await rm(root,{recursive:true,force:true});
  };
  return {app,call,close};
}

function previewInput(model,duration){
  return {model,mode:'text_to_video',prompt:'Uji harga live: satu klip pendek.',ratio:'9:16',resolution:'720p',duration,assets:[]};
}

test('live-price: kredit route Rp22.261 (nilai nyata Mas) + estimasi S 10 dtk Rp9.597 -> status enabled, submit lolos, hold Rp9.597',async t=>{
  const h=await harness();
  t.after(h.close);
  await h.app.keyPools.add({label:'Hubmodel mock',provider:'hubmodel',group:'video',secret:'mock-hubmodel-key'});
  // Dua lot persis seperti di mesin Mas: 22260 IDR + 6,66 CNY (pokok Rp1).
  assert.equal((await h.call('/api/credits/lot','POST',{provider:'hubmodel',unit:'IDR',units:22260,principal:22260,fee:0,reference:'HUBMODEL-QA-22260-IDR'})).status,200);
  assert.equal((await h.call('/api/credits/lot','POST',{provider:'hubmodel',unit:'CNY',units:6.66,principal:1,fee:0,reference:'HUBMODEL-QA-666-CNY'})).status,200);
  const lots=(await h.call('/api/credits/lots')).data.lots;
  assert.equal(lots.find(l=>l.reference==='HUBMODEL-QA-22260-IDR').remainingRp,22260);
  assert.equal(lots.find(l=>l.reference==='HUBMODEL-QA-666-CNY').remainingRp,1);
  // Sync Deposit -> sisa anggaran route = 22261 (bukan Rp1 lagi).
  const control=(await h.call('/api/video-control')).data;
  assert.equal(control.routes.find(r=>r.id==='hubmodel').credit,22261);
  assert.equal((await h.call('/api/credits/fund','POST',{owner:'local-admin',kind:'topup',amount:22261,reference:'ACC-qa-22261'})).status,200);
  assert.equal((await h.call('/api/credits/me')).data.available,22261);
  // Control persis mesin Mas: quote (plafon) tetap 50000, kredit 22261.
  const revision=(await h.call('/api/video-control')).data.revision;
  const configured=await h.call('/api/video-control','POST',{provider:'hubmodel',manual:'hubmodel',mode:'manual',priority:1,limit:1,enabled:true,quote:50000,credit:22261,revision});
  assert.equal(configured.status,200,JSON.stringify(configured.data));
  // (a1) Status: route lolos gate estimasi termurah (S 5 dtk Rp4.799),
  // bukan lagi gate quote Rp50.000 — tombol Hasilkan terbuka.
  const status=(await h.call('/api/video/status')).data;
  assert.equal(status.enabled,true,'status harus enabled dengan kredit 22261');
  assert.ok(status.availableModels.includes(MODEL_S),'S harus ada di availableModels');
  assert.equal(status.activeProvider,'hubmodel');
  // (c) Preview: estimasi berubah mengikuti model + durasi; quote tetap plafon.
  for(const [model,duration,estimate] of [
    [MODEL_S,5,4799],[MODEL_S,10,9597],[MODEL_S,30,28791],
    [MODEL_ROUTE3,10,12833],[MODEL_ROUTE3,30,38498],
    [MODEL_STABLE,30,35372],[MODEL_LANCHI,10,20565],[MODEL_LANCHI,30,20565],
  ]){
    const preview=await h.call('/api/video/preview','POST',previewInput(model,duration));
    assert.equal(preview.status,200,model+' '+duration+' dtk: '+JSON.stringify(preview.data));
    assert.equal(preview.data.estimate,estimate,model+' '+duration+' dtk');
    assert.equal(preview.data.quote,50000,model+' '+duration+' dtk: quote tetap plafon');
  }
  // Model Otomatis ikut gate estimasi: kandidat pertama Route 3, 10 dtk.
  const auto=await h.call('/api/video/preview','POST',previewInput('dramasaku-seedance-2.5',10));
  assert.equal(auto.status,200,JSON.stringify(auto.data));
  assert.equal(auto.data.model,MODEL_ROUTE3);
  assert.equal(auto.data.estimate,12833);
  // (a2) Submit dengan expectedQuote = estimasi (bukan plafon) lolos.
  const submit=await h.call('/api/video/submit','POST',{input:previewInput(MODEL_S,10),consent:'I_ACCEPT_PROVIDER_CHARGES',expectedQuote:9597});
  assert.equal(submit.status,201,JSON.stringify(submit.data));
  const id=submit.data.job.id;
  // Hold = estimasi: usage cap Rp9.597, ditahan Rp9.597, sisa Rp12.664.
  const admin=(await h.call('/api/credits/admin')).data;
  assert.equal(admin.usage.find(u=>u.job===id).cap,9597);
  const me=(await h.call('/api/credits/me')).data;
  assert.equal(me.held,9597);
  assert.equal(me.available,12664);
  assert.equal((await h.call('/api/video-control')).data.routes.find(r=>r.id==='hubmodel').credit,12664);
  // Plafon lama (expectedQuote 50000) kini ditolak sebagai quote berubah.
  const stale=await h.call('/api/video/submit','POST',{input:previewInput(MODEL_S,10),consent:'I_ACCEPT_PROVIDER_CHARGES',expectedQuote:50000});
  assert.equal(stale.status,409);
  assert.equal(stale.data.error,'VIDEO_QUOTE_CHANGED');
  // Job jalan sampai selesai; settle terukur dari durasi fixture (2 dtk).
  // Catatan: lot 00 (6,66 CNY pokok Rp1) membuat biaya terukur membulat
  // ke Rp0 di setup ini (anomali lot lama, bukan live-price) — yang
  // diasersi di sini adalah konservasi saldo; angka Rp1.919 dicakup
  // video-autosettle.test.mjs dengan lot CNY yang benar.
  await h.app.videoEngine.pump();
  const job=await h.app.videoEngine.check(id);
  assert.equal(job.status,'ready');
  assert.equal(job.needsSettlement,false);
  const done=(await h.call('/api/credits/me')).data;
  assert.equal(done.held,0);
  assert.equal(done.available+done.spent,22261);
});

test('live-price: estimasi > plafon Rp50.000 ditolak; kredit < estimasi ditolak',async t=>{
  const root=await mkdtemp(join(tmpdir(),'ds-live-price-engine-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const keys=createEncryptedKeyPools({file:join(root,'pool.enc.json'),key:randomBytes(32).toString('base64')});
  await keys.add({group:'video',provider:'hubmodel',label:'Hubmodel test',secret:'hubmodel-local-fake-key-for-test'});
  const catalogFetch=async()=>Response.json({data:[{id:MODEL_S}]});
  const holds=[];
  const ledger={canSend:()=>true,hold:(job,owner,spec,approved)=>{holds.push({job,approved,cap:spec.videoCap});},release(){},settle(){},lotForOwner:()=>null};
  // Tarif sengaja mahal: ¥2/dtk — S 30 dtk = Rp164.520 (> plafon).
  const engine=createVideoEngine({root:join(root,'jobs'),keyPool:keys,managed:true,creditLedger:ledger,
    priceVideo:()=>({unitPrice:'2',blockSize:1,basis:'per-second',source:'test'}),
    catalogFetch,enabled:true,capabilityVerified:true});
  await engine.init();
  assert.equal(engine.estimateFor('hubmodel',MODEL_S,10),54840);
  assert.equal(engine.estimateFor('hubmodel',MODEL_S,30),164520);
  assert.equal(engine.minEstimate('hubmodel'),21936,'Route 3 4 dtk termurah');
  const input=previewInput(MODEL_S,30);
  // (b1) Kredit besar tapi estimasi > plafon -> VIDEO_CLIP_BUDGET.
  await engine.configure({provider:'hubmodel',mode:'manual',manual:'hubmodel',limit:1,priority:1,enabled:true,quote:50000,credit:200000,revision:engine.control().revision});
  await assert.rejects(engine.submit({input,consent:'I_ACCEPT_PROVIDER_CHARGES',expectedQuote:164520}),{code:'VIDEO_CLIP_BUDGET'});
  // (b2) Estimasi di bawah plafon tapi di atas kredit -> VIDEO_BUDGET_REQUIRED.
  await engine.configure({provider:'hubmodel',mode:'manual',manual:'hubmodel',limit:1,priority:1,enabled:true,quote:50000,credit:22261,revision:engine.control().revision});
  await assert.rejects(engine.submit({input:previewInput(MODEL_S,5),consent:'I_ACCEPT_PROVIDER_CHARGES',expectedQuote:27420}),{code:'VIDEO_BUDGET_REQUIRED'});
  assert.equal(holds.length,0,'tidak ada hold pada submit yang ditolak');
});

test('live-price: tombol + dialog memakai estimasi apa adanya (tanpa "maks.")',async ()=>{
  const credits=await loadSrc('credits.js');
  // quoted() menulis estimasi tanpa "maks." bila isEstimate=true.
  assert.match(credits,/function quoted\(button,amount,isEstimate=false\)/);
  assert.match(credits,/isEstimate\?''\:words\('maks\. ','max\. '\)/);
  // buttons(): estimasi per-detik x durasi terpilih, flat = estimasi offer.
  assert.match(credits,/Math\.round\(o\.estimateCny\*selectedVideoSeconds\(o,secondsEl\)\*o\.idrPerCny\)/);
  // authorize(): dialog "Tahan RpX" — bukan "Tahan maksimal RpX".
  assert.match(credits,/quoted\(action,quote\.cap,true\)/);
  assert.match(credits,/'Tahan '\+fmt\(quote\.cap\)/);
  assert.doesNotMatch(credits,/'Tahan maksimal '/);
  const app=await loadSrc('app.js');
  assert.match(app,/quoted\('sd-live',plan\.estimate\?\?plan\.quote,plan\.estimate!=null\)/);
  assert.match(app,/plan\.estimate!=null\?' · tahan Rp'\+plan\.estimate\.toLocaleString\('id-ID'\)/);
  assert.match(app,/expectedQuote:plan\.estimate\?\?plan\.quote/);
  const motion=await loadSrc('motion-studio.js');
  assert.match(motion,/quoted\("motion-generate", preview\.estimate \?\? preview\.quote, preview\.estimate != null\)/);
  assert.match(motion,/expectedQuote: preview\.estimate \?\? preview\.quote/);
  const workflow=await loadSrc('workflow.js');
  assert.match(workflow,/quoted\("wf-send", quote\.estimate \?\? quote\.quote, quote\.estimate != null\)/);
  assert.match(workflow,/expectedQuote: quote\.estimate \?\? quote\.quote/);
});

test('live-price: status gagal dimuat menulis pesan jelas, hint awal netral',async ()=>{
  const app=await loadSrc('app.js');
  assert.match(app,/sdText\('sd-live-status','Status video gagal dimuat: '\+e\.message\+'\. Klik Muat ulang\.'\)/);
  const ui=await loadSrc('ui.html');
  assert.match(ui,/<p class="simple-operator-message" id="sd-live-status" role="status">Memuat status video…<\/p>/);
  assert.doesNotMatch(ui,/Periksa koneksi Hubmodel untuk memulai/);
});
