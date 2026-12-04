import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalTtsEngine,compileSpeechInput} from '../tts-engine.mjs';

// TTS Hubmodel saja (1 Des 2026): docs resmi huatianli.cc/docs TIDAK punya
// endpoint/model TTS — generate() selalu menolak TTS_PROVIDER_UNVERIFIED.
// Draf + pratinjau gratis tetap jalan; tidak ada POST berbayar apa pun.
const sample={provider:'hubmodel',voice:'coral',language:'id',speed:1,text:'Selamat datang di Dramasaku Studio.'};
const harness=async (options={})=>{
 const root=await mkdtemp(join(tmpdir(),'ds-tts-'));
 let sent=0;
 const fetchImpl=async()=>{sent++;throw Error('No provider call allowed');};
 const engine=createLocalTtsEngine({root,loadApiKey:async slot=>slot==='voice'?'test-voice-key-private-8888':'test-other-voice-key',fetchImpl, ...options});await engine.init();
 return {engine,root,getSent:()=>sent,close:()=>rm(root,{force:true,recursive:true})};
};
test('speech planner validates text/voice/provider/speed and never returns secret',()=>{
 assert.equal(compileSpeechInput(sample).payload.model,null);
 assert.equal(compileSpeechInput(sample).provider,'hubmodel');
 for(const change of [{voice:'hacker'},{provider:'unknown'},{provider:'openai'},{speed:50},{text:''},{text:'x'.repeat(3001)}])assert.throws(()=>compileSpeechInput({...sample,...change}));
 assert.ok(!JSON.stringify(compileSpeechInput(sample)).includes('test-voice-key'));
});
test('TTS disabled by default; cannot accidentally call paid endpoint',async()=>{
 const h=await harness();try{
  await assert.rejects(h.engine.generate({input:sample,consent:'I_ACCEPT_PROVIDER_CHARGES'}),e=>e.code==='TTS_LIVE_DISABLED');
  assert.equal(h.getSent(),0);
  assert.equal((await h.engine.draft(sample)).status,'draft');
 }finally{await h.close();}
});
test('TTS generate always refuses: no verified Hubmodel TTS endpoint, never dispatches',async()=>{
 const h=await harness({enabled:true,capabilityVerified:false});try{
  await assert.rejects(h.engine.generate({input:sample,consent:'I_ACCEPT_PROVIDER_CHARGES'}),e=>e.code==='TTS_PROVIDER_UNVERIFIED');
  assert.equal(h.getSent(),0);
 }finally{await h.close();}
 const h2=await harness({enabled:true,capabilityVerified:true});try{
  await assert.rejects(h2.engine.generate({input:sample,consent:'NO'}),e=>e.code==='PAID_CONSENT_REQUIRED');
  assert.equal(h2.getSent(),0);
  await assert.rejects(h2.engine.generate({input:sample,consent:'I_ACCEPT_PROVIDER_CHARGES'}),e=>e.code==='TTS_PROVIDER_UNVERIFIED');
  assert.equal(h2.getSent(),0);
  assert.equal((await h2.engine.list()).jobs.length,0,'generate yang ditolak tidak membuat job');
 }finally{await h2.close();}
});
test('draft and preview stay free; draft text round-trips and stays private',async()=>{
 const h=await harness();try{
  const preview=h.engine.preview(sample);
  assert.equal(preview.charge,false);assert.equal(preview.characters,sample.text.length);
  const job=await h.engine.draft(sample);
  assert.equal(job.status,'draft');assert.equal(job.draftAvailable,true);
  const draft=await h.engine.readDraft(job.id);
  assert.equal(draft.input.text,sample.text);
  assert.equal(draft.input.provider,'hubmodel');
  const storage=await readFile(join(h.root,'tts-index.json'),'utf8');assert.ok(!storage.includes('test-voice-key-private'));
  await assert.rejects(h.engine.audio(job.id),e=>e.code==='TTS_AUDIO_NOT_READY');
 }finally{await h.close();}
});
