import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createServer as createNetServer} from 'node:net';
import {lstat,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {parseStagingEnv,startStagingConsole} from './staging-console-lib.mjs';

const ORIGIN='https://staging.dramasaku.example.com';
const PUBLIC_HOST=new URL(ORIGIN).host;
const UNIQUE_PASS='Dramasaku!2026#Unique';

async function freePort(){
 return await new Promise((resolve,reject)=>{
  const s=createNetServer();
  s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});
  s.on('error',reject);
 });
}

function baseEnv(dataDir,port){
 return {
  PORT:String(port),
  STUDIO_OFFLINE:'1',
  DRAMASAKU_DATA_DIR:dataDir,
  DRAMASAKU_CONTAINER_BIND:'1',
  DRAMASAKU_PUBLIC_ORIGIN:ORIGIN,
  DRAMASAKU_LOCAL_ADMIN_TOKEN:'staging-admin-operator-token-2026-secure',
  DRAMASAKU_VAULT_KEY_B64:randomBytes(32).toString('base64'),
  DRAMASAKU_INITIAL_TEAM_PASSWORD:UNIQUE_PASS,
 };
}

function httpCall({port,path,method='GET',host,origin,cookie,csrf,contentType,body}){
 return new Promise((resolve,reject)=>{
  const headers={host};
  if(origin)headers.origin=origin;
  if(cookie)headers.cookie=cookie;
  if(csrf)headers['x-dramasaku-csrf']=csrf;
  if(contentType)headers['content-type']=contentType;
  const payload=body===undefined?null:Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body),'utf8');
  if(payload)headers['content-length']=String(payload.byteLength);
  const req=http.request({hostname:'127.0.0.1',port,path,method,headers},res=>{
   const chunks=[];
   res.on('data',c=>chunks.push(c));
   res.on('end',()=>{
    const buf=Buffer.concat(chunks);
    let json=null;
    try{json=JSON.parse(buf.toString('utf8'));}catch{}
    resolve({status:res.statusCode,headers:res.headers,body:buf,json});
   });
  });
  req.on('error',reject);
  if(payload)req.write(payload);
  req.end();
 });
}

test('parseStagingEnv rejects missing/invalid origin, relative data dir, short token, and bad vault key',()=>{
 assert.throws(()=>parseStagingEnv({}),/DRAMASAKU_DATA_DIR/);
 assert.throws(()=>parseStagingEnv({DRAMASAKU_DATA_DIR:'relative/data'}),/DRAMASAKU_DATA_DIR/);
 assert.throws(()=>parseStagingEnv({DRAMASAKU_DATA_DIR:'/tmp/ds',DRAMASAKU_PUBLIC_ORIGIN:'http://plain.example.com'}),/https/);
 assert.throws(()=>parseStagingEnv({DRAMASAKU_DATA_DIR:'/tmp/ds',DRAMASAKU_PUBLIC_ORIGIN:'https://staging.example.com/'}),/trailing slash/);
 assert.throws(()=>parseStagingEnv({DRAMASAKU_DATA_DIR:'/tmp/ds',DRAMASAKU_PUBLIC_ORIGIN:ORIGIN,DRAMASAKU_LOCAL_ADMIN_TOKEN:'short'}),/20 characters/);
 assert.throws(()=>parseStagingEnv({DRAMASAKU_DATA_DIR:'/tmp/ds',DRAMASAKU_PUBLIC_ORIGIN:ORIGIN,DRAMASAKU_LOCAL_ADMIN_TOKEN:'01234567890123456789',DRAMASAKU_VAULT_KEY_B64:'not-32-bytes'}),/32-byte base64/);
});

test('staging launcher refuses bootstrap 654321 or missing initial admin password before listen',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ds-staging-pw-'));
 const port=await freePort();
 try{
  const envMissing=baseEnv(dir,port);
  delete envMissing.DRAMASAKU_INITIAL_TEAM_PASSWORD;
  await assert.rejects(()=>startStagingConsole({env:envMissing}),/STAGING_ADMIN_PASSWORD_REQUIRED/);

  const envBootstrap={...baseEnv(dir,port),DRAMASAKU_INITIAL_TEAM_PASSWORD:'654321'};
  await assert.rejects(()=>startStagingConsole({env:envBootstrap}),/STAGING_ADMIN_PASSWORD_WEAK/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('Linux staging console: POSIX 0700/0600, single-instance lock, unique admin, Hubmodel-only, 65-model simulated catalog, references, paid OFF',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ds-staging-e2e-'));
 const port=await freePort();
 const env=baseEnv(dir,port);

 // Simulated 65-model Hubmodel catalog (2 matching Seedance video profiles, 0 paid calls)
 const simulatedModels=[
  {id:'Seedance2.5 · 720P（全参考）'},
  {id:'seedance2.5-S（全参考）'},
  ...Array.from({length:63},(_,i)=>({id:`hubmodel-other-model-${i+1}`})),
 ];
 let catalogCalls=0;
 const keyTestFetchImpl=async(url,opts)=>{
  assert.equal(opts.method,'GET');
  assert.ok(url.endsWith('/v1/models'));
  catalogCalls++;
  return Response.json({data:simulatedModels});
 };

 const inst=await startStagingConsole({env,keyTestFetchImpl});
 try{
  assert.equal(inst.admin.provisioned,true);
  // 1. Strict POSIX permissions on Linux (never weakened)
  if(process.platform!=='win32'){
   assert.equal((await lstat(dir)).mode&0o777,0o700);
   assert.equal((await lstat(join(dir,'team-password.json'))).mode&0o777,0o600);
   assert.equal((await lstat(join(dir,'.console.lock'))).mode&0o777,0o600);
  }

  // 2. Single-instance lock prevents second instance on same SQLite/data dir
  const port2=await freePort();
  await assert.rejects(()=>startStagingConsole({env:{...env,PORT:String(port2)},keyTestFetchImpl}),/STAGING_INSTANCE_LOCKED/);

  // 3. Healthcheck on loopback confirms ok:true and paidCallsEnabled:false
  const health=await httpCall({port,path:'/api/health',host:`127.0.0.1:${port}`});
  assert.equal(health.status,200);
  assert.equal(health.json.ok,true);
  assert.equal(health.json.paidCallsEnabled,false);

  // 4. Unknown Host header is denied even when bound to 0.0.0.0
  const badHost=await httpCall({port,path:'/api/health',host:'evil.example.com'});
  assert.equal(badHost.status,403);
  assert.equal(badHost.json.error,'HOST_DENIED');

  // 5. Login via public HTTPS origin: bootstrap 654321 rejected, unique password succeeds with Secure cookie
  const badLogin=await httpCall({port,path:'/api/login',method:'POST',host:PUBLIC_HOST,origin:ORIGIN,contentType:'application/json',body:{token:'654321'}});
  assert.equal(badLogin.status,401);
  const okLogin=await httpCall({port,path:'/api/login',method:'POST',host:PUBLIC_HOST,origin:ORIGIN,contentType:'application/json',body:{token:UNIQUE_PASS}});
  assert.equal(okLogin.status,200);
  const setCookie=okLogin.headers['set-cookie']?.[0]||'';
  assert.match(setCookie,/Secure/);
  assert.match(setCookie,/HttpOnly/);
  const cookie=setCookie.split(';')[0];
  const csrf=okLogin.json.csrf;

  // 6. Hubmodel-only key onboarding; non-Hubmodel (e.g. AIIDE/OpenAI) rejected
  const nonHub=await httpCall({port,path:'/api/key-pools',method:'POST',host:PUBLIC_HOST,origin:ORIGIN,cookie,csrf,contentType:'application/json',body:{provider:'openai',label:'Not allowed',secret:'sk-non-hubmodel-dummy-key-123456'}});
  assert.equal(nonHub.status,422);
  assert.equal(nonHub.json.error,'KEY_PROVIDER_UNSUPPORTED');

  const addKey=await httpCall({port,path:'/api/key-pools',method:'POST',host:PUBLIC_HOST,origin:ORIGIN,cookie,csrf,contentType:'application/json',body:{provider:'hubmodel',label:'Staging Dummy Hubmodel',secret:'sk-hubmodel-staging-dummy-123456'}});
  assert.equal(addKey.status,201);
  const keyId=addKey.json.key.id;
  if(process.platform!=='win32'){
   assert.equal((await lstat(join(dir,'key-pools.enc.json'))).mode&0o777,0o600);
  }

  // 7. Simulated catalog check: 65 models, 2 matching video profiles, 0 generation calls
  const catTest=await httpCall({port,path:'/api/key-pools/test',method:'POST',host:PUBLIC_HOST,origin:ORIGIN,cookie,csrf,contentType:'application/json',body:{keyId}});
  assert.equal(catTest.status,200);
  assert.equal(catTest.json.state,'connected');
  assert.equal(catTest.json.modelCount,65);
  assert.equal(catTest.json.matchingVideoModels.length,2);
  assert.equal(catTest.json.generationCalls,0);
  assert.equal(catalogCalls,1);

  // 8. Reference asset upload & invalid signed URL rejection while API remains 401 without cookie
  const png=Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082','hex');
  const up=await httpCall({port,path:'/api/seedance/assets?name=ref.png',method:'POST',host:PUBLIC_HOST,origin:ORIGIN,cookie,csrf,contentType:'application/octet-stream',body:png});
  assert.equal(up.status,201);
  const invalidRef=await httpCall({port,path:'/reference-media/000000000000000000000000/9999999999999/'+'0'.repeat(64),host:PUBLIC_HOST});
  assert.equal(invalidRef.status,404);
  const unauthApi=await httpCall({port,path:'/api/hubmodel/wallet',host:PUBLIC_HOST});
  assert.equal(unauthApi.status,401);

  // 9. Paid OFF: wallet unverified, video status disabled, all 6 paid endpoints rejected 409
  const wallet=await httpCall({port,path:'/api/hubmodel/wallet',host:PUBLIC_HOST,cookie});
  assert.equal(wallet.status,200);
  assert.equal(wallet.json.state,'unverified');
  assert.equal(wallet.json.balance,null);
  assert.equal(wallet.json.paidDispatchAllowed,false);

  const vStatus=await httpCall({port,path:'/api/video/status',host:PUBLIC_HOST,cookie});
  assert.equal(vStatus.status,200);
  assert.equal(vStatus.json.enabled,false);
  assert.equal(vStatus.json.paidBlockReason,'HUBMODEL_WALLET_UNVERIFIED');
  assert.deepEqual(vStatus.json.availableModels,[]);

  for(const paidPath of ['/api/video/submit','/api/motion/generate','/api/images/generate','/api/tts/generate','/api/workflow/dispatch','/api/workflow/analyse']){
   const res=await httpCall({port,path:paidPath,method:'POST',host:PUBLIC_HOST,origin:ORIGIN,cookie,csrf,contentType:'application/json',body:{}});
   assert.equal(res.status,409,`Expected 409 on ${paidPath}`);
   assert.equal(res.json.error,'HUBMODEL_WALLET_UNVERIFIED');
  }
 }finally{
  await inst.close();
 }

 // 10. Restart on the same persistent volume works WITHOUT DRAMASAKU_INITIAL_TEAM_PASSWORD
 const envRestart={...baseEnv(dir,await freePort())};
 delete envRestart.DRAMASAKU_INITIAL_TEAM_PASSWORD;
 const inst2=await startStagingConsole({env:envRestart,keyTestFetchImpl});
 try{
  assert.equal(inst2.admin.provisioned,false);
  const okLogin2=await httpCall({port:inst2.config.port,path:'/api/login',method:'POST',host:PUBLIC_HOST,origin:ORIGIN,contentType:'application/json',body:{token:UNIQUE_PASS}});
  assert.equal(okLogin2.status,200);
 }finally{
  await inst2.close();
  await rm(dir,{recursive:true,force:true});
 }
});
