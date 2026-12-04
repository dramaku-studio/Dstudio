import {mkdir,readFile,writeFile,rename,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const valid=/^[a-f0-9]{24}$/;
const failure=code=>Object.assign(Error(code),{code,status:409});

// Contains output bytes, never credentials or input prompts. Recovery only saves
// an already received result and repeats the idempotent ledger operation.
export function createImageResults({root,saveAsset,settle}){
 let chain=Promise.resolve();
 const serial=fn=>{const next=chain.then(fn);chain=next.catch(()=>{});return next;};
 const path=id=>{if(!valid.test(id))throw failure('IMAGE_JOB_INVALID');return join(root,id+'.json');};
 async function put(record){
  await mkdir(root,{recursive:true,mode:0o700});
  const tmp=path(record.id)+'.'+randomBytes(6).toString('hex')+'.tmp';
  await writeFile(tmp,JSON.stringify(record),{mode:0o600,flag:'wx'});await rename(tmp,path(record.id));
 }
 async function get(id){const record=JSON.parse(await readFile(path(id),'utf8'));if(record.id!==id)throw failure('IMAGE_RESULT_CORRUPT');return record;}
 const publicJob=r=>({id:r.id,projectId:r.projectId,state:r.state,assetId:r.assetId||null,errorCode:r.errorCode||null,updatedAt:r.updatedAt});
 async function recover(record){
  if(record.state!=='result_received')return publicJob(record);
  const bytes=Buffer.from(record.bytes,'base64');
  if(digest(bytes)!==record.sha256)throw failure('IMAGE_RESULT_CORRUPT');
  try{
   await settle(record);
   const asset=await saveAsset(bytes,'dramasaku-gambar.png',{projectId:record.projectId,generatedJobId:record.id});
   const next={...record,state:'ready',assetId:asset.id,errorCode:null,updatedAt:new Date().toISOString()};delete next.bytes;
   await put(next);return {...publicJob(next),asset,charged:record.charged};
  }catch{
   await put({...record,errorCode:'IMAGE_ASSET_RECOVERY_PENDING',updatedAt:new Date().toISOString()});
   throw failure('IMAGE_ASSET_RECOVERY_PENDING');
  }
 }
 return {
  begin:record=>serial(()=>put({...record,state:'submitting',updatedAt:new Date().toISOString()})),
  finish:(id,result)=>serial(async()=>{
   const record=await get(id);
   const received={...record,state:'result_received',bytes:result.bytes.toString('base64'),sha256:digest(result.bytes),requestHash:result.requestHash,updatedAt:new Date().toISOString()};
   try{await put(received);}catch{throw failure('IMAGE_RESULT_PERSIST_FAILED');}return recover(received);
  }),
  failed:(id,ambiguous)=>serial(async()=>{const record=await get(id);if(record.state==='submitting')await put({...record,state:ambiguous?'submission_unknown':'failed',errorCode:ambiguous?'IMAGE_SUBMISSION_UNKNOWN':'IMAGE_PROVIDER_REJECTED',updatedAt:new Date().toISOString()});}),
  list:()=>serial(async()=>{
   await mkdir(root,{recursive:true,mode:0o700});const jobs=[];
   for(const name of await readdir(root)){if(!/^[a-f0-9]{24}\.json$/.test(name))continue;jobs.push(publicJob(await get(name.slice(0,24))));}return jobs;
  }),
  recoverAll:({startup=false}={})=>serial(async()=>{
   await mkdir(root,{recursive:true,mode:0o700});const jobs=[];
   for(const name of await readdir(root)){
    if(!/^[a-f0-9]{24}\.json$/.test(name))continue;
    const record=await get(name.slice(0,24));
    if(startup&&record.state==='submitting'){record.state='submission_unknown';record.errorCode='IMAGE_SUBMISSION_UNKNOWN';await put(record);}
    try{jobs.push(await recover(record));}catch{jobs.push({...publicJob(record),errorCode:'IMAGE_ASSET_RECOVERY_PENDING'});}
   }
   return jobs;
  })
 };
}
