import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles,compileVideo,resolveVideoPayloadShape} from '../src/video-routes.mjs';

const modelS = profiles.find((m) => m.id === 'seedance2.5-S（全参考）');
const route3 = profiles.find((m) => m.id === 'Seedance2.5 · 720P（全参考）');
const assets = {
  a: {id: 'a', kind: 'image', sha256: '1'.repeat(64), width: 600, height: 600, providerReference: 'https://cdn.example.com/start.png'},
  a1: {id: 'a1', kind: 'audio', mime: 'audio/mpeg', sha256: '4'.repeat(64), durationSeconds: 4, providerReference: 'https://cdn.example.com/sound.mp3'},
};
const resolver = (id) => assets[id];
function input(model, assetRefs, prompt) {
  return {
    model: model.id,
    mode: 'reference',
    prompt,
    ratio: model.ratioOptions[0],
    resolution: model.resolutions[0],
    duration: Math.max(5, model.minDuration),
    assets: assetRefs,
  };
}
function withPayloadShapeEnv(value, fn) {
  const prev = process.env.DRAMASAKU_PAYLOAD_SHAPE;
  if (value === undefined) delete process.env.DRAMASAKU_PAYLOAD_SHAPE;
  else process.env.DRAMASAKU_PAYLOAD_SHAPE = value;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.DRAMASAKU_PAYLOAD_SHAPE;
    else process.env.DRAMASAKU_PAYLOAD_SHAPE = prev;
  }
}

test('pengalih legacy: model S + gambar + audio MP3 memakai image_refs/audio_refs tanpa content', () => {
  withPayloadShapeEnv('legacy', () => {
    const plan = compileVideo(
      input(modelS, [{assetId: 'a', role: 'reference_image'}, {assetId: 'a1', role: 'reference_audio'}], 'A calm scene with @Image1 and @Audio1.'),
      resolver,
      {forDispatch: true},
    );
    assert.deepEqual(plan.payload.image_refs, [assets.a.providerReference]);
    assert.deepEqual(plan.payload.audio_refs, [assets.a1.providerReference]);
    assert.ok(!('content' in plan.payload), 'legacy tidak boleh membawa content array');
    assert.equal(plan.payload.model, modelS.id);
  });
});

test('pengalih legacy: Route 3 memakai field images (bukan image_refs)', () => {
  withPayloadShapeEnv('legacy', () => {
    const plan = compileVideo(
      input(route3, [{assetId: 'a', role: 'reference_image'}], 'A calm scene with @Image1.'),
      resolver,
      {forDispatch: true},
    );
    assert.deepEqual(plan.payload.images, [assets.a.providerReference]);
    assert.ok(!('content' in plan.payload), 'legacy tidak boleh membawa content array');
    assert.ok(!('image_refs' in plan.payload), 'Route 3 legacy memakai images, bukan image_refs');
  });
});

test('default tanpa pengalih: tetap content array, tanpa *_refs', () => {
  withPayloadShapeEnv(undefined, () => {
    assert.equal(resolveVideoPayloadShape(), 'content');
    const plan = compileVideo(
      input(modelS, [{assetId: 'a', role: 'reference_image'}, {assetId: 'a1', role: 'reference_audio'}], 'A calm scene with @Image1 and @Audio1.'),
      resolver,
      {forDispatch: true},
    );
    assert.deepEqual(plan.payload.content.map((c) => c.type), ['image_url', 'audio_url']);
    assert.equal(plan.payload.content[0].image_url.url, assets.a.providerReference);
    assert.ok(!('image_refs' in plan.payload));
    assert.ok(!('audio_refs' in plan.payload));
  });
});

test('pengalih eksplisit lewat options tetap jalan tanpa env', () => {
  withPayloadShapeEnv(undefined, () => {
    const plan = compileVideo(
      input(modelS, [{assetId: 'a', role: 'reference_image'}], 'A calm scene with @Image1.'),
      resolver,
      {forDispatch: true, payloadShape: 'legacy'},
    );
    assert.deepEqual(plan.payload.image_refs, [assets.a.providerReference]);
    assert.ok(!('content' in plan.payload));
  });
});

test('nilai env tidak dikenal ditolak dengan pesan jelas', () => {
  withPayloadShapeEnv('xml', () => {
    assert.throws(
      () => resolveVideoPayloadShape(),
      /DRAMASAKU_PAYLOAD_SHAPE tidak valid/,
    );
    assert.throws(
      () => compileVideo(
        input(modelS, [{assetId: 'a', role: 'reference_image'}], 'A calm scene with @Image1.'),
        resolver,
      ),
      /DRAMASAKU_PAYLOAD_SHAPE tidak valid/,
    );
  });
});

test('nilai env tidak peka huruf besar/kecil', () => {
  withPayloadShapeEnv('LEGACY', () => {
    assert.equal(resolveVideoPayloadShape(), 'legacy');
  });
  withPayloadShapeEnv('  Content  ', () => {
    assert.equal(resolveVideoPayloadShape(), 'content');
  });
});
