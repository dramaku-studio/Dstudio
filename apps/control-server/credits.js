(() => {
  const fmt=n=>'Rp'+Number(n).toLocaleString('id-ID');
  const studios={previz:'Studio Previz',image:'Studio Gambar',voice:'Studio Suara',workflow:'Alur Produksi',video:'Studio Video',motion:'Studio Gerak'};
  const types={topup:'Top-up pribadi',allocation:'Alokasi tim',correction:'Koreksi',pending:'Menunggu verifikasi biaya',overrun:'Review selisih',settled:'Terverifikasi',released:'Dana dilepas',confirmed:'Dikonfirmasi',requested:'Menunggu admin',invoice:'Biaya terverifikasi',measured:'Dihitung dari penggunaan',not_sent:'Tidak terkirim'};
  const errors={CREDIT_UNITS:'Periksa jumlah unit dan presisi desimal.',CREDIT_AMOUNT:'Periksa nominal rupiah.',CREDIT_REFERENCE:'Isi referensi dan alasan yang diperlukan.',CREDIT_DUPLICATE:'Referensi transaksi sudah digunakan.',CREDIT_INSUFFICIENT:'Saldo tersedia belum mencukupi.',CREDIT_RATE_MISSING:'Admin belum mengisi estimasi model ini.',CREDIT_NOT_SENT:'Job masih mengantre.',CREDIT_UNKNOWN:'Transaksi terkait tidak ditemukan.',CREDIT_LOT:'Pilih pembelian dengan provider yang sesuai.',CREDIT_LOT_EXHAUSTED:'Unit pembelian ini tidak mencukupi.',CREDIT_ALREADY_RECORDED:'Bukti biaya sudah tercatat. Gunakan koreksi untuk perubahan.',CREDIT_QUOTE_CHANGED:'Estimasi biaya berubah. Periksa lagi.',CREDIT_REQUEST_CHANGED:'Permintaan sudah diproses atau nominal berbeda.',CREDIT_INVALID:'Periksa pilihan studio, metode dan satuan.'};
  const msg=e=>errors[e.message]||e.message;
  // Auto-approve (Mode Go-Live): hasil evaluasi dari POST /api/credits/request
  // — alasan pending harus terlihat user saat request dibuat (tabel requests
  // tidak punya kolom alasan persisten, jadi alasan tampil di pesan ini).
  const requestMessage=res=>res?.autoApproved?'Saldo langsung aktif (persetujuan otomatis).':res?.reasonText?`Request tersimpan \u2014 menunggu admin: ${res.reasonText}`:'Transaksi tersimpan.';
  const el=id=>document.getElementById(id);
  const text=(id,value)=>{el(id).textContent=value};
  let lastAvailable=null;
  const balanceLabel=()=>{if(lastAvailable!==null)text('credit-balance-link',(document.documentElement.lang==='en'?'Balance ':'Saldo ')+fmt(lastAvailable));};
  el('language-switch')?.addEventListener('change',balanceLabel);
  const date=s=>new Date(s).toLocaleString('id-ID');
  const fields=f=>Object.fromEntries(new FormData(f));
  const number=(f,...keys)=>{for(const k of keys)if(f[k]!==undefined&&f[k]!=='')f[k]=Number(f[k]);};
  const sel=(form,name)=>el(form).elements.namedItem(name);
  function options(target,entries){
    const old=target.value;
    target.replaceChildren(...entries.map(([value,label])=>new Option(label,value)));
    if(entries.some(([v])=>v===old))target.value=old;
  }
  function table(id,headers,rows){
    const root=el(id);root.replaceChildren();
    if(!rows.length){root.textContent='Belum ada transaksi.';return;}
    const t=document.createElement('table');
    const h=t.createTHead().insertRow();
    for(const title of headers){const th=document.createElement('th');th.scope='col';th.textContent=title;h.append(th);}
    const body=t.createTBody();
    for(const row of rows){const tr=body.insertRow();for(const val of row){const td=tr.insertCell();if(val instanceof Node)td.append(val);else td.textContent=val??'—';}}
    root.className='credit-table';root.append(t);
  }
  let active=false,admin=false,requestId=null,refreshSerial=0;
  function action(label,fn){const b=document.createElement('button');b.type='button';b.className='ghost';b.textContent=label;b.onclick=fn;return b;}
  let offers=[];
  let pricesUnavailable=false;
  // Durasi yang dipilih operator di Buat Video (#sd-duration, slider 4-30).
  // Dipakai supaya estimasi harga per-detik mengikuti durasi klip, bukan
  // hardcode 5 detik. Fallback 5 detik bila slider tidak ada / tidak valid.
  function selectedVideoSeconds(o){
    const slider=el('sd-duration');
    const v=slider?Math.floor(Number(slider.value)):NaN;
    if(!Number.isFinite(v))return 5;
    const min=Math.max(1,o?.minSeconds??1),max=Math.min(30,o?.maxSeconds??30);
    return Math.min(max,Math.max(min,v));
  }
  const words=(id,en)=>document.documentElement.lang==='en'?en:id;
  const inactive=()=>words('Belum aktif','Currently unavailable');
  const priceText=(price)=>price==null?words('Tarif belum tersedia','Price unavailable'):fmt(price);
  function priceCards(unavailable=false){
    const root=el('wallet-prices');root.replaceChildren();
    for(const [studio,title] of Object.entries(studios)){
      const card=document.createElement('article'),header=document.createElement('strong');header.textContent=title;card.append(header);
      const rows=offers.filter(o=>o.studio===studio);
      const lines=new Set();
      for(const o of rows){
        const unit=o.block?o.block+' '+words('karakter','characters'):studio==='video'||studio==='motion'?words('klip','clip'):'job';
        const perSecond=o.priceBasis==='per-second'&&o.estimateCny!=null&&o.idrPerCny!=null;
        const seconds=selectedVideoSeconds(o);
        const amount=perSecond?Math.round(o.estimateCny*seconds*o.idrPerCny):o.estimate??o.cap;
        const cost=(amount==null||studio==='previz'?'':(perSecond||o.estimate!=null)?'Est. ':words('Maks. ','Max. '))+priceText(amount)+(amount==null?'':' / '+unit);
        const limits=[o.size,o.resolution==='provider_default'?null:o.resolution,
          o.maxSeconds>0?(o.minSeconds===o.maxSeconds?o.maxSeconds:o.minSeconds+'–'+o.maxSeconds)+' s':null,
          o.maxImages?words('Maks. studio ','Studio max. ')+o.maxImages+' '+words('gambar','images'):null,o.maxVideos?o.maxVideos+' video'+(o.referenceSeconds?' ('+o.referenceSeconds+' s)':''):null,
          o.maxAudios?o.maxAudios+' audio'+(o.audioSeconds?' ('+o.audioSeconds+' s)':''):null,o.ratios?.join(' / ')].filter(Boolean).join(' · ');
        const line=cost+' '+limits;
        if(lines.has(line))continue;lines.add(line);
        const value=document.createElement('span');value.textContent=cost;card.append(value);
        if(o.estimateCny!=null){const cny=document.createElement('small');const rate=String(o.estimateCny).replace('.',',');cny.textContent=o.priceBasis==='per-second'?'¥'+rate+' / detik · '+(perSecond?seconds:5)+' detik ≈ '+fmt(perSecond?amount:o.estimate)+(o.priceNote?' · '+o.priceNote:''):'¥'+rate+' ≈ '+fmt(o.estimate)+' / submit'+(o.priceNote?' · '+o.priceNote:'');card.append(cny);}
        if(limits){const detail=document.createElement('small');detail.textContent=limits;card.append(detail);}
      }
      if(!rows.length){const detail=document.createElement('small');detail.textContent=unavailable?words('Harga belum dapat dimuat','Could not load prices'):inactive();card.append(detail);}
      root.append(card);
    }
  }
  function quoted(button,cap){
    if(!Number.isSafeInteger(cap))return;
    const node=el(button);if(!node)return;
    node.textContent=node.textContent.split(' · ')[0]+' · '+words('maks. ','max. ')+fmt(cap);
  }
  function buttons(){
    for(const [studio,button,model,res] of [
      ['image','image-generate','image-model'],['video','sd-live','sd-model','sd-resolution'],['voice','tts-generate'],['motion','motion-generate','motion-model','motion-resolution'],
      ['workflow','wf-analyse','wf-llm'],['workflow','wf-agentqc','wf-llm'],['video','wf-send','wf-vmodel','wf-vres']]){
      const b=el(button);if(!b)continue;
      const o=offers.find(x=>x.studio===studio&&(!x.provider||studio!=='voice'||x.provider===el('tts-provider')?.value)&&(!model||x.model===el(model)?.value)&&(!res||!el(res)?.value||el(res).value===x.resolution));
      let amount=o?.cap;
      if(studio==='voice'&&o?.block){const count=Array.from(el('tts-text').value.trim()).length;amount=count?Math.ceil(count/o.block)*o.cap:null;}
      const label=button==='wf-analyse'?words('Analisis cerita','Analyse story'):button==='wf-agentqc'?words('Tinjau storyboard','Review storyboard'):words('Hasilkan','Generate');
      b.textContent=label+(amount!=null?' · '+words('maks. ','max. ')+fmt(amount):o?' · '+priceText(null):!b.disabled?' · '+words('lihat biaya','review cost'):'');
    }
  }
  document.addEventListener('input',buttons);
  document.addEventListener('change',buttons);
  function refreshPrices(e){
    if(!offers.length)return;
    const id=e?.target?.id;
    if(id!=='sd-duration'&&id!=='sd-model'&&id!=='sd-resolution')return;
    priceCards(pricesUnavailable);
  }
  document.addEventListener('input',refreshPrices);
  document.addEventListener('change',refreshPrices);
  const workflow=el('workflow');
  if(workflow)new MutationObserver(changes=>{if(changes.some(c=>[...c.addedNodes].some(n=>n.nodeType===1)))buttons();}).observe(workflow,{childList:true,subtree:true});
  async function wallet(){
    if(!active)return;
    const serial=++refreshSerial,[data,prices]=await Promise.all([api('/api/credits/me'),api('/api/credits/prices').catch(()=>null)]);
    if(serial!==refreshSerial)return;
    offers=prices?.offers||[];pricesUnavailable=!prices;priceCards(pricesUnavailable);buttons();
    lastAvailable=data.available;balanceLabel();text('credit-available',fmt(data.available));text('credit-held',fmt(data.held));text('credit-spent',fmt(data.spent));
    const current={'image-studio':'image','voice-studio':'voice','video-studio':'video','motion-studio':'motion','workflow':'workflow','previz-studio':'previz'}[location.hash.slice(1)];
    const summary=el('studio-credit-summary');summary.hidden=!current;
    if(current){
      const spent=data.usage.filter(x=>x.studio===current).reduce((n,x)=>n+(x.charged||0),0);
      summary.textContent=studios[current]+' · '+(document.documentElement.lang==='en'?'My usage ':'Pemakaian saya ')+fmt(spent);
    }
    table('wallet-requests',['Tanggal','Top-up','Status'],data.requests.map(r=>[date(r.at),fmt(r.amount),types[r.status]]));
    table('wallet-funds',['Tanggal','Transaksi','Jumlah','Catatan'],data.funds.map(r=>[date(r.at),types[r.kind],fmt(r.amount),r.reason]));
    table('wallet-totals',['Studio','Pemakaian aktual'],Object.entries(studios).map(([s,name])=>[name,fmt(data.usage.filter(x=>x.studio===s).reduce((n,x)=>n+(x.charged||0),0))]));
    table('wallet-usage',['Tanggal','Studio / job','Status','Ditahan','Biaya pengguna'],data.usage.map(r=>[date(r.at),studios[r.studio]+' · '+r.job,types[r.state]+(r.method?' · '+types[r.method]:''),fmt(['pending','overrun'].includes(r.state)?r.cap:0),r.charged==null?'—':fmt(r.charged)]));
  }
  function contractFields(){for(const node of el('rate-form').querySelectorAll('[data-contract]'))node.hidden=!sel('rate-form','meter').value;}

  function settleFields(){
    const f=el('settle-form'), measured=f.elements.namedItem('method').value==='measured';
    for(const node of f.querySelectorAll('[data-measured]'))node.hidden=!measured;
    f.querySelector('[data-native]').hidden=measured||!f.elements.lot.value;
    f.querySelector('[data-idr]').hidden=measured||!!f.elements.lot.value;
  }
  async function management(){
    if(!active||!admin)return;
    const [d,lotsRes,videoControl]=await Promise.all([api('/api/credits/admin'),api('/api/credits/lots').catch(()=>null),api('/api/video-control').catch(()=>null)]);
    // Router B Fase 1 (B2): banner "butuh rekonsiliasi" di atas tabel pemakaian.
    // Aksi tetap di #route-recovery (Kunci API → Provider & Kredit); banner ini
    // hanya mengantar ke sana — bukan verifikasi biaya.
    const reconcileBanner=el('admin-reconcile-banner');
    const unknown=videoControl?.unknown||[];
    if(reconcileBanner){reconcileBanner.hidden=!unknown.length;reconcileBanner.replaceChildren();
      if(unknown.length){const note=document.createElement('span');note.textContent=unknown.length+' job pengirimannya belum jelas — rekonsiliasi di Kunci API → Provider & Kredit, bukan verifikasi biaya di tabel ini.';reconcileBanner.append(note,action('Buka rekonsiliasi',()=>{location.hash='#credentials';setTimeout(()=>el('route-recovery')?.scrollIntoView(),300);}));}}
    // Router B Fase 1 (butir 3): provider yang dibawa tombol "Tambah saldo
    // provider" dari kartu provider — isi lot-form lalu buka lipatannya.
    if(window.aragiPendingLotProvider){const lotProvider=sel('lot-form','provider');if([...lotProvider.options].some(o=>o.value===window.aragiPendingLotProvider)){lotProvider.value=window.aragiPendingLotProvider;const details=el('lot-details');if(details){details.open=true;details.scrollIntoView();}}window.aragiPendingLotProvider=null;}
    // Router B Fase 2: aksi dari kartu provider / strip Tugas admin.
    // ACC dan Settle hanya MENGISI form yang sudah ada (fund-form /
    // settle-form) lalu admin mengirimnya manual seperti biasa; tidak ada
    // submit otomatis. Reconcile TIDAK lewat sini — aksinya tetap di
    // #route-recovery (Kunci API → Provider & Kredit).
    if(window.aragiProviderCardAction){const act=window.aragiProviderCardAction;window.aragiProviderCardAction=null;
      if(act.task==='acc'){const f=el('fund-form').elements;const req=d.requests.find(r=>r.status==='requested');const providerLots=(lots||[]).filter(l=>l.provider===act.provider);
        if(req){f.kind.value='topup';f.owner.value=req.owner;f.amount.value=req.amount;f.related.value=req.id;f.reference.value='';const covering=providerLots.find(l=>l.remainingRp>=req.amount);if(covering)f.lot.value=covering.id;f.reference.focus();}
        else if(providerLots.length)f.lot.value=providerLots[0].id;
        el('fund-form').scrollIntoView();}
      else if(act.task==='settle'){const r=d.usage.find(u=>u.provider===act.provider&&['pending','overrun'].includes(u.state));if(r)fillSettle(r,r.state==='overrun');else text('credit-admin-msg','Tidak ada pemakaian provider ini yang menunggu verifikasi biaya.');}}
    const lots=lotsRes?.lots||null;
    const user=id=>d.users.find(x=>x.id===id)?.label||id;
    const lotLabel=l=>{const b=lots?.find(x=>x.id===l.id);return b?l.reference+' · sisa '+b.remainingCny.toLocaleString('id-ID')+' '+l.unit+' (Rp'+Number(b.remainingRp).toLocaleString('id-ID')+')':l.reference+' · '+l.unit;};
    const lotEnough=(amount)=>lots?.find(x=>x.remainingRp>=amount);
    options(sel('fund-form','owner'),d.users.map(u=>[u.id,u.label]));
    options(sel('fund-form','lot'),[['','Saldo manual (tanpa lot)'],...d.lots.map(l=>[l.id,lotLabel(l)])]);
    options(sel('settle-form','job'),d.usage.filter(u=>['pending','overrun'].includes(u.state)).map(u=>[u.job,user(u.owner)+' · '+studios[u.studio]+' · '+(u.taskId||u.job)]));
    options(sel('settle-form','lot'),[['','Tagihan berdenominasi IDR'],...d.lots.map(l=>[l.id,l.reference+' · '+l.unit])]);
    options(sel('rate-form','meterLot'),d.lots.map(l=>[l.id,l.reference+' · '+l.unit]));
    table('admin-requests',['Pengguna','Nominal','Status',''],d.requests.map(r=>{
      if(r.status!=='requested')return [user(r.owner),fmt(r.amount),types[r.status],'—'];
      const enough=lots&&lots.length?!!lotEnough(r.amount):true;
      const b=action(enough?'Konfirmasi top-up':'Sisa lot tidak cukup',()=>{
        const f=el('fund-form').elements;f.kind.value='topup';f.owner.value=r.owner;f.amount.value=r.amount;f.related.value=r.id;f.reference.value='';const lot=lotEnough(r.amount);if(lot)f.lot.value=lot.id;f.reference.focus();
      });
      b.disabled=!enough;
      return [user(r.owner),fmt(r.amount),types[r.status],b];
    }));
    // Router B Fase 1 (butir 4): isi-otomatis settle-form untuk setiap baris
    // pending maupun overrun — pola yang sama dengan "Review selisih".
    function fillSettle(r,focusOverrun){const f=el('settle-form').elements;f.job.value=r.job;if(r.method)f.namedItem('method').value=r.method;f.evidence.value=r.evidence||'';f.lot.value=r.lot||'';f.rupiah.value=r.actual??'';f.units.value=r.units==null?'':r.units/1e6;if(r.measurement){try{const m=JSON.parse(r.measurement);for(const k of Object.keys(m))if(f.namedItem(k))f.namedItem(k).value=m[k];}catch{}}settleFields();el('settle-form').scrollIntoView();if(focusOverrun)f.approveOverrun.focus();else f.evidence.focus();}
    table('admin-usage',['Pengguna / studio','Job Dramasaku / task provider','Batas','Biaya provider','Biaya pengguna','Bukti biaya','Status'],d.usage.map(r=>[user(r.owner)+' · '+studios[r.studio],r.job+(r.taskId?' / '+r.taskId:'')+(r.observed?' · '+r.observed:''),fmt(r.cap),r.actual==null?'—':fmt(r.actual),r.charged==null?'—':fmt(r.charged),r.evidence||'—',r.state==='overrun'?action('Review selisih',()=>fillSettle(r,true)):r.state==='pending'?action('Verifikasi biaya',()=>fillSettle(r,false)):types[r.state]]));
    table('admin-lots',['Referensi','Unit dibeli','Pokok','Biaya transfer admin','Sisa'],d.lots.map(l=>{const b=lots?.find(x=>x.id===l.id);return [l.reference,l.units/1e6+' '+l.unit,fmt(l.principal),fmt(l.fee),b?b.remainingCny.toLocaleString('id-ID')+' '+l.unit+' ('+fmt(b.remainingRp)+')':'—'];}));
    table('admin-rates',['Studio','Model','Estimasi','Tarif otomatis'],d.rates.map(r=>[studios[r.studio],r.model,fmt(r.cap)+' / '+(r.basis==='request'?'job':r.block+' karakter'),r.contract?JSON.parse(r.contract).source:'Manual']));
    table('admin-funds',['ID','Tanggal','Pengguna','Jenis','Jumlah','Referensi','Koreksi terkait / alasan'],d.funds.map(r=>[r.id,date(r.at),user(r.owner),types[r.kind],fmt(r.amount),r.reference,[r.related,r.reason].filter(Boolean).join(' · ')]));
    settleFields();contractFields();
  }
  if(el('credit-admin')){
    sel('rate-form','meter').onchange=contractFields;
    for(const provider of ['aiide','openai','888api','hubmodel'])sel('lot-form','provider').add(new Option(provider,provider));
    sel('settle-form','lot').onchange=settleFields;sel('settle-form','method').onchange=settleFields;
    el('credits-refresh').onclick=()=>management().catch(e=>text('credit-admin-msg',msg(e)));
  }
  el('credit-request').oninput=()=>{requestId=null};
  for(const [id,path] of [['fund-form','fund'],['settle-form','settle'],['lot-form','lot'],['rate-form','rate'],['credit-request','request']]){
    if(!el(id))continue;
    el(id).onsubmit=async e=>{
      e.preventDefault();const f=e.currentTarget,b=f.querySelector('button'),v=fields(f);
      const target=path==='request'?'wallet-msg':'credit-admin-msg';
      number(v,'amount','principal','fee','block','cap','rupiah','quantity','blockSize');
      if(path==='settle'){
        v.approveOverrun=f.elements.approveOverrun.checked;
        if(!v.lot&&v.method==='invoice'&&!Number.isSafeInteger(v.rupiah)){text(target,'Isi biaya aktual dalam rupiah, termasuk jika Rp0.');return;}
      }
      if(path==='request')v.id=requestId??=crypto.randomUUID();
      b.disabled=true;
      try{const res=await api('/api/credits/'+path,{method:'POST',body:v});f.reset();requestId=null;text(target,path==='request'?requestMessage(res):'Transaksi tersimpan.');await wallet();if(admin)await management();}
      catch(err){text(target,msg(err));}finally{b.disabled=false;}
    };
  }
  async function view(){
    if(!active)return;
    await wallet();
    if(location.hash==='#credit-admin'&&admin)await management();
  }
  function refresh(){view().catch(e=>text(location.hash==='#credit-admin'?'credit-admin-msg':'wallet-msg',msg(e)));}
  window.addEventListener('hashchange',refresh);
  el('language-switch')?.addEventListener('change',refresh);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  setInterval(()=>{if(!document.hidden&&active)refresh();},30000);
  window.aragiCredits={
    get enabled(){return active;},
    async session(s){active=s.authenticated&&s.creditEnabled;admin=s.role==='admin'&&s.interfaceMode==='admin';el('credit-balance-link').hidden=!active;if(active)await view();},
    async authorize(path,body){
      if(!active||body.consent!=='I_ACCEPT_PROVIDER_CHARGES')return;
      const studio={'/api/tts/generate':'voice','/api/images/generate':'image','/api/workflow/analyse':'workflow'}[path];
      if(!studio)return;
      let quote;
      try{quote=await api('/api/credits/estimate',{method:'POST',body:studio==='voice'?{studio,input:body.input}:{studio,model:body.input?.model||body.model}});}catch(e){throw Error(msg(e));}
      const action=studio==='image'?'image-generate':studio==='voice'?'tts-generate':body.operation==='qc'?'wf-agentqc':'wf-analyse';
      quoted(action,quote.cap);
      if(quote.available<quote.cap)throw Error(errors.CREDIT_INSUFFICIENT);
      const consent=document.documentElement.lang==='en'?'Reserve up to '+fmt(quote.cap)+' from your balance of '+fmt(quote.available)+'? Final charges follow actual usage.':'Tahan maksimal '+fmt(quote.cap)+' dari saldo '+fmt(quote.available)+'? Biaya akhir mengikuti pemakaian aktual.';
      if(!confirm(studios[studio]+' · '+consent))throw Error('Dibatalkan.');
      body.approvedCap=quote.cap;
    },
    buttons,quoted,error:code=>errors[code],refresh
  };
})();
