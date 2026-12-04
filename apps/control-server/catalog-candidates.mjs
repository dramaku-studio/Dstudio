// Catalog observation is not a generation contract or price authorization.
const candidates=Object.freeze(['HT2.5-480p','HT2.5-720p','HT2.5-1080p']);
export function catalogCandidates(modelIds){
 const present=new Set(modelIds);
 return candidates.filter(id=>present.has(id)).map(id=>({id,state:'catalog_only',dispatchAllowed:false,message:'Kandidat katalog — belum siap dipakai. Rute, tarif, saldo dan batas referensi belum terverifikasi.'}));
}
