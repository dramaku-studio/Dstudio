import test from 'node:test';
import { googleFixture } from './support/google.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createLocalConsole } from '../server.mjs';

test('creative accounts use the original studios with private work and admin-only settings', async t => {
  const root = await mkdtemp(join(tmpdir(), 'aragi-creative-users-'));
  const port = 30000 + Math.floor(Math.random() * 5000);
  const url = 'http://127.0.0.1:' + port;
  const token = randomBytes(32).toString('hex');
  const noProvider = () => assert.fail('unexpected provider request');
  const google = await googleFixture();
  const app = createLocalConsole({ googleAuth:google.auth, port, managedVideo: true, adminToken: token,
    vaultKey: randomBytes(32).toString('base64'), vaultFile: join(root,'vault'),
    keyTestFetchImpl: noProvider, imageFetchImpl: noProvider, workflowLlmFetchImpl: noProvider,
    aiideVideoFetchImpl: noProvider, ttsFetchImpl: noProvider });
  await app.listen();
  t.after(async () => { await new Promise(done => app.server.close(done)); await rm(root,{recursive:true,force:true}); });
  async function login(secret, interfaceMode) {
    const headers = { origin: url, 'content-type': 'application/json' };
    if(interfaceMode==='admin'){
      const res=await fetch(url+'/api/login',{method:'POST',headers,body:JSON.stringify({token:secret,interfaceMode})});
      assert.equal(res.status,200);
      headers.cookie=res.headers.get('set-cookie').split(';')[0];
      headers['x-dramasaku-csrf']=(await res.json()).csrf;
    }else{
      const {cookie,session}=await google.login(url,secret);
      headers.cookie=cookie;headers['x-dramasaku-csrf']=session.csrf;
    }
    return async (path, body, expected = 200) => {
      const response = await fetch(url+'/api/'+path,{headers,method:body ? 'POST':'GET',body:JSON.stringify(body)});
      const result = await response.json();
      assert.equal(response.status,expected,path+' '+JSON.stringify(result.error));
      return result;
    };
  }
  const admin = await login(token,'admin');
  const alice = await login('alice','user'), bob = await login('bob','user');
  const {accounts}=await admin('video-control');
  const a=accounts.find(row=>row.label==='alice@example.test');
  for (const caller of [alice,bob]) {
    for (const path of ['video-control','keys','key-pools','studio/status']) await caller(path,undefined,403);
  }
  for (const path of ['workspace','workflow','production','images/status','aiide-video/status','motion/status','tts/status','previz/targets','seedance/assets']) await alice(path);
  const project = {projectName:'Private film',screenplay:'INT. ROOM - DAY\nRANI\nHalo.\nRani looks through the window.',
    visualStyle:'Natural light',characters:[{name:'Rani',appearance:'Short hair',wardrobe:'Red jacket'}],shotsPerScene:1,durationSec:5};
  await alice('workspace/save',project);
  assert.equal((await alice('workspace')).saved.workspace.input.projectName,project.projectName);
  assert.equal((await bob('workspace')).saved,null);
  assert.equal((await admin('workspace')).saved,null);
  const initial = await alice('workflow');
  const story = 'INT. STATION - DAY\nRani reads the train timetable.';
  const saved = await alice('workflow/save',{projectId:initial.projectId,expectedRevision:initial.revision,data:{...initial.data,brief:story}});
  assert.notEqual((await bob('workflow')).data.brief, story);
  const plan = {story,model:'Seedance2.5 · 720P（全参考）',ratio:'9:16',seconds:30,workflow:{projectId:saved.projectId,revision:saved.revision}};
  assert.equal((await alice('previz/plan',plan)).source.kind,'workflow');
  await bob('previz/plan',plan,409);
  const draft = await alice('tts/draft',{provider:'openai',voice:'coral',text:'Halo dari Aragi.',language:'id',speed:1},201);
  await alice('tts/jobs/'+draft.job.id+'/draft');
  await bob('tts/jobs/'+draft.job.id+'/draft',undefined,404);
  assert.deepEqual((await bob('tts/status')).jobs,[]);
  const asset = await app.seedance.addAsset(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAE/wIVQRMJtwAAAABJRU5ErkJggg==','base64'),'frame.png',{projectId:a.id});
  assert.equal((await alice('seedance/assets')).assets[0].id,asset.id);
  assert.deepEqual((await bob('seedance/assets')).assets,[]);
  await bob('seedance/assets/'+asset.id+'/media',undefined,404);
  await bob('images/preview',{model:'gpt-image-2',size:'1024x1024',prompt:'Reference frame',references:[asset.id]},422);
});
