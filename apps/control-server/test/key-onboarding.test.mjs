import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createLocalConsole} from '../server.mjs';
import {keyOnboardingInput} from '../key-onboarding.mjs';
const secret='mock-hubmodel-onboarding-secret-123456';
const model='Seedance2.5 · 720P（全参考）';
test('explicit Hubmodel onboarding selects Video; explicit advanced providers are preserved',()=>{
 assert.deepEqual(keyOnboardingInput({secret,provider:'hubmodel'}),{secret,group:'video',provider:'hubmodel',label:'Hubmodel',dailyLimit:null,priority:5,enabled:true});
 const advanced={secret,group:'creative',provider:'other',label:'Text account'};
 assert.deepEqual(keyOnboardingInput(advanced),advanced);
 // Auto-deteksi format sk-proj/AIza DIHAPUS: tanpa provider eksplisit ditolak.
 assert.throws(()=>keyOnboardingInput({secret:'sk-proj-mock-project-secret'}),/KEY_PROVIDER_REQUIRED/);
 assert.throws(()=>keyOnboardingInput({secret:'AIza'+'X'.repeat(35)}),/KEY_PROVIDER_REQUIRED/);
 // Provider openai/google tidak lagi diterima — termasuk jalur lanjutan
 // (group + provider eksplisit), bukan cuma auto-deteksi.
 assert.throws(()=>keyOnboardingInput({secret,provider:'openai'}),/KEY_INPUT_INVALID/);
 assert.throws(()=>keyOnboardingInput({secret,provider:'google'}),/KEY_INPUT_INVALID/);
 assert.throws(()=>keyOnboardingInput({secret,group:'creative',provider:'openai'}),/KEY_INPUT_INVALID/);
 assert.throws(()=>keyOnboardingInput({secret,group:'video',provider:'google'}),/KEY_INPUT_INVALID/);
 for(const input of [null,[],{}, {secret,url:'https://attacker.invalid'}, {secret,provider:'invalid'}, {secret,group:'video'}])assert.throws(()=>keyOnboardingInput(input),/KEY_INPUT_INVALID/);
});
for(const scenario of ['ready','rejected','unsupported','unavailable','offline'])test(`key-only HTTP onboarding: ${scenario}; no paid requests`,async()=>{
 const root=await mkdtemp(join(tmpdir(),'ds-onboard-'));
 const port=35000+Math.floor(Math.random()*18000),origin=`http://127.0.0.1:${port}`;
 let catalogCalls=0,paidCalls=0,cookie='',csrf='';
 const app=createLocalConsole({port,adminToken:'mock-onboarding-operator-token',vaultKey:randomBytes(32).toString('base64'),vaultFile:join(root,'vault.enc'),
  videoEnabled:scenario==='ready',videoCapabilityVerified:scenario==='ready',
  videoFetchImpl:async()=>{paidCalls++;throw Error('No paid calls allowed');},
  keyTestFetchImpl:async(url,opts)=>{
   catalogCalls++;assert.equal(url,'https://huatianli.cc/v1/models');assert.equal(opts.method,'GET');assert.equal(opts.headers.authorization,`Bearer ${secret}`);
   if(scenario==='unavailable')throw Error('mock network down');
   if(scenario==='rejected')return new Response('',{status:401});
   return Response.json({data:[{id:scenario==='unsupported'?'deepseek-v4-pro':model}]});
  }});
 async function request(path,method='GET',body,withCsrf=true){const res=await fetch(origin+path,{method,headers:{cookie,origin,'content-type':'application/json',...(withCsrf?{'x-dramasaku-csrf':csrf}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,body:await res.json(),headers:res.headers};}
 try{
  await app.listen();assert.equal((await request('/api/key-pools','POST',{secret,provider:'hubmodel'})).status,401);
  const login=await request('/api/login','POST',{token:'mock-onboarding-operator-token'});cookie=login.headers.get('set-cookie').split(';')[0];csrf=login.body.csrf;
  assert.equal((await request('/api/key-pools','POST',{secret,provider:'hubmodel'},false)).status,403);
  assert.equal((await request('/api/key-pools','POST',{secret,url:'https://attacker.invalid'})).status,422);
  assert.equal((await request('/api/key-pools','POST',{secret:'short'})).status,422);assert.equal(catalogCalls,0);
  const saved=await request('/api/key-pools','POST',{secret,provider:'hubmodel'});assert.equal(saved.status,201);assert.equal(saved.body.key.group,'video');assert.equal(saved.body.key.provider,'hubmodel');assert.equal(saved.body.key.label,'Hubmodel');assert.equal(saved.body.key.usedToday,0);
  assert(!JSON.stringify(saved.body).includes(secret));assert(!(await readFile(join(root,'key-pools.enc.json'),'utf8')).includes(secret));
  assert.equal(catalogCalls,1);
  assert.equal(saved.body.connection.state,scenario==='rejected'?'rejected':scenario==='unavailable'?'unavailable':'connected');
  const status=(await request('/api/video/status')).body;assert.equal(status.enabled,scenario==='ready');assert.equal(status.jobs.length,0);assert.equal(status.usedToday,0);
  if(scenario==='ready')assert.deepEqual(status.availableModels,[model]);
  assert.equal((await request('/api/video/submit','POST',{input:{}})).status,403,'Submitting without charge consent stays blocked');
  assert.equal((await request('/api/key-pools','POST',{secret,provider:'hubmodel'})).status,422,'Duplicate key rejected');
  assert.equal(paidCalls,0);
  // Status boleh cek ulang katalog sekali (baca saja, bukan paid call).
  assert.ok(catalogCalls<=2);
 }finally{if(app.server.listening)await new Promise(r=>app.server.close(r));await rm(root,{recursive:true,force:true});}
});
