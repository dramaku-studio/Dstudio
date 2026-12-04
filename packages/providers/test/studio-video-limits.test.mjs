import test from 'node:test';import assert from 'node:assert/strict';
import {validateStudioVideoReferences,studioVideoModels} from '../src/studio-video-limits.mjs';
import {compileVideo} from '../src/video-routes.mjs';
for(const model of studioVideoModels)test('combined video budget uses trusted resolver for '+model,()=>{
 const input={model,mode:'reference',duration:30,ratio:'9:16',resolution:'720p',prompt:'Follow @video1 and @video2.',assets:[{assetId:'a',role:'reference_video',bytes:1,durationSeconds:1},{assetId:'b',role:'reference_video'}]};
 const assets={a:{id:'a',kind:'video',mime:'video/mp4',inspected:true,bytes:5000000,durationSeconds:15,sha256:'a'.repeat(64),providerReference:'https://cdn.example.com/a.mp4'},b:{id:'b',kind:'video',mime:'video/mp4',inspected:true,bytes:5000000,durationSeconds:15,sha256:'b'.repeat(64),providerReference:'https://cdn.example.com/b.mp4'}};
 const resolve=id=>assets[id];assert.equal(validateStudioVideoReferences(input,resolve).bytes,10000000);assert.equal(compileVideo(input,resolve).attachmentCount,2);
 assets.b.bytes++;assert.throws(()=>compileVideo(input,resolve),{code:'STUDIO_VIDEO_TOTAL_BYTES'});assets.b.bytes--;
 assets.b.durationSeconds++;assert.throws(()=>compileVideo(input,resolve),{code:'STUDIO_VIDEO_TOTAL_DURATION'});assets.b.durationSeconds--;
 assert.throws(()=>compileVideo({...input,duration:29},resolve),{code:'STUDIO_VIDEO_TOTAL_DURATION'});
 delete assets.b.inspected;assert.throws(()=>compileVideo(input,resolve),{code:'STUDIO_VIDEO_METADATA_REQUIRED'});
 assert.throws(()=>compileVideo({...input,model:'HT2.5-720p'},resolve),{code:'VIDEO_MODEL_NOT_DOCUMENTED'});
});
test('Auto checks budget before selecting any fallback route',()=>{
 const input={model:'dramasaku-seedance-2.5',duration:30,assets:[{assetId:'a',role:'reference_video'}]};
 assert.throws(()=>validateStudioVideoReferences(input,()=>({kind:'video',inspected:true,bytes:10000001,durationSeconds:30})),{code:'STUDIO_VIDEO_TOTAL_BYTES'});
});
