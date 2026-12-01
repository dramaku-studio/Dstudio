import test from 'node:test';
import assert from 'node:assert/strict';
import {consoleOptions} from './console-options.mjs';
test('starter defaults offline; only explicit zero permits managed Hubmodel paid dispatch',()=>{
 for(const env of [{},{STUDIO_OFFLINE:'1'}]){const o=consoleOptions(env);assert.equal(o.aiideVideoEnabled,false);assert.equal(o.aiideAutoActivate,false);assert.equal(o.aiideReadOnlyEnabled,false);assert.equal(o.managedVideo,true);}
 const o=consoleOptions({STUDIO_OFFLINE:'0',DRAMASAKU_HUBMODEL_MEDIA_HOSTS:'cdn.example.test'});assert.equal(o.aiideVideoEnabled,true);assert.deepEqual(o.channelMediaHosts,{hubmodel:['cdn.example.test']});
 assert.throws(()=>consoleOptions({STUDIO_OFFLINE:'false'}));assert.throws(()=>consoleOptions({DRAMASAKU_MANAGED_VIDEO:'0'}));assert.throws(()=>consoleOptions({DRAMASAKU_HUBMODEL_MEDIA_HOSTS:'*.example.test'}));
});
