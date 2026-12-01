import test from 'node:test';
import {request} from 'node:http';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createLocalConsole} from '../server.mjs';

test('public tunnel login requires changed password, matching HTTPS origin, secure session and CSRF',async t=>{
 const root=await mkdtemp(join(tmpdir(),'dstudio-tunnel-')),port=43000+Math.floor(Math.random()*4000),publicOrigin='https://dstudio.example.test',local=`http://127.0.0.1:${port}`;
 let calls=0;const noProvider=async()=>{calls++;throw Error('unexpected provider call');};
 const app=createLocalConsole({port,teamLogin:true,managedVideo:true,publicOrigin,adminToken:'test-admin-token-at-least-twenty',vaultKey:randomBytes(32),vaultFile:join(root,'vault'),channelFetch:noProvider,keyTestFetchImpl:noProvider});
 await app.listen();t.after(async()=>{await new Promise(r=>app.server.close(r));await app.videoEngine.close();await rm(root,{recursive:true,force:true});});
 async function req(path,{body,origin=publicOrigin,host=new URL(publicOrigin).host,cookie,csrf}={}){
  return new Promise((resolve,reject)=>{
   const req=request(local+path,{method:body?'POST':'GET',headers:{host,origin,...(body?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{}),...(csrf?{'x-dramasaku-csrf':csrf}:{})}},res=>{let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(raw),cookie:res.headers['set-cookie']?.[0]}));});
   req.on('error',reject);req.end(body?JSON.stringify(body):undefined);
  });
 }
 assert.equal((await req('/api/key-pools')).status,401);
 assert.equal((await req('/api/login',{body:{token:'654321'}})).data.error,'PUBLIC_PASSWORD_SETUP_REQUIRED');
 assert.equal((await req('/api/login',{origin:local,body:{token:'654321'}})).data.error,'ORIGIN_DENIED');
 const login=await req('/api/login',{origin:local,host:new URL(local).host,body:{token:'654321'}});assert.equal(login.status,200);
 const changed=await req('/api/team/password',{origin:local,host:new URL(local).host,cookie:login.cookie.split(';')[0],csrf:login.data.csrf,body:{currentPassword:'654321',newPassword:'Fixture-only-42!'}});assert.equal(changed.status,200);
 assert.equal((await req('/api/login',{body:{token:'654321'}})).status,401);
 const signed=await req('/api/login',{body:{token:'Fixture-only-42!'}});assert.equal(signed.status,200);assert.match(signed.cookie,/; Secure/);assert.match(signed.cookie,/HttpOnly/);assert.match(signed.cookie,/SameSite=Strict/);
 const cookie=signed.cookie.split(';')[0];
 assert.equal((await req('/api/session',{cookie})).data.authenticated,true);
 assert.equal((await req('/api/credits/request',{cookie,body:{id:'tunnel-request',amount:100}})).data.error,'CSRF_DENIED');
 assert.equal((await req('/api/credits/request',{cookie,csrf:signed.data.csrf,origin:'https://evil.example.test',body:{id:'tunnel-request',amount:100}})).data.error,'ORIGIN_DENIED');
 assert.equal((await req('/api/credits/request',{cookie,csrf:signed.data.csrf,body:{id:'tunnel-request',amount:100}})).status,201);
 assert.equal(calls,0);
});
