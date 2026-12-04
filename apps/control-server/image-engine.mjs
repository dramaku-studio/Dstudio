/** Generate gambar AI via Hubmodel (satu-satunya provider aktif).
 * Endpoint terverifikasi dari docs resmi https://huatianli.cc/docs/:
 * POST /v1/images/generations (tanpa referensi) atau /v1/images/edits
 * (dengan referensi), model gpt-image-2, mulai ¥0,2 ≈ Rp548/gambar.
 * Key diambil dari pool kreatif/video Hubmodel (studioCapabilities) —
 * tidak ada key gambar terpisah. Tidak ada retry otomatis.
 */
import {compileImageRequest,imageRequestBody} from '../../packages/providers/src/image-plan.mjs';

const fail=(code,status=422)=>Object.assign(new Error(code),{code,status});
const sniffMime=bytes=>bytes[0]===0x89&&bytes[1]===0x50?'image/png':bytes[0]===0xff&&bytes[1]===0xd8?'image/jpeg':null;

export function createImageEngine({keyPools,capabilities,fetchImpl=fetch}={}){
 if(!keyPools||!capabilities||typeof fetchImpl!=='function')throw fail('IMAGE_CONFIG_INVALID');
 return Object.freeze({
  async generate({input,consent,resolveAsset,readAsset}={}){
   if(consent!=='I_ACCEPT_PROVIDER_CHARGES')throw fail('PAID_CONSENT_REQUIRED',403);
   const plan=compileImageRequest(input,resolveAsset);
   const key=await capabilities.select({service:'image'});
   if(!key)throw fail('IMAGE_NO_ACTIVE_KEY',409);
   await capabilities.authorize(key,plan.input.model,{service:'image'});
   const secret=await keyPools.getForInternalTask(key.id,key.group,key.provider);
   if(typeof secret!=='string'||secret.length<12)throw fail('IMAGE_KEY_REQUIRED',409);
   const {body,headers}=await imageRequestBody(plan,readAsset);
   let response;
   try{
    response=await fetchImpl(plan.endpoint,{method:'POST',headers:{authorization:'Bearer '+secret,...headers},body,redirect:'manual',signal:AbortSignal.timeout(120000)});
   }catch{throw fail('IMAGE_SUBMISSION_UNKNOWN',502);}
   if(response.status>=500)throw fail('IMAGE_SUBMISSION_UNKNOWN',502);
   if(response.status!==200)throw fail(response.status===402?'IMAGE_PROVIDER_BALANCE':'IMAGE_PROVIDER_FAILED',502);
   let data;
   try{data=await response.json();}catch{throw fail('IMAGE_PROVIDER_INVALID',502);}
   const b64=data?.data?.[0]?.b64_json;
   if(typeof b64!=='string'||!b64)throw fail('IMAGE_PROVIDER_INVALID',502);
   const bytes=Buffer.from(b64,'base64');
   const mime=sniffMime(bytes);
   if(bytes.length<64||!mime)throw fail('IMAGE_PROVIDER_INVALID',502);
   return {bytes,mime,model:plan.input.model,requestHash:plan.requestHash};
  }
 });
}
