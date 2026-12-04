import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createLocalConsole} from '../server.mjs';

// TTS Hubmodel saja (1 Des 2026): tidak ada endpoint/model TTS Hubmodel
// terverifikasi — /api/tts/generate selalu 403 TTS_PROVIDER_UNVERIFIED,
// tanpa panggilan provider. Draf + pratinjau gratis tetap jalan.
const sample={provider:'hubmodel',voice:'coral',language:'id',speed:1,text:'Halo dari Dramasaku Studio.'};
const harness=async(opts={})=>{
 const root=await mkdtemp(join(tmpdir(),'ds-tts-http-'));
 let calls=0;
 const app=createLocalConsole({port:41000+Math.floor(Math.random()*10000),adminToken:'local-test-operator-token-1234567890',vaultKey:randomBytes(32).toString('base64'),vaultFile:join(root,'credentials.enc.json'),ttsEnabled:true,ttsCapabilityVerified:true,ttsFetchImpl:async()=>{calls++;throw Error('No provider call allowed');},...opts});
 await app.listen();const base=`http://127.0.0.1:${app.server.address().port}`;
 let cookie='',csrf='';
 const call=async(path,method='GET',body)=>{
  const response=await fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),...(method==='GET'?{}:{origin:base,'content-type':'application/json','x-dramasaku-csrf':csrf})},body:method==='GET'?undefined:JSON.stringify(body??{})});
  const setCookie=response.headers.get('set-cookie');if(setCookie?.startsWith('ds_session='))cookie=setCookie.split(';')[0];
  const data=response.headers.get('content-type')?.startsWith('application/json')?await response.json():Buffer.from(await response.arrayBuffer());if(data?.csrf)csrf=data.csrf;
  return {status:response.status,data};
 };
 return {root,app,call,getCalls:()=>calls,close:async()=>{await new Promise(r=>app.server.close(r));await rm(root,{recursive:true,force:true});}};
};
test('TTS HTTP enforces login and CSRF; generate always refuses, draft stays free',async()=>{
 const h=await harness();try{
  assert.equal((await h.call('/api/tts/status')).status,401);
  const forged=await fetch(`http://127.0.0.1:${h.app.server.address().port}/api/tts/generate`,{method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:JSON.stringify({input:sample,consent:'I_ACCEPT_PROVIDER_CHARGES'})});
  assert.equal(forged.status,403);
  assert.equal((await h.call('/api/login','POST',{token:'local-test-operator-token-1234567890'})).status,200);
  const status=(await h.call('/api/tts/status')).data;
  assert.deepEqual(status.providers.map(p=>p.id),['hubmodel'],'hanya provider hubmodel');
  assert.equal(status.providers[0].liveAvailable,false,'TTS live OFF: tidak ada endpoint TTS Hubmodel terverifikasi');
  assert.equal((await h.call('/api/tts/preview','POST',sample)).data.charge,false);
  const before=await h.call('/api/tts/draft','POST',sample);assert.equal(before.status,201);
  const actual=await h.call('/api/tts/generate','POST',{input:sample,consent:'I_ACCEPT_PROVIDER_CHARGES'});
  assert.equal(actual.status,403);assert.equal(actual.data.error,'TTS_PROVIDER_UNVERIFIED');assert.equal(h.getCalls(),0);
  assert.equal((await h.call('/api/tts/status')).data.jobs.length,1,'hanya draf yang tercatat, bukan job generate');
 }finally{await h.close();}
});
test('TTS cannot dispatch without verified entitlement even if key is saved',async()=>{
 const h=await harness({ttsCapabilityVerified:false});try{
  await h.call('/api/login','POST',{token:'local-test-operator-token-1234567890'});
  await h.call('/api/keys','POST',{slot:'voice',secret:'test-tts-secret-1234567890'});
  const response=await h.call('/api/tts/generate','POST',{input:sample,consent:'I_ACCEPT_PROVIDER_CHARGES'});
  assert.equal(response.status,403);assert.equal(response.data.error,'TTS_PROVIDER_UNVERIFIED');assert.equal(h.getCalls(),0);
 }finally{await h.close();}
});
