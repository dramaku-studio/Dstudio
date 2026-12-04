// @-tag prompt: highlight, dropdown saran, keyboard, dan urut ulang lampiran.
// Port dari video-mentions.js referensi (head 420847a3), diselaraskan ke
// Dramasaku: thumbnail memakai /api/seedance/assets/ (jalur aset Dramasaku),
// tanpa nama provider lain. Logika sama persis: penomoran tag per jenis
// mengikuti urutan lampiran; tag yang asetnya hilang jadi
// [missing-reference:...]; urutan gambar diubah -> nomor tag di prompt ikut
// berubah (keputusan Mas Ardi: logika @tag adalah desain yang sudah
// ditetapkan, perbaikan di logika pengiriman, bukan di desain).
function sdOrderControls(row,handle,id,images){
 const index=images.findIndex(a=>a.id===id);
 function move(source,target){
  if(source===target)return;
  const order=sdChosen.filter(r=>images.some(a=>a.id===r.assetId));
  const from=order.findIndex(r=>r.assetId===source),to=order.findIndex(r=>r.assetId===target);
  if(from<0||to<0)return;
  const before=sdTags();
  order.splice(to,0,...order.splice(from,1));
  sdChosen=sdChosen.map(ref=>images.some(a=>a.id===ref.assetId)?order.shift():ref);
  sdRemapPromptTags(before);sdRenderAssets();sdInvalidate();
  $('sd-asset-'+source)?.focus({preventScroll:true});
 }
 const controls=document.createElement('div');controls.className='ref-order';
 for(const [delta,symbol] of [[-1,'←'],[1,'→']]){
  const button=document.createElement('button');button.type='button';button.className='ghost';
  button.textContent=symbol;button.disabled=!images[index+delta];
  button.setAttribute('aria-label',videoText('Pindahkan gambar','Move image')+' '+(index+1)+' → '+(index+1+delta));
  button.onclick=()=>move(id,images[index+delta].id);controls.append(button);
 }
 row.append(controls);
 handle.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  handle.setPointerCapture(e.pointerId);
  const start=e.clientX;
  handle.onpointerup=event=>{
   if(event.pointerId!==e.pointerId)return;
   if(event.pointerType==='mouse'){
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('#sd-assets article');
    if(target)move(id,target.id.slice('sd-asset-'.length));
   }else{
    const distance=event.clientX-start,next=images[index+Math.sign(distance)];
    if(Math.abs(distance)>30&&next)move(id,next.id);
   }
  };
 };
 handle.onlostpointercapture=()=>{handle.onpointerup=null;};
}

const sdEditor=$('sd-prompt'),sdMenu=$('sd-mentions');
const legacyTag=/(?<![\w@])@(image|audio|video)[ \t]*(\d+)\b/gi;
const canonicalTag=(value,kind,n)=>'@'+kind.toLowerCase()+Number(n);
function sdNormalizeEditor(){
 const value=sdEditor.value,next=value.replace(legacyTag,canonicalTag);
 if(next===value)return;
 const pos=i=>value.slice(0,i).replace(legacyTag,canonicalTag).length;
 const start=pos(sdEditor.selectionStart),end=pos(sdEditor.selectionEnd);
 sdEditor.value=next;sdEditor.setSelectionRange(start,end);
}
function sdPromptPaint(){
 sdNormalizeEditor();
 const byTag=new Map([...sdTags()].map(([id,tag])=>[tag,id]));
 const layer=$('sd-highlight'),binding=$('sd-binding'),text=sdEditor.value;
 layer.replaceChildren();binding.replaceChildren();
 let pos=0,invalid=false;
 const encountered=new Set();
 for(const m of text.matchAll(/\[missing-reference:[^\]]+\]|(?<![\w@])@(?:image|audio|video)\d+\b/gi)){
  layer.append(text.slice(pos,m.index));
  const tag=m[0],id=byTag.get(tag),asset=sdAssets.find(a=>a.id===id);
  const mark=document.createElement('mark');mark.textContent=tag;mark.className=asset?'bound':'unbound';layer.append(mark);
  if(!asset)invalid=true;
  if(!encountered.has(tag)){
   const chip=document.createElement('button');chip.type='button';chip.className='ghost';
   const missing=tag.startsWith('[');
   chip.textContent=asset?tag+' · '+asset.name:(missing?'':tag+' · ')+videoText('Pilih pengganti','Choose replacement');
   chip.onclick=()=>{if(asset){$('sd-asset-'+id)?.focus();return;}
    sdEditor.focus();sdEditor.setSelectionRange(m.index,m.index+tag.length);sdSuggest(true);};
   binding.append(chip);encountered.add(tag);
  }
  pos=m.index+tag.length;
 }
 layer.append(text.slice(pos)+'\n');layer.scrollTop=sdEditor.scrollTop;
 layer.scrollLeft=sdEditor.scrollLeft;
 sdEditor.setCustomValidity(invalid?videoText('Periksa tag lampiran.','Check attachment tags.'):'');
 $('sd-live').disabled=sdUploading||!sdCanGenerate(sdLiveConfiguration);
 return {invalid};
}
let sdMatchRange=null,sdActiveMention=0;
function sdCloseSuggestions(){sdMenu.hidden=true;sdMatchRange=null;sdEditor.removeAttribute('aria-activedescendant');}
function sdSuggest(replace=false){
 const end=sdEditor.selectionEnd,start=sdEditor.selectionStart;
 const match=sdEditor.value.slice(0,end).match(/(?:^|[^\w@])(@(?:[a-z]*\d*))$/i);
 if(!replace&&(!match||start!==end)){sdCloseSuggestions();return;}
 const prefix=replace?'@':match[1].toLowerCase();
 const matches=[...sdTags()].filter(([,tag])=>tag.startsWith(prefix));
 if(!matches.length||(!replace&&matches.length===1&&matches[0][1]===prefix)){sdCloseSuggestions();return;}
 sdMatchRange=[replace?start:end-prefix.length,end];sdActiveMention=0;sdMenu.replaceChildren();
 for(const [id,tag] of matches){
  const a=sdAssets.find(asset=>asset.id===id);
  const op=document.createElement('button');op.type='button';op.role='option';op.id='sd-mention-'+id;
  op.textContent=tag+' · '+a.name;
  if(a.kind==='image'){const img=document.createElement('img');img.alt='';img.src='/api/seedance/assets/'+id+'/media';op.prepend(img);}
  op.onpointerdown=e=>e.preventDefault();
  op.onclick=()=>{if(!sdMatchRange)return;sdEditor.setRangeText(tag+' ',...sdMatchRange,'end');sdCloseSuggestions();sdEditor.focus();sdInvalidate();};
  sdMenu.append(op);
 }
 sdMenu.hidden=false;sdHighlightChoice();
}
function sdHighlightChoice(){
 const active=sdMenu.children[sdActiveMention];
 for(const op of sdMenu.children)op.setAttribute('aria-selected',String(op===active));
 if(active){sdEditor.setAttribute('aria-activedescendant',active.id);active.scrollIntoView({block:'nearest'});}
}
sdEditor.addEventListener('input',e=>{if(!e.isComposing)sdSuggest();});
sdEditor.addEventListener('click',()=>{
 const at=sdEditor.selectionStart;
 for(const match of sdEditor.value.matchAll(legacyTag)){
  if(at<=match.index||at>match.index+match[0].length)continue;
  const tag=canonicalTag(...match);
  const entry=[...sdTags()].find(([,name])=>name===tag);
  if(entry){sdCloseSuggestions();$('sd-asset-'+entry[0])?.focus();return;}
 }
 sdSuggest();
});
sdEditor.addEventListener('scroll',()=>{$('sd-highlight').scrollTop=sdEditor.scrollTop;$('sd-highlight').scrollLeft=sdEditor.scrollLeft;});
sdEditor.addEventListener('keydown',e=>{
 if(sdMenu.hidden||e.isComposing)return;
 if(e.key==='Escape'){sdCloseSuggestions();return;}
 if(e.key==='Enter'){e.preventDefault();sdMenu.children[sdActiveMention]?.click();return;}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();
  sdActiveMention=(sdActiveMention+(e.key==='ArrowDown'?1:-1)+sdMenu.children.length)%sdMenu.children.length;sdHighlightChoice();}
 else if(['ArrowLeft','ArrowRight','Home','End','Tab'].includes(e.key))sdCloseSuggestions();
});
document.addEventListener('pointerdown',e=>{if(e.target!==sdEditor&&!sdMenu.contains(e.target))sdCloseSuggestions();});
