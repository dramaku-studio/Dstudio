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

// Routing per-key Dramasaku — SATU provider: Hubmodel saja
// (keputusan Mas Ardi 1 Des 2026 16:00 WIB).
// - Hanya 1 rute: hubmodel. Tabel profil/origin provider lain tetap ada
//   sebagai fondasi nonaktif (tidak ada rute yang memakainya), bukan jalur.
// - Payload Hubmodel: content array bertipe + berperan, tanpa *_refs;
//   kunci selalu `duration` + `aspect_ratio`.

test('routeNames: hanya 1 rute hubmodel (tabel profil/origin lain nonaktif)', () => {
  assert.deepEqual(Object.keys(routeNames), ['hubmodel']);
  assert.equal(routeNames.hubmodel, 'Seedance 2.5 Route 3');
  // - Hanya 1 rute: hubmodel. Tabel profil/origin provider lain SUDAH
//   dihapus (reset 1 Des 2026) — bukan fondasi nonaktif lagi.
  assert.deepEqual(
    [...new Set(profiles.map((m) => m.provider))].sort(),
    ['hubmodel'],
  );
  assert.deepEqual(Object.keys(origins).sort(), ['hubmodel']);
});

test('routedModelId: model default rute hubmodel', () => {
  assert.equal(routedModelId('hubmodel'), 'Seedance2.5 · 720P（全参考）');
});

test('model dari provider yang dihapus ditolak (bukan fallback diam-diam)', () => {
  for (const id of ['wt-seedance-2.5-720', 'seedance-2.5-g5-v2']) {
    assert.throws(
      () => compileVideo({ model: id }, () => undefined),
      (e) => e.code === 'VIDEO_MODEL_NOT_DOCUMENTED',
    );
  }
});

test('channelAdapter provider yang dihapus ditolak VIDEO_CONTRACT_PENDING; hubmodel siap', () => {
  assert.throws(
    () => channelAdapter('provider-lama', 'x', fetch),
    (e) => e.code === 'VIDEO_CONTRACT_PENDING',
  );
  const adapter = channelAdapter('hubmodel', 'x', fetch);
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
