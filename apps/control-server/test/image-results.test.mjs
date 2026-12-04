import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createImageResults} from '../image-results.mjs';
import {createSeedanceLocalStore} from '../../../packages/media/src/seedance-local-store.mjs';
import {openCredits} from '../credit-ledger.mjs';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
test('received image survives failed gallery save and restart; concurrent recovery saves and charges once',async()=>{
 const root=await mkdtemp(join(tmpdir(),'image-recovery-'));const id='a'.repeat(24);let saves=0;
 const assets=createSeedanceLocalStore({root:join(root,'assets')});await assets.init();
 const ledger=openCredits(join(root,'credits.sqlite'));ledger.seedRates();ledger.fund({owner:'local-admin',kind:'allocation',amount:10000,reference:'fixture'});ledger.hold(id,'local-admin',{studio:'image',provider:'hubmodel',model:'gpt-image-2'},548);
 const settle=r=>ledger.settle({job:r.id,method:'invoice',evidence:r.requestHash,rupiah:r.charged});
 try{
  const broken=createImageResults({root:join(root,'results'),settle,saveAsset:async()=>{throw Error('disk temporarily unavailable');}});
  await broken.begin({id,projectId:'fixture-project',charged:548});
  await assert.rejects(broken.finish(id,{bytes:png,requestHash:'hash-fixture'}),{code:'IMAGE_ASSET_RECOVERY_PENDING'});
  assert.equal((await broken.list())[0].state,'result_received');assert.equal(assets.listAssets().length,0);
  const restored=createImageResults({root:join(root,'results'),settle,saveAsset:async(...args)=>{saves++;return assets.addAsset(...args);}});
  await Promise.all([restored.recoverAll({startup:true}),restored.recoverAll()]);
  assert.equal(saves,1);assert.equal(assets.listAssets().length,1);assert.equal((await restored.list())[0].state,'ready');
  assert.equal(ledger.balance('local-admin').spent,548);
  const reboot=createImageResults({root:join(root,'results'),settle,saveAsset:()=>{throw Error('must not archive again');}});await reboot.recoverAll({startup:true});
  assert.equal(ledger.balance('local-admin').spent,548);
 }finally{ledger.close?.();await rm(root,{recursive:true,force:true});}
});
test('restart keeps missing provider result ambiguous and never invents an asset',async()=>{
 const root=await mkdtemp(join(tmpdir(),'image-unknown-'));let calls=0;
 try{
  const journal=createImageResults({root,settle:()=>{calls++;},saveAsset:()=>{calls++;}});
  await journal.begin({id:'b'.repeat(24),charged:548});
  await journal.recoverAll();assert.equal((await journal.list())[0].state,'submitting');
  await journal.recoverAll({startup:true});assert.equal((await journal.list())[0].state,'submission_unknown');assert.equal(calls,0);
 }finally{await rm(root,{recursive:true,force:true});}
});
