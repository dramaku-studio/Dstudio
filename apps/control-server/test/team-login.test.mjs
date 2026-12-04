import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createLocalConsole} from '../server.mjs';
import {keyOnboardingInput} from '../key-onboarding.mjs';

test('team password rotation, restart, session revocation and provider routing', async t=>{
 const root=await mkdtemp(join(tmpdir(),'local-team-'));
 const port=34000+Math.floor(Math.random()*14000),origin='http://127.0.0.1:'+port;
 const calls=[];
 const options={port,teamLogin:true,adminToken:'unrelated-private-operator-token',vaultKey:randomBytes(32).toString('base64'),vaultFile:join(root,'vault'),keyTestFetchImpl:async(url,request)=>{
  assert.equal(request.method,'GET');assert.equal(request.redirect,'manual');
  assert.equal(url,'https://huatianli.cc/v1/models');
  calls.push(new URL(url).hostname);
  assert.ok(request.headers.authorization.startsWith('Bearer mock-hubmodel-'));return Response.json({data:[{id:'seedance2.5-S（全参考）'}]});
 }};
 let app=createLocalConsole(options);
 const close=()=>new Promise(resolve=>app.server.close(resolve));
 t.after(async()=>{if(app.server.listening)await close();await rm(root,{recursive:true,force:true});});
 await app.listen();
 const request=(path,body,session={})=>fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json',...session},body:body?JSON.stringify(body):undefined});
 const login=async token=>{
  const r=await request('login',{token});assert.equal(r.status,200);
  return {cookie:r.headers.get('set-cookie').split(';')[0],'x-dramasaku-csrf':(await r.json()).csrf};
 };
 const first=await login('654321'),second=await login('654321');
 const next='Team9!';
 const change=(currentPassword,newPassword,session)=>request('team/password',{currentPassword,newPassword},session);
 assert.equal((await change('654321',next,{})).status,401);
 assert.equal((await change('654321',next,{cookie:first.cookie})).status,403);
 assert.equal((await change('wrong',next,first)).status,403);
 for(const weak of ['a1!','abcdef','12345!', 'team12','abc12 '])assert.equal((await change('654321',weak,first)).status,422);
 const unknown=await request('key-pools',{secret:'sk-ambiguous-example-key'},first);
 assert.equal(unknown.status,422);assert.equal((await unknown.json()).error,'KEY_PROVIDER_REQUIRED');assert.deepEqual(calls,[]);
 // Auto-deteksi format sk-proj DIHAPUS: tanpa provider eksplisit tetap ditolak.
 const proj=await request('key-pools',{secret:'sk-proj-mock-project-secret'},first);
 assert.equal(proj.status,422);assert.equal((await proj.json()).error,'KEY_PROVIDER_REQUIRED');assert.deepEqual(calls,[]);
 // Provider lain (openai/google) tidak lagi diterima di onboarding.
 const other=await request('key-pools',{secret:'mock-hubmodel-secret-123456',provider:'openai'},first);
 assert.equal(other.status,422);assert.equal((await other.json()).error,'KEY_INPUT_INVALID');assert.deepEqual(calls,[]);
 for(const secret of ['mock-hubmodel-secret-123456','mock-hubmodel-second-secret-789012']){
  const r=await request('key-pools',{secret,provider:'hubmodel'},first);assert.equal(r.status,201);assert.equal((await r.json()).connection.state,'connected');
 }
 assert.deepEqual(calls,['huatianli.cc','huatianli.cc']);
 assert.equal(keyOnboardingInput({secret:'opaque-demo-key',provider:'hubmodel'}).group,'video');
 assert.equal((await change('654321',next,first)).status,200);
 for(const s of [first,second])assert.equal((await request('production',null,s)).status,401);
 assert(!(await readFile(join(root,'team-password.json'),'utf8')).includes(next));
 await close();app=createLocalConsole(options);await app.listen();
 for(const token of ['654321',options.adminToken])assert.equal((await request('login',{token})).status,401);
 await login(next);
});

test('logout: tombol Keluar mengakhiri sesi, cookie lama ditolak sesudahnya', async t=>{
 const root=await mkdtemp(join(tmpdir(),'local-logout-'));
 const port=34000+Math.floor(Math.random()*14000),origin='http://127.0.0.1:'+port;
 const app=createLocalConsole({port,teamLogin:true,adminToken:'unrelated-private-operator-token',vaultKey:randomBytes(32).toString('base64'),vaultFile:join(root,'vault')});
 t.after(async()=>{if(app.server.listening)await new Promise(r=>app.server.close(r));await rm(root,{recursive:true,force:true});});
 await app.listen();
 const request=(path,body,session={})=>fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json',...session},body:body?JSON.stringify(body):undefined});
 const loginRes=await request('login',{token:'654321'});
 assert.equal(loginRes.status,200);
 const session={cookie:loginRes.headers.get('set-cookie').split(';')[0],'x-dramasaku-csrf':(await loginRes.json()).csrf};
 assert.equal((await request('production',null,session)).status,200);
 // Handler tombol Keluar (internal.js): POST /api/logout lalu reload.
 assert.equal((await request('logout',{},session)).status,200);
 assert.equal((await request('production',null,session)).status,401);
 assert.equal((await request('session',null,session)).status,200);
 assert.equal((await (await request('session',null,session)).json()).authenticated,false);
 // Login ulang dengan password yang sama tetap bisa.
 const again=await request('login',{token:'654321'});
 assert.equal(again.status,200);
});
