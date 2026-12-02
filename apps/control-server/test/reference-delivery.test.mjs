import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request} from 'node:http';
import {referenceDelivery} from '../reference-delivery.mjs';
import {createLocalConsole} from '../server.mjs';
import {openCredits} from '../credit-ledger.mjs';
import {teamPassword} from '../team-password.mjs';

test('production media handoff serves only the signed asset until expiry or removal',async t=>{
 const root=await mkdtemp(join(tmpdir(),'dramasaku-ref-')),key=randomBytes(32),origin='https://studio.example.org';
 const port=41000+Math.floor(Math.random()*4000);
 await teamPassword(join(root,'team-password.json')).replace('Test-only9!');
 const posted=[];
 const mock=async(url,opts)=>{
  if(opts.method==='GET'&&url.endsWith('/models'))return Response.json({data:[{id:'seedance2.5-S（全参考）'}]});
  assert.equal(opts.method,'POST');posted.push(JSON.parse(opts.body));return Response.json({id:'mock_task'});
 };
 const app=createLocalConsole({port,managedVideo:true,keyTestFetchImpl:mock,channelFetch:mock,videoEnabled:true,videoCapabilityVerified:true,teamLogin:true,vaultKey:key,vaultFile:join(root,'vault'),adminToken:'test-local-admin-token-only',publicOrigin:origin});
 await app.listen();
 t.after(async()=>{await new Promise(r=>app.server.close(r));await app.videoEngine.close();await rm(root,{recursive:true,force:true});});
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAE/wIVQRMJtwAAAABJRU5ErkJggg==','base64');
 const a=await app.seedance.addAsset(bytes,'frame.png'),b=await app.seedance.addAsset(bytes,'other.png');
 const now=Date.now(),delivery=referenceDelivery(origin,key,app.seedance,()=>now);
 const url=delivery.resolve(a,true).providerReference,path=new URL(url).pathname;
 const input={model:'seedance2.5-S（全参考）',resolution:'720p',mode:'reference',ratio:'9:16',duration:10,prompt:'Frame @image1',assets:[{assetId:a.id,role:'reference_image'}]};
 const plan=await app.videoEngine.prepare(input);
 assert.deepEqual(plan.missingReferences,[]);assert.equal(plan.payload.prompt,'Frame @Image1');assert.equal(plan.payload.content[0].image_url.url,delivery.resolve(a).providerReference);
 function get(path,method='GET'){return new Promise((resolve,reject)=>{
  request({hostname:'127.0.0.1',port,path,method,headers:{host:new URL(origin).host}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,data:Buffer.concat(chunks)}));
  }).on('error',reject).end();
 });}
 assert.deepEqual((await get(path)).data,bytes);
 assert.deepEqual(await get(path,'HEAD'),{status:200,data:Buffer.alloc(0)});
 assert.equal((await get(path.replace(a.id,b.id))).status,404);
 assert.equal((await get(new URL(plan.payload.content[0].image_url.url).pathname)).status,404);
 const expired=referenceDelivery(origin,key,app.seedance,()=>now-7200000).resolve(a,true);
 assert.equal((await get(new URL(expired.providerReference).pathname)).status,404);
 const nearEnd=referenceDelivery(origin,key,app.seedance,()=>Date.parse(a.createdAt)+72*3600000-100).resolve(a,true);
 assert.equal(Number(new URL(nearEnd.providerReference).pathname.split('/').at(-2)),Date.parse(a.createdAt)+72*3600000);
 await app.keyPools.add({label:'Test key',group:'video',provider:'hubmodel',secret:'test-only-credential'});
 await app.videoEngine.configure({provider:'hubmodel',mode:'manual',manual:'hubmodel',limit:1,priority:1,enabled:true,quote:50000,credit:10000,revision:0});
 const ledger=openCredits(join(root,'internal-credit.sqlite'));
 try{ledger.fund({kind:'allocation',owner:'operator',amount:10000,reference:'test allocation'});}finally{ledger.close();}
 await app.videoEngine.submit({input,consent:'I_ACCEPT_PROVIDER_CHARGES',expectedRequestHash:plan.requestHash,expectedQuote:9597},null,'local_generation','operator');
 await app.videoEngine.pump();assert.equal(posted.length,1);assert.equal(posted[0].prompt,'Frame @Image1');
 assert.deepEqual((await get(new URL(posted[0].content[0].image_url.url).pathname)).data,bytes);
 await app.seedance.removeAsset(a.id,null);assert.equal((await get(path)).status,404);
});

for(const [model,imageField,extra,estimate] of [
 // Estimasi live 10 dtk per model (¥/dtk x 10 x Rp2.742; Lanchi B flat):
 // Route 3 ¥0,468 -> Rp12.833; Stable ¥0,43 -> Rp11.791; Lanchi B -> Rp20.565.
 ['Seedance2.5 · 720P（全参考）','images',{},12833],
 ['Seedance2.5 · 720P稳定（301按秒）','image_refs',{resolution:'720p'},11791],
 ['seedance-2.5 · 720P · 澜驰B(¥7.5)','image_refs',{resolution:'720p'},20565],
])test(`local Hubmodel pilot (${model}) submits all three references once and saves the returned MP4`,async t=>{
 const root=await mkdtemp(join(tmpdir(),'dramasaku-hubmodel-'));
 const port=43000+Math.floor(Math.random()*3000);
 const endpoint='https://huatianli.cc/v1/video/generations';
 const taskId='task_fixture_hubmodel';
 const resultUrl='https://cdn.example.org/output.mp4';
 const video=await readFile(new URL('../../../fixtures/fixture-video.mp4',import.meta.url));
 const posts=[];
 let polls=0;
 const mock=async(url,opts)=>{
  if(url===resultUrl){
   assert.ok(!new Headers(opts.headers).has('authorization'));
   return new Response(video,{headers:{'content-type':'video/mp4'}});
  }
  assert.equal(opts.headers.authorization,'Bearer test-only-hubmodel-key');
  if(url==='https://huatianli.cc/v1/models'&&opts.method==='GET')return Response.json({data:[{id:model}]});
  if(url===endpoint&&opts.method==='POST'){
   posts.push(JSON.parse(opts.body));
   return Response.json({task_id:taskId,status:'pending'},{status:202});
  }
  assert.equal(opts.method,'GET');
  assert.equal(url,endpoint+'/'+taskId);
  return Response.json(++polls===1
   ?{status:'processing',progress:40}
   :imageField==='images'?{status:'completed',data:[{url:resultUrl}]}:{status:'completed',url:resultUrl});
 };
 const app=createLocalConsole({
  port,managedVideo:true,keyTestFetchImpl:mock,channelFetch:mock,videoEnabled:true,videoCapabilityVerified:true,
  channelMediaHosts:{hubmodel:['cdn.example.org']},
  vaultKey:randomBytes(32),vaultFile:join(root,'vault'),adminToken:'test-local-admin-token-only',
 });
 await app.listen();
 t.after(async()=>{
  await new Promise(resolve=>app.server.close(resolve));
  await app.videoEngine.close();
  await rm(root,{recursive:true,force:true});
 });
 const frame=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAE/wIVQRMJtwAAAABJRU5ErkJggg==','base64');
 const audio=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc','-t','1','-f','mp3','pipe:1']);
 const assets=await Promise.all([
  app.seedance.addAsset(frame,'frame.png'),
  app.seedance.addAsset(audio,'dialogue.mp3'),
  app.seedance.addAsset(video,'movement.mp4'),
 ]);
 const refs=assets.map(asset=>({assetId:asset.id,role:'reference_'+asset.kind}));
 const input={model,resolution:'720p',mode:'reference',ratio:'9:16',duration:10,
  prompt:'Character @image1 follows @video1 and speaks to @audio1.',assets:refs};
 assert.equal((await app.videoEngine.prepare(input)).missingReferences.length,3);
 await assert.rejects(app.videoEngine.submit({input,consent:'I_ACCEPT_PROVIDER_CHARGES'}),{code:'VIDEO_LOCAL_ASSETS_NEED_PUBLIC_REFERENCE'});
 const links=assets.map(asset=>'https://media.example.org/'+asset.name);
 for(const [index,asset] of assets.entries())await app.seedance.bindReference(asset.id,links[index]);
 await app.keyPools.add({label:'Test Hubmodel',group:'video',provider:'hubmodel',secret:'test-only-hubmodel-key'});
 await app.videoEngine.configure({provider:'hubmodel',mode:'manual',manual:'hubmodel',limit:1,priority:1,enabled:true,quote:50000,credit:25000,revision:0});
 const ledger=openCredits(join(root,'internal-credit.sqlite'));
 try{ledger.fund({kind:'allocation',owner:'operator',amount:25000,reference:'one local simulation'});}finally{ledger.close();}
 const plan=await app.videoEngine.prepare(input);
 assert.deepEqual(plan.missingReferences,[]);
 await assert.rejects(app.videoEngine.submit({input}),{code:'VIDEO_COST_CONSENT_REQUIRED'});
 assert.equal(posts.length,0);
 // Estimasi live 10 dtk model ini (lihat tabel di atas) — hold = estimasi,
 // bukan plafon (live-price 2 Des 2026).
 const request={input,consent:'I_ACCEPT_PROVIDER_CHARGES',expectedRequestHash:plan.requestHash,expectedQuote:estimate,actionId:'one-hubmodel-test'};
 const job=await app.videoEngine.submit(request,null,'local_generation','operator');
 await app.videoEngine.pump();
 assert.equal(app.videoEngine.job(job.id).status,'submitted');
 assert.equal(app.videoEngine.job(job.id).providerTaskId,taskId);
 assert.equal((await app.videoEngine.check(job.id)).progress,40);
 const finished=await app.videoEngine.check(job.id);
 assert.equal(finished.status,'ready');
 assert.ok(finished.assetId);
 assert.deepEqual((await app.seedance.readAsset(finished.assetId)).bytes,video);
 const media=await app.videoEngine.mediaPath(job.id,{preview:true});
 assert.ok(media.size>0);
 media.stream.destroy();
 assert.equal((await app.videoEngine.submit(request,null,'local_generation','operator')).id,job.id);
 // Payload Hubmodel default = content array (perbaikan payload 30 Nov
 // 2026), BUKAN *_refs legacy; tag dinormalisasi ke @Image1/@Video1/@Audio1.
 assert.deepEqual(posts,[{model,prompt:'Character @Image1 follows @Video1 and speaks to @Audio1.',
  duration:10,aspect_ratio:'9:16',...extra,content:[
   {type:'image_url',role:'reference_image',image_url:{url:links[0]}},
   {type:'video_url',role:'reference_video',video_url:{url:links[2]}},
   {type:'audio_url',role:'reference_audio',audio_url:{url:links[1]}},
  ]}]);
});
