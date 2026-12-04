import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const read=name=>readFile(new URL('../'+name,import.meta.url),'utf8');
const [keys,app,motion]=await Promise.all(['admin-keys.js','app.js','motion-studio.js'].map(read));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
test('key list loads before stalled control sync; concurrent refresh is deduplicated',async()=>{
 const gate=deferred();let gets=0,controls=0;
 const context=vm.createContext({api:async()=>{gets++;await gate.promise;return{pools:[]};},$:()=>({replaceChildren(){},append(){}}),document:{createElement:()=>({})},keyFormState(){},window:{},refreshVideoControl(){controls++;}});
 vm.runInContext('let keyPoolData;'+keys.slice(keys.indexOf('let keyPoolLoadPromise='),keys.indexOf('function keyFormState')),context);
 const a=context.keyPoolsLoad(),b=context.keyPoolsLoad();assert.equal(a,b);assert.equal(gets,1);gate.resolve();await a;assert.equal(controls,1);
});
test('two control loads share one sync and release guard after completion',async()=>{
 const gate=deferred();const calls=[];
 const ctx=vm.createContext({api:async path=>{calls.push(path);if(path.includes('sync-route'))await gate.promise;return{managed:false};},$:()=>({})});
 vm.runInContext('let controlSnapshot,controlSnapshotLoadedAt;'+keys.slice(keys.indexOf('let videoControlLoadPromise='),keys.indexOf('function openLotFormFor')),ctx);
 const a=ctx.loadVideoControl(),b=ctx.loadVideoControl();assert.equal(a,b);assert.equal(calls.length,1);gate.resolve();await a;assert.equal(calls.length,2);await ctx.loadVideoControl();assert.equal(calls.length,4);
});
test('API timeout covers fetch and body, aborts once, never retries POST',async()=>{
 for(const phase of ['fetch','body']){
 let count=0;
 const ctx=vm.createContext({AbortController,setTimeout,clearTimeout,fetch:async(path,opts)=>{count++;const hang=()=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('aborted'))));return phase==='fetch'?hang():{ok:true,json:hang};}});
 vm.runInContext('let csrf=null;'+app.slice(app.indexOf('async function api('),app.indexOf('async function refresh()')),ctx);
 await assert.rejects(ctx.api('/api/key-pools',{method:'POST',body:{secret:'fixture-only'},timeoutMs:5}),/REQUEST_TIMEOUT_UNKNOWN/);assert.equal(count,1);
 }
});
test('credit session cannot delay key panel loading',async()=>{
 let loaded=0;
 const elements=new Map();const el=()=>({classList:{toggle(){}},querySelector:()=>({}),textContent:''});
 const ctx=vm.createContext({api:async()=>({authenticated:true,csrf:'fixture'}),document:{body:el(),querySelectorAll:()=>[]},$:id=>{if(!elements.has(id))elements.set(id,el());return elements.get(id);},window:{dramasakuCredits:{session:()=>new Promise(()=>{})}},keyPoolsLoad:async()=>{loaded++;},refreshDemo:async()=>{},refreshSlots:async()=>{},sdLoad:async()=>{}});
 vm.runInContext('let csrf;'+app.slice(app.indexOf('async function refresh()'),app.indexOf('async function refreshDemo()')),ctx);
 await ctx.refresh();assert.equal(loaded,1);
});
test('motion gate callback paints without recursively refreshing or mounting gate',()=>{
 let mounts=0,refreshes=0;
 const fields=new Map();const get=id=>{if(!fields.has(id))fields.set(id,{value:'5',textContent:''});return fields.get(id);};
 const ctx=vm.createContext({$:get,banner(){},mode:'camera',state:{catalog:{models:[]},live:{enabled:false}},busy:false,internalState:null,cameraLore:{instruction:()=>''},compileMotion:()=>({prompt:'fixture'}),spec:()=>({}),settings:()=>({}),resolve(){},message:String,mountMotionGatePanel(){mounts++;},motionGatePanel:{refresh(){refreshes++;}},motionGateBlocked:true});
 vm.runInContext(motion.slice(motion.indexOf('  function paint(refreshGate'),motion.indexOf('  function modelOptions()')),ctx);
 const callback=motion.slice(motion.indexOf('      onBlockedChange: (blocked) => {'),motion.indexOf('    });',motion.indexOf('      onBlockedChange: (blocked) => {'))).replace('      onBlockedChange: ','').trim().replace(/,$/,'');
 const fn=vm.runInContext('('+callback+')',ctx);fn(true);assert.equal(mounts,0);assert.equal(refreshes,0);ctx.paint();assert.equal(mounts,1);assert.equal(refreshes,1);
});
