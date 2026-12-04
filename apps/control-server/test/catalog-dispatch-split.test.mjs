import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomBytes} from 'node:crypto';
import {createLocalConsole} from '../server.mjs';
test('catalog profiles remain visible offline with no route credit; submit stays blocked',async t=>{
 const root=await mkdtemp(join(tmpdir(),'dstudio-catalog-split-'));let paid=0,catalog=0;
 const model='seedance2.5-S（全参考）';
 const app=createLocalConsole({port:45000+Math.floor(Math.random()*8000),managedVideo:true,videoEnabled:false,adminToken:'fixture-admin-catalog-only-1234',vaultKey:randomBytes(32).toString('base64'),vaultFile:join(root,'credentials.enc.json'),keyTestFetchImpl:async(url,opts)=>{catalog++;assert.equal(url,'https://huatianli.cc/v1/models');assert.equal(opts.method,'GET');return Response.json({data:[{id:model},{id:'unknown-provider-model'}]});},videoFetchImpl:async()=>{paid++;throw Error('NO_PAID_CALLS');}});
 await app.listen();t.after(async()=>{await new Promise(r=>app.server.close(r));await app.videoEngine.close();await rm(root,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${app.server.address().port}`;let cookie='',csrf='';
 const call=async(path,method='GET',body)=>{const r=await fetch(base+path,{method,headers:{origin:base,cookie,'x-dramasaku-csrf':csrf,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return{r,data:await r.json()};};
 const login=await call('/api/login','POST',{token:'fixture-admin-catalog-only-1234'});cookie=login.r.headers.get('set-cookie').split(';')[0];csrf=login.data.csrf;
 const empty=await call('/api/video/status');assert.deepEqual(empty.data.catalogModels,[]);assert.equal(empty.data.credentialVerified,false);
 const add=await call('/api/key-pools','POST',{provider:'hubmodel',group:'video',label:'Catalog fixture',secret:'fixture-key-not-a-real-credential',dailyLimit:null});assert.equal(add.r.status,201);
 const status=await call('/api/video/status');assert.deepEqual(status.data.catalogModels,[model]);assert.deepEqual(status.data.availableModels,[]);assert.equal(status.data.enabled,false);assert.equal(status.data.credentialVerified,true);assert.equal(status.data.configured,true);
 const submit=await call('/api/video/submit','POST',{input:{model,mode:'text_to_video',prompt:'Fixture only',duration:5,resolution:'720p',ratio:'9:16',assets:[]},consent:'I_ACCEPT_PROVIDER_CHARGES'});assert.notEqual(submit.r.status,201);assert.equal(paid,0);assert.ok(catalog>0);
 await call('/api/key-pools/update','POST',{id:add.data.key.id,enabled:false});const disabled=await call('/api/video/status');assert.deepEqual(disabled.data.catalogModels,[]);assert.equal(disabled.data.enabled,false);
});
