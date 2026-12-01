let csrf=null,studioRole=null,studioInterface=null;
const adminView=()=>studioRole==='admin'&&studioInterface==='admin';
const adminViews=new Set(['credit-admin','credentials','team-password','audit']);
const sdIsAiide=()=>(document.getElementById('sd-provider')?.value??'aiide')==='aiide';
const sdLiveBase=()=>sdIsAiide()?'/api/video':'/api/live';const $=id=>document.getElementById(id);
const stages={idle:'Belum dimulai',awaiting_approval:'Menunggu persetujuan',awaiting_take_review:'Rencana disetujui',ready_to_export:'Hasil ditinjau',ready_to_render:'Siap diproses',ready_to_publish_dry_run:'Video contoh tersedia',completed_dry_run:'Simulasi selesai'};
const notify=(s)=>{$('status').textContent=s;if(!$('auth').hidden)$('auth-message').textContent=s;};
async function api(path,{method='GET',body=null}={}){
  if(body&&window.aragiCredits)await window.aragiCredits.authorize(path,body);
  const headers={};if(body!==null)headers['content-type']='application/json';if(csrf&&method!=='GET')headers['x-dramasaku-csrf']=csrf;
  const r=await fetch(path,{method,headers,body:body===null?null:JSON.stringify(body),credentials:'same-origin',cache:'no-store'});
  const data=await r.json();if(!r.ok)throw Error(window.aragiCredits?.error(data.error)||(data.error?.startsWith('STUDIO_')&&typeof videoMessage==='function'&&videoMessage(data.error))||data.error||`HTTP_${r.status}`);
  if(body?.consent==='I_ACCEPT_PROVIDER_CHARGES'||path.endsWith('/cancel'))window.aragiCredits?.refresh();return data;
}
async function refresh(){const session=await api('/api/session');csrf=session.csrf;studioRole=session.role;studioInterface=session.interfaceMode;
  for(const el of document.querySelectorAll('[data-admin-only]')){el.hidden=!adminView();el.inert=!adminView();}
  document.body.classList.toggle('user-interface',studioInterface==='user');
  navigate(location.hash.slice(1));
  document.body.classList.toggle('signed-out',!session.authenticated);
  syncMobileNavigation();
  $('authbadge').textContent=session.authenticated?(adminView()?'Admin':'Pengguna'):'● Belum masuk';
  $('auth').hidden=session.authenticated;
  if(!session.authenticated){
    $('google-continue').disabled=!session.googleEnabled;
    $('google-availability').textContent=session.googleEnabled?'':'Login Google belum diaktifkan oleh admin.';
    $('user-entry').hidden=!session.googleEnabled;
    $('login').hidden=session.googleEnabled;
    $('user-entry-back').hidden=!session.googleEnabled;
    $('auth-title').textContent='Masuk ke Studio';
  }
  document.querySelectorAll('[data-run]').forEach(b=>b.disabled=!session.authenticated);
  if(adminView()){
  for(const id of ['pool-save','pool-policy-save','pool-check','pool-reload'])$(id).disabled=false;
  }
  await window.aragiCredits?.session(session);
  if(session.authenticated){await Promise.all([sdLoad(),ttsLoad(),...(adminView()?[...(document.documentElement.hasAttribute('data-production-ui')?[]:[refreshDemo()]),keyPoolsLoad()]:[])]);}
}
async function refreshDemo(){const d=await api('/api/demo/state');$('stage').textContent=stages[d.step]||d.step;$('shots').textContent=String(d.plan?.shots?.length??'—');
  $('stagedetail').textContent=d.events?.length?'Proses terbaru berhasil disimpan.':'Belum ada proses';$('manifest').textContent=JSON.stringify({planHash:d.plan?.planHash,scenes:d.plan?.story?.scenes,shotList:d.plan?.shots,manifest:d.manifest,publish:d.publishing},null,2);
  $('videolink').hidden=!d.render;$('player').hidden=!d.render;if(d.render&&!$('player').getAttribute('src')){$('player').src='/api/demo/final.mp4';}
  if(!d.render){$('player').pause();$('player').removeAttribute('src');$('player').load();}
}
function showLogin(admin){
  $('user-entry').hidden=admin;$('login').hidden=!admin;
  $('auth-title').textContent=admin?'Masuk Admin':'Masuk ke Studio';
  $('adminpass').value='';$('auth-message').textContent='';
  if(admin)$('adminpass').focus();else $('admin-entry').focus();
}
$('admin-entry').onclick=()=>showLogin(true);
$('user-entry-back').onclick=()=>showLogin(false);
async function startGoogle(){
  const button=$('google-continue');
  button.disabled=true;
  try{
    const legacyCode=$('link-old-workspace').open?$('legacy-code').value.trim():undefined;
    const result=await api('/api/auth/google/start',{method:'POST',body:{intent:'signup',legacyCode}});
    location.assign(result.location);
  }catch(error){
    button.disabled=false;
    notify(error.message==='INVALID_LOGIN'?'Periksa kode operator lama.':'Google belum dapat dihubungi. Coba lagi.');
  }
}
$('google-continue').onclick=startGoogle;
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
const authMessages={
  cancelled:'Login Google dibatalkan. Kamu bisa mencoba lagi.',
  expired:'Sesi login berakhir. Mulai lagi dari halaman ini.',
  signup_required:'Lanjutkan dengan akun Google untuk membuka studio.',
  revoked:'Akses akun ini telah dicabut. Hubungi admin Dramasaku.',
  link_failed:'Ruang kerja lama belum dapat dihubungkan. Periksa kode atau hubungi admin.',
  unverified:'Dramasaku belum dapat memverifikasi akun Google. Coba lagi.'
};
const entryUrl=new URL(location.href);
if(entryUrl.searchParams.has('auth')){
  $('auth-message').textContent=authMessages[entryUrl.searchParams.get('auth')]||authMessages.unverified;
  entryUrl.searchParams.delete('auth');history.replaceState(null,'',entryUrl);
}
$('login').addEventListener('submit',async(e)=>{
  e.preventDefault();
  try{
    await api('/api/login',{method:'POST',body:{token:$('adminpass').value,interfaceMode:'admin'}});
    $('adminpass').value='';history.replaceState(null,'','/#overview');location.reload();
  }catch(err){$('adminpass').value='';notify(err.message==='RATE_LIMITED'?'Terlalu banyak percobaan. Coba lagi nanti.':'Password admin belum diterima.');}
});
document.querySelectorAll('[data-run]').forEach(b=>b.addEventListener('click',async()=>{const step=b.dataset.run;try{b.disabled=true;await api(`/api/demo/${step}`,{method:'POST',body:{}});await refreshDemo();notify('Langkah selesai. Lanjutkan ke tahap berikutnya.');}catch(err){notify(`Step ${step}: ${err.message}`);}finally{b.disabled=false;}}));
window.addEventListener('DOMContentLoaded',()=>refresh().catch(e=>notify(`Studio belum dimuat: ${e.message}`)));

// Seedance generation composer. Browser never sees API secrets; all validation is server-side.
let sdCatalog=null,sdAssets=[],sdChosen=[],sdLiveConfiguration=null;
function sdText(id,text){$(id).textContent=text;}
function sdOptions(id,items,value){const el=$(id);const prev=value??el.value;el.replaceChildren();items.forEach(item=>{const o=document.createElement('option');o.value=typeof item==='string'?item:item.id;o.textContent=item==='provider_default'?'Otomatis':typeof item==='string'?item:item.label;if(typeof item==='object'){o.disabled=Boolean(item.disabled);if(item.title)o.title=item.title;}el.append(o);});const choices=[...el.options].filter(o=>!o.disabled);if(choices.some(o=>o.value===prev))el.value=prev;else if(choices.length)el.value=choices[0].value;globalThis.aragiCredits?.buttons();}
function sdCurrent(){
 const model=sdCatalog?.models.find(m=>m.id===$('sd-model').value);
 if(!model?.variants)return model;
 const variant=model.variants.find(m=>m.resolutions.includes($('sd-resolution').value))||model.variants[0];
 return {...variant,id:model.id,label:model.label,resolutions:model.resolutions};
}
function sdFormatSignature(status){return JSON.stringify([status?.availableModels,status?.automaticFormat]);}
function sdSyncFormats(data){
 if(!sdCatalog)return;
 const oldModel=$('sd-model').value,oldResolution=$('sd-resolution').value;
 sdCatalog.models=sdCatalog.models.filter(m=>!m.variants);
 if(data.automaticFormat)sdCatalog.models.push(data.automaticFormat);
 const active=new Set(data.availableModels||[]);
 const offered=data.managed?sdCatalog.models.filter(m=>active.has(m.id)):sdCatalog.models;
 const choices=offered.map(m=>({...m,label:m.label+' · '+m.resolutions.map(r=>r==='provider_default'?videoText('Otomatis','Auto'):r).join(' / '),disabled:active.size>0&&!active.has(m.id)}));
 if(!choices.length)choices.push({id:'',label:videoText('Belum ada model aktif','No active model'),disabled:true});
 sdOptions('sd-model',choices,oldModel);
 // Routing per-key (§5.5): info singkat perbedaan antar model aktif —
 // satu baris per model (dari shortInfo yang dihitung server, tanpa nama
 // provider). Hanya bila mode managed dan model aktif lebih dari 1.
 // Elemen info bersifat opsional (ada di ui.html; halaman/fixture lama
// mungkin tidak punya) — jangan biarkan lookup-nya menggagalkan sinkronisasi
// format. Di aplikasi nyata $ = getElementById (null bila tak ada); di
// fixture tes $ melempar bila id tak dikenal, jadi tangkap juga.
let infoEl=null;try{infoEl=$('sd-model-info');}catch{infoEl=null;}
 if(infoEl){
  const lines=data.managed?choices.filter(c=>c.id&&!c.disabled&&c.shortInfo).map(c=>c.shortInfo):[];
  infoEl.replaceChildren(...lines.map(t=>{const d=document.createElement('div');d.textContent=t;return d;}));
  infoEl.hidden=lines.length<2;
 }
 if(choices.every(m=>m.disabled)){
  for(const id of ['sd-ratio','sd-resolution','sd-mode'])$(id).replaceChildren();
  $('sd-duration').disabled=true;
  $('sd-live').disabled=true;
  sdText('sd-duration-value','—');sdText('sd-duration-hint','');
 }else sdRevise();
 if(oldModel!==$('sd-model').value||oldResolution!==$('sd-resolution').value)sdInvalidate();
}
function sdMode(){return $('sd-mode').value;}
function sdRevise(){const model=sdCurrent();if(!model)return;
 $('sd-prompt').maxLength=model.promptMaxChars??(model.family==='external'?15000:4000);updatePromptCount('sd-prompt');
 sdOptions('sd-mode',sdCatalog.modes.map(m=>({...m,disabled:!model.modes.includes(m.id)})),sdMode());
 const mode=sdMode();
 // Keep all references when the operator changes models or modes.
 if(mode==='image_to_video'&&sdChosen.length===1)sdChosen[0].role='first_frame';
 else if(mode==='first_last'&&sdChosen.length<=2){
  const first=sdChosen[0]?.role==='last_frame'?'last_frame':'first_frame';
  sdChosen=sdChosen.map((ref,i)=>({...ref,role:i===0?first:first==='first_frame'?'last_frame':'first_frame'}));
 }else if(mode==='reference'||mode==='edit')sdChosen=sdChosen.map(ref=>({...ref,role:'reference_'+sdAssets.find(a=>a.id===ref.assetId)?.kind}));
 sdOptions('sd-ratio',model.ratioOptions,$('sd-ratio').value);
 sdText('sd-ratio-hint','Pilih rasio untuk klip ini.');
 const slider=$('sd-duration'),sourceDuration=model.minDuration===-1;
 slider.min=sourceDuration?-1:Math.max(4,model.minDuration);slider.max=sourceDuration?-1:Math.min(30,model.maxDuration);slider.step=model.durationStep||1;
 slider.value=sourceDuration?-1:Math.max(Number(slider.min),Math.min(Number(slider.max),Number(slider.value)||5));
 slider.disabled=slider.min===slider.max;
 sdText('sd-duration-value',sourceDuration?'Ikuti video sumber':slider.value+' detik');
 sdText('sd-duration-hint',sourceDuration?'Durasi mengikuti sumber.':`Model ini: ${slider.min}–${slider.max} detik. `);
 sdOptions('sd-resolution',model.resolutions.map(id=>({id,label:id==='provider_default'?(globalThis.DramasakuLang?.language==='en'?'Auto':'Otomatis'):id})),$('sd-resolution').value);
 $('sd-resolution').disabled=model.resolutions.length<2;
 $('sd-draft').disabled=true;$('sd-draft').checked=false;$('sd-seed').disabled=true;$('sd-seed').value='';
 $('sd-audio').disabled=!model.supportsAudio;if(!model.supportsAudio)$('sd-audio').checked=false;
 $('sd-watermark').disabled=!model.supportsWatermark;if(!model.supportsWatermark)$('sd-watermark').checked=false;
 sdText('sd-modelhint','Pilih format dan lampirkan referensi yang diperlukan.');
 $('sd-reference-section').hidden=mode==='text_to_video'&&!sdChosen.length;
 sdRenderAssets();$('sd-live').disabled=!sdCanGenerate(sdLiveConfiguration);
}
const sdRoles={image:[['first_frame','First frame'],['last_frame','Last frame'],['reference_image','Reference image']],video:[['reference_video','Reference video']],audio:[['reference_audio','Reference audio']]};
function sdTags(){const counts={image:0,audio:0,video:0};return new Map(sdChosen.map(r=>{const a=sdAssets.find(x=>x.id===r.assetId);return [r.assetId,a?'@'+a.kind+(++counts[a.kind]):''];}));}
function sdRemapPromptTags(before){
 const after=sdTags();
 const mapping=new Map([...before].map(([id,tag])=>[tag,after.get(id)||'[missing-reference:'+tag.slice(1)+']']));
 $('sd-prompt').value=$('sd-prompt').value.replace(/(?<![\w@])@(image|audio|video)[ \t]*(\d+)\b/gi,(tag,kind,n)=>{const canonical='@'+kind.toLowerCase()+Number(n);return mapping.has(canonical)?mapping.get(canonical):canonical;});
}
function sdRemoveAttachment(id){
 const before=sdTags();
 sdChosen=sdChosen.filter(ref=>ref.assetId!==id);
 sdRemapPromptTags(before);
 sdRenderAssets();sdInvalidate();
}
function sdAttachmentCheck(items){
 const model=sdCurrent(),counts={image:0,video:0,audio:0},seconds={audio:0,video:0};
 if(sdMode()==='text_to_video'&&items.length)throw Error(videoText('Lepas lampiran atau pilih mode referensi.','Remove attachments or select reference mode.'));
 for(const a of items){counts[a.kind]++;
  if(a.kind==='audio'&&model.referenceAudioFormats&&!model.referenceAudioFormats.includes(a.mime))throw Error('REFERENCE_AUDIO_MP3_REQUIRED');
  if(a.kind!=='image'&&model.family!=='external'){
   if(a.bytes>5*1024*1024)throw Error('Audio/video maksimal 5 MB per file.');
   if(a.kind==='audio'&&a.mime!=='audio/mpeg')throw Error('Audio referensi harus MP3.');
   if(!a.inspected||!Number.isFinite(a.durationSeconds)||a.durationSeconds<=0)throw Error('Durasi belum terbaca. Periksa FFprobe.');
   seconds[a.kind]+=a.durationSeconds;
  }
 }
 if(counts.image>(model.family==='external'?model.maxImages:Math.min(10,model.maxImages))||counts.video>model.maxVideos||counts.audio>model.maxAudios)throw Error('Jumlah lampiran melebihi batas model terpilih.');
 if(model.family!=='external'&&items.filter(a=>a.kind==='audio').reduce((sum,a)=>sum+a.bytes,0)>5*1024*1024)throw Error('Total ukuran audio maksimal 5 MB.');
 if(model.family!=='external'&&(seconds.audio>30.001||seconds.video>30.001))throw Error('Total audio atau video maksimal 30 detik.');
 if((model.referenceSeconds===15||['seedance','sora'].includes(model.family))&&seconds.video>15.01)throw Error('Profil model ini membatasi total video referensi hingga 15 detik.');
 if(sdMode()==='image_to_video'&&items.length>1)throw Error('Mode gambar awal hanya menerima satu gambar.');
 if(sdMode()==='first_last'&&items.length>2)throw Error('Mode awal/akhir hanya menerima dua gambar.');
}
function sdAcceptsAsset(asset){
 const model=sdCurrent(),mode=sdMode();
 if(!model||!asset||mode==='text_to_video')return false;
 if(['first_last','image_to_video'].includes(mode)&&asset.kind!=='image')return false;
 const audioFormats=model.referenceAudioFormats??(model.family==='external'?['audio/mpeg','audio/wav']:['audio/mpeg']);
 if(asset.kind==='audio'&&!audioFormats.includes(asset.mime))return false;
 return model[{image:'maxImages',audio:'maxAudios',video:'maxVideos'}[asset.kind]]>0;
}
function sdAttachAsset(asset){
 if(!sdAcceptsAsset(asset))throw Error('Pilih mode yang mendukung jenis media ini.');
 if(sdChosen.some(ref=>ref.assetId===asset.id))throw Error('Media sudah dilampirkan.');
 sdAttachmentCheck([...sdChosen.map(ref=>sdAssets.find(a=>a.id===ref.assetId)),asset]);
 let role='reference_'+asset.kind;
 if(sdMode()==='image_to_video')role='first_frame';
 if(sdMode()==='first_last')role=sdChosen.some(ref=>ref.role==='first_frame')?'last_frame':'first_frame';
 sdChosen.push({assetId:asset.id,role});
 sdRenderAssets();
 sdInvalidate();
}
function sdRenderLibrary(){
 const term=$('sd-library-search').value.trim().toLowerCase();
 const available=sdAssets.filter(asset=>sdAcceptsAsset(asset)&&asset.name.toLowerCase().includes(term)&&!sdChosen.some(ref=>ref.assetId===asset.id));
 const choices=available.map(asset=>({id:asset.id,label:asset.name+' · '+asset.kind}));
 if(!choices.length)choices.push({id:'',label:term?'Tidak ada media yang cocok':'Belum ada media yang dapat dipilih'});
 sdOptions('sd-library-asset',choices);
 $('sd-library-add').disabled=!available.length||sdUploading;
}
$('sd-library-search').addEventListener('input',sdRenderLibrary);
$('sd-library-add').addEventListener('click',async()=>{
 const id=$('sd-library-asset').value,asset=sdAssets.find(item=>item.id===id);
 if(!asset||sdUploading)return;
 $('sd-library-add').disabled=true;
 try{
  if(!asset.inspected)Object.assign(asset,(await api('/api/media/assets/'+id+'/inspect',{method:'POST',body:{}})).asset);
  if(sdAssets.some(item=>item.id===id))sdAttachAsset(asset);
 }catch(e){sdText('sd-upload-status',studioError(e));}
 finally{sdRenderLibrary();}
});
function sdRenderAssets(){
 sdRenderLibrary();
 const target=$('sd-assets'),videoTarget=$('sd-video-assets');target.replaceChildren();videoTarget.replaceChildren();
 const model=sdCurrent(),mode=sdMode(),tags=sdTags(),chosen=sdChosen.map(r=>sdAssets.find(a=>a.id===r.assetId)).filter(Boolean);
 const total=kind=>chosen.filter(a=>a.kind===kind).reduce((sum,a)=>sum+(a.durationSeconds||0),0).toFixed(1);
 const frames=['image_to_video','first_last'].includes(mode);
 const count=kind=>chosen.filter(a=>a.kind===kind).length;
 const studioLimit=model?.family==='external'?videoText(' · batas Dramasaku',' · studio limit'):'';
 const imageMax=frames?(mode==='first_last'?2:1):(model?.family==='external'?model.maxImages:Math.min(10,model?.maxImages||0));
 sdText('sd-attachment-summary',count('image')+' / '+imageMax+' '+videoText('gambar','images')+studioLimit);
 $('sd-audio-group').hidden=(frames||!model?.maxAudios)&&!count('audio');
 const acceptsWav=model?.family==='external'&&(!model.referenceAudioFormats||model.referenceAudioFormats.includes('audio/wav'));
 $('sd-audio-upload').accept=acceptsWav?'audio/mpeg,.mp3,audio/wav,.wav':'audio/mpeg,.mp3';
 const audioLimit=model?.family==='external'?(acceptsWav?' s · MP3 / WAV':' s · MP3'):' / 30 s · MP3 · 5 MB';
 sdText('sd-audio-summary',count('audio')+' / '+(model?.maxAudios||0)+' audio · '+total('audio')+audioLimit+studioLimit);
 $('sd-audio-assets').replaceChildren();
 const videoAllowed=!frames&&!!model?.maxVideos;
 for(const el of [document.querySelector('label[for="sd-video-upload"]'),$('sd-video-upload'),$('sd-video-summary')])el.hidden=!videoAllowed;
 sdText('sd-video-summary',`Video ${total('video')}/${model?.referenceSeconds??(['seedance','sora'].includes(model?.family)?15:30)} detik · Maks. 5 MB/file · Batas model: ${model?.maxVideos||0} file`);
 if(model?.family==='external')sdText('sd-video-summary',chosen.filter(a=>a.kind==='video').length+'/'+model.maxVideos+' video · '+total('video')+' s · '+videoText('penyimpanan lokal 20 MiB/file','local storage 20 MiB/file')+studioLimit);
 for(const a of chosen){
  const row=document.createElement('article');row.className='reference-row attachment-card';row.id='sd-asset-'+a.id;row.tabIndex=-1;
  const visual=document.createElement('div');visual.className='asset-preview';
  if(a.kind==='image'){const img=document.createElement('img');img.src=`/api/media/assets/${a.id}/media`;img.alt=a.name;visual.append(img);}else visual.textContent=a.kind==='video'?'▶':'♫';
  const title=document.createElement('div');title.className='asset-title';const strong=document.createElement('strong');strong.textContent=a.name;const small=document.createElement('small');small.textContent=`${Math.ceil(a.bytes/1024)} KB`+(a.durationSeconds?` · ${a.durationSeconds.toFixed(1)} detik`:'');title.append(strong,small);
  const tag=document.createElement('button');tag.type='button';tag.className='ghost';tag.textContent=tags.get(a.id);tag.onclick=()=>{const prompt=$('sd-prompt');prompt.setRangeText(tag.textContent+' ',prompt.selectionStart,prompt.selectionEnd,'end');prompt.focus();sdInvalidate();};
  const remove=document.createElement('button');remove.type='button';remove.className='ghost';remove.textContent='×';remove.setAttribute('aria-label','Hapus '+tags.get(a.id));remove.onclick=()=>sdRemoveAttachment(a.id);
  row.append(visual,title,tag,remove);
  if(model?.provider==='hubmodel'&&adminView()&&['127.0.0.1','localhost'].includes(location.hostname)){
   const details=document.createElement('details');details.className='attachment-link';
   const summary=document.createElement('summary');summary.textContent=videoText('Pakai URL HTTPS yang sudah ada','Use an existing HTTPS URL');
   const label=document.createElement('label');label.textContent=videoText('URL publik untuk file yang sama','Public URL for the same file');
   const input=document.createElement('input');input.type='url';input.placeholder='https://…';input.value=a.providerReference||'';
   const save=document.createElement('button');save.type='button';save.className='ghost';save.textContent=videoText('Simpan URL','Save URL');
   save.onclick=async()=>{
    if(!input.reportValidity())return;
    save.disabled=true;
    try{
     const {asset}=await api('/api/media/assets/'+a.id+'/reference',{method:'POST',body:{reference:input.value.trim()}});
     sdAssets=sdAssets.map(item=>item.id===asset.id?asset:item);
     sdInvalidate();sdText('sd-upload-status',videoText('URL aset disimpan.','Asset URL saved.'));
    }catch(error){sdText('sd-upload-status',studioError(error));}
    finally{save.disabled=false;}
   };
   label.append(input);details.append(summary,label,save);row.append(details);
  }
  if(mode==='first_last'){const sel=document.createElement('select');for(const [value,label] of sdRoles.image.slice(0,2)){const op=document.createElement('option');op.value=value;op.textContent=label;sel.append(op);}sel.value=sdChosen.find(r=>r.assetId===a.id).role;sel.onchange=()=>{for(const ref of sdChosen)ref.role=ref.assetId===a.id?sel.value:sel.value==='first_frame'?'last_frame':'first_frame';sdRenderAssets();sdInvalidate();};row.append(sel);}
  if(a.kind==='image'&&count('image')>1)sdOrderControls(row,visual,a.id,chosen.filter(item=>item.kind==='image'));
  const container=a.kind==='video'?videoTarget:a.kind==='audio'?$('sd-audio-assets'):target;
  container.append(row);
 }
 sdPromptPaint();
}
function sdCanGenerate(live){return !!(!$('sd-prompt').validity?.customError&&(!live?.managed||live.occupied<2)&&live?.enabled&&(live.capabilityVerified||live.credentialVerified)&&live.configured&&(live.maxDaily===null||live.usedToday<live.maxDaily)&&(!(live.autoActivation||live.managed)||live.availableModels.includes($('sd-model').value)));}
function videoLiveHelp(live){
 if(!adminView()&&live?.enabled){
  if(live.managed&&live.occupied>=2)return videoMessage('VIDEO_ACCOUNT_FULL');
  if(!sdCanGenerate(live))return videoText('Format ini belum siap. Periksa pilihan atau kuota harian.','This format is unavailable. Check the format or daily allowance.');
  return videoText('Siap. Biaya ditampilkan sebelum dikirim.','Ready. Review the cost before submitting.');
 }
 if(!adminView()&&!live?.enabled)return videoText('Pembuatan video sedang nonaktif.','Video generation is off.');
 if(live?.managed){
  if(live.occupied>=2)return videoMessage('VIDEO_ACCOUNT_FULL');
  return live.enabled?videoText('Siap · ','Ready · ')+live.occupied+'/2 '+videoText('slot dipakai','slots occupied'):videoText('Periksa provider, key, dan anggaran di Provider & Kredit.','Check the route, key and budget in Providers & Credit.');
 }
 if(live?.activationState==='catalog_not_supported')return 'Key terhubung, tetapi model akun belum memiliki profil request yang didukung engine. Generate tetap terkunci; lihat daftar model melalui Periksa Koneksi.';
 if(!live?.enabled)return live?.autoActivation?'Engine belum siap ('+live.activationState+'). Tambahkan key video yang valid dan memiliki model video.':'Mode offline: generate berbayar OFF.';
 if(!live?.configured)return 'Akun penyedia video belum terhubung. Periksa Kunci API sebelum membuat video.';
 if(!live.enabled)return 'Video baru belum diaktifkan. Video lama tetap bisa diambil tanpa membuat ulang.';
 if(!(live.capabilityVerified||live.credentialVerified))return 'Izin uji model belum diaktifkan. Konfirmasi model dan biaya pada akun penyedia dahulu.';
 if(live.maxDaily!==null&&live.usedToday>=live.maxDaily)return 'Batas 1 generate per hari tercapai. Buka hasil yang sudah ada, jangan mengulang.';
 if(live.autoActivation&&!live.availableModels.includes($('sd-model').value))return 'Model ini tidak tersedia pada katalog key terpilih. Pilih model yang tersedia.';
 if(live.maxDaily===null)return 'Engine siap. Saldo dan kuota ditentukan penyedia saat permintaan dikirim. Konfirmasi biaya diperlukan setiap kali Generate.';
 return 'Key dan katalog siap. Saldo serta keberhasilan generate belum diverifikasi. Konfirmasi biaya diperlukan sebelum mengirim.';
}
function showEngineState(live){
 if(!adminView())return;
 const states={
  no_available_key:'Key video belum tersedia',catalog_not_supported:'Penyedia terhubung tanpa model video yang cocok',
  rejected:'Key ditolak',rate_limited:'Pemeriksaan katalog dibatasi',unavailable:'Status belum dapat diperiksa'
 };
 const connected=live?.enabled&&live.configured&&(live.credentialVerified||live.capabilityVerified);
 const label=connected?'Engine terhubung':states[live?.activationState]||(live?.autoActivation===false?'Mode video offline':'Status belum dapat diperiksa');
 sdText('engine-state',label);
 const count=live?.availableModels?.length||0;
 sdText('engine-model-count',String(count));
 $('engine-matches').hidden=!connected||!count;
 sdText('engine-hint',connected?(live.maxDaily!==null&&live.usedToday>=live.maxDaily?'Batas generate harian tercapai.':'Generate memerlukan konfirmasi biaya.'):'Periksa ketersediaan studio.');
 if(location.hash==='#image-studio')window.AragiImageStudio?.banner();
 if(location.hash==='#motion-studio')window.AragiMotionStudio?.banner();
}
async function sdLiveStatus(){
 try{
  const data=await api(sdLiveBase()+'/status');
  showEngineState(data);if(data.managed&&$('sd-provider')){sdText('engine-state',videoText('Kontrol video Dramasaku','Dramasaku video control'));$('sd-provider').options[0].textContent=videoText('Mengikuti pengaturan admin','Admin routing');}return data;
 }catch(e){
  sdLiveConfiguration=null;$('sd-live').disabled=true;showEngineState(null);throw e;
 }
}
let sdPollTimer=null,sdPollBusy=false,sdPollCount=0,sdPollFailures=0;
function videoAction(hash){let action;try{action=JSON.parse(sessionStorage.getItem('aragi.video.action'));}catch{}if(action?.hash!==hash){action={hash,id:crypto.randomUUID()};sessionStorage.setItem('aragi.video.action',JSON.stringify(action));}return action.id;}
const sdPollable=new Set(['waiting','sending','submitted','queued','running','succeeded','download_pending']);
function sdStopPolling(){if(sdPollTimer!==null)clearTimeout(sdPollTimer);sdPollTimer=null;}
function sdQueuePoll(data){
 sdStopPolling();
 const current=data?.jobs?.find(j=>sdPollable.has(j.status)&&(data.managed||!j.errorCode));
 if(!current||!sdPollable.has(current.status)||(!data.managed&&current.errorCode)||sdPollCount>=150)return;
 // Polling GET on provider through local authenticated /check. NEVER submit another paid task.
 sdPollTimer=setTimeout(async()=>{
  if(sdPollBusy){sdQueuePoll(data);return;}
  if(data.serverPolling){
   sdRenderLiveJobs().catch(()=>{sdPollTimer=setTimeout(()=>sdQueuePoll(data),10000);});return;
  }
  if(location.hash!=='#video-studio'){sdPollTimer=setTimeout(()=>sdRenderLiveJobs().catch(()=>{}),9000);return;}
  sdPollBusy=true;
  try{
    sdPollCount++;
    const result=await api(`${sdLiveBase()}/jobs/${current.id}/check`,{method:'POST',body:{}});
    sdPollFailures=0;
    await sdRenderLiveJobs();
    if(result.job.status==='ready')sdText('sd-live-status','Video selesai! Hasil sudah muncul di sebelah kanan.');
  }catch(e){
    sdPollFailures++;
    sdText('sd-live-status',`Menunggu hasil: ${e.message}. ${sdPollFailures>=3?'Gunakan Muat ulang jika koneksi sudah normal.':'Mencoba kembali tanpa membuat video baru.'}`);
    if(sdPollFailures<3)sdPollTimer=setTimeout(()=>sdRenderLiveJobs().catch(()=>{}),9000);
  }finally{sdPollBusy=false;}
 },7500);
}
function sdLiveError(error){
 if(videoMessage(error)!==error)return videoMessage(error);
 const codes={AIIDE_NO_ACTIVE_KEY:'Tidak ada kunci video yang aktif.',AIIDE_VIDEO_DISABLED:'Aktifkan izin live di PowerShell.',AIIDE_MODEL_PROFILE_UNVERIFIED:'Model belum dikonfirmasi.',AIIDE_ONE_JOB_PER_DAY:'Batas 1 generate hari ini sudah digunakan.',AIIDE_POLL_UNAVAILABLE:'Status tidak dapat dibaca. Cek Task ID dan akses akun; jangan generate ulang.',AIIDE_RESULT_HOST_NOT_APPROVED:'Hasil tersedia, tetapi alamat unduhan belum disetujui.'};
 return codes[error]||error;
}
async function sdLoad(){
 sdCatalog=await api('/api/video/catalog');
 $('sd-live').disabled=true;
 sdOptions('sd-model',sdCatalog.models,sdCatalog.models[0].id);
 sdOptions('sd-mode',sdCatalog.modes,'text_to_video');
 $('sd-model').disabled=false;$('sd-mode').disabled=false;
 // Mode availability comes from AIIDE's per-model contract registry.
 ['sd-upload-btn','sd-preview','sd-generate','sd-refresh'].forEach(id=>$(id).disabled=false);
 sdRevise();await sdRefresh();await sdRenderLiveJobs({selectAvailableModel:true});
}
async function sdRefresh(){
 const [a,j]=await Promise.all([api('/api/media/assets'),api('/api/video/drafts')]);
 historyDrafts=j.jobs;internalPaintHistory();
 const before=sdTags();
 sdAssets=a.assets;
 sdChosen=sdChosen.filter(ref=>sdAssets.some(asset=>asset.id===ref.assetId));
 sdRemapPromptTags(before);
 updatePromptCount('sd-prompt');
 sdRenderAssets();const list=$('sd-jobs');list.replaceChildren();
 for(const item of j.jobs){const line=document.createElement('div');line.className='activity-item';const text=document.createElement('span');text.textContent=`${sdCatalog?.models.find(m=>m.id===item.model)?.label||item.model} · ${item.mode}`;
 const button=document.createElement('button');button.type='button';button.className='ghost';button.textContent='Buka Draf';button.onclick=()=>sdOpenDraft(item.id);line.append(text,button);list.append(line);}
 if(!j.jobs.length)list.textContent='Belum ada draf video.';
 for(const item of j.legacyJobs||[]){const line=document.createElement('div');line.className='activity-item';const text=document.createElement('span');text.textContent=`Draf versi lama · ${item.model} · ${item.mode}`;const button=document.createElement('button');button.type='button';button.className='ghost';button.textContent='Unduh Draf Lama';button.onclick=async()=>{try{const data=await api('/api/media/jobs/'+item.id),url=URL.createObjectURL(new Blob([JSON.stringify(data.job,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='studio-legacy-draft-'+item.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){sdText('sd-plan-status',studioError(e));}};line.append(text,button);list.append(line);}
 if(typeof internalPaintMedia==='function')internalPaintMedia();
}
async function sdOpenDraft(id){try{
 if($('sd-prompt').value.trim()&&!confirm('Muat draf video? Isian video yang belum disimpan akan diganti.'))return;
 const {job}=await api('/api/video/drafts/'+id),input=job.request;
 $('sd-model').value=input.model;sdChosen=[];sdRevise();$('sd-mode').value=input.mode;sdChosen=input.assets.filter(r=>sdAssets.some(a=>a.id===r.assetId)).map(x=>({...x}));sdRevise();
 for(const [field,value] of Object.entries({'sd-prompt':input.prompt,'sd-prompt-language':input.promptLanguage,'sd-ratio':input.ratio,'sd-resolution':input.resolution,'sd-duration':input.duration}))$(field).value=String(value);
 $('sd-audio').checked=input.generateAudio;$('sd-watermark').checked=input.watermark;sdRevise();openView('video-studio');const missing=input.assets.length-sdChosen.length;
 if(missing){
  const counts={image:0,audio:0,video:0},original=new Map();
  for(const ref of input.assets){
   const kind=ref.role==='reference_audio'?'audio':ref.role==='reference_video'?'video':'image';
   original.set(ref.assetId,'@'+kind+(++counts[kind]));
  }
  sdRemapPromptTags(original);sdPromptPaint();updatePromptCount('sd-prompt');
 }
 sdText('sd-plan-status',missing?missing+' lampiran telah dihapus. Pilih pengganti dan simpan draf baru.':'Draf dipulihkan lengkap. Periksa referensi sebelum melanjutkan.');
 }catch(e){sdText('sd-plan-status',studioError(e));}}
function sdInput(){const seed=$('sd-seed').value.trim();return {model:$('sd-model').value,mode:sdMode(),prompt:$('sd-prompt').value,promptLanguage:$('sd-prompt-language').value,ratio:$('sd-ratio').value,resolution:$('sd-resolution').value,duration:Number($('sd-duration').value),generateAudio:$('sd-audio').checked,watermark:$('sd-watermark').checked,draft:$('sd-draft').checked,...(seed===''?{}:{seed:Number(seed)}),assets:sdChosen.map(x=>({...x}))};}
$('sd-provider')?.addEventListener('change',async()=>{sdStopPolling();sdPollCount=0;await sdRenderLiveJobs().catch(e=>sdText('sd-live-status',e.message));});
function sdInvalidate(){sdPromptPaint();updatePromptCount('sd-prompt');sdText('sd-plan-status','Pengaturan berubah. Periksa kembali sebelum menghasilkan video.');$('sd-request').textContent='';sdText('sd-upload-status',`${sdChosen.length} referensi dipilih.`);}
for(const control of ['sd-model','sd-mode']){
 $(control).addEventListener('change',()=>{
  const before=sdTags();
  sdRevise();
  sdRemapPromptTags(before);
  sdInvalidate();
  sdText('sd-live-status',videoLiveHelp(sdLiveConfiguration));
 });
}
for(const id of ['sd-prompt','sd-prompt-language','sd-duration','sd-resolution','sd-ratio','sd-audio','sd-watermark'])$(id).addEventListener('input',sdInvalidate);
$('sd-resolution').addEventListener('change',()=>{if(sdCatalog?.models.find(m=>m.id===$('sd-model').value)?.variants)sdRevise();});
$('sd-draft').addEventListener('change',sdRevise);
$('sd-refresh').addEventListener('click',()=>sdRefresh().catch(e=>sdText('sd-live-status',e.message)));
$('sd-live-refresh').addEventListener('click',async()=>{
 sdPollCount=0;sdPollFailures=0;
 try{const snapshot=await sdLiveStatus();const retry=snapshot.jobs?.find(j=>j.status==='download_pending');
   if(retry){await api(`${sdLiveBase()}/jobs/${retry.id}/check`,{method:'POST',body:{}});}
   await sdRenderLiveJobs();
 }catch(e){sdText('sd-live-status',`Hasil belum tersedia: ${sdLiveError(e.message)}`);}
});
let sdUploading=false;
async function sdUploadAttachments(input){
 if(sdUploading)return;const files=[...input.files];if(!files.length)return;sdUploading=true;
 $('sd-upload').disabled=true;$('sd-audio-upload').disabled=true;$('sd-video-upload').disabled=true;$('sd-live').disabled=true;
 try{for(const file of files){
  const kind=(sdCurrent()?.family==='external'?/\.(mp3|wav)$/i:/\.mp3$/i).test(file.name)?'audio':/\.mp4$/i.test(file.name)?'video':/\.(png|jpe?g|webp)$/i.test(file.name)?'image':null;
  if(!kind||kind!==({'sd-upload':'image','sd-audio-upload':'audio','sd-video-upload':'video'}[input.id]))throw Error('Pilih gambar/MP3 atau MP4 pada kolom yang sesuai.');
  if(!sdAcceptsAsset({kind,mime:kind==='audio'?'audio/mpeg':file.type}))throw Error('Pilih mode yang mendukung jenis media ini.');
  if(sdCurrent()?.family!=='external'&&kind!=='image'&&file.size>5*1024*1024)throw Error('Audio/video maksimal 5 MB per file.');
  const response=await fetch('/api/media/assets',{method:'POST',headers:{'content-type':'application/octet-stream','x-dramasaku-csrf':csrf,'x-asset-name':encodeURIComponent(file.name)},credentials:'same-origin',body:file});const data=await response.json();if(!response.ok)throw Error(data.error||'Upload gagal');
  const {asset}=await api(`/api/media/assets/${data.asset.id}/inspect`,{method:'POST',body:{}});
  sdAssets.unshift(asset);
  sdAttachAsset(asset);
 }sdText('sd-upload-status','Lampiran ditambahkan.');
 }catch(e){sdText('sd-upload-status',studioError(e));}
 finally{input.value='';sdUploading=false;sdRenderLibrary();$('sd-upload').disabled=false;$('sd-audio-upload').disabled=false;$('sd-video-upload').disabled=false;$('sd-live').disabled=!sdCanGenerate(sdLiveConfiguration);}
}
$('sd-upload').addEventListener('change',()=>sdUploadAttachments($('sd-upload')));
$('sd-audio-upload').addEventListener('change',()=>sdUploadAttachments($('sd-audio-upload')));
$('sd-video-upload').addEventListener('change',()=>sdUploadAttachments($('sd-video-upload')));
$('sd-upload-btn').addEventListener('click',()=>sdUploadAttachments($('sd-upload')));
$('sd-duration').addEventListener('input',()=>sdText('sd-duration-value',$('sd-duration').value+' detik'));
$('sd-preview').addEventListener('click',async()=>{try{await api('/api/video/preview',{method:'POST',body:sdInput()});sdText('sd-plan-status','Pengaturan sesuai untuk draf lokal. Saldo tidak dipotong.');}catch(e){sdText('sd-plan-status',e.message);}});
$('sd-generate').addEventListener('click',async()=>{try{await api('/api/video/drafts',{method:'POST',body:sdInput()});await sdRefresh();sdText('sd-plan-status','Draf video tersimpan lengkap.');if(typeof internalReload==='function')await internalReload();}catch(e){sdText('sd-plan-status',studioError(e));}});
$('sd-live').addEventListener('click',async()=>{
 const button=$('sd-live');button.disabled=true;let submitError=null;
 try{
  if(sdUploading){submitError='Tunggu lampiran selesai diperiksa.';return;}
  sdAttachmentCheck(sdChosen.map(r=>sdAssets.find(a=>a.id===r.assetId)));
  if(sdPromptPaint().invalid){sdText('sd-live-status',videoMessage('VIDEO_TAG_UNBOUND'));return;}
  const live=await sdLiveStatus();
  if(sdFormatSignature(live)!==sdFormatSignature(sdLiveConfiguration)){sdLiveConfiguration=live;sdSyncFormats(live);sdText('sd-live-status',videoMessage('STUDIO_SETTINGS_CHANGED'));return;}
  sdLiveConfiguration=live;
  if(!sdCanGenerate(live)){sdText('sd-live-status',videoLiveHelp(live));return;}
  const input=sdInput();
  const plan=await api('/api/video/preview',{method:'POST',body:input});
  if(plan.missingReferences.length){
   if(adminView()&&sdCurrent()?.provider==='hubmodel'&&['127.0.0.1','localhost'].includes(location.hostname)){
    const tags=sdTags(),missing=plan.missingReferences.map(id=>tags.get(id)).filter(Boolean).join(', ');
    submitError=videoText('Isi URL HTTPS publik untuk lampiran ','Set public HTTPS URLs for attachments ')+missing+'.';
   }else submitError=videoText('Lampiran belum siap dikirim. Hubungi admin untuk mengaktifkan akses media studio.','Attachments are not ready. Ask your admin to enable studio media delivery.');
   return;
  }
  window.aragiCredits?.quoted('sd-live',plan.quote);
  if(!confirm(videoText('Hasilkan satu video','Generate one video')+(plan.quote?videoText(' · tahan hingga Rp',' · reserve up to Rp')+plan.quote.toLocaleString('id-ID'):'')+'?'))return;
  const res=await api(sdLiveBase()+'/submit',{method:'POST',body:{input,actionId:videoAction(plan.requestHash),expectedQuote:plan.quote,expectedRequestHash:plan.requestHash,consent:'I_ACCEPT_PROVIDER_CHARGES'}});
  sessionStorage.removeItem('aragi.video.action');sdPollCount=0;sdPollFailures=0;
  sdText('sd-live-status',res.job.status==='submission_unknown'?'Pengiriman belum pasti. Periksa riwayat pekerjaan sebelum mencoba lagi.':'Video sedang dibuat. Hasil akan muncul otomatis di kanan.');
  await sdRenderLiveJobs();
 }catch(e){submitError=`Belum dapat membuat video: ${sdLiveError(e.message)}`;}
 finally{await sdRenderLiveJobs().catch(()=>{button.disabled=true;});if(submitError)sdText('sd-live-status',submitError);}
});
let sdSelectedResult=null;
function sdShowPlayer(job){
 const player=$('sd-live-player'),download=$('sd-video-download');
 if(job){const url=`${sdLiveBase()}/jobs/${job.id}/media`;
   if(player.getAttribute('src')!==url){player.src=url;player.load();}
   player.hidden=false;$('sd-viewer-icon').hidden=true;
   download.href=url+'?download=1';download.download='dramasaku-'+job.id+'.mp4';download.hidden=false;
   sdText('sd-viewer-note',job.previewError?videoText('MP4 asli siap diunduh. Konversi preview perlu diperiksa.','Original MP4 available. Preview conversion needs attention.'):'Video siap diputar dan diunduh.');sdText('sd-viewer-tag','Selesai');
 }else{player.pause();player.hidden=true;player.removeAttribute('src');player.load();download.hidden=true;$('sd-viewer-icon').hidden=false;}
}
async function sdRenderLiveJobs({selectAvailableModel=false}={}){
 const data=await sdLiveStatus(),previous=sdLiveConfiguration;sdLiveConfiguration=data;
 if(selectAvailableModel||!previous||sdFormatSignature(data)!==sdFormatSignature(previous))sdSyncFormats(data);
 $('sd-live').disabled=!sdCanGenerate(data);
 if(adminView())renderRecovery(data);
 sdText('sd-live-status',videoLiveHelp(data));
 if(typeof internalPaintHistory==='function')internalPaintHistory();
 const list=$('sd-live-jobs');list.replaceChildren();
 const jobs=data.jobs||[];

 const ready=jobs.find(j=>j.status==='ready'&&j.id===sdSelectedResult)||jobs.find(j=>j.status==='ready');sdShowPlayer(ready);
 const current=jobs.find(j=>sdPollable.has(j.status)&&(data.managed||!j.errorCode));
 if(current){sdText('sd-viewer-tag',current.status==='download_pending'?'Mengunduh hasil...':'Membuat video...');if(!ready)sdText('sd-viewer-note','Sedang diproses. Hasil muncul otomatis.');}
 if(current&&data.managed){sdText('sd-viewer-tag',videoText('Sedang diproses','Processing'));if(!ready)sdText('sd-viewer-note',videoText('Progres tersedia di bawah.','See job progress below.'));}
 if(!ready&&!current){
  sdText('sd-viewer-tag',jobs.length?'Periksa riwayat tugas':'Belum ada video');
  if(jobs[0]?.status==='failed'){
   sdText('sd-viewer-note',jobs[0].errorCode==='AIIDE_INVALID_PARAMETER'?'Penyedia menolak parameter permintaan. Tidak ada video yang dapat diunduh.':'Task gagal di penyedia. Tidak ada video yang dapat diunduh.');
  }else sdText('sd-viewer-note',jobs.length?'Status tugas tersedia di riwayat video.':'Belum ada permintaan video. Hasil muncul setelah tugas selesai.');
 }
 if(!jobs.length){const p=document.createElement('p');p.className='hint';p.textContent='Belum ada hasil video.';list.append(p);}
 for(const j of jobs.slice(0,6)){
  const row=document.createElement('div');row.className='simple-job-row';const text=document.createElement('span');
  text.textContent=j.status==='ready'?'✓ Video selesai':j.status==='submission_unknown'?'⚠ Cek tugas di penyedia':j.status==='download_pending'?'Unduhan belum tersedia':j.status==='running'?'Sedang membuat video':j.status==='submitted'||j.status==='queued'?'Dalam antrean':j.status;
  row.append(text);
  if(j.status==='ready'){const btn=document.createElement('button');btn.type='button';btn.className='ghost';btn.textContent='Lihat hasil';btn.onclick=()=>{sdSelectedResult=j.id;sdShowPlayer(j);};row.append(btn);
   const download=document.createElement('a');download.href=sdLiveBase()+'/jobs/'+j.id+'/media?download=1';download.download='dramasaku-'+j.id+'.mp4';download.textContent='Unduh MP4';row.append(download);
   if(j.assetId){const library=document.createElement('button');library.type='button';library.className='ghost';library.textContent='Buka Aset';library.onclick=()=>openView('assets');row.append(library);}
   if(j.assetError)row.append(document.createTextNode('MP4 siap diunduh. Penyimpanan ke pustaka belum berhasil.'));
   const attach=document.createElement('button');attach.dataset.admin='1';attach.type='button';attach.className='ghost';attach.textContent='Simpan ke Aset proyek aktif';attach.onclick=async()=>{attach.disabled=true;try{await api(`/api/video/jobs/${j.id}/attach`,{method:'POST',body:{}});await sdRefresh();await internalReload();await sdRenderLiveJobs();sdText('sd-live-status','Video tersimpan di Aset.');}catch(e){sdText('sd-live-status',studioError(e));}finally{attach.disabled=false;}};row.append(attach);}
  else if(j.status==='download_pending'&&j.errorCode){const desc=document.createElement('small');desc.textContent=j.errorCode==='AIIDE_RESULT_HOST_NOT_APPROVED'?`Alamat hasil ${j.resultHost||''} belum diizinkan; verifikasi domain CDN sebelum mengaktifkan unduhan.`:sdLiveError(j.errorCode);row.append(desc);}
  else if(j.status==='failed'){text.textContent=j.errorCode==='AIIDE_INVALID_PARAMETER'?'Gagal · Penyedia menolak parameter permintaan':'Gagal di penyedia';}
  else if(j.status==='submission_unknown'){const desc=document.createElement('small');desc.textContent='Cek riwayat sebelum mengirim lagi.';row.append(desc);}
  if(data.managed){text.replaceWith(videoProgress(j));if(!['ready','waiting'].includes(j.status))for(const child of [...row.children].slice(1))child.remove();}
  list.append(row);
 }
 sdQueuePoll(data);
}

// CP-011: unified single-UI navigation. No second preview app or server needed.
const pageMeta={
 'wallet':['Kredit saya','Saldo dan pemakaian pribadi di semua studio.'],
 'credit-admin':['Pengelolaan kredit','Konfirmasi dana tim dan cocokkan biaya dengan laporan provider.'],
 'overview':['Beranda','Buat cerita, gambar, video, dan kelola karya dalam satu tempat.'],
 'projects':['Proyek & Cerita','Tulis ide dan siapkan cerita berikutnya.'],
 'storyboard':['Storyboard & Karakter','Susun karakter, adegan, dan arahan visual.'],
 'image-studio':['Studio Gambar','Siapkan ide dan referensi visual.'],
 'video-studio':['Buat Video AI','Pilih model dan siapkan video.'],
 'motion-studio':['Studio Gerak','Beri gerakan pada gambar dan cuplikan.'],
 'voice-studio':['Studio Suara','Rencanakan dialog dan narasi.'],
 'previz-studio':['Studio Previz','Siapkan klip previsualisasi dari cerita atau skenario.'],
 'workflow':['Alur Produksi','Ikuti tahap pembuatan karya.'],
 'approvals':['Persetujuan Karya','Tinjau hasil sebelum melanjutkan.'],
 'history':['Riwayat Karya','Lihat aktivitas dan draf terbaru.'],
 'credentials':['Pengaturan Kunci API','Kelola layanan AI untuk tim.'],
 'audit':['Status Studio','Lihat fitur yang siap digunakan.'],
 'assets':['Aset','Kelola media lokal untuk produksi.'],
 'team-password':['Ganti Password','Kelola password tim pada perangkat ini.'],
 'help':['Panduan & Ketentuan','Pelajari cara menggunakan Dramasaku.']
};
function navigate(view){
 if(view==='film-studio')view='previz-studio';
 if(!adminView()&&adminViews.has(view))view='overview';
 if(view==='projects'||view==='storyboard'){const detail=$('studio-'+view);if(detail)detail.open=true;view='workflow';}
 if(view==='workflow')pageMeta.workflow=['Alur Produksi','Cerita, karakter, storyboard dan alur produksi dalam satu studio.'];
 if(!pageMeta[view])view='overview';
 for(const el of document.querySelectorAll('.view-section'))el.classList.toggle('is-active',el.id===(view==='previz-studio'?'film-studio':view));
 for(const link of document.querySelectorAll('.sidebar nav [data-view]')){
   const chosen=link.dataset.view===view;link.classList.toggle('selected',chosen);
   if(chosen)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 }
 $('page-title').textContent=pageMeta[view][0];$('page-subtitle').textContent=pageMeta[view][1];
 document.title=`${pageMeta[view][0]} | Dramasaku Studio`;
 if(sdLiveConfiguration)showEngineState(sdLiveConfiguration);
 if(view==='video-studio')updatePromptCount('sd-prompt');
 if(view==='image-studio')updatePromptCount('image-prompt');
 window.scrollTo?.({top:0,behavior:'auto'});
}
function openView(view){location.hash=view;if(location.hash==='#'+view)navigate(view);}
const mobileLayout=window.matchMedia('(max-width: 640px)');
const mobileStudios=$('mobile-studios');
const studioMenu=$('studio-menu');
const interfaceLanguage=$('interface-language');
const pageTitle=$('page-title');

function setMobileMenu(open){
 mobileStudios.setAttribute('aria-expanded',String(open));
}
function syncMobileNavigation(){
 const mobile=mobileLayout.matches&&Boolean(csrf);
 const titleAnchor=mobile?mobileStudios:$('page-subtitle');
 if(pageTitle.nextElementSibling!==titleAnchor)titleAnchor.before(pageTitle);
 const host=mobile?$('mobile-language'):document.querySelector('.top');
 if(interfaceLanguage.parentElement!==host)host.append(interfaceLanguage);
 setMobileMenu(false);
}
mobileLayout.addEventListener('change',syncMobileNavigation);
mobileStudios.addEventListener('click',()=>setMobileMenu(mobileStudios.getAttribute('aria-expanded')==='false'));
studioMenu.addEventListener('click',event=>{
 const link=event.target.closest('[data-view]');
 if(!mobileLayout.matches||!link||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 event.preventDefault();
 setMobileMenu(false);
 openView(link.dataset.view);
 pageTitle.focus({preventScroll:true});
});
document.querySelector('.sidebar').addEventListener('keydown',event=>{
 if(event.key!=='Escape'||mobileStudios.getAttribute('aria-expanded')!=='true')return;
 event.preventDefault();
 setMobileMenu(false);
 mobileStudios.focus();
});
window.addEventListener('hashchange',()=>navigate(location.hash.slice(1)));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>openView(b.dataset.go)));
navigate(location.hash.slice(1));

let activeWorkspace=null,savedWorkspaceHash=null,homeWorkflow=null,homeWorkspaceTitle='';
function updateHomeProject(workflow=homeWorkflow){
 homeWorkflow=workflow;
 const draft=workflow?.data;
 const hasDraft=workflow?.revision>0&&(draft?.brief||draft?.scenes?.length||draft?.shots?.length||draft?.documents?.length);
 const title=hasDraft?draft.title:homeWorkspaceTitle;
 const projectTitle=$('home-project-title');
 projectTitle.hidden=!title;
 if(projectTitle.textContent!==(title||''))projectTitle.textContent=title||'';
 $('home-new-title').hidden=Boolean(title);
 const hint=$('home-project-hint');
 hint.hidden=Boolean(title);
 const action=$('home-project-action');
 const label=title?['Lanjutkan proyek','Continue project']:['Buka Alur Produksi','Open Dramasaku Studio'];
 if(!label.includes(action.textContent))action.textContent=label[0];
 action.dataset.go=title&&!hasDraft?'projects':'workflow';
}
function workspaceInput(){
 const characters=$('project-characters').value.trim().split(/\r?\n/).filter(Boolean).map(row=>{
   const parts=row.split('|').map(x=>x.trim());if(parts.length!==3||parts.some(x=>!x))throw Error('Each character must be: NAME | appearance | wardrobe');
   return {name:parts[0],appearance:parts[1],wardrobe:parts[2]};
 });
 return {projectName:$('project-name').value,screenplay:$('project-story').value,visualStyle:$('project-style').value,characters,shotsPerScene:Number($('project-shots').value),durationSec:Number($('project-duration').value)};
}
function workspaceSummary(metric,label){const div=document.createElement('div');div.className='metric-mini';const strong=document.createElement('strong');strong.textContent=String(metric);const small=document.createElement('small');small.textContent=label;div.append(strong,small);return div;}
function updatePromptCount(id){
 $(id+'-count').textContent=$(id).value.length+' / '+$(id).maxLength;
}
for(const button of document.querySelectorAll('[data-expand-prompt]')){
 const id=button.dataset.expandPrompt;
 $(id).addEventListener('input',()=>updatePromptCount(id));
 button.addEventListener('click',()=>{
  const expanded=$(id).classList.toggle('prompt-expanded');
  button.setAttribute('aria-expanded',String(expanded));
  button.textContent=expanded?'Ringkas tampilan':'Perluas prompt';
  $(id).focus();
 });
}
function transferVideoPrompt(prompt,statusId){
 const max=sdCatalog?.promptMaxChars??4000;
 if(!prompt.trim()||prompt.length>max){sdText(statusId,`Prompt video perlu 1–${max} karakter. Ringkas prompt sebelum melanjutkan.`);return false;}
 $('sd-prompt').value=prompt;sdPromptPaint();openView('video-studio');sdText('sd-plan-status','Prompt shot sudah dimuat. Naskah proyek tetap tersimpan.');return true;
}
function createStoryboardPromptEditor(prompt,shotId){
 const max=sdCatalog?.promptMaxChars??4000;
 const container=document.createElement('div');
 const label=document.createElement('label');label.textContent=`Prompt shot · ${shotId}`;
 const editor=document.createElement('textarea');editor.className='full-textarea';editor.rows=6;editor.value=prompt;editor.setAttribute('aria-label',`Prompt video ${shotId}`);
 const counter=document.createElement('p');counter.className='hint';counter.setAttribute('role','status');
 const button=document.createElement('button');button.type='button';button.className='ghost';button.textContent='Gunakan untuk Video →';
 const update=()=>{
  const valid=editor.value.trim().length>0&&editor.value.length<=max;
  button.disabled=!valid;imageButton.disabled=!valid;
  counter.textContent=`${editor.value.length}/${max} karakter. `+(editor.value.length>max?'Ringkas prompt shot ini sebelum melanjutkan. Pertahankan dialog dan identitas karakter.':'Periksa prompt sebelum melanjutkan.');
  editor.setAttribute('aria-invalid',String(!valid));
 };
 editor.addEventListener('input',update);
 button.addEventListener('click',()=>{
  update();if(button.disabled)return;
  transferVideoPrompt(editor.value,'project-status');
 });
 const imageButton=document.createElement('button');imageButton.type='button';imageButton.className='ghost';imageButton.textContent='Gunakan untuk Gambar';
 imageButton.addEventListener('click',()=>{
  if(imageButton.disabled)return;
  const field=$('image-prompt');
  if(field.value.trim()&&field.value!==editor.value&&!confirm('Ganti deskripsi gambar yang sedang terbuka dengan prompt shot ini?'))return;
  field.value=editor.value;$('image-shot').value=shotId;openView('image-studio');
  sdText('image-status','Deskripsi dari '+shotId+' siap disunting.');
 });
 const note=document.createElement('small');note.textContent='Simpan draf di studio tujuan untuk memakai prompt ini kembali.';
 label.append(editor);container.append(label,counter,button,imageButton,note);update();
 return container;
}
function renderWorkspace(w){
 activeWorkspace=w;
 if(w)$('shots').textContent=String(w.plan.shots.length);
 const sm=$('storyboard-summary'),shots=$('storyboard-shots');sm.replaceChildren();shots.replaceChildren();
 if(!w){const p=document.createElement('p');p.className='hint';p.textContent='Belum ada storyboard. Siapkan cerita dahulu.';sm.append(p);return;}
 sm.append(workspaceSummary(w.story.scenes.length,'Adegan'),workspaceSummary(w.plan.shots.length,'Shot'),workspaceSummary(w.dna.characters.length,'Karakter'));
 const canon=$('storyboard-canon');canon.replaceChildren();
 const title=document.createElement('summary');title.textContent='Karakter dan gaya visual';canon.append(title);
 const style=document.createElement('p');style.textContent=w.input.visualStyle;canon.append(style);
 for(const character of w.input.characters){
  const line=document.createElement('p');line.textContent=[character.name,character.appearance,character.wardrobe].join(' · ');canon.append(line);
 }
 canon.hidden=false;
 const result=w.plan.shots;
 for(const shot of result){
  const card=document.createElement('article');card.className='shot-card';const meta=document.createElement('div');meta.className='meta';meta.textContent=`${shot.sceneId} · Shot ${shot.sequence} · ${shot.durationSec}s · ${shot.framing}`;
  const heading=document.createElement('h3');heading.textContent=shot.id;
  const desc=document.createElement('p');desc.textContent=shot.description;
  const editor=createStoryboardPromptEditor(w.prompts.find(p=>p.shotId===shot.id)?.prompt||'',shot.id);
  card.append(meta,heading,desc,editor);shots.append(card);
 }
 $('workspace-json').textContent=JSON.stringify({project:w.input.projectName,dna:w.dna,story:w.story,plan:{hash:w.plan.planHash,shots:w.plan.shots,nodes:w.plan.nodes,edges:w.plan.edges}},null,2);
}
async function loadWorkspace(){const data=await api('/api/workspace');
 if(savedWorkspaceHash!==(data.currentInputHash??null))homeWorkflow=null;
 savedWorkspaceHash=data.currentInputHash??null;
 homeWorkspaceTitle=data.saved?.workspace?.input.projectName||'';
 updateHomeProject();
 if(!data.saved?.workspace){$('project-status').textContent='Belum ada cerita tersimpan. Lengkapi isian lalu simpan proyek.';return;}
 const w=data.saved.workspace,i=w.input;
 $('project-name').value=i.projectName;$('project-story').value=i.screenplay;$('project-style').value=i.visualStyle;
 $('project-characters').value=i.characters.map(c=>`${c.name} | ${c.appearance} | ${c.wardrobe}`).join('\n');$('project-shots').value=String(i.shotsPerScene);$('project-duration').value=String(i.durationSec);
 renderWorkspace(w);$('project-status').textContent='Cerita tersimpan di perangkat ini.';
}
async function workAction(save){try{
 const data=await api(save?'/api/workspace/save':'/api/workspace/preview',{method:'POST',body:save?{...workspaceInput(),expectedCurrentInputHash:savedWorkspaceHash}:workspaceInput()});
 if(save){savedWorkspaceHash=data.currentInputHash;$('project-reload').hidden=true;}
 const w=save?data.workspace:data;renderWorkspace(w);
 if(save){homeWorkspaceTitle=w.input.projectName;updateHomeProject(null);await sdRefresh();}if(typeof internalReload==='function')await internalReload();
 $('project-status').textContent=`${save?'Cerita tersimpan':'Cerita siap'} · ${w.story.scenes.length} adegan, ${w.plan.shots.length} shot.`;
 openView('storyboard');
 }catch(e){
  if(e.message==='PROJECT_CHANGED_RELOAD'){$('project-status').textContent='Cerita sudah berubah di tab lain. Salin perubahanmu sebelum memuat versi terbaru.';$('project-reload').hidden=false;}
  else $('project-status').textContent='Cerita belum bisa diproses. Periksa nama karakter, dialog, dan isian wajib.';
 }
}
$('project-reload').addEventListener('click',async()=>{
 if(!confirm('Muat cerita terbaru? Isian yang belum disimpan akan diganti. Salin perubahanmu terlebih dahulu.'))return;
 try{await loadWorkspace();$('project-reload').hidden=true;}catch(e){$('project-status').textContent='Cerita terbaru belum dapat dimuat. Isianmu tetap tersedia.';}
});
$('project-preview').addEventListener('click',()=>workAction(false));
$('storyboard-generate').addEventListener('click',()=>workAction(false));
$('workspace-form').addEventListener('submit',e=>{e.preventDefault();workAction(true);});
// Project portability: creative plan only. Never exports keys, job history or media.
$('project-export').addEventListener('click',async()=>{
 try{
  const r=await fetch('/api/workspace/export',{credentials:'same-origin',cache:'no-store'});
  if(!r.ok)throw Error('PROJECT_EXPORT_UNAVAILABLE');
  const blob=await r.blob(),url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;link.download='dramasaku-proyek.json';document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  $('project-status').textContent='Cerita berhasil disiapkan untuk dipindahkan. File ini belum menyertakan video atau audio.';
 }catch(e){$('project-status').textContent='Simpan cerita dahulu, lalu coba ekspor lagi.';}
});
$('project-import').addEventListener('click',()=>$('project-import-file').click());
$('project-import-file').addEventListener('change',async()=>{
 const file=$('project-import-file').files?.[0];if(!file)return;
 try{
  if(file.size>85_000)throw Error('FILE_TOO_LARGE');
  const project=JSON.parse(await file.text());
  const latest=await api('/api/workspace');
  const current=latest.currentInputHash??null;
  if(current&&!confirm('Impor cerita akan menggantikan cerita aktif di perangkat ini. Lanjutkan?'))return;
  await api('/api/workspace/import',{method:'POST',body:{project,replace:!!current,expectedCurrentInputHash:current}});
  await loadWorkspace();sdChosen=[];await sdRefresh();if(typeof internalReload==='function')await internalReload();$('project-status').textContent='Cerita berhasil diimpor. Periksa sebelum melanjutkan.';
 }catch(e){$('project-status').textContent='File cerita tidak sesuai atau sudah berubah. Tidak ada data yang diganti.';}
 finally{$('project-import-file').value='';}
});
// Enable project actions once a real local operator session exists (not before authentication).
const originalRefresh=refresh;
refresh=async function(){await originalRefresh();const s=await api('/api/session');if(s.authenticated){$('project-preview').disabled=false;$('project-save').disabled=false;$('project-export').disabled=false;$('project-import').disabled=false;$('storyboard-generate').disabled=false;await loadWorkspace();}};
$('image-from-plan').addEventListener('click',()=>{
 const p=activeWorkspace?.prompts?.find(p=>p.shotId===$('image-shot').value)||activeWorkspace?.prompts?.[0];if(!p){$('image-status').textContent='Prepare a project in Projects & Story first.';return;}
 $('image-prompt').value=p.prompt;$('image-shot').value=p.shotId;updatePromptCount('image-prompt');$('image-status').textContent='Deskripsi dari '+p.shotId+' siap disunting.';
});
$('image-to-video').addEventListener('click',()=>{if(window.AragiImageStudio){window.AragiImageStudio.toVideo();return;}transferVideoPrompt($('image-prompt').value,'image-status');});
function publicEventLabel(text){
 if(text.startsWith('Story +'))return 'Rencana karya disiapkan';
 if(text.startsWith('Demo plan'))return 'Rencana ditinjau';
 if(text.includes('takes selected'))return 'Hasil dipilih';
 if(text.startsWith('Approved asset'))return 'Paket karya disiapkan';
 if(text.startsWith('Rendered'))return 'Video contoh siap diputar';
 if(text.startsWith('Publishing'))return 'Simulasi publikasi selesai';
 return 'Aktivitas karya diperbarui';
}

// CP-014: TTS Studio — independent credential, backend validation and optional one-shot paid speech.
// AIIDE voice support is held until its speech endpoint is explicitly verified; never infer it from chat models.
let ttsLastReady=null,ttsSavedDrafts=[];
function ttsInput(){return {...(adminView()?{provider:$('tts-provider').value}:{}),language:$('tts-language').value,voice:$('tts-voice').value,speed:Number($('tts-speed').value),text:$('tts-text').value};}
function ttsMessage(message){$('tts-message').textContent=message;}
async function ttsLoad(){
 const data=await api('/api/tts/status');
 ttsSavedDrafts=data.jobs.filter(j=>j.draftAvailable);internalPaintHistory();
 const configuration=adminView()?data.providers.find(p=>p.id===$('tts-provider').value):{configured:data.available,liveAvailable:data.available};
 $('tts-generate').hidden=false;
 $('tts-generate').disabled=!(configuration?.liveAvailable&&configuration?.configured&&data.usedToday<data.maxDaily);
 $('tts-output-note').textContent=configuration?.liveAvailable&&configuration?.configured?'Hasil suara akan muncul setelah berhasil dibuat.':'Pembuatan audio sedang nonaktif.';
 const container=$('tts-history');container.replaceChildren();
 const visibleJobs=data.jobs.filter(job=>job.status!=='draft'||!document.documentElement.hasAttribute('data-production-ui'));
 if(!visibleJobs.length){const p=document.createElement('p');p.className='hint';p.textContent='Belum ada narasi tersimpan.';container.append(p);return;}
 for(const job of visibleJobs){
   const card=document.createElement('div');card.className='sd-job';
   const label=document.createElement('strong');label.textContent=`${job.provider?job.provider.toUpperCase():'Narasi'} · ${job.voice} · ${job.characters} karakter`;
   const meta=document.createElement('small');meta.textContent=`${job.createdAt} · ${job.status}`;
   card.append(label,meta);
   if(job.status==='draft'){
    if(job.draftAvailable){const btn=document.createElement('button');btn.className='ghost';btn.textContent='Buka Draf';btn.type='button';btn.addEventListener('click',()=>ttsOpenDraft(job.id).catch(()=>ttsMessage('Draf belum dapat dibuka. Isianmu tetap tersedia.')));card.append(btn);}
    else{const note=document.createElement('small');note.textContent='Draf versi lama tidak menyimpan teks narasi.';card.append(note);}
   }
   if(job.status==='ready'){
    const btn=document.createElement('button');btn.className='ghost';btn.textContent='Dengarkan';btn.type='button';
    btn.addEventListener('click',()=>ttsShowAudio(job.id));card.append(btn);
   }
   container.append(card);
 }
}
async function ttsOpenDraft(id){
 const {draft}=await api(`/api/tts/jobs/${id}/draft`);
 if($('tts-text').value.trim()&&$('tts-text').value!==draft.input.text&&!confirm('Buka draf ini? Narasi yang belum disimpan akan diganti.'))return;
 if(adminView())$('tts-provider').value=draft.input.provider;$('tts-language').value=draft.input.language;
 $('tts-voice').value=draft.input.voice;$('tts-speed').value=String(draft.input.speed);$('tts-text').value=draft.input.text;
 await ttsLoad();ttsMessage('Draf suara dimuat. Periksa narasi sebelum melanjutkan.');
}
function ttsShowAudio(id){
 ttsLastReady=id;const url=`/api/tts/jobs/${id}/audio`;
 const player=$('tts-player');player.src=url;player.hidden=false;player.load();
 $('tts-download').href=url;$('tts-download').hidden=false;$('tts-attach').hidden=false;
 $('tts-output-note').textContent='Audio tersedia. Dengarkan sebelum digunakan sebagai narasi.';
}
$('tts-provider')?.addEventListener('change',()=>ttsLoad().catch(e=>ttsMessage(e.message)));
$('tts-preview').addEventListener('click',async()=>{try{const info=await api('/api/tts/preview',{method:'POST',body:ttsInput()});ttsMessage(`Naskah valid · ${info.characters} karakter · ${info.voice} · Belum ada biaya.`);}catch(e){ttsMessage(`Periksa naskah: ${e.message}`);}});
$('tts-draft').addEventListener('click',async()=>{try{await api('/api/tts/draft',{method:'POST',body:ttsInput()});ttsMessage('Draf suara berhasil disimpan. Tidak ada permintaan berbayar.');await ttsLoad();}catch(e){ttsMessage(`Tidak dapat menyimpan: ${e.message}`);}});
$('tts-generate').addEventListener('click',async()=>{
 const status=await api('/api/tts/status').catch(()=>null);const p=adminView()?status?.providers?.find(x=>x.id===$('tts-provider').value):{configured:status?.available,liveAvailable:status?.available};
 if(!p?.configured){ttsMessage('Studio Suara belum tersedia. Hubungi admin untuk mengaktifkannya.');return;}
 if(!p.liveAvailable){ttsMessage('TTS live belum aktif atau kemampuan penyedia belum diverifikasi.');return;}
 if(status.usedToday>=status.maxDaily){ttsMessage('Batas penggunaan suara hari ini tercapai. Jangan mengulang permintaan yang statusnya belum pasti.');return;}
 try{await api('/api/tts/preview',{method:'POST',body:ttsInput()});}catch(e){ttsMessage(`Periksa naskah: ${e.message}`);return;}
 if(!window.aragiCredits?.enabled&&!confirm('Ini akan membuat SATU request TTS berbayar. Biaya mengikuti pemakaian. Lanjutkan?'))return;
 $('tts-generate').disabled=true;
 try{const r=await api('/api/tts/generate',{method:'POST',body:{input:ttsInput(),consent:'I_ACCEPT_PROVIDER_CHARGES'}});
  if(r.job.status==='ready'){ttsShowAudio(r.job.id);ttsMessage('Narasi selesai dan siap diputar.');}
  else ttsMessage(`Status: ${r.job.status}. Jangan ulang request bila hasilnya belum pasti; cek riwayat pekerjaan.`);
 }catch(e){ttsMessage(`TTS ditolak: ${e.message}`);}finally{await ttsLoad().catch(()=>{$('tts-generate').disabled=true;});}
});
$('tts-attach').addEventListener('click',async()=>{
 if(!ttsLastReady)return;
 try{await api(`/api/tts/jobs/${ttsLastReady}/attach`,{method:'POST',body:{}});ttsMessage('Audio ditambahkan ke Pustaka Video. Pilih sebagai referensi di Buat Video.');await sdRefresh();openView('video-studio');}
 catch(e){ttsMessage(`Gagal menambahkan audio: ${e.message}`);}
});

$('sd-test').addEventListener('click',async()=>{const b=$('sd-test');b.disabled=true;try{const result=await api('/api/video/test',{method:'POST',body:sdInput()});$('sd-request').textContent=JSON.stringify({checks:result.checks,mode:result.plan.mode,model:result.plan.model,missingPublicReferences:result.plan.missingReferences.length,outboundRequests:0,paidCalls:0,liveVerified:false},null,2);sdText('sd-plan-status','LULUS TES LOKAL · 0 request provider · belum menghasilkan video AI.'+(result.plan.missingReferences.length?' Referensi dapat dipakai lokal; jalur live kelak membutuhkan alamat publik/aset penyedia.':''));}catch(e){sdText('sd-plan-status',studioError(e));}finally{b.disabled=false;}});

$('change-password').addEventListener('submit',async event=>{
 event.preventDefault();
 const form=event.currentTarget,button=form.querySelector('button'),next=$('new-password').value;
 if(next!==$('repeat-password').value){sdText('password-status','Ulangan password berbeda.');return;}
 button.disabled=true;
 try{
  await api('/api/team/password',{method:'POST',body:{currentPassword:$('old-password').value,newPassword:next}});
  form.reset();location.hash='overview';location.reload();
 }catch(e){
  const hints={WRONG_PASSWORD:'Password saat ini salah.',PASSWORD_POLICY:'Gunakan minimal 6 karakter dengan huruf, angka, dan simbol.'};
  sdText('password-status',hints[e.message]||studioError(e));
 }finally{button.disabled=false;}
});


async function transferWorkflowClip(input){
 await api('/api/video/preview',{method:'POST',body:input});
 await sdLoad();
 $('sd-model').value=input.model; sdChosen=[]; sdRevise();$('sd-mode').value=input.mode;sdRevise();
 sdChosen=input.assets.map(ref=>({...ref}));
 for(const [field,value]of Object.entries({'sd-prompt':input.prompt,'sd-ratio':input.ratio,'sd-resolution':input.resolution,'sd-duration':input.duration}))$(field).value=String(value);
 $('sd-audio').checked=input.generateAudio===true;$('sd-watermark').checked=input.watermark===true;$('sd-draft').checked=false;$('sd-seed').value='';$('sd-prompt-language').value='en';sdRenderAssets();sdText('sd-duration-value',input.duration+' detik');openView('video-studio');sdText('sd-plan-status','Klip dan lampiran siap ditinjau.');
}
