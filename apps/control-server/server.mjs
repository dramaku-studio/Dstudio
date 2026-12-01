import {referenceDelivery} from './reference-delivery.mjs';
import {operatorView,researchPrice,IDR_PER_CNY} from './operator-view.mjs';
import {warkaiBridge} from './warkai-previz.mjs';
import {previzTargets,planPreviz} from './previz-plan.mjs';
import {productionAccounts} from './production-accounts.mjs';
import {profiles,compileVideo,routedModelId} from '../../packages/providers/src/video-routes.mjs';
import {normalizeMotionSpec,compileMotion} from '../../packages/workflow/src/motion.mjs';
import {createImageEngine} from './image-engine.mjs';
import {createStudioCapabilities,isLlmModel} from './studio-capabilities.mjs';
import {importImage} from './image-import.mjs';
import {createWorkflowStore,localWorkflowPlan,validateWorkflow,workflowTimeline,reconcileWorkflowReferences} from './workflow-store.mjs';
import {extractWorkflowDocument} from './workflow-documents.mjs';
import {runWorkflowLlm} from './workflow-llm.mjs';
import {teamPassword,validTeamPassword} from './team-password.mjs';
/** Dramasaku local operator console. Loopback-only; paid video/TTS requires explicit opt-in. */
import http from 'node:http';
import {createReadStream} from 'node:fs';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname,join,resolve} from 'node:path';
import {createEncryptedVault} from '../../packages/security/src/vault.mjs';
import {createEncryptedKeyPools} from '../../packages/security/src/key-pools.mjs';
import {createOfflineDemo} from './demo-engine.mjs';
import {createWorkspaceStore,portableHash} from './workspace.mjs';
import {seedanceCatalog,compileSeedanceRequest} from '../../packages/providers/src/seedance.mjs';
import {createSeedanceLocalStore} from '../../packages/media/src/seedance-local-store.mjs';
import {createLocalLiveEngine} from './local-live.mjs';
import {createAiideVideoEngine} from './aiide-video.mjs';
import {createLocalTtsEngine} from './tts-engine.mjs';
import {createAiideActivation} from './aiide-activation.mjs';
import {keyOnboardingInput} from './key-onboarding.mjs';
import {createProviderConnectionTester} from './provider-connection.mjs';
import {aiideVideoCatalog,compileAiideRequest} from '../../packages/providers/src/aiide-video-plan.mjs';
import {testAiideLocally} from './aiide-local-test.mjs';
import {createGoogleAuth} from './google-auth.mjs';
import {openCredits} from './credit-ledger.mjs';
import {evaluateAutoApprove,autoApproveReasonText,autoApproveFundReason} from './auto-approve.mjs';
import {operatorAssets} from './operator-assets.mjs';
import {createProductionStore} from './production.mjs';
import {createProjectPackages} from './project-package.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const dir=dirname(fileURLToPath(import.meta.url));
const operatorEndpoints=new Set(['/api/workspace','/api/workspace/preview','/api/workspace/save','/api/workspace/import','/api/workspace/export',
      '/api/workflow','/api/workflow/example','/api/workflow/save','/api/workflow/approve','/api/workflow/rollback','/api/workflow/master','/api/workflow/reference','/api/workflow/reference/remove','/api/workflow/storyboard','/api/workflow/dispatch','/api/workflow/analyse','/api/workflow/documents','/api/workflow/export',
      '/api/production','/api/production/brief','/api/production/review','/api/images/status','/api/images/preview','/api/images/generate','/api/image-studio/import',
      '/api/motion/status','/api/motion/preview','/api/motion/generate','/api/tts/status','/api/tts/draft','/api/tts/preview','/api/tts/generate','/api/previz/targets','/api/previz/document','/api/previz/plan','/api/logout','/api/aiide-video/catalog','/api/aiide-video/status','/api/aiide-video/preview','/api/aiide-video/submit','/api/seedance/assets','/api/aiide-video/drafts','/api/aiide-video/test']);
export function createLocalConsole({googleAuth=createGoogleAuth(),host='127.0.0.1',port=4184,teamLogin=false,adminToken=process.env.DRAMASAKU_LOCAL_ADMIN_TOKEN,vaultKey=process.env.DRAMASAKU_VAULT_KEY_B64,vaultFile=process.env.DRAMASAKU_VAULT_FILE||resolve(dir,'../../.local-private/credentials.enc.json'),demo=null,assetRoot,liveEnabled=false,capabilityVerified=false,liveFetchImpl=fetch,aiideAutoActivate=false,aiideVideoEnabled=false,aiideVideoCapabilityVerified=false,aiideReadOnlyEnabled=false,aiideVideoFetchImpl=fetch,aiideMediaHosts=[],ttsEnabled=false,ttsCapabilityVerified=false,aiideTtsCapabilityVerified=false,ttsFetchImpl=fetch,keyTestFetchImpl=fetch,workflowLlmFetchImpl=fetch,imageFetchImpl=fetch,imageEnabled=false,imageMediaHosts=[],publicOrigin=null,managedVideo=false,channelFetch=aiideVideoFetchImpl,channelMediaHosts={},warkaiPort=Number(process.env.WARKAI_PORT||4318)}={}){
 if(!['127.0.0.1','::1'].includes(host))throw Error('Local operator console refuses public bind');
 if(typeof adminToken!=='string'||adminToken.length<20)throw Error('Set DRAMASAKU_LOCAL_ADMIN_TOKEN (20+ chars); not committed to repository');
 let external=null;
 if(publicOrigin){
  external=new URL(publicOrigin);
  const originProblems=[];
  if(external.protocol!=='https:')originProblems.push('origin harus https');
  if(external.origin!==publicOrigin)originProblems.push('origin harus sama persis dengan DRAMASAKU_PUBLIC_ORIGIN (tanpa path atau / di akhir)');
  if(!teamLogin)originProblems.push('teamLogin mati (aktifkan login tim)');
  if(!managedVideo)originProblems.push('managedVideo mati');
  if(originProblems.length)throw Error('PUBLIC_ORIGIN_INVALID: '+originProblems.join('; '));
 }
 const password=teamLogin?teamPassword(join(dirname(vaultFile),'team-password.json')):null;
 const warkai=warkaiBridge(join(dirname(vaultFile),"previz-batches"),warkaiPort);
 const accounts=productionAccounts(join(dirname(vaultFile),'production-accounts.json'));
 // The deployed central console uses the same private volume as the video scheduler.
 let credits;
 const billing=managedVideo?{
   canSend:id=>credits.canSend(id),hold:(...args)=>credits.hold(...args),release:id=>credits.release(id),
   settle:input=>credits.settle(input),lotForOwner:(owner,provider)=>credits.lotForOwner(owner,provider)
 }:null;
 const vault=createEncryptedVault({file:vaultFile,key:vaultKey});
 const keyPools=createEncryptedKeyPools({file:resolve(dirname(vaultFile),'key-pools.enc.json'),key:vaultKey});
 const activation=aiideAutoActivate?createAiideActivation({keyPools,fetchImpl:keyTestFetchImpl}):null;
 const keyConnection=createProviderConnectionTester({keyPools,fetchImpl:keyTestFetchImpl});
 const seedance=createSeedanceLocalStore({root:assetRoot||resolve(dirname(vaultFile),'seedance-assets')});
 const delivery=referenceDelivery(external?.origin,vaultKey,seedance);
 const videoAsset=id=>delivery.resolve(seedance.resolveAsset(id));
 const live=createLocalLiveEngine({root:resolve(dirname(vaultFile),'live-video'),loadApiKey:()=>vault.getForServerOnly('volcengine_las'),fetchImpl:liveFetchImpl,enabled:liveEnabled,capabilityVerified,maxDaily:1});
 const aiideVideo=createAiideVideoEngine({creditLedger:billing,priceVideo:({provider,model})=>{
  // Tarif Hubmodel dari hubmodelDocsPrice + tarif 888API dari
  // eightApiDocsPrice (keduanya didefinisikan di bawah dalam scope yang
  // sama). Hanya dibaca saat submit/settle, setelah createLocalConsole
  // selesai dieksekusi, jadi tidak kena TDZ. Provider tanpa tarif
  // terbukti -> null -> job ditandai needs_settlement.
  if(provider==='888api'){
   const eight=eightApiDocsPrice[model];
   if(!eight)return null;
   return {unitPrice:String(eight.cny),blockSize:1,basis:eight.perSecond?'per-second':'per-submit',source:eight.perSecond?'888api-catalog':'888api-docs-flat'};
  }
  if(provider!=='hubmodel')return null;
  const hub=hubmodelDocsPrice[model];
  if(!hub)return null;
  return {unitPrice:String(hub.cny),blockSize:1,basis:hub.perSecond?'per-second':'per-submit',source:hub.perSecond?'hubmodel-catalog-live':'hubmodel-docs-flat'};
 },root:resolve(dirname(vaultFile),'aiide-video'),managed:managedVideo,catalogFetch:keyTestFetchImpl,channelFetch,channelMediaHosts,keyPool:keyPools,activation,fetchImpl:aiideVideoFetchImpl,enabled:aiideVideoEnabled,capabilityVerified:aiideVideoCapabilityVerified,readOnlyEnabled:aiideReadOnlyEnabled,allowedMediaHosts:aiideMediaHosts,archiveVideo:async(path,id,projectId)=>seedance.addAsset(await readFile(path),'dramasaku-'+id+'.mp4',{projectId,generatedJobId:id}),resolveAsset:videoAsset,dispatchAsset:external?id=>delivery.resolve(seedance.resolveAsset(id),true):null,maxDaily:1});
 // Router A Fase 1: layanan kreatif mengikuti urutan route video yang aktif
 // (Aktif + contractReady + mode auto/manual, urut prioritas) — tanpa gerbang
 // kredit per klip video (gambar/LLM punya tarif sendiri). Kalau tidak ada
 // route aktif, dipakai provider manual yang dipilih admin.
 const creativeRouteProviders=()=>{const policy=aiideVideo.control();const ordered=policy.routes.filter(r=>r.enabled&&r.contractReady&&(policy.mode==='auto'||r.id===policy.manual)).sort((a,b)=>a.priority-b.priority).map(r=>r.id);return ordered.length?ordered:[policy.manual??'aiide'];};
 const studioCapabilities=createStudioCapabilities({keyPools,fetchImpl:keyTestFetchImpl,routeProviders:creativeRouteProviders});
 const tts=createLocalTtsEngine({root:resolve(dirname(vaultFile),'tts-audio'),loadApiKey:slot=>vault.getForServerOnly(slot),fetchImpl:ttsFetchImpl,enabled:ttsEnabled,capabilityVerified:ttsCapabilityVerified,aiideCapabilityVerified:aiideTtsCapabilityVerified,maxDaily:1});
 function creativeWorkspace(root, assets, ownerId=null){
  const workspace=createWorkspaceStore({file:resolve(root,'creative-workspace.json')});
  const images=createImageEngine({observeCredit:billing&&((id,data)=>credits.observe(id,data)),reserveCredit:billing&&((id,spec,cap)=>billing.hold(id,ownerId??'local-admin',spec,cap)),releaseCredit:billing?.release,root:resolve(root,'image-jobs'),assets,keyPools,capabilities:studioCapabilities,fetchImpl:imageFetchImpl,enabled:imageEnabled,allowedMediaHosts:imageMediaHosts});
  const production=createProductionStore({root:resolve(root,'production'),workspace,assets});
  const workflow=createWorkflowStore({root:resolve(root,'workflow'),workspace,assets,submitVideo:{
   extendedReferences:managedVideo,extendedModel:model=>managedVideo&&(profiles.some(m=>m.id===model)||model==='aragi-seedance-2.5'),
   prepare:async(shot,data,settings)=>{
    if(!settings||typeof settings!=='object')throw Object.assign(Error('WORKFLOW_VIDEO_SETTINGS'),{code:'WORKFLOW_VIDEO_SETTINGS',status:422});
    const clip=shot.clip;
    const refs=clip?clip.manifest.bindings:shot.assetIds.map(ref=>data.assets.find(a=>a.id===ref)).filter(a=>a?.assetId).map(a=>({...assets.resolveAsset(a.assetId),assetId:a.assetId}));
    for(const ref of refs) await assets.inspectAsset(ref.assetId);
    if(refs.length&&settings.mode==='text_to_video')throw Object.assign(Error('WORKFLOW_REFERENCES_REQUIRED'),{code:'WORKFLOW_REFERENCES_REQUIRED',status:422});
    const input={model:settings.model,mode:settings.mode,prompt:shot.prompt||workflow.promptFor(shot,data),duration:shot.duration,ratio:settings.ratio||data.target.ratio,resolution:settings.resolution,generateAudio:settings.generateAudio===true,watermark:false,assets:settings.mode==='text_to_video'?[]:refs.map((a,i)=>({assetId:a.assetId,role:settings.mode==='image_to_video'?'first_frame':settings.mode==='first_last'?(i===0?'first_frame':'last_frame'):'reference_'+assets.resolveAsset(a.assetId).kind}))};
    const plan=await aiideVideo.prepare(input,id=>delivery.resolve(assets.resolveAsset(id)),{forDispatch:true});if(settings.expectedRequestHash&&settings.expectedRequestHash!==plan.requestHash)throw Object.assign(Error('AIIDE_REQUEST_CHANGED'),{code:'AIIDE_REQUEST_CHANGED',status:409});return {input:plan.input,expectedQuote:settings.expectedQuote,expectedRequestHash:plan.requestHash,consent:'I_ACCEPT_PROVIDER_CHARGES'};
   },
   send:(request,projectId)=>aiideVideo.submit(request,ownerId??projectId,'workflow',ownerId??'local-admin'),
   byAction:(token,project)=>aiideVideo.byAction(token,ownerId??project),
   status:id=>{try{return aiideVideo.job(id);}catch{return null;}}
  }});
  return {root, workspace, production, images, workflow};
 }
 const adminWorkspace=creativeWorkspace(dirname(vaultFile),seedance);
 const {workspace,production,images,workflow}=adminWorkspace;
 const operatorWorkspaces=new Map();
 function forOperator(ownerId){
   if(!operatorWorkspaces.has(ownerId)){
     const tools=creativeWorkspace(join(dirname(vaultFile),'operators',ownerId),operatorAssets(seedance,ownerId),ownerId);
     const loaded=Promise.all([tools.production.init(),tools.images.init()]).then(()=>tools).catch(error=>{operatorWorkspaces.delete(ownerId);throw error;});
     operatorWorkspaces.set(ownerId,loaded);
   }
   return operatorWorkspaces.get(ownerId);
 }
 const packages=createProjectPackages({root:dirname(vaultFile),workspace,assets:seedance,production,tts,workflow});
 let edits=Promise.resolve();const edit=fn=>{const p=edits.then(fn);edits=p.catch(()=>{});return p;};
 const workspaceProject=async()=>(await workspace.read())?.projectId||null;
 const inspectInput=async input=>{for(const ref of input?.assets||[])await seedance.inspectAsset(ref.assetId);return input;};
 async function videoStatus(owner,member=false){
    const data=await aiideVideo.list(owner),policy=aiideVideo.control();
    const visibility=member?{availableAccounts:[],readOnlyEnabled:false}:{};
    if(!managedVideo)return {...data,...visibility,serverPolling:true};
    const routes=policy.routes.filter(r=>r.enabled&&r.contractReady&&(policy.mode==='auto'||r.id===policy.manual)&&r.credit>=r.quote)
      .sort((a,b)=>a.priority-b.priority);
    const ids=await Promise.all(routes.map(r=>r.id==='aiide'&&data.autoActivation?data.availableModels:aiideVideo.channelModelIds(r.id)));
    const availableModels=ids.flat();
    const models=[...aiideVideoCatalog().models,...profiles];
    const variants=routes.map((r,i)=>models.find(m=>m.id===routedModelId(r.id)&&ids[i].includes(m.id))).filter(Boolean);
    const automaticFormat=variants.length?{...variants[0],id:'aragi-seedance-2.5',label:'Seedance 2.5 · Admin routing',
      resolutions:[...new Set(variants.flatMap(m=>m.resolutions))],variants}:null;
    if(automaticFormat)availableModels.push(automaticFormat.id);
    return {...data,...visibility,availableModels,automaticFormat,activeProvider:routes[0]?.id??policy.manual,enabled:Boolean((aiideAutoActivate||aiideVideoEnabled)&&availableModels.length),credentialVerified:availableModels.length>0,configured:availableModels.length>0,maxDaily:null,serverPolling:true};
 }
 const localTools=()=>Promise.all(['ffmpeg','ffprobe'].map(async command=>{
  try{
   const args=command==='ffmpeg'?['-hide_banner','-encoders']:['-version'];
   const {stdout}=await promisify(execFile)(command,args,{timeout:5000,maxBuffer:200000});
   if(command==='ffmpeg'){
    const missing=['libx264','aac'].filter(codec=>!stdout.split('\n').some(line=>line.trim().split(/\s+/)[1]===codec));
    if(missing.length)return {name:command,available:false,detail:'FFmpeg dengan encoder '+missing.join(', ')};
   }
   return {name:command,available:true};
  }catch{return {name:command,available:false};}
 }));
 demo??=createOfflineDemo({getCreativeInput:async()=>(await workspace.read())?.workspace?.input});
 const workflowOperations=new Set();
 const sessions=new Map(),failed=new Map();const originSet=new Set([`http://127.0.0.1:${port}`,`http://localhost:${port}`,`http://[::1]:${port}`]);
 const denyKey=(a,b)=>{const h1=createHash('sha256').update(String(a)).digest(),h2=createHash('sha256').update(String(b)).digest();return !timingSafeEqual(h1,h2);};
 function session(req){const cookie=req.headers.cookie||'';const m=/(?:^|;\s*)ds_session=([a-f0-9]{64})(?:;|$)/.exec(cookie);if(!m)return null;const s=sessions.get(m[1]);if(!s)return null;if(s.expires<Date.now()){sessions.delete(m[1]);return null;}return s;}
 function issueSession(role,ownerId,secure){
   const id=randomBytes(32).toString('hex'), csrf=randomBytes(24).toString('hex');
   sessions.set(id,{csrf,ownerId,role,interfaceMode:role==='admin'?'admin':'user',expires:Date.now()+3600000});
   return {csrf,cookie:`ds_session=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${secure?'; Secure':''}`};
 }
 const security={ 'cache-control':'no-store, max-age=0','x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'no-referrer','permissions-policy':'camera=(), microphone=(), geolocation=()', 'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; media-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
 const presentation=operatorView(vaultKey);
 async function voiceRoute(){
  const state=await tts.list();
  return (state.providers.find(p=>p.liveAvailable&&p.configured)||state.providers.find(p=>p.configured)||state.providers[0]).id;
 }
 // Harga docs Hubmodel (https://huatianli.cc/docs/, dibaca 25 Nov 2026), kurs ¥1=Rp2.742.
 // Flat per-submit; konflik flat vs per-detik katalog ditampilkan sebagai catatan.
 const hubmodelDocsPrice={
  // ID katalog live /v1/models (Periksa Koneksi 26 Nov 2026); tarif per-detik.
  // Total 30 dtk: S TERBUKTI tagihan Tes 02 (¥10,5, 26 Nov 2026); Route 3
  // tarif/dtk TERBUKTI Tes 01 (5 dtk = ¥2,34); Stable katalog live, BELUM
  // terbukti lewat job live. Lanchi B: FLAT per request (bukan per detik) —
  // perSecond:false -> priceBasis 'docs-flat' di panel + 'per-submit' di
  // priceVideo (auto-settle quantity=1, bukan durasi).
  'Seedance2.5 · 720P（全参考）':{cny:0.468,perSecond:true,note:'Katalog live: ¥0,468/dtk · 30 dtk ¥14,04 ≈ Rp38.498 (di bawah batas Rp50.000/klip; tarif/dtk terbukti Tes 01)'},
  'Seedance2.5 · 720P稳定（301按秒）':{cny:0.43,perSecond:true,note:'Katalog live: ¥0,43/dtk · 30 dtk ¥12,90 ≈ Rp35.372 (di bawah batas Rp50.000/klip; belum terbukti job live)'},
  'seedance2.5-S（全参考）':{cny:0.35,perSecond:true,note:'Katalog live: ¥0,35/dtk · 30 dtk ¥10,50 ≈ Rp28.791 (terbukti Tes 02)'},
  'seedance-2.5 · 720P · 澜驰B(¥7.5)':{cny:7.5,perSecond:false,note:'Katalog live: flat ¥7,5/request · 30 dtk ¥7,50 ≈ Rp20.565 (di bawah batas Rp50.000/klip; belum terbukti job live)'},
 };
 // Harga docs 888API (https://888api.xin, kartu harga resmi; terakhir
 // dibaca langsung 26 Nov 2026, dikonfirmasi tidak berubah 30 Nov 2026
 // di cek mingguan; re-verifikasi ronde ini GAGAL — situs timeout).
 // Lite/max FLAT per request (bukan per detik); flash per-detik.
 // Kontak resmi HANYA grup WeChat + QQ 1062453479 (email 888api@outlook.com
 // + QQ 618199808 BELUM terverifikasi — jangan dipakai sebagai fakta).
 const eightApiDocsPrice={
  'seedance2.5-720p-lite':{cny:3.5,perSecond:false,note:'Kartu harga resmi: flat ¥3,5/video (4–30 dtk) · 30 dtk ¥3,50 ≈ Rp9.597 (di bawah batas Rp50.000/klip; belum terbukti job live)'},
  'seedance2.5-720-max':{cny:5,perSecond:false,note:'Kartu harga resmi: flat ¥5/video · 30 dtk ¥5,00 ≈ Rp13.710 (di bawah batas Rp50.000/klip; belum terbukti job live)'},
  'seedance2.5-flash-720p':{cny:0.20,perSecond:true,note:'Kartu harga resmi: ¥0,20/dtk · 30 dtk ¥6,00 ≈ Rp16.452 (di bawah batas Rp50.000/klip; belum terbukti job live)'},
 };
 async function studioPrices(owner,images,project,admin){
  const live=await videoStatus(owner,true),policy=aiideVideo.control(),rates=credits.rates();
  const quote=(studio,provider,model)=>rates.find(r=>r.studio===studio&&r.provider===provider&&r.model===model);
  const list=[];
  for(const m of [...aiideVideoCatalog().models,...profiles]){
   if(!live.enabled||!live.availableModels.includes(m.id))continue;
   const route=policy.routes.find(r=>r.id===m.provider);
   for(const resolution of m.resolutions){
    const hub=hubmodelDocsPrice[m.id]??eightApiDocsPrice[m.id];
    const info={model:m.id,resolution,ratios:m.ratioOptions,audioSeconds:m.maxAudios&&m.family!=='external'?30:null,cap:route.quote,estimate:researchPrice(m.id,resolution),...(hub?{estimateCny:hub.cny,idrPerCny:IDR_PER_CNY,priceBasis:hub.perSecond?'per-second':'docs-flat',...(hub.note?{priceNote:hub.note}:{})}:{}),maxImages:m.maxImages,maxVideos:m.maxVideos,maxAudios:m.maxAudios,minSeconds:Math.max(4,m.minDuration),maxSeconds:m.maxDuration,referenceSeconds:['seedance','sora'].includes(m.family)?15:null};
    list.push({studio:'video',...info});
    if(m.provider==='aiide'&&(m.modes.includes('image_to_video')||m.modes.includes('reference')&&m.maxVideos))list.push({studio:'motion',...info,maxImages:1,maxVideos:m.maxVideos&&m.modes.includes('reference')?1:0,maxAudios:0});
   }
  }
  const image=await images.status(project);
  for(const m of image.models.filter(m=>image.enabled&&image.availableModels.includes(m.id))){
   list.push({studio:'image',model:m.id,cap:quote('image',image.provider??'aiide',m.id)?.cap??null,maxImages:m.maxReferences,size:m.sizes.join(' / ')});
  }
  const speech=await tts.list(),voices=speech.providers.filter(p=>p.liveAvailable&&p.configured);
  for(const voice of admin?voices:voices.slice(0,1)){const rate=quote('voice',voice.id,'gpt-4o-mini-tts');list.push({studio:'voice',...(admin?{provider:voice.id}:{}),cap:rate?.cap??null,block:rate?.basis==='characters'?rate.block:null});}
  {
   const creative=managedVideo?await studioCapabilities.status({service:'llm'}):activation?await activation.status():null;
   if(creative){
   const available=creative.catalogModels??[];
   for(const r of rates.filter(r=>r.studio==='workflow'&&r.provider===(creative.provider??'aiide')&&available.includes(r.model)))list.push({studio:'workflow',model:r.model,cap:r.cap});
   }
  }
  list.push({studio:'previz',cap:0});
  return list;
 }
 const server=http.createServer(async(req,res)=>{
  const currentSession=session(req),operator=currentSession?.role==='operator';
  const send=(status,payload,extra={})=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8',...security,...extra});res.end(JSON.stringify(operator?presentation.serialize(payload):payload));};
  const fail=(status,code)=>send(status,{error:code});
  try{
   const u=new URL(req.url,'http://localhost');const p=u.pathname.replace(/^\/api\/video(?=\/|$)/,'/api/aiide-video').replace(/^\/api\/media(?=\/|$)/,'/api/seedance');
   const hostHeader=req.headers.host??'';const publicRequest=external&&hostHeader===external.host;if(!publicRequest&&!originSet.has(`http://${hostHeader}`))return fail(403,'HOST_DENIED');
   if(req.method!=='GET'&&req.method!=='HEAD'){
     if(!req.headers.origin||(publicRequest?req.headers.origin!==external.origin:!originSet.has(req.headers.origin))||!['same-origin','none',undefined].includes(req.headers['sec-fetch-site']))return fail(403,'ORIGIN_DENIED');
   }
   if(publicRequest&&p.startsWith('/reference-media/')&&['HEAD','GET'].includes(req.method)){
    const asset=delivery.authorize(p);
    if(!asset)return fail(404,'MEDIA_UNAVAILABLE');
    const {bytes}=await seedance.readAsset(asset.id);
    res.writeHead(200,{...security,'content-type':asset.mime,'content-length':bytes.length});
    res.end(req.method==='HEAD'?undefined:bytes);return;
   }
   const readBinary=async(limit=20*1024*1024)=>{
     if(req.headers['content-type']!=='application/octet-stream')throw Object.assign(Error('BAD_CONTENT_TYPE'),{status:415});
     const contentLength=Number(req.headers['content-length']||0);if(contentLength>limit)throw Object.assign(Error('ASSET_TOO_LARGE'),{status:413});
     const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.byteLength;if(bytes>limit)throw Object.assign(Error('ASSET_TOO_LARGE'),{status:413});chunks.push(chunk);}
     return Buffer.concat(chunks);
   };
   const readJson=async(maxBytes=12_000)=>{
     if(!req.headers['content-type']?.startsWith('application/json'))throw Object.assign(Error('BAD_CONTENT_TYPE'),{status:415});
     const arr=[];let size=0;for await(const c of req){size+=c.length;if(size>maxBytes)throw Object.assign(Error('BODY_TOO_LARGE'),{status:413});arr.push(c);}
     let data;try{data=JSON.parse(Buffer.concat(arr).toString('utf8'));}catch{throw Object.assign(Error('BAD_JSON'),{status:400});}
     return operator?presentation.input(data):data;
   };
   if(req.method==='GET'&&p==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8',...security});const template=(await readFile(join(dir,'ui.html'),'utf8')).replace('<html lang="id">',managedVideo?'<html lang="id" data-production-ui>':'<html lang="id">');
     res.end(currentSession?.role==='admin'?template:template.replace(/<!-- admin:start -->[\s\S]*?<!-- admin:end -->/g,''));
     return;}
   if(req.method==='GET'&&p==='/admin-keys.js'){
     if(currentSession?.role!=='admin')return fail(403,'ADMIN_REQUIRED');
     res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'admin-keys.js')));return;
   }
   // Router B Fase 2: kartu per provider (ESM). Admin-only seperti admin-keys.js.
   if(req.method==='GET'&&p==='/provider-cards.mjs'){
     if(currentSession?.role!=='admin')return fail(403,'ADMIN_REQUIRED');
     res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'provider-cards.mjs')));return;
   }
   if(req.method==='GET'&&p==='/dramasaku-logo.png'){res.writeHead(200,{'content-type':'image/png',...security});res.end(await readFile(resolve(dir,'../web/public/dramasaku-logo.png')));return;}
   if(req.method==='GET'&&p==='/app.css'){res.writeHead(200,{'content-type':'text/css; charset=utf-8',...security});res.end(await readFile(join(dir,'app.css')));return;}
   if(req.method==='GET'&&p==='/i18n.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'i18n.js')));return;}
   if(req.method==='GET'&&p==='/video-control.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'video-control.js')));return;}
   if(req.method==='GET'&&p==='/video-mentions.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'video-mentions.js')));return;}
   if(req.method==='GET'&&p==='/internal.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'internal.js')));return;}
   if(req.method==='GET'&&p==='/previz.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'previz.js')));return;}
   if(req.method==='GET'&&p==='/credits.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'credits.js')));return;}
   if(req.method==='GET'&&p==='/app.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'app.js')));return;}
   if(req.method==='GET'&&p==='/api/health')return send(200,{ok:true,mode:'local_operator',production:false,paidCallsEnabled:(liveEnabled&&capabilityVerified)||(activation?(await activation.status({cachedOnly:true})).ready:(aiideVideoEnabled&&aiideVideoCapabilityVerified))||(ttsEnabled&&(ttsCapabilityVerified||aiideTtsCapabilityVerified))});
   if(req.method==='GET'&&p==='/motion-studio.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'motion-studio.js')));return;}
   if(req.method==='GET'&&p==='/image-studio.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'image-studio.js')));return;}
   if(req.method==='GET'&&p==='/workflow.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,'workflow.js')));return;}
   if(req.method==='GET'&&/^\/workflow-core\/(index|profile|intent|grades|camera|image|motion)\.mjs$/.test(p)){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(resolve(dir,'../../packages/workflow/src',p.split('/').at(-1))));return;}
   if(req.method==='GET'&&/^\/workflow-(cinematic-ui|visual|diagram)\.mjs$/.test(p)){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8',...security});res.end(await readFile(join(dir,p.slice(1))));return;}
   if(req.method==='GET'&&p==='/workflow-cinematic.css'){res.writeHead(200,{'content-type':'text/css; charset=utf-8',...security});res.end(await readFile(join(dir,'workflow-cinematic.css')));return;}
   if(req.method==='GET'&&/^\/workflow-styles\/[a-z0-9-]+\.jpg$/.test(p)){res.writeHead(200,{'content-type':'image/jpeg',...security});res.end(await readFile(join(dir,'workflow-styles',p.split('/').at(-1))));return;}
   const s=currentSession;
   const member=s?.role==='operator';
   const {workspace,production,images,workflow,root:creativeRoot}=member?await forOperator(s.ownerId):adminWorkspace;
   const reserveCredit=billing&&((id,spec,cap)=>billing.hold(id,s.ownerId,spec,cap));
   const currentProject=member?async()=>s.ownerId:workspaceProject;
   const checkRefs=input=>{if(member)for(const ref of input?.assets??[]){if(seedance.resolveAsset(ref?.assetId)?.projectId!==s.ownerId)throw Object.assign(Error('ASSET_NOT_FOUND'),{code:'ASSET_NOT_FOUND',status:404});}};

   const loginOrigin=publicRequest?external.origin:'http://'+hostHeader;
   if(req.method==='POST'&&p==='/api/auth/google/start'){
     if(!googleAuth.enabled)return fail(503,'GOOGLE_NOT_CONFIGURED');
     const {intent,legacyCode}=await readJson(1024);
     if(!['signup','signin'].includes(intent)||(legacyCode&&!(intent==='signup'&&/^aragi_[a-f0-9]{48}$/.test(legacyCode))))return fail(422,'INVALID_LOGIN');
     try{
       const flow=googleAuth.start(intent,loginOrigin,legacyCode);
       return send(200,{location:flow.location},{'set-cookie':flow.cookie});
     }catch{return fail(429,'GOOGLE_BUSY');}
   }
   if(req.method==='GET'&&p==='/auth/google/callback'){
     let location='/#overview';
     const cookies=[googleAuth.clearCookie(loginOrigin)];
     try{
       const identity=await googleAuth.finish(u.searchParams,req.headers.cookie||'',loginOrigin);
       const created=await edit(async()=>issueSession('operator',await accounts.google(identity),publicRequest));
       cookies.push(created.cookie);
     }catch(error){
       const known=['cancelled','expired','signup_required','revoked','link_failed'];
       location='/?auth='+(known.includes(error.code)?error.code:'unverified');
     }
     res.writeHead(303,{...security,location,'set-cookie':cookies});res.end();return;
   }
   if(req.method==='GET'&&p==='/api/session')return send(200,{authenticated:!!s,creditEnabled:!!credits,googleEnabled:googleAuth.enabled,role:s?.role??null,interfaceMode:s?.interfaceMode??null,csrf:s?.csrf??null,offlineOnly:!aiideAutoActivate&&!aiideVideoEnabled&&!liveEnabled&&!ttsEnabled&&!imageEnabled});
   if(req.method==='POST'&&p==='/api/login'){
     const body=await readJson();
     return await edit(async()=>{
     const a=failed.get('local')??{count:0,until:0};if(a.count>=5&&a.until>Date.now())return fail(429,'RATE_LIMITED');
     if(body?.interfaceMode!==undefined&&body.interfaceMode!=='admin')return fail(403,'GOOGLE_LOGIN_REQUIRED');
     if(typeof body?.token!=='string'||(password?!await password.verify(body.token):denyKey(body.token,adminToken))){
       failed.set('local',{count:a.count+1,until:Date.now()+5*60_000});return fail(401,'INVALID_CREDENTIALS');
     }
     failed.delete('local');
     const created=issueSession('admin','local-admin',publicRequest);
     return send(200,{authenticated:true,csrf:created.csrf},{'set-cookie':created.cookie});
     });
   }
   if(!s)return fail(401,'AUTH_REQUIRED');
   if(req.method==='POST'||req.method==='DELETE'||req.method==='PATCH'){
     if(!req.headers['x-dramasaku-csrf']||denyKey(req.headers['x-dramasaku-csrf'],s.csrf))return fail(403,'CSRF_DENIED');
   }
   if(s.interfaceMode==='user'&&/^\/api\/(keys|key-pools|video-control|team|studio|demo|project-package|aiide-video\/import)(?:\/|$)/.test(p))return fail(403,'ADMIN_REQUIRED');
   async function syncRouteCredit(provider){
    try{
      const balances=credits.lotBalances().filter(l=>l.provider===provider);
      if(!balances.length)return;
      const remainingRp=balances.reduce((n,l)=>n+l.remainingRp,0);
      const control=aiideVideo.control();
      const route=control.routes.find(r=>r.id===provider);
      if(!route)return false;
      // Tanpa perubahan angka, jangan panggil configure(): tiap configure()
      // menaikkan revision + menulis ulang — sinkron di tiap buka halaman
      // tidak boleh membuat tab lain gagal simpan karena revision basi.
      if(route.credit===remainingRp)return true;
      await aiideVideo.configure({provider,enabled:route.enabled,limit:route.limit,priority:route.priority,quote:route.quote,credit:remainingRp,mode:control.mode,manual:control.manual,revision:control.revision});
      return true;
    }catch(e){console.error('syncRouteCredit failed',provider,e?.message);return false;}
  }
  // Auto-approve (Mode Go-Live): setelah request tercatat sebagai
  // 'requested', coba konfirmasi otomatis. fund() yang dipakai SAMA dengan
  // ACC manual (kind 'topup', related = id request, lot draw, ledger identik)
  // ditambah penanda otomatis di reason. Gagal apa pun -> request tetap
  // pending untuk ACC manual; kegagalan di sini TIDAK BOLEH menggagalkan
  // pembuatan request (request sudah tercatat di atas).
  async function tryAutoApprove(owner,body){
    try{
      const control=aiideVideo.control();
      const routes=creativeRouteProviders().map(id=>control.routes.find(r=>r.id===id)).filter(Boolean);
      const decision=evaluateAutoApprove({amount:body.amount,routes,lots:credits.lotBalances()});
      if(!decision.approved)return {autoApproved:false,reason:decision.reason,reasonText:autoApproveReasonText(decision.reason)};
      credits.fund({owner,kind:'topup',amount:body.amount,reference:`auto-approve:${body.id}`,related:body.id,reason:autoApproveFundReason(decision.provider),lot:decision.lotId});
      await syncRouteCredit(decision.provider);
      return {autoApproved:true,provider:decision.provider};
    }catch(e){console.error('auto-approve failed',e?.message);return {autoApproved:false,reason:'AUTO_APPROVE_FUND_FAILED',reasonText:autoApproveReasonText('AUTO_APPROVE_FUND_FAILED')};}
  }
  if(p.startsWith('/api/credits/')){
     if(!credits)return fail(409,'CREDIT_UNAVAILABLE');
     if(req.method==='GET'&&p==='/api/credits/prices')return send(200,{offers:await studioPrices(s.ownerId,images,await currentProject(),!operator)});
     if(req.method==='GET'&&p==='/api/credits/me')return send(200,credits.statement(s.ownerId));
     if(req.method==='POST'&&p==='/api/credits/request'){const body=await readJson(1024);credits.request(s.ownerId,body);return send(201,{ok:true,...await tryAutoApprove(s.ownerId,body)});}
     if(req.method==='POST'&&p==='/api/credits/estimate'){
       const body=await readJson(16000);
       let spec;
       if(body.studio==='voice'){if(operator)body.input={...body.input,provider:await voiceRoute()};const plan=tts.preview(body.input);spec={studio:'voice',provider:plan.provider,model:plan.model,quantity:plan.characters};}
       else if(['image','workflow'].includes(body.studio)&&typeof body.model==='string'){const creative=await studioCapabilities.status({service:body.studio});spec={studio:body.studio,provider:creative.provider??'aiide',model:body.model};}
       else return fail(422,'CREDIT_INVALID');
       return send(200,{cap:credits.estimate(spec),available:credits.balance(s.ownerId).available});
     }
     if(s.role!=='admin'||s.interfaceMode!=='admin')return fail(403,'ADMIN_REQUIRED');
     if(req.method==='GET'&&p==='/api/credits/admin'){
       const users=[{id:'local-admin',label:'Admin'},...await accounts.list()];
       const data=credits.admin();
       for(const u of data.usage)if(['video','motion'].includes(u.studio)){
         try{const job=aiideVideo.job(u.job);u.taskId=job.providerTaskId;u.jobState=job.status;u.needsSettlement=job.needsSettlement===true;u.settleError=job.settleError||null;}catch{}
       }
       return send(200,{...data,users});
     }
     if(req.method==='GET'&&p==='/api/credits/lots')return send(200,{lots:credits.lotBalances()});
     if(req.method==='POST'){
       const body=await readJson(5000);
       if(p==='/api/credits/fund'){
         if(body.owner!=='local-admin'&&!(await accounts.list()).some(a=>a.id===body.owner))return fail(404,'ACCOUNT_NOT_FOUND');
         credits.fund(body);
        if(body.lot){const lot=credits.lotBalances().find(l=>l.id===body.lot);if(lot)await syncRouteCredit(lot.provider);}
       }else if(p==='/api/credits/settle'){
         if(['waiting','sending'].includes(aiideVideo.creditJob(body.job)?.state))return fail(409,'CREDIT_NOT_SENT');
         credits.settle(body);
         const row=credits.admin().usage.find(u=>u.job===body.job);
         // Settle mengurangi sisa lot -> sinkronkan sisa anggaran rute
         // provider itu (§5.8; fund/lot sudah memanggil syncRouteCredit).
         if(row?.provider)await syncRouteCredit(row.provider);
         return send(200,{ok:true,job:body.job,...(row?{state:row.state,actual:row.actual,charged:row.charged,balance:credits.balance(row.owner)}:{})});
       }
       else if(p==='/api/credits/lot'){credits.lot(body);await syncRouteCredit(body.provider);}
      else if(p==='/api/credits/sync-route-credit'){const providers=body.provider?[body.provider]:[...new Set(credits.lotBalances().map(l=>l.provider))];const synced=[],failed=[];for(const provider of providers){if(await syncRouteCredit(provider))synced.push(provider);else failed.push(provider);}return send(200,{ok:true,synced,failed});}
       else if(p==='/api/credits/rate')credits.rate(body);
       else return fail(404,'UNKNOWN_ACTION');
       return send(200,{ok:true});
     }
     return fail(404,'UNKNOWN_ACTION');
   }
   const previzBatch=/^\/api\/previz\/batches(?:\/([a-f0-9-]{36})(?:\/clips\/([1-9]\d{0,3}))?|\/attach)?$/.exec(p);
   if(previzBatch&&publicRequest)return fail(403,'WARKAI_LOCAL_ONLY');
   if(member){
    const asset=/^\/api\/seedance\/assets\/([a-f0-9]{24})\/(inspect|media|reference)$/.exec(p);
    const draft=/^\/api\/aiide-video\/drafts\/([a-f0-9]{24})$/.exec(p);
    if(draft&&(await seedance.getJob(draft[1])).projectId!==s.ownerId)return fail(404,'JOB_NOT_FOUND');
    const job=/^\/api\/aiide-video\/jobs\/([a-f0-9]{24})\/(media|cancel|check)$/.exec(p);
    if(asset&&seedance.resolveAsset(asset[1])?.projectId!==s.ownerId)return fail(404,'ASSET_NOT_FOUND');
    if(job&&aiideVideo.job(job[1]).ownerId!==s.ownerId)return fail(404,'AIIDE_JOB_NOT_FOUND');
    const ownedCreativeRoute=/^\/api\/(?:workflow\/documents\/[a-f0-9]{24}|images\/jobs\/[a-f0-9]{24}\/(?:media|check))$/.test(p);
    const speech=/^\/api\/tts\/jobs\/([a-f0-9]{24})\/(?:audio|draft|attach)$/.exec(p);
    if(speech&&!tts.ownedBy(speech[1],s.ownerId))return fail(404,'TTS_JOB_NOT_FOUND');
    const removeAsset=req.method==='DELETE'&&/^\/api\/seedance\/assets\/([a-f0-9]{24})$/.exec(p);
    if(removeAsset&&seedance.resolveAsset(removeAsset[1])?.projectId!==s.ownerId)return fail(404,'ASSET_NOT_FOUND');
    if(!asset&&!job&&!draft&&!speech&&!removeAsset&&!ownedCreativeRoute&&!previzBatch&&!operatorEndpoints.has(p))return fail(403,'ADMIN_REQUIRED');
   }
   if(req.method==='POST'&&p==='/api/video-control/reconcile')return send(200,await aiideVideo.reconcile(await readJson()));
   if(req.method==='GET'&&p==='/api/video-control')return send(200,{...aiideVideo.control(),accounts:await accounts.list(),jobs:(await aiideVideo.list()).jobs});
   if(req.method==='POST'&&p==='/api/video-control'){const data=await readJson();return send(200,await aiideVideo.configure(data));}
   if(req.method==='DELETE'&&/^\/api\/video-control\/accounts\/[a-f0-9]{24}$/.test(p)){
    const id=p.split('/').at(-1);await edit(()=>accounts.revoke(id));
    for(const [key,value] of sessions)if(value.ownerId===id)sessions.delete(key);
    return send(200,{revoked:true});
   }
   if(req.method==='POST'&&/^\/api\/aiide-video\/jobs\/[a-f0-9]{24}\/cancel$/.test(p))return send(200,{job:await aiideVideo.cancel(p.split('/')[4],(member?s.ownerId:aiideVideo.job(p.split('/')[4]).ownerId))});
   if(req.method==='POST'&&p==='/api/team/password'){
     if(!password)return fail(409,'TEAM_LOGIN_DISABLED');
     const body=await readJson(4096);
     return await edit(async()=>{
       if(!session(req))return fail(401,'AUTH_REQUIRED');
       if(!await password.verify(body?.currentPassword))return fail(403,'WRONG_PASSWORD');
       if(!validTeamPassword(body?.newPassword))return fail(422,'PASSWORD_POLICY');
       await password.replace(body.newPassword);
       sessions.clear();
       return send(200,{changed:true});
     });
   }
   if(req.method==='POST'&&p==='/api/logout'){
     const m=/(?:^|;\s*)ds_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'');if(m)sessions.delete(m[1]);return send(200,{ok:true},{'set-cookie':'ds_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
   }
   if(req.method==='GET'&&p==='/api/workflow'){
    const state=await workflow.state(),live=await videoStatus(s.ownerId,s.interfaceMode==='user');
    state.dispatches=state.dispatches.map(d=>{if(!d.jobId)return d;try{return {...d,job:aiideVideo.job(d.jobId)};}catch{return d;}});
    let llmModels=[],llmProvider=null;if(managedVideo){const creative=await studioCapabilities.status({service:'llm'});llmProvider=creative.provider??null;llmModels=(creative.catalogModels||[]).filter(isLlmModel);}else if(activation){llmProvider='aiide';llmModels=(await activation.status()).catalogModels?.filter(isLlmModel)||[];}
    return send(200,{...state,live,llmModels,llmProvider});
   }
   if(req.method==='GET'&&p==='/api/previz/targets')return send(200,{targets:previzTargets(),renderer:publicRequest?'local_only':'assisted_local'});
   if(req.method==='POST'&&p==='/api/previz/document'){
    const name=String(req.headers['x-previz-format']||'');
    return send(200,{text:await extractWorkflowDocument(await readBinary(5*1024*1024),'story.'+name)});
   }
   if(req.method==='GET'&&p==='/api/previz/batches')return send(200,{batches:await warkai.list(s.ownerId)});
   if(req.method==='GET'&&previzBatch?.[1]&&!previzBatch[2])return send(200,await warkai.status(s.ownerId,previzBatch[1]));
   if(req.method==='POST'&&p==='/api/previz/batches/attach'){
    const {id}=await readJson(1024);
    return await edit(async()=>send(200,await warkai.attach(s,id)));
   }
   if(req.method==='POST'&&['/api/previz/plan','/api/previz/batches'].includes(p)){
    const input=await readJson(512000), plan=planPreviz(input);
    if(input.workflow){
     const current=await workflow.state();
     if(current.projectId!==input.workflow.projectId||current.revision!==input.workflow.revision||current.data.brief.trim()!==input.story.trim())return fail(409,'PREVIZ_WORKFLOW_CHANGED');
     plan.source={kind:'workflow',projectId:current.projectId,revision:current.revision,title:current.data.title};
    }else plan.source={kind:'standalone'};
    if(previzBatch)return await edit(async()=>send(201,await warkai.submit(s.ownerId,plan)));
    return send(200,plan);
   }
   if(req.method==='GET'&&p==='/api/workflow/example')return send(200,JSON.parse(await readFile(resolve(dir,'../../examples/workflow-romcom.json'),'utf8')));
   if(req.method==='POST'&&p==='/api/workflow/save'){const body=await readJson(8000000);return send(200,await edit(()=>workflow.save(body)));}
   if(req.method==='POST'&&p==='/api/workflow/approve'){const body=await readJson();return send(200,await edit(()=>workflow.approve(body)));}
   if(req.method==='POST'&&p==='/api/workflow/rollback'){const body=await readJson();return send(200,await edit(()=>workflow.rollback(body)));}
   if(req.method==='POST'&&p==='/api/workflow/master'){const body=await readJson();return send(200,await edit(()=>workflow.attachMaster(body)));}
   if(req.method==='POST'&&p==='/api/workflow/reference'){const body=await readJson();return send(200,await edit(()=>workflow.reference(body)));}
   if(req.method==='POST'&&p==='/api/workflow/reference/remove'){const body=await readJson();return send(200,await edit(()=>workflow.removeReference(body)));}
   if(req.method==='POST'&&p==='/api/workflow/storyboard'){const body=await readJson();return send(200,await edit(()=>workflow.setStoryboard(body)));}
   if(req.method==='POST'&&p==='/api/workflow/dispatch'){const body=await readJson();return send(200,await edit(()=>workflow.dispatch(body)));}
   if(req.method==='POST'&&p==='/api/workflow/analyse'){
    const body=await readJson(10000),before=await workflow.state();
    if(body.expectedRevision!==before.revision||body.projectId!==before.projectId)return fail(409,'WORKFLOW_CHANGED_RELOAD');
    const operationKey=s.ownerId+':'+before.projectId+':'+before.revision;
    if(workflowOperations.has(operationKey))return fail(409,'WORKFLOW_OPERATION_RUNNING');
    workflowOperations.add(operationKey);
    try{
    let data=before.data;
    const analysisId='llm-'+createHash('sha256').update(JSON.stringify([s.ownerId,before.projectId,before.revision,body.operation||'analyse',body.model])).digest('hex').slice(0,32);
    const checkAnalysis=billing&&((model,provider)=>credits.checkHold(analysisId,s.ownerId,{studio:'workflow',provider:provider??'aiide',model},body.approvedCap));
    const reserveAnalysis=reserveCredit&&((model,provider)=>reserveCredit(analysisId,{studio:'workflow',provider:provider??'aiide',model},body.approvedCap));
    const observeAnalysis=billing&&(usage=>credits.observe(analysisId,usage));
    if(body.operation==='qc'){
     if(data.rubric.length!==10)return fail(422,'WORKFLOW_RUBRIC_REQUIRED');
     const result=await runWorkflowLlm({checkCredit:checkAnalysis,observeCredit:observeAnalysis,reserveCredit:reserveAnalysis,data,operation:'qc',model:body.model,keyPools,activation,creativeCapabilities:managedVideo?studioCapabilities:null,fetchImpl:workflowLlmFetchImpl,consent:body.consent});
     data=validateWorkflow({...data,scores:result.scores,hardChecks:result.hardChecks,qcSource:'aiide'});
    }else if(['aiide','studio'].includes(body.mode)){
     const result=await runWorkflowLlm({checkCredit:checkAnalysis,observeCredit:observeAnalysis,reserveCredit:reserveAnalysis,data,operation:'analyse',model:body.model,keyPools,activation,creativeCapabilities:managedVideo?studioCapabilities:null,fetchImpl:workflowLlmFetchImpl,consent:body.consent});
     data=validateWorkflow(reconcileWorkflowReferences(data,{...data,assets:result.assets,scenes:result.scenes,shots:result.shots,hardGoals:result.hardGoals,scores:[],hardChecks:[],qcSource:null}));
    }else data=validateWorkflow(localWorkflowPlan(data));
    if(!workflowTimeline(data).valid)return fail(422,'WORKFLOW_DURATION_MISMATCH');
    return send(200,await edit(()=>workflow.save({...body,data,note:body.operation==='qc'?'Review QC':['aiide','studio'].includes(body.mode)?'Mapping':'Kerangka mapping lokal'})));
    }finally{workflowOperations.delete(operationKey);}

   }
   if(req.method==='GET'&&/^\/api\/workflow\/documents\/[a-f0-9]{24}$/.test(p)){
    const state=await workflow.state(),item=state.data.documents.find(d=>d.id===p.split('/')[4]);
    if(!item)return fail(404,'DOCUMENT_NOT_FOUND');
    const bytes=await readFile(resolve(creativeRoot,'workflow','documents',item.id+'.source'));
    return send(200,{text:await extractWorkflowDocument(bytes,item.name)});
   }
   if(req.method==='POST'&&p==='/api/workflow/documents'){
    const body=await readJson(7100000);
    if(typeof body.name!=='string'||body.name.length>180||typeof body.base64!=='string'||body.base64.length>7000000)return fail(422,'DOCUMENT_MAX_5MB');
    const bytes=Buffer.from(body.base64,'base64');if(bytes.toString('base64')!==body.base64)return fail(422,'DOCUMENT_INVALID');
    const text=await extractWorkflowDocument(bytes,body.name),state=await workflow.state(),documentId=randomBytes(12).toString('hex');
    if(body.expectedRevision!==state.revision||body.projectId!==state.projectId)return fail(409,'WORKFLOW_CHANGED_RELOAD');
    const folder=resolve(creativeRoot,'workflow','documents');await mkdir(folder,{recursive:true,mode:0o700});
    await writeFile(join(folder,documentId+'.source'),bytes,{mode:0o600,flag:'wx'});
    const data={...state.data,documents:[...state.data.documents,{id:documentId,name:body.name,sha256:createHash('sha256').update(bytes).digest('hex')}]};
    return send(201,{state:await edit(()=>workflow.save({...body,data,note:'Lampiran dokumen'})),text});
   }
   if(req.method==='GET'&&p==='/api/workflow/export'){
    const data=await workflow.state(),body=JSON.stringify({kind:'studio.workflow-draft',version:1,project:operator?presentation.serialize(data.data):data.data},null,2);
    res.writeHead(200,{'content-type':'application/json; charset=utf-8','content-disposition':'attachment; filename="workflow-draft.json"',...security});res.end(body);return;
   }
   if(req.method==='GET'&&p==='/api/workspace'){const saved=await workspace.read();return send(200,{saved,currentInputHash:saved?.workspace?.input?portableHash(saved.workspace.input):null});}
   if(req.method==='POST'&&p==='/api/workspace/preview')return send(200,workspace.preview(await readJson(40_000)));
   if(req.method==='POST'&&p==='/api/workspace/save'){
     const {expectedCurrentInputHash=null,...input}=await readJson(40_000);
     const saved=await edit(()=>workspace.save(input,{expectedCurrentInputHash}));
     return send(200,{workspace:saved,currentInputHash:portableHash(saved.input)});
   }
   if(req.method==='GET'&&p==='/api/workspace/export'){
     const data=await workspace.exportPortable();const body=JSON.stringify(operator?presentation.serialize(data):data);
     res.writeHead(200,{'content-type':'application/json; charset=utf-8','content-disposition':'attachment; filename="dramasaku-proyek.json"','content-length':Buffer.byteLength(body),...security});res.end(body);return;
   }
   if(req.method==='POST'&&p==='/api/workspace/import'){
     const input=await readJson(90_000);if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['project','replace','expectedCurrentInputHash'].includes(k)))return fail(422,'PROJECT_IMPORT_INVALID');
     const imported=await edit(()=>workspace.importPortable(input.project,{replace:input.replace===true,expectedCurrentInputHash:input.expectedCurrentInputHash??null}));return send(200,{workspace:imported});
   }
   if(req.method==='GET'&&p==='/api/image/status'){const s=await images.status(await currentProject());return send(200,{...s,liveAvailable:s.enabled&&s.availableModels.length>0,paidCalls:false});}
   if(req.method==='GET'&&p==='/api/seedance/catalog')return send(200,seedanceCatalog());
   if(req.method==='GET'&&p==='/api/tts/status'){const state=await tts.list(),projectId=await currentProject();state.jobs=state.jobs.filter(j=>(!member&&!j.projectId)||j.projectId===projectId);if(operator){const selected=state.providers.find(p=>p.liveAvailable&&p.configured)||state.providers.find(p=>p.configured)||state.providers[0];return send(200,{enabled:state.enabled,available:selected.configured&&selected.liveAvailable,maxDaily:state.maxDaily,usedToday:state.usedToday,jobs:state.jobs});}return send(200,state);}
   const speechInput=async()=>{const input=await readJson(16000);if(operator)input.provider=await voiceRoute();return input;};
   if(req.method==='POST'&&p==='/api/tts/preview')return send(200,tts.preview(await speechInput()));
   if(req.method==='POST'&&p==='/api/tts/draft')return send(201,{job:await tts.draft(await speechInput(),{projectId:await currentProject()})});
   if(req.method==='GET'&&/^\/api\/tts\/jobs\/[a-f0-9]{24}\/draft$/.test(p))return send(200,{draft:await tts.readDraft(p.split('/')[4])});
   if(req.method==='POST'&&p==='/api/tts/generate'){const body=await readJson(16000);if(operator)body.input={...body.input,provider:await voiceRoute()};return send(201,{job:await tts.generate(body,{projectId:await currentProject(),reserveCredit,releaseCredit:billing?.release,observeCredit:billing&&((id,data)=>credits.observe(id,data))})});}
   if(req.method==='GET'&&/^\/api\/tts\/jobs\/[a-f0-9]{24}\/audio$/.test(p)){
     const audio=await tts.audio(p.split('/')[4]);res.writeHead(200,{'content-type':'audio/mpeg','content-length':audio.size,'content-disposition':'inline; filename="dramasaku-narration.mp3"',...security});audio.stream.pipe(res);return;
   }
   if(req.method==='POST'&&/^\/api\/tts\/jobs\/[a-f0-9]{24}\/attach$/.test(p)){
     const audio=await tts.audio(p.split('/')[4]);const asset=await seedance.addAsset(audio.bytes,'dramasaku-voiceover.mp3',{projectId:await currentProject()});return send(201,{asset});
   }
   if(req.method==='GET'&&p==='/api/aiide-video/catalog'){
    const catalog=aiideVideoCatalog();
    if(!managedVideo)return send(200,catalog);
    const {automaticFormat,availableModels}=await videoStatus(s.ownerId);
    const all=[...catalog.models,...profiles,...(automaticFormat?[automaticFormat]:[])];
    // Routing per-key (§5.4): UI user hanya menerima model dari key aktif
    // yang ON. Admin tetap menerima daftar lengkap untuk pengaturan.
    if(operator){
     const allowed=new Set(availableModels??[]);
     return send(200,{...catalog,models:all.filter(m=>allowed.has(m.id))});
    }
    return send(200,{...catalog,models:all});
   }
   if(req.method==='POST'&&p==='/api/aiide-video/preview'){const input=await readJson(100000);checkRefs(input);await inspectInput(input);const plan=await aiideVideo.prepare(input,videoAsset);return send(200,{...(operator?{model:plan.model,mode:plan.mode,requestHash:plan.requestHash,missingReferences:plan.missingReferences}:plan),quote:aiideVideo.control().routes.find(r=>r.id===plan.provider)?.quote});}
   if(req.method==='POST'&&p==='/api/aiide-video/test'){const input=await readJson(100000);checkRefs(input);if(managedVideo&&(profiles.some(m=>m.id===input.model)||input.model==='aragi-seedance-2.5')){const plan=await aiideVideo.prepare(input,videoAsset);return send(200,{plan,checks:['contract'],outboundRequests:0});}return send(200,await testAiideLocally(input,seedance));}
   if(req.method==='GET'&&p==='/api/aiide-video/drafts'){const projectId=await currentProject(),jobs=seedance.listJobs().filter(j=>(!member&&!j.projectId)||j.projectId===projectId);return send(200,{jobs:jobs.filter(j=>j.provider!=='volcengine'),legacyJobs:jobs.filter(j=>j.provider==='volcengine')});}
   if(req.method==='POST'&&p==='/api/aiide-video/drafts'){const input=await readJson(100000);checkRefs(input);await inspectInput(input);const plan=await aiideVideo.prepare(input,videoAsset);return send(201,await seedance.createJob(plan.input,{provider:plan.provider,projectId:await currentProject()}));}
   if(req.method==='GET'&&/^\/api\/aiide-video\/drafts\/[a-f0-9]{24}$/.test(p)){const job=await seedance.getJob(p.split('/')[4]);if(job.provider==='volcengine')return fail(404,'JOB_NOT_FOUND');return send(200,{job});}
   if(req.method==='GET'&&p==='/api/production')return send(200,await production.state());
   if(req.method==='POST'&&/^\/api\/production\/(brief|review|timeline|render)$/.test(p)){const input=await readJson(30000);return send(p.endsWith('/render')?202:200,await edit(()=>production[p.split('/')[3]](input)));}
   if(req.method==='GET'&&/^\/api\/production\/renders\/[a-f0-9]{24}\/media$/.test(p)){const media=await production.media(p.split('/')[4]);res.writeHead(200,{'content-type':'video/mp4','content-length':media.size,'content-disposition':'inline; filename=dramasaku-film-lokal.mp4',...security});media.stream.pipe(res);return;}
   if(req.method==='GET'&&p==='/api/project-package/export'){let skipped=0;const data=await edit(()=>packages.export({onMissingDrafts:n=>{skipped=n;}}));const body=JSON.stringify(data);res.writeHead(200,{'content-type':'application/json; charset=utf-8','content-disposition':'attachment; filename=dramasaku-project.studio.json','x-skipped-video-drafts':String(skipped),'content-length':Buffer.byteLength(body),...security});res.end(body);return;}
   if(req.method==='POST'&&p==='/api/project-package/preview')return send(200,packages.preview(await readJson(95_000_000)));
   if(req.method==='POST'&&p==='/api/project-package/import'){const input=await readJson(95_000_000);return send(200,await edit(()=>packages.import(input)));}
   if(req.method==='GET'&&p==='/api/motion/status'){const projectId=await currentProject(),live=await videoStatus(s.ownerId,s.interfaceMode==='user');return send(200,{live:{...live,jobs:aiideVideo.motionJobs(projectId)},catalog:aiideVideoCatalog(),dedicatedMotionControl:false,dedicatedState:'MOTION_CONTROL_NOT_SUPPORTED'});}
   if(req.method==='POST'&&(p==='/api/motion/preview'||p==='/api/motion/generate')){
    const body=await readJson(12000),projectId=await currentProject();if(body.expectedProjectId!==(member?(await workspace.read())?.projectId??null:projectId))return fail(409,'PROJECT_CHANGED_RELOAD');
    const spec=normalizeMotionSpec(body.motionSpec),input=compileMotion(body.prompt,spec,body.settings||{},id=>{const a=seedance.resolveAsset(id);return a&&((!member&&!a.projectId)||a.projectId===projectId)?a:null;});
    for(const ref of input.assets)await seedance.inspectAsset(ref.assetId);
    const plan=compileAiideRequest(input,videoAsset,{forDispatch:p.endsWith('/generate')});
    if(p.endsWith('/preview'))return send(200,{input,requestHash:plan.requestHash,missingReferences:plan.missingReferences,quote:aiideVideo.control().routes.find(r=>r.id==='aiide').quote,projectId,paidCalls:0});
    if(body.expectedRequestHash!==plan.requestHash)return fail(409,'AIIDE_REQUEST_CHANGED');
    return send(202,{job:await aiideVideo.submit({input,consent:body.consent,expectedQuote:body.expectedQuote,expectedRequestHash:body.expectedRequestHash},projectId,'motion_'+spec.mode,s.ownerId)});
   }
   if(req.method==='GET'&&p==='/api/images/status'){
     const state=await images.status(await currentProject());
     if(s.interfaceMode==='user')delete state.keyLabel;
     return send(200,state);
   }
   if(req.method==='POST'&&p==='/api/images/preview')return send(200,images.preview(await readJson(12000),await currentProject()));
   if(req.method==='POST'&&p==='/api/images/generate')return send(202,{job:await images.generate(await readJson(16000),await currentProject())});
   if(req.method==='POST'&&/^\/api\/images\/jobs\/[a-f0-9]{24}\/check$/.test(p))return send(200,{job:await images.check(p.split('/')[4],await currentProject())});
   if(req.method==='GET'&&/^\/api\/images\/jobs\/[a-f0-9]{24}\/media$/.test(p)){const {asset,bytes}=await images.media(p.split('/')[4],await currentProject());res.writeHead(200,{'content-type':asset.mime,'content-length':bytes.length,'content-disposition':u.searchParams.get('download')==='1'?'attachment; filename="dramasaku-image-'+p.split('/')[4]+'.'+(asset.mime==='image/jpeg'?'jpg':asset.mime==='image/webp'?'webp':'png')+'"':'inline',...security});res.end(bytes);return;}
   if(req.method==='GET'&&p==='/api/studio/status')return send(200,{version:'0.8.0',mode:'local_internal',tools:await localTools(),paidVideoEnabled:activation?(await activation.status()).ready:aiideVideoEnabled&&aiideVideoCapabilityVerified,paidTtsEnabled:ttsEnabled&&(ttsCapabilityVerified||aiideTtsCapabilityVerified),paidImageEnabled:imageEnabled&&(await images.status(await currentProject())).availableModels.length>0,readOnlyAiide:aiideReadOnlyEnabled,modelCount:aiideVideoCatalog().models.length,sharing:'portable_package',maxPackageMediaBytes:64*1024*1024,multiUser:false});
   if(req.method==='GET'&&p==='/api/aiide-video/status')return send(200,await videoStatus(s.ownerId,s.interfaceMode==='user'));
   if(req.method==='POST'&&p==='/api/aiide-video/import')return send(201,{job:await aiideVideo.importTask(await readJson(3000),await currentProject())});
   if(req.method==='POST'&&p==='/api/aiide-video/submit'){const body=await readJson(100000);checkRefs(body?.input);await inspectInput(body?.input);return send(201,{job:await aiideVideo.submit(body,await currentProject(),'local_generation',s.ownerId)});}
   if(req.method==='POST'&&/^\/api\/aiide-video\/jobs\/[a-f0-9]{24}\/check$/.test(p))return send(200,{job:managedVideo?aiideVideo.job(p.split('/')[4]):await aiideVideo.check(p.split('/')[4])});
   if(req.method==='POST'&&/^\/api\/aiide-video\/jobs\/[a-f0-9]{24}\/attach$/.test(p)){
     return await edit(async()=>{
      const asset=await aiideVideo.attach(p.split('/')[4],await currentProject());
      return send(201,{asset});
     });
   }
   if(req.method==='GET'&&(previzBatch?.[2]||/^\/api\/aiide-video\/jobs\/[a-f0-9]{24}\/media$/.test(p))){
     const info=previzBatch?.[2]?await warkai.media(s.ownerId,previzBatch[1],Number(previzBatch[2])):await aiideVideo.mediaPath(p.split('/')[4],{preview:u.searchParams.get('download')!=='1'});
     if(info.cleanup){if(res.destroyed){info.stream.destroy();await info.cleanup();return;}res.once('close',()=>{void info.cleanup();});}
     const filename=previzBatch?'previz-'+previzBatch[1]+'-'+previzBatch[2]:'dramasaku-'+p.split('/')[4];
     const disposition=u.searchParams.get('download')==='1'?'attachment':'inline';
     const headers={...security,'accept-ranges':'bytes','content-type':'video/mp4','content-disposition':disposition+'; filename="'+filename+'.mp4"'};
     let stream=info.stream;
     if(req.headers.range){
      const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      const start=match?.[1]?Number(match[1]):Math.max(0,info.size-Number(match?.[2]));
      const end=match?.[1]&&match[2]?Math.min(info.size-1,Number(match[2])):info.size-1;
      stream.destroy();
      if(!match||(!match[1]&&!match[2])||!Number.isSafeInteger(start)||start>end){
       res.writeHead(416,{...headers,'content-range':'bytes */'+info.size});res.end();return;
      }
      stream=createReadStream(info.path,{start,end});
      res.writeHead(206,{...headers,'content-range':'bytes '+start+'-'+end+'/'+info.size,'content-length':end-start+1});
     }else res.writeHead(200,{...headers,'content-length':info.size});
     res.once('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);return;
   }
   if(req.method==='GET'&&p==='/api/live/status')return send(200,await live.list());
   if(managedVideo&&p==='/api/live/submit')return fail(409,'VIDEO_ROUTE_DISABLED');
   if(req.method==='POST'&&p==='/api/live/submit')return send(201,{job:await live.submit(await readJson(16000))});
   if(req.method==='POST'&&/^\/api\/live\/jobs\/[a-f0-9]{24}\/check$/.test(p))return send(200,{job:await live.check(p.split('/')[4])});
   if(req.method==='GET'&&/^\/api\/live\/jobs\/[a-f0-9]{24}\/media$/.test(p)){const info=await live.mediaPath(p.split('/')[4]);res.writeHead(200,{'content-type':'video/mp4','content-length':info.size,'content-disposition':'inline; filename=dramasaku-live.mp4',...security});info.stream.pipe(res);return;}
   if(req.method==='DELETE'&&/^\/api\/seedance\/assets\/[a-f0-9]{24}$/.test(p)){
    return await edit(async()=>{
     if(aiideVideo.usesAsset(p.split('/')[4]))return fail(409,'VIDEO_REFERENCE_IN_QUEUE');
     if(production.isRenderSource(p.split('/')[4]))return fail(409,'RENDER_BUSY');
     await seedance.removeAsset(p.split('/')[4],await currentProject());
     await production.pruneMissingAssets();
     return send(200,{deleted:true});
    });
   }
   if(req.method==='GET'&&p==='/api/seedance/assets'){const projectId=await currentProject();return send(200,{assets:seedance.listAssets().filter(a=>(!member&&!a.projectId)||a.projectId===projectId)});}
   if(req.method==='POST'&&/^\/api\/seedance\/assets\/[a-f0-9]{24}\/reference$/.test(p)){const {reference}=await readJson(3000);return send(200,{asset:await seedance.bindReference(p.split('/')[4],reference)});}
   if(req.method==='POST'&&/^\/api\/seedance\/assets\/[a-f0-9]{24}\/inspect$/.test(p))return send(200,{asset:await seedance.inspectAsset(p.split('/')[4])});
   if(req.method==='POST'&&p==='/api/image-studio/import'){
    let name;try{name=decodeURIComponent(req.headers['x-asset-name']||'reference');}catch{return fail(422,'INVALID_ASSET_NAME');}
    if(!name.trim()||name.length>180)return fail(422,'INVALID_ASSET_NAME');
    const result=await importImage(await readBinary(),name);
    const asset=await seedance.addAsset(result.bytes,result.name,{projectId:await currentProject()});await seedance.inspectAsset(asset.id);
    return send(201,{asset:seedance.resolveAsset(asset.id),converted:result.converted});
   }
   if(req.method==='POST'&&p==='/api/seedance/assets'){
      const encoded=req.headers['x-asset-name']||'attachment';let name;try{name=decodeURIComponent(encoded);}catch{ return fail(422,'INVALID_ASSET_NAME');}
      const asset=await seedance.addAsset(await readBinary(),name,{projectId:await currentProject()});return send(201,{asset});
   }
   if(req.method==='GET'&&/^\/api\/seedance\/assets\/[a-f0-9]{24}\/media$/.test(p)){
      const id=p.split('/')[4],{asset,bytes}=await seedance.readAsset(id);
      res.writeHead(200,{'content-type':asset.mime,'content-length':bytes.length,'content-disposition':'inline',...security});res.end(bytes);return;
   }
   if(req.method==='GET'&&p==='/api/seedance/jobs')return send(200,{jobs:seedance.listJobs()});
   if(req.method==='GET'&&/^\/api\/seedance\/jobs\/[a-f0-9]{24}$/.test(p))return send(200,{job:await seedance.getJob(p.split('/')[4])});
   if(req.method==='POST'&&p==='/api/seedance/preview'){
      const input=await readJson();const plan=compileSeedanceRequest(input,id=>seedance.resolveAsset(id));return send(200,plan);
   }
   if(req.method==='POST'&&p==='/api/seedance/jobs'){
      const input=await readJson();const created=await seedance.createJob(input);return send(201,created);
   }
   if(req.method==='GET'&&p==='/api/key-pools')return send(200,await keyPools.list());
   if(req.method==='POST'&&p==='/api/key-pools'){
     const input=await readJson(),key=await keyPools.add(keyOnboardingInput(input));
     let connection=null;
     if(activation&&key.group==='video'&&key.provider==='aiide')connection=await activation.check(key.id);
     else if(!input.group&&['aiide','openai','google'].includes(key.provider)){
       try{connection=await keyConnection.test({keyId:key.id});}
       catch(e){connection={state:'unavailable',errorCode:e.code||'KEY_CHECK_UNAVAILABLE',matchingVideoModels:[]};}
     }
     return send(201,{key,connection});
   }
   if(req.method==='POST'&&p==='/api/key-pools/test'){
     const body=await readJson(1000);if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).join(',')!=='keyId')return fail(422,'KEY_CHECK_INPUT_INVALID');
     const key=(await keyPools.list()).pools.find(p=>p.id==='video')?.keys.find(k=>k.id===body.keyId);return send(200,activation&&key?.provider==='aiide'?await activation.check(body.keyId,{fresh:true}):await keyConnection.test(body));
   }
   if(req.method==='POST'&&p==='/api/key-pools/policy'){
      const {group,strategy}=await readJson();return send(200,await keyPools.setPolicy(group,strategy));
   }
   if(req.method==='POST'&&p==='/api/key-pools/preview'){
      const {group,provider}=await readJson();return send(200,await keyPools.preview(group,provider));
   }
   if(req.method==='POST'&&p==='/api/key-pools/update')return send(200,{key:await keyPools.update(await readJson())});
   if(req.method==='DELETE'&&/^\/api\/key-pools\/[a-f0-9]{24}$/.test(p)){const id=p.split('/')[3];return send(200,await aiideVideo.removeKey(id));}
   if(req.method==='GET'&&p==='/api/keys')return send(200,{slots:await vault.list(),usage:'encrypted-local-only; actual paid integrations disabled'});
   if(req.method==='POST'&&p==='/api/keys'){
      const {slot,secret}=await readJson();await vault.put(slot,secret);return send(200,{slot,configured:true,secretReturned:false});
   }
   if(req.method==='DELETE'&&p.startsWith('/api/keys/')){
     const slot=p.slice('/api/keys/'.length);await vault.remove(slot);return send(200,{slot,configured:false});
   }
   if(req.method==='GET'&&p==='/api/demo/state'){
     const {selectedTakes, ...state}=demo.getState();return send(200,{...state,selectedTakes:selectedTakes?.map(t=>({shotId:t.shotId,decision:t.decision}))??[]});
   }
   if(req.method==='POST'&&p.startsWith('/api/demo/')){
     const step=p.slice('/api/demo/'.length);if(step==='reset'){demo.reset();return send(200,{ok:true});}
     const allowed=['plan','approve','review','export','render','publish'];if(!allowed.includes(step))return fail(404,'UNKNOWN_ACTION');
     await demo.advance(step);return send(200,{step:demo.getState().step,ok:true});
   }
   if(req.method==='GET'&&p==='/api/demo/final.mp4'){
     const bytes=await demo.readOutput();res.writeHead(200,{'content-type':'video/mp4','content-length':bytes.length,...security});res.end(bytes);return;
   }
   return fail(404,'NOT_FOUND');
  }catch(e){const expected=['SECRET_INVALID','INVALID_PROVIDER_SLOT','INVALID_STATE','INVALID_ACTION','VAULT_FORMAT_INVALID'];return fail(e.status||(e.name==='DomainError'||expected.includes(e.code||e.message)?422:500),e.code||'SERVER_ERROR');}
 });
 async function cleanAssets(){
  await seedance.expireAssets(id=>production.isRenderSource(id)||aiideVideo.usesAsset(id));
  await production.pruneMissingAssets();
  await images.cleanup();
  for(const entry of operatorWorkspaces.values()){const tools=await entry;await tools.production.pruneMissingAssets();await tools.images.cleanup();}
 }
 return {server,vault,keyPools,demo,seedance,workspace,live,aiideVideo,tts,production,packages,workflow,images,listen:async()=>{if(external&&await password.verify('654321'))throw Error('CHANGE_DEFAULT_PASSWORD_BEFORE_PUBLIC_ACCESS');await seedance.init();await images.init();await live.init();await aiideVideo.init();await tts.init();await production.init();
  if(managedVideo){
    credits=openCredits(join(dirname(vaultFile),'internal-credit.sqlite'));
    for(const u of credits.pendingVideo()){
      const job=aiideVideo.creditJob(u.job);
      if(!job||job.released)credits.release(u.job);
    }
  }
  await cleanAssets();
  try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>{server.off('error',reject);resolve();});});}catch(e){await aiideVideo.close();throw e;}
  let timer;
  function schedule(){
   if(!server.listening)return;
   const deadlines=seedance.listAssets().filter(a=>a.expiresAt&&!production.isRenderSource(a.id)&&!aiideVideo.usesAsset(a.id)).map(a=>Date.parse(a.expiresAt)-Date.now());
   const delay=Math.max(1000,Math.min(60_000,...deadlines));
   timer=setTimeout(async()=>{
    try{await edit(cleanAssets);}catch{console.error('Pembersihan aset gagal. Akan dicoba kembali.');}
    schedule();
   },delay);
   timer.unref();
  }
  schedule();
  let pollTimer;
  const retryAt=new Map();
  async function pollResults(){
   try{await aiideVideo.pump();}catch{console.error('Video queue temporarily unavailable');}
   const pending=aiideVideo.pendingIds().filter(id=>Date.now()>=(retryAt.get(id)||0));
   for(let i=0;server.listening&&i<pending.length;i+=4){
    await Promise.all(pending.slice(i,i+4).map(async id=>{
     try{await aiideVideo.check(id);retryAt.delete(id);}
     catch{retryAt.set(id,Date.now()+60000);}
    }));
   }
   if(server.listening){pollTimer=setTimeout(pollResults,10_000);pollTimer.unref();}
  }
  if(aiideAutoActivate||aiideVideoEnabled||aiideReadOnlyEnabled){pollTimer=setTimeout(pollResults,10_000);pollTimer.unref();}
  server.once('close',()=>{
    clearTimeout(timer);clearTimeout(pollTimer);
    const pendingImages=[adminWorkspace,...operatorWorkspaces.values()].map(async workspace=>(await workspace).images.drain());
    void Promise.allSettled([aiideVideo.close(),...pendingImages]).then(()=>credits?.close());
  });
 }};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const port=Number(process.env.PORT||4184);const app=createLocalConsole({port});await app.listen();console.log(`Dramasaku offline operator console: http://127.0.0.1:${port} (local only; paid APIs disabled)`);}catch(e){console.error(`Cannot start local console: ${e.message}`);process.exitCode=1;}
}
