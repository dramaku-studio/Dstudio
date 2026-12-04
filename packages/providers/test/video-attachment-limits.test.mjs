import test from 'node:test';
import assert from 'node:assert/strict';
import {compileVideo} from '../src/video-routes.mjs';
// Batas referensi Hubmodel (profil Seedance 2.5): maks 30 gambar,
// 10 video, 10 audio; audio referensi harus MP3 (audio/mpeg).
const MODEL='seedance2.5-S（全参考）';
const image=(id)=>({id,kind:'image',mime:'image/png',sha256:id,providerReference:'https://cdn.example.com/'+id+'.png'});
const video=(id)=>({id,kind:'video',inspected:true,bytes:1000,durationSeconds:0.1,mime:'video/mp4',sha256:id,providerReference:'https://cdn.example.com/'+id+'.mp4'});
const audio=(id,mime='audio/mpeg')=>({id,kind:'audio',mime,sha256:id,providerReference:'https://cdn.example.com/'+id+'.mp3'});
function compile(assets,prompt='Gerakkan kamera mengikuti subjek.'){
 return compileVideo({model:MODEL,mode:'reference',prompt,ratio:'9:16',resolution:'720p',duration:5,assets:assets.map(a=>({assetId:a.id,role:'reference_'+a.kind}))},id=>assets.find(a=>a.id===id));
}
test('batas jumlah referensi Hubmodel: 30 gambar / 10 video / 10 audio',()=>{
 assert.equal(compile([image('i0'),audio('a0'),video('v0')]).attachmentCount,3);
 assert.equal(compile(Array.from({length:30},(_,i)=>image('i'+i))).attachmentCount,30);
 assert.throws(()=>compile(Array.from({length:31},(_,i)=>image('i'+i))),{code:'REF_LIMIT'});
 assert.throws(()=>compile(Array.from({length:11},(_,i)=>video('v'+i))),{code:'REF_LIMIT'});
 assert.throws(()=>compile(Array.from({length:11},(_,i)=>audio('a'+i))),{code:'REF_LIMIT'});
});
test('audio referensi harus MP3; peran dan tag harus cocok dengan aset',()=>{
 assert.throws(()=>compile([image('i0'),audio('a0','audio/wav')]),{code:'REFERENCE_AUDIO_MP3_REQUIRED'});
 assert.throws(()=>compileVideo({model:MODEL,mode:'reference',prompt:'x',ratio:'9:16',resolution:'720p',duration:5,assets:[{assetId:'i0',role:'reference_video'}]},()=>image('i0')),{code:'ASSET_ROLE_MISMATCH'});
 assert.throws(()=>compile([image('i0')], 'Ikuti @image2.'),{code:'VIDEO_TAG_UNBOUND'});
 assert.equal(compile([image('i0')], 'Ikuti @image1.').payload.prompt,'Ikuti @Image1.');
});
test('referensi lokal tanpa URL publik ditolak saat dispatch',()=>{
 const local={id:'loc',kind:'image',mime:'image/png',sha256:'loc'};
 assert.throws(()=>compileVideo({model:MODEL,mode:'reference',prompt:'x',ratio:'9:16',resolution:'720p',duration:5,assets:[{assetId:'loc',role:'reference_image'}]},()=>local,{forDispatch:true}),{code:'VIDEO_LOCAL_ASSETS_NEED_PUBLIC_REFERENCE'});
});
