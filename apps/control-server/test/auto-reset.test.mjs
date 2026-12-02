import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,utimes,stat,rm,readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createLocalVideoStore,RESULT_TTL_MS} from '../../../packages/media/src/local-store.mjs';
import {createSeedanceLocalStore} from '../../../packages/media/src/seedance-local-store.mjs';
import {createEncryptedKeyPools} from '../../../packages/security/src/key-pools.mjs';
import {createVideoEngine} from '../video-engine.mjs';

// Auto-reset 72 jam (spec ~/workspace/dramasaku-auto-reset-spec.md):
// file MP4 hasil + aset konsol terhapus otomatis setelah 72 jam, tanpa
// klik manual. TIDAK ADA pengecualian — termasuk aset project_master
// (koreksi Mas Ardi 2 Des 2026 09:49 WIB). Riwayat/ledger tetap.
const HOUR=3600*1000;
const MODEL='Seedance2.5 · 720P（全参考）';
const fixture=new URL('../../../fixtures/fixture-video.mp4',import.meta.url);
const sha=()=>randomBytes(32).toString('hex');

test('store: file MP4 73 jam terhapus, 71 jam dipertahankan; preview + partial basi ikut; keep-set melindungi',async()=>{
  const root=await mkdtemp(join(tmpdir(),'ds-autoreset-store-'));
  try{
    const folder=join(root,'mp4');await mkdir(folder,{recursive:true});
    const now=Date.parse('2026-12-02T09:00:00Z');
    const oldSha=sha(),youngSha=sha(),keptSha=sha();
    const files={
      [oldSha+'.mp4']:now-73*HOUR,
      [youngSha+'.mp4']:now-71*HOUR,
      [keptSha+'.mp4']:now-73*HOUR,
      [oldSha+'.mp4.preview.mp4']:now-73*HOUR,
      [youngSha+'.mp4.preview.mp4']:now-71*HOUR,
      '.partial-abc123':now-73*HOUR,
      'notes.txt':now-73*HOUR,
    };
    for(const [name,mtime] of Object.entries(files)){
      const p=join(folder,name);await writeFile(p,Buffer.from('x'));
      await utimes(p,new Date(mtime),new Date(mtime));
    }
    const store=createLocalVideoStore({root:folder,requireFfprobe:false});
    const r=await store.pruneExpired({olderThanMs:RESULT_TTL_MS,keep:new Set([keptSha]),now});
    assert.deepEqual(r.removed.sort(),[oldSha+'.mp4',oldSha+'.mp4.preview.mp4','.partial-abc123'].sort());
    const exists=async name=>{try{await stat(join(folder,name));return true;}catch{return false;}};
    assert.equal(await exists(oldSha+'.mp4'),false);
    assert.equal(await exists(oldSha+'.mp4.preview.mp4'),false);
    assert.equal(await exists('.partial-abc123'),false);
    assert.equal(await exists(youngSha+'.mp4'),true);
    assert.equal(await exists(youngSha+'.mp4.preview.mp4'),true);
    assert.equal(await exists(keptSha+'.mp4'),true);
    assert.equal(await exists('notes.txt'),true);
    // Folder yang belum ada: no-op, bukan error.
    const missing=createLocalVideoStore({root:join(root,'belum-ada'),requireFfprobe:false});
    assert.deepEqual(await missing.pruneExpired({now}),{removed:[]});
  }finally{await rm(root,{recursive:true,force:true});}
});

test('seedance: aset project_master 73 jam ikut terhapus (tanpa pengecualian); 71 jam dipertahankan',async()=>{
  const root=await mkdtemp(join(tmpdir(),'ds-autoreset-seedance-'));
  try{
    // PNG 1x1 palsu — cukup untuk sniff() (header + panjang), tanpa ffprobe.
    const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(16,0)]);
    let now=Date.parse('2026-12-02T09:00:00Z');
    const store=createSeedanceLocalStore({root:join(root,'assets'),clock:()=>now});
    await store.init();
    const master=await store.addAsset(png,'master.png',{});
    await store.pinMaster(master.id,null);
    const biasa=await store.addAsset(png,'biasa.png',{});
    // Flag project_master hanya penanda: expiresAt tetap 72 jam sejak dibuat.
    const listed=store.listAssets().find(a=>a.id===master.id);
    assert.ok(listed.expiresAt,'master harus punya tanggal hapus');
    assert.equal(Date.parse(listed.expiresAt)-Date.parse(master.createdAt),72*HOUR);
    now+=71*HOUR;
    await store.expireAssets();
    let list=store.listAssets();
    assert.ok(list.some(a=>a.id===master.id),'master 71 jam dipertahankan');
    assert.ok(list.some(a=>a.id===biasa.id),'aset biasa 71 jam dipertahankan');
    now+=2*HOUR;
    await store.expireAssets();
    list=store.listAssets();
    assert.ok(!list.some(a=>a.id===master.id),'master 73 jam harus terhapus');
    assert.ok(!list.some(a=>a.id===biasa.id),'aset biasa 73 jam harus terhapus');
    // File .bin-nya ikut hilang dari disk.
    await assert.rejects(stat(join(root,'assets',master.id+'.bin')));
    await assert.rejects(stat(join(root,'assets',biasa.id+'.bin')));
  }finally{await rm(root,{recursive:true,force:true});}
});

const catalogFetch=async()=>Response.json({data:[{id:MODEL}]});
async function driveReadyJob(){
  const root=await mkdtemp(join(tmpdir(),'ds-autoreset-engine-'));
  const clip=await readFile(fixture);
  const keys=createEncryptedKeyPools({file:join(root,'pool.enc.json'),key:randomBytes(32).toString('base64')});
  await keys.add({group:'video',provider:'hubmodel',label:'Hubmodel test',secret:'hubmodel-local-fake-key-for-test'});
  const fetchImpl=async(url,opts={})=>{
    const u=new URL(String(url));
    if(u.pathname.endsWith('/v1/models'))return catalogFetch();
    if(opts.method==='POST')return Response.json({id:'task-auto-reset-1',task_id:'task-auto-reset-1'});
    if(u.hostname==='cdn.example.test')return new Response(clip,{headers:{'content-type':'video/mp4','content-length':String(clip.length)}});
    return Response.json({status:'completed',url:'https://cdn.example.test/out.mp4'});
  };
  const engine=createVideoEngine({root:join(root,'jobs'),keyPool:keys,enabled:true,capabilityVerified:true,fetchImpl,allowedMediaHosts:['cdn.example.test']});
  await engine.init();
  const created=await engine.submit({input:{model:MODEL,mode:'text_to_video',prompt:'A smooth aerial orbit around a lighthouse in fog',duration:5,resolution:'720p',ratio:'9:16',assets:[]},consent:'I_ACCEPT_PROVIDER_CHARGES'});
  const ready=await engine.check(created.id);
  assert.equal(ready.status,'ready');
  assert.ok(ready.mediaSha256);
  const close=async()=>{await engine.close();await rm(root,{recursive:true,force:true});};
  return {root,engine,job:ready,close};
}

test('engine: job ready 73 jam jadi expired, file MP4 hilang, ledger tetap, daftar hasil tidak menampilkan',async()=>{
  const t=await driveReadyJob();
  try{
    const file=join(t.root,'jobs','mp4',t.job.mediaSha256+'.mp4');
    assert.equal((await stat(file)).isFile(),true);
    const before=await t.engine.job(t.job.id);
    assert.equal(before.status,'ready');
    assert.equal(Date.parse(before.expiresAt)-Date.parse(before.updatedAt),RESULT_TTL_MS);
    const now=Date.now();
    const r=await t.engine.expireResults({now:now+73*HOUR});
    assert.deepEqual(r.expired,[t.job.id]);
    assert.ok(r.removed.includes(t.job.mediaSha256+'.mp4'));
    await assert.rejects(stat(file));
    assert.equal((await t.engine.job(t.job.id)).status,'expired');
    assert.ok(!(await t.engine.list()).jobs.some(j=>j.id===t.job.id),'daftar hasil tidak menampilkan job expired');
    await assert.rejects(t.engine.mediaPath(t.job.id),{code:'VIDEO_MEDIA_NOT_READY'});
    // Riwayat/ledger dipertahankan: baris job tetap ada, status expired.
    const saved=JSON.parse(await readFile(join(t.root,'jobs','video-jobs.json'),'utf8'));
    assert.ok(saved.jobs.some(j=>j.id===t.job.id&&j.status==='expired'));
  }finally{await t.close();}
});

test('engine: job ready 71 jam dipertahankan (file + daftar + status)',async()=>{
  const t=await driveReadyJob();
  try{
    const file=join(t.root,'jobs','mp4',t.job.mediaSha256+'.mp4');
    const r=await t.engine.expireResults({now:Date.now()+71*HOUR});
    assert.deepEqual(r,{expired:[],removed:[]});
    assert.equal((await stat(file)).isFile(),true);
    const listed=(await t.engine.list()).jobs.find(j=>j.id===t.job.id);
    assert.equal(listed?.status,'ready');
    assert.ok(listed?.expiresAt);
  }finally{await t.close();}
});

test('engine: expireResults no-op bila engine belum init',async()=>{
  const root=await mkdtemp(join(tmpdir(),'ds-autoreset-noinit-'));
  try{
    const keys=createEncryptedKeyPools({file:join(root,'pool.enc.json'),key:randomBytes(32).toString('base64')});
    const engine=createVideoEngine({root:join(root,'jobs'),keyPool:keys,enabled:true,capabilityVerified:true,fetchImpl:async()=>{throw Error('must not run');}});
    assert.deepEqual(await engine.expireResults(),{expired:[],removed:[]});
  }finally{await rm(root,{recursive:true,force:true});}
});
