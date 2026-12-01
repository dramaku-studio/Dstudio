import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {profiles} from '../../../packages/providers/src/video-routes.mjs';
import {aiideVideoCatalog} from '../../../packages/providers/src/aiide-video-plan.mjs';
const js=await readFile(new URL('../app.js',import.meta.url),'utf8');
const source=js.slice(js.indexOf('function sdText('),js.indexOf('const sdRoles='));
function select(value=''){return {value,options:[],disabled:false,checked:false,replaceChildren(){this.options=[];this.value='';},append(o){this.options.push(o);if(this.options.length===1)this.value=o.value;}};}
function setup(id){const catalog=aiideVideoCatalog(),nodes=Object.fromEntries(['sd-live','sd-prompt','sd-model','sd-mode','sd-ratio','sd-duration','sd-duration-value','sd-resolution','sd-draft','sd-seed','sd-audio','sd-watermark','sd-ratio-hint','sd-duration-hint','sd-modelhint','sd-reference-section'].map(id=>[id,select()]));nodes['sd-model'].value=id;nodes['sd-mode'].value='text_to_video';nodes['sd-duration'].value='5';nodes['sd-audio'].checked=true;
 const ctx=vm.createContext({$:id=>{assert(nodes[id],id);return nodes[id];},document:{createElement:()=>({})},sdCatalog:catalog,sdChosen:[],sdAssets:[],sdLiveConfiguration:null,sdRenderAssets(){},updatePromptCount(){}});vm.runInContext(source+js.slice(js.indexOf('function sdCanGenerate('),js.indexOf('function videoLiveHelp('))+';this.revise=sdRevise;',ctx);return {nodes,revise:ctx.revise,ctx};}
test('AIIDE UI enables documented Seedance modes including first/last, keeps Extend disabled',()=>{const {nodes,revise}=setup('doubao-seedance-2-0-260128');revise();assert.deepEqual(nodes['sd-mode'].options.filter(x=>!x.disabled).map(x=>x.value),['text_to_video','image_to_video','first_last','reference']);assert.deepEqual(nodes['sd-resolution'].options.map(x=>x.value),['provider_default']);nodes['sd-mode'].value='first_last';revise();assert.equal(nodes['sd-mode'].value,'first_last');assert.equal(nodes['sd-reference-section'].hidden,false);});
test('Happyhorse edit uses source duration and does not expose unsupported audio, seed or text-only mode',()=>{const {nodes,revise}=setup('happyhorse-1.0-video-edit');revise();assert.equal(nodes['sd-mode'].value,'edit');assert.equal(nodes['sd-duration'].value,-1);assert.equal(nodes['sd-duration'].disabled,true);assert.equal(nodes['sd-audio'].checked,false);assert.equal(nodes['sd-audio'].disabled,true);assert.equal(nodes['sd-seed'].disabled,true);assert.equal(nodes['sd-draft'].disabled,true);});
test('Veo duration follows model ID and changing model cannot retain an unsupported mode',()=>{const {nodes,revise}=setup('gemini-veo-3.1-generate-preview-4s');nodes['sd-mode'].value='edit';revise();assert.equal(nodes['sd-mode'].value,'text_to_video');assert.equal(nodes['sd-duration'].value,4);assert.equal(nodes['sd-duration'].min,4);assert.equal(nodes['sd-duration'].max,4);assert.deepEqual(nodes['sd-ratio'].options.map(x=>x.value),['16:9','9:16']);});

test('switching modes adapts reference roles and preserves explicit first/last ordering',()=>{const {nodes,revise,ctx}=setup('doubao-seedance-2-0-260128');ctx.sdAssets=[{id:'first',kind:'image'},{id:'last',kind:'image'},{id:'clip',kind:'video'}];ctx.sdChosen=[{assetId:'last',role:'last_frame'},{assetId:'first',role:'first_frame'}];nodes['sd-mode'].value='first_last';revise();assert.equal(ctx.sdChosen[0].role,'last_frame');assert.equal(ctx.sdChosen[1].role,'first_frame');nodes['sd-mode'].value='reference';revise();assert.ok(ctx.sdChosen.every(r=>r.role==='reference_image'));nodes['sd-mode'].value='text_to_video';revise();assert.equal(ctx.sdChosen.length,2);assert.equal(nodes['sd-reference-section'].hidden,false);});

test('live button follows selected model readiness and turns off when readiness is lost',()=>{const {nodes,revise,ctx}=setup('doubao-seedance-2-0-260128');ctx.sdLiveConfiguration={enabled:true,credentialVerified:true,configured:true,usedToday:0,maxDaily:1,autoActivation:true,availableModels:['doubao-seedance-2-0-260128']};revise();assert.equal(nodes['sd-live'].disabled,false);nodes['sd-model'].value='happyhorse-1.0-video-edit';revise();assert.equal(nodes['sd-live'].disabled,true);ctx.sdLiveConfiguration.enabled=false;nodes['sd-model'].value='doubao-seedance-2-0-260128';revise();assert.equal(nodes['sd-live'].disabled,true);});

test('routed format refreshes available resolutions and adjusts duration to the selected resolution',()=>{
 const {nodes,ctx,revise}=setup(profiles[0].id);
 ctx.sdCatalog.models=[...profiles];
 ctx.sdInvalidate=()=>{};
 // Varian 480p format otomatis kini dari rute AIIDE (Dreamina 2.5, min 5
 // dtk) — dulu Gway (min 10 dtk), satu-satunya profil 480p di video-routes,
 // sudah dihapus. Semua profil video-routes kini 720p saja.
 const aiide25=aiideVideoCatalog().models.find(m=>m.id==='dreamina-seedance-2-5-hc');
 const alias={...profiles[0],id:'auto',label:'Otomatis',resolutions:['720p','480p'],variants:[...profiles,aiide25]};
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
