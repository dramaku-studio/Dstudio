import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {profiles} from '../../../packages/providers/src/video-routes.mjs';
import {videoCatalog} from '../../../packages/providers/src/video-plan.mjs';
const js=await readFile(new URL('../app.js',import.meta.url),'utf8');
const source=js.slice(js.indexOf('function sdText('),js.indexOf('const sdRoles='));
function select(value=''){return {value,options:[],disabled:false,checked:false,replaceChildren(){this.options=[];this.value='';},append(o){this.options.push(o);if(this.options.length===1)this.value=o.value;}};}
function setup(id){const catalog=videoCatalog(),nodes=Object.fromEntries(['sd-live','sd-prompt','sd-model','sd-mode','sd-ratio','sd-duration','sd-duration-value','sd-resolution','sd-draft','sd-seed','sd-audio','sd-watermark','sd-ratio-hint','sd-duration-hint','sd-modelhint','sd-reference-section'].map(id=>[id,select()]));nodes['sd-model'].value=id;nodes['sd-mode'].value='text_to_video';nodes['sd-duration'].value='5';nodes['sd-audio'].checked=true;
 const ctx=vm.createContext({$:id=>{assert(nodes[id],id);return nodes[id];},document:{createElement:()=>({})},sdCatalog:catalog,sdChosen:[],sdAssets:[],sdLiveConfiguration:null,sdRenderAssets(){},updatePromptCount(){}});vm.runInContext(source+js.slice(js.indexOf('function sdCanGenerate('),js.indexOf('function videoLiveHelp('))+';this.revise=sdRevise;',ctx);return {nodes,revise:ctx.revise,ctx};}
test('Hubmodel UI enables documented modes text_to_video and reference; resolution follows model',()=>{const {nodes,revise}=setup(profiles[0].id);revise();assert.deepEqual(nodes['sd-mode'].options.filter(x=>!x.disabled).map(x=>x.value),['text_to_video','reference']);assert.deepEqual(nodes['sd-resolution'].options.map(x=>x.value),['720p']);assert.equal(nodes['sd-resolution'].disabled,true);assert.equal(nodes['sd-duration'].min,4);assert.equal(nodes['sd-duration'].max,30);nodes['sd-mode'].value='reference';revise();assert.equal(nodes['sd-mode'].value,'reference');assert.equal(nodes['sd-reference-section'].hidden,false);});
test('switching modes adapts reference roles and keeps chosen references',()=>{const {nodes,revise,ctx}=setup('seedance2.5-S（全参考）');ctx.sdAssets=[{id:'first',kind:'image'},{id:'last',kind:'image'},{id:'clip',kind:'video'}];ctx.sdChosen=[{assetId:'clip',role:'reference_video'},{assetId:'first',role:'reference_image'}];nodes['sd-mode'].value='reference';revise();assert.equal(ctx.sdChosen[0].role,'reference_video');assert.equal(ctx.sdChosen[1].role,'reference_image');nodes['sd-mode'].value='text_to_video';revise();assert.equal(ctx.sdChosen.length,2);assert.equal(nodes['sd-reference-section'].hidden,false);ctx.sdChosen=[];revise();assert.equal(nodes['sd-reference-section'].hidden,true);});
test('live button follows selected model readiness and turns off when readiness is lost',()=>{const {nodes,revise,ctx}=setup(profiles[0].id);ctx.sdLiveConfiguration={enabled:true,credentialVerified:true,configured:true,usedToday:0,maxDaily:1,autoActivation:true,availableModels:[profiles[0].id]};revise();assert.equal(nodes['sd-live'].disabled,false);nodes['sd-model'].value='seedance2.5-S（全参考）';revise();assert.equal(nodes['sd-live'].disabled,true);ctx.sdLiveConfiguration.enabled=false;nodes['sd-model'].value=profiles[0].id;revise();assert.equal(nodes['sd-live'].disabled,true);});
test('routed format refreshes available resolutions and adjusts duration to the selected resolution',()=>{
 const {nodes,ctx,revise}=setup(profiles[0].id);
 ctx.sdCatalog.models=[...profiles];
 ctx.sdInvalidate=()=>{};
 // Varian 480p format otomatis hanya untuk tes (lokal, bukan profil
 // provider): semua profil Hubmodel di video-routes kini 720p saja.
 const variant480={...profiles[2],resolutions:['480p']};
 const alias={...profiles[0],id:'auto',label:'Otomatis',resolutions:['720p','480p'],variants:[profiles[0],variant480]};
 ctx.sdSyncFormats({availableModels:[...profiles.map(m=>m.id),'auto'],automaticFormat:alias});
 nodes['sd-model'].value='auto';revise();
 assert.deepEqual(nodes['sd-resolution'].options.map(o=>o.value),['720p','480p']);
 nodes['sd-resolution'].value='480p';revise();
 assert.equal(nodes['sd-duration'].min,5);
 ctx.sdSyncFormats({availableModels:[profiles[0].id,'auto'],automaticFormat:{...alias,resolutions:['720p'],variants:[profiles[0]]}});
 assert.equal(nodes['sd-model'].value,'auto');
 assert.equal(nodes['sd-resolution'].value,'720p');
 assert.equal(nodes['sd-resolution'].disabled,true);
 assert.equal(nodes['sd-duration'].min,4);
});
