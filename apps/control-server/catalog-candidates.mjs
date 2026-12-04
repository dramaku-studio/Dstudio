// Catalog observation is not a generation contract or price authorization.
const candidates=Object.freeze(['HT2.5-480p','HT2.5-720p','HT2.5-1080p']);
export function catalogCandidates(modelIds){
 const present=new Set(modelIds);
 return candidates.filter(id=>present.has(id)).map(id=>({id,state:'catalog_only',dispatchAllowed:false,message:'Kandidat katalog — belum siap dipakai. Teks, 30 gambar, 10 audio, output 4–30 detik; referensi video tidak didukung. Rute, tarif dan saldo belum terverifikasi.'}));
}
