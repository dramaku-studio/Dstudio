import {createHmac,timingSafeEqual} from 'node:crypto';

const hour=3600_000;
export function referenceDelivery(origin,key,assets,now=Date.now){
 const signature=(asset,until)=>createHmac('sha256',key).update(['dramasaku-reference-v1',origin,asset.id,asset.sha256,until].join('|')).digest('hex');
 const deadline=asset=>asset.retention==='project_master'?Infinity:Date.parse(asset.createdAt)+72*hour;
 function resolve(asset,signed=false){
  if(!origin||!asset||asset.providerReference)return asset;
  const until=Math.min(now()+hour,deadline(asset));
  if(until<=now())return asset;
  const path=origin+'/reference-media/'+asset.id;
  // The stable preview path binds the reviewed asset. Only dispatch signs the URL.
  return {...asset,providerReference:signed?path+'/'+until+'/'+signature(asset,until):path};
 }
 function authorize(path){
  const match=/^\/reference-media\/([a-f0-9]{24})\/(\d{13})\/([a-f0-9]{64})$/.exec(path);
  if(!origin||!match)return null;
  const asset=assets.resolveAsset(match[1]),until=Number(match[2]);
  if(!asset||until<=now()||until>deadline(asset))return null;
  return timingSafeEqual(Buffer.from(match[3],'hex'),Buffer.from(signature(asset,until),'hex'))?asset:null;
 }
 return {resolve,authorize};
}
