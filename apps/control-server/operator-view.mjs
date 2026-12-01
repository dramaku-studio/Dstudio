import {createHmac} from 'node:crypto';
import {AIIDE_MODELS} from '../../packages/providers/src/aiide-video-plan.mjs';
import {AIIDE_IMAGE_MODELS} from '../../packages/providers/src/aiide-image-plan.mjs';
import {profiles} from '../../packages/providers/src/video-routes.mjs';

const videoModels=[...AIIDE_MODELS,...profiles];
const pick=(value,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]]));
const capabilityFields=['modes','minDuration','maxDuration','durationStep','ratioOptions','resolutions','supportsAudio','supportsWatermark','supportsSeed','supportsDraft','maxImages','maxVideos','maxAudios','sizes','maxReferences','maxReferenceBytes','referenceAudioFormats'];
const privateFields=new Set(['provider','sources','sourceUrls','documentationUrls','endpoint','payload','contract','keyId','keyLabel','resultHost','providerTaskId','httpStatus','feedback','availableAccounts','sourceUrl','origin','modelCompatibility','costEstimate','simulatedRequests','catalogModels','activationState','apiKey','policy','requestUrl','resultUrl']);
const videoIds=new Set(videoModels.map(m=>m.id));
const imageIds=new Set(AIIDE_IMAGE_MODELS.map(m=>m.id));
const prefix='format-';
const publicError=code=>{
 if(typeof code!=='string')return null;
 if(/REFERENCE|ASSET/.test(code)&&/AIIDE|PROVIDER|HOST/.test(code))return 'STUDIO_REFERENCE_INVALID';
 if(/CHANGED/.test(code)&&/AIIDE|KEY/.test(code))return 'STUDIO_SETTINGS_CHANGED';
 if(/BALANCE|NO_ACTIVE_KEY|KEY_REQUIRED|MODEL_NOT_AVAILABLE|PROVIDER|AIIDE|SEEDANCE|OPENAI|HUBMODEL|VOLCENGINE|CDN/.test(code))return 'STUDIO_UNAVAILABLE';
 return code;
};
export function operatorView(secret){
 const aliases=new Map();
 function token(value,kind='model'){
  if(!value)return value;
  const id=(kind==='model'?prefix:'selection-')+createHmac('sha256',secret).update(kind+'|'+value).digest('hex').slice(0,20);
  aliases.set(id,value);return id;
 }
 for(const m of [...videoModels,...AIIDE_IMAGE_MODELS])token(m.id);
 function label(id){
  if(imageIds.has(id))return 'Gambar studio';
  if(id==='dramasaku-seedance-2.5')return 'Otomatis';
  const index=videoModels.findIndex(m=>m.id===id);
  return index<0?'Format studio':'Video '+String(index+1).padStart(2,'0');
 }
 function model(m){
  const external=m.family==='external';
  const shortInfo=modelShortInfo(m);
  return {...pick(m,capabilityFields),id:token(m.id),label:label(m.id),...(m.variants?{variants:m.variants.map(model)}:{}),
    ...(shortInfo?{shortInfo}:{}),
    family:external?'external':'studio',referenceSeconds:['seedance','sora'].includes(m.family)?15:null};
 }
 function serialize(obj,field=''){
  if(Array.isArray(obj))return obj.map(x=>serialize(x,field));
  if(!obj||typeof obj!=='object'){
   if(typeof obj!=='string')return obj;
   if(['model','modelId','availableModels','llmModels'].includes(field))return token(obj);
   if(field==='error'||field==='errorCode'||field==='assetError'||field==='previewError')return publicError(obj);
   if(field==='note'&&['Mapping AIIDE','Review QC AIIDE'].includes(obj))return obj.replace('AIIDE','studio');
   if(field==='qcSource'&&obj==='aiide')return 'studio';
   if(field==='name'&&/^aiide-[a-f0-9]{24}\.mp4$/.test(obj))return obj.replace('aiide-','dramasaku-');
   return obj;
  }
  if((obj.id&&Array.isArray(obj.modes)&&obj.maxDuration!==undefined)||imageIds.has(obj.id))return model(obj);
  if(obj.id&&videoIds.has(obj.id)&&obj.maxSeconds!==undefined)return {...pick(obj,['minSeconds','maxSeconds','maxVideoReferences','referenceSeconds','ratios','resolutions']),id:token(obj.id),label:label(obj.id)};
  const out=Object.create(null);
  for(const [k,v] of Object.entries(obj)){
   if(privateFields.has(k))continue;
   if(k==='models'&&Array.isArray(v)){out.models=v.map(m=>typeof m==='string'?token(m):model(m));continue;}
   if(k==='modes'&&Array.isArray(v)&&v.some(x=>x?.id==='extend')){out.modes=v.map(x=>x.id==='extend'?{...x,label:'Video Extend'}:x);continue;}
   if(k==='unsupportedReason'||k==='warnings'||k==='quotaType'||k==='verifiedAsOf')continue;
   if(k==='checks'&&Array.isArray(v)){out.checks=v.map(x=>typeof x==='string'?x.replace(/AIIDE/gi,'video'):x);continue;}
   out[k]=serialize(v,k);
  }
  if(obj.providerTaskId)out.canCheck=true;
  if(obj.keyId&&Array.isArray(obj.availableModels))out.selection=token(obj.keyId,'selection');
  return out;
 }
 function input(value,field=''){
  if(Array.isArray(value))return value.map(v=>input(v,field));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,input(v,k)]));
  if(value==='studio'&&field==='qcSource')return 'aiide';
  if(typeof value==='string'&&['model','modelId','expectedKeyId'].includes(field)&&aliases.has(value))return aliases.get(value);
  return value;
 }
 return {serialize,input,token,label};
}

// Harga live Hubmodel per-detik (katalog /v1/models, kurs ¥1=Rp2.742).
// Estimasi = tarif per-detik x durasi yang dipilih (default 5 detik,
// durasi Tes 01). Total 30 detik:
// - S: 30 dtk = ¥10,50 ≈ Rp28.791 — TERBUKTI tagihan Tes 02 (Hubmodel
//   Common Logs, 26 Nov 2026 14:06:59; Task Logs Success 1134 dtk).
// - Route 3: 30 dtk = ¥14,04 ≈ Rp38.498 — tarif per-detik TERBUKTI Tes 01
//   (5 dtk = ¥2,34); total 30 dtk = tarif x 30.
// - Stable: 30 dtk = ¥12,90 ≈ Rp35.372 — katalog live, BELUM terbukti
//   lewat job live (jangan klaim terbukti).
// Lanchi B: flat ¥7,5/request (katalog live, 30 Nov 2026) — estimasi sama
// untuk semua durasi (5 dtk = 30 dtk = ¥7,50 ≈ Rp20.565).
// 888API (888api.xin, kartu harga resmi; terakhir terverifikasi 26 Nov 2026,
// dikonfirmasi tidak berubah 30 Nov 2026; re-verifikasi ronde ini gagal):
// lite flat ¥3,5/request (4–30 dtk) ≈ Rp9.597; max flat ¥5/request
// ≈ Rp13.710; flash per-detik ¥0,20 (30 dtk = ¥6 ≈ Rp16.452).
// The active route's booking cap is separate (clipLimit, video-control.mjs).
export const IDR_PER_CNY=2742;
const hubmodelPerSecond={
 'Seedance2.5 · 720P（全参考）':0.468,
 'Seedance2.5 · 720P稳定（301按秒）':0.43,
 'seedance2.5-S（全参考）':0.35,
};
// Info singkat per model untuk UI user (§5.5 spec routing per-key): satu
// baris per model aktif di bawah dropdown — nama pendek model + tarif +
// durasi + batas referensi, TANPA nama provider.
const flatCnyPerVideo={
 'seedance-2.5 · 720P · 澜驰B(¥7.5)':7.5,
 'seedance2.5-720p-lite':3.5,
 'seedance2.5-720-max':5,
};
function priceShort(id){
 if(hubmodelPerSecond[id]!=null)return '¥'+String(hubmodelPerSecond[id]).replace('.',',')+'/dtk';
 if(id==='seedance2.5-flash-720p')return '¥0,20/dtk';
 if(flatCnyPerVideo[id]!=null)return 'flat ¥'+String(flatCnyPerVideo[id]).replace('.',',')+'/video';
 return null;
}
function modelShortInfo(m){
 if(!videoIds.has(m.id)&&m.id!=='dramasaku-seedance-2.5')return null;
 const short=m.id==='dramasaku-seedance-2.5'?'Otomatis':((m.label||'').replace(/^(Dreamina |Doubao )?Seedance 2\.5\s*/,'')||m.label);
 const price=priceShort(m.id);
 const dur=m.minDuration===-1||m.maxDuration===-1?'durasi mengikuti sumber':`${m.minDuration??4}–${m.maxDuration??30} detik`;
 return `${short} — ${price?price+', ':''}${dur}, ref ${m.maxImages??0}/${m.maxVideos??0}/${m.maxAudios??0}`;
}
export function researchPrice(id,resolution,seconds=5){
 if(id==='seedance-2.5 · 720P · 澜驰B(¥7.5)')return Math.round(7.5*IDR_PER_CNY);
 if(id==='seedance2.5-720p-lite')return Math.round(3.5*IDR_PER_CNY);
 if(id==='seedance2.5-720-max')return Math.round(5*IDR_PER_CNY);
 if(id==='seedance2.5-flash-720p'){const s=Math.min(30,Math.max(1,Math.floor(Number(seconds)||5)));return Math.round(0.20*s*IDR_PER_CNY);}
 const rate=hubmodelPerSecond[id];
 if(rate==null)return null;
 const s=Math.min(30,Math.max(1,Math.floor(Number(seconds)||5)));
 return Math.round(rate*s*IDR_PER_CNY);
}
