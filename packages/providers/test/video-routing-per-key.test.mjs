import test from 'node:test';
import assert from 'node:assert/strict';
import {
  profiles,
  origins,
  routeNames,
  routedModelId,
  compileVideo,
  channelAdapter,
} from '../src/video-routes.mjs';

// Routing per-key (spec 1 Des 2026, disetujui Mas Ardi):
// - Hanya 3 rute: 888api (prioritas 1), hubmodel (2), aiide (3).
// - Profil provider yang dihapus tidak ada lagi di kode.
// - Payload: kunci selalu `duration` + `aspect_ratio`, refs URL polos
//   (bentuk `{url,name}` dan kunci `seconds`/`ratio` ikut terhapus).

test('routeNames: hanya 3 rute, urutan prioritas 888api=1, hubmodel=2, aiide=3', () => {
  assert.deepEqual(Object.keys(routeNames), ['888api', 'hubmodel', 'aiide']);
  assert.deepEqual(
    [...new Set(profiles.map((m) => m.provider))].sort(),
    ['888api', 'hubmodel'],
  );
  assert.deepEqual(Object.keys(origins).sort(), ['888api', 'hubmodel']);
});

test('routedModelId: model default tiap rute', () => {
  assert.equal(routedModelId('888api'), 'seedance2.5-720p-lite');
  assert.equal(routedModelId('hubmodel'), 'Seedance2.5 · 720P（全参考）');
  assert.equal(routedModelId('aiide'), 'dreamina-seedance-2-5-hc');
});

test('model dari provider yang dihapus ditolak (bukan fallback diam-diam)', () => {
  for (const id of ['wt-seedance-2.5-720', 'seedance-2.5-g5-v2']) {
    assert.throws(
      () => compileVideo({ model: id }, () => undefined),
      (e) => e.code === 'AIIDE_MODEL_NOT_DOCUMENTED',
    );
  }
});

test('channelAdapter provider yang dihapus ditolak VIDEO_CONTRACT_PENDING', () => {
  assert.throws(
    () => channelAdapter('provider-lama', 'x', fetch),
    (e) => e.code === 'VIDEO_CONTRACT_PENDING',
  );
  const adapter = channelAdapter('888api', 'x', fetch);
  assert.equal(typeof adapter.submit, 'function');
  assert.equal(typeof adapter.getStatus, 'function');
  assert.equal(typeof adapter.content, 'function');
});

const assets = [
  { id: 'a0', kind: 'image', sha256: 'mock-a0', mime: 'image/png', providerReference: 'https://cdn.example/kinan.png' },
  { id: 'a1', kind: 'audio', sha256: 'mock-a1', mime: 'audio/mpeg', providerReference: 'https://cdn.example/dialog.mp3' },
];
const resolve = (id) => assets.find((a) => a.id === id);
const inputFor = (model) => ({
  model,
  mode: 'reference',
  prompt: 'Kinan @image1 bicara @audio1.',
  ratio: '9:16',
  resolution: '720p',
  duration: 10,
  assets: [
    { assetId: 'a0', role: 'reference_image' },
    { assetId: 'a1', role: 'reference_audio' },
  ],
});

test('payload 888api: kunci duration/aspect_ratio, refs URL polos, tag @Image1', () => {
  const plan = compileVideo(inputFor('seedance2.5-720p-lite'), resolve, { forDispatch: true });
  assert.equal(plan.provider, '888api');
  assert.equal(plan.payload.duration, 10);
  assert.equal(plan.payload.aspect_ratio, '9:16');
  assert.ok(!('seconds' in plan.payload));
  assert.ok(!('ratio' in plan.payload));
  assert.deepEqual(plan.payload.image_refs, ['https://cdn.example/kinan.png']);
  assert.deepEqual(plan.payload.audio_refs, ['https://cdn.example/dialog.mp3']);
  assert.equal(plan.payload.prompt, 'Kinan @Image1 bicara @Audio1.');
});

test('payload Hubmodel S: content array bertipe + berperan, tanpa *_refs', () => {
  const plan = compileVideo(inputFor('seedance2.5-S（全参考）'), resolve, { forDispatch: true });
  assert.equal(plan.provider, 'hubmodel');
  assert.deepEqual(plan.payload.content, [
    { type: 'image_url', role: 'reference_image', image_url: { url: 'https://cdn.example/kinan.png' } },
    { type: 'audio_url', role: 'reference_audio', audio_url: { url: 'https://cdn.example/dialog.mp3' } },
  ]);
  assert.ok(!('image_refs' in plan.payload));
  assert.ok(!('audio_refs' in plan.payload));
  assert.equal(plan.payload.duration, 10);
  assert.equal(plan.payload.aspect_ratio, '9:16');
});
