import test from 'node:test';
import assert from 'node:assert/strict';
import { profiles, routedModelId, compileVideo } from '../src/video-routes.mjs';

// Profil Hubmodel Lanchi B (30 Nov 2026, riset katalog live
// huatianli.cc/api/pricing): ID = nama persis katalog
// "seedance-2.5 · 720P · 澜驰B(¥7.5)" — termasuk spasi, "·", dan "(¥7.5)".
// 720p tetap, durasi 5–30 dtk bilangan bulat, rasio hanya 9:16/16:9/1:1,
// referensi 30 gambar/10 video/10 audio, native face.
// Tarif FLAT ¥7,5/request (bukan per detik) — tarifnya dicatat di
// hubmodelDocsPrice (server.mjs, perSecond:false -> priceBasis 'docs-flat'
// + 'per-submit' di priceVideo, auto-settle quantity=1); profil di sini
// tidak menyimpan harga, jadi tes harga flat ada di operator-view.test.mjs
// (researchPrice 5 dtk = 30 dtk = Rp20.565).

const LANCHI_B = 'seedance-2.5 · 720P · 澜驰B(¥7.5)';
const ROUTE3 = 'Seedance2.5 · 720P（全参考）';
const byId = (id) => profiles.find((m) => m.id === id);
const noop = () => undefined;

test('Lanchi B: profil ada dengan ID persis katalog + batas sesuai katalog', () => {
  const m = byId(LANCHI_B);
  assert.ok(m, 'profil Lanchi B harus ada');
  assert.equal(m.provider, 'hubmodel');
  assert.equal(m.label, 'Seedance 2.5 Lanchi B 720p');
  assert.equal(m.promptMaxChars, 20000);
  assert.equal(m.minDuration, 5);
  assert.equal(m.maxDuration, 30);
  assert.deepEqual(m.resolutions, ['720p']);
  assert.deepEqual(m.ratioOptions, ['9:16', '16:9', '1:1']);
  assert.equal(m.maxImages, 30);
  assert.equal(m.maxVideos, 10);
  assert.equal(m.maxAudios, 10);
  assert.deepEqual(m.referenceAudioFormats, ['audio/mpeg']);
  assert.deepEqual(m.modes, ['text_to_video', 'reference']);
});

test('Lanchi B: menambah profil tidak mengubah rute default (tetap Route 3)', () => {
  assert.equal(routedModelId('hubmodel'), ROUTE3);
  assert.notEqual(byId(LANCHI_B).id, ROUTE3);
});

const textInput = (over = {}) => ({
  model: LANCHI_B,
  mode: 'text_to_video',
  prompt: 'Kinan memasak di dapur.',
  promptLanguage: 'id',
  ratio: '9:16',
  resolution: '720p',
  duration: 30,
  assets: [],
  ...over,
});

test('compileVideo Lanchi B: 5 dtk dan 30 dtk diterima; payload memakai ID persis + resolution', () => {
  for (const duration of [5, 30]) {
    const plan = compileVideo(textInput({ duration }), noop);
    assert.equal(plan.status, 'prepared_local');
    assert.equal(plan.model, LANCHI_B);
    assert.equal(plan.provider, 'hubmodel');
    assert.equal(plan.payload.model, LANCHI_B);
    assert.equal(plan.payload.resolution, '720p');
    assert.equal(plan.payload.duration, duration);
    assert.equal(plan.payload.aspect_ratio, '9:16');
    assert.equal(plan.input.generateAudio, false);
  }
});

test('compileVideo Lanchi B: durasi 4 dtk, rasio 4:3, dan 480p ditolak', () => {
  assert.throws(
    () => compileVideo(textInput({ duration: 4 }), noop),
    (e) => e.code === 'VIDEO_SETTINGS_UNSUPPORTED',
  );
  assert.throws(
    () => compileVideo(textInput({ ratio: '4:3' }), noop),
    (e) => e.code === 'VIDEO_SETTINGS_UNSUPPORTED',
  );
  assert.throws(
    () => compileVideo(textInput({ resolution: '480p' }), noop),
    (e) => e.code === 'VIDEO_SETTINGS_UNSUPPORTED',
  );
});

test('compileVideo Lanchi B: prompt 20000 diterima, 20001 ditolak INVALID_PROMPT', () => {
  assert.equal(compileVideo(textInput({ prompt: 'x'.repeat(20000) }), noop).status, 'prepared_local');
  assert.throws(
    () => compileVideo(textInput({ prompt: 'x'.repeat(20001) }), noop),
    (e) => e.code === 'INVALID_PROMPT',
  );
});

test('compileVideo Lanchi B: mode reference memakai content array + @Image1 (seperti S)', () => {
  const assets = [
    { id: 'img1', kind: 'image', mime: 'image/jpeg', sha256: 'aa01', providerReference: 'https://example.com/ref/kinan.jpg' },
    { id: 'aud1', kind: 'audio', mime: 'audio/mpeg', sha256: 'bb01', providerReference: 'https://example.com/ref/kinan.mp3' },
  ];
  const plan = compileVideo(
    {
      model: LANCHI_B, mode: 'reference', promptLanguage: 'id', ratio: '9:16',
      resolution: '720p', duration: 10,
      prompt: 'Kinan @image1 berbicara dengan suara @audio1.',
      assets: [
        { assetId: 'img1', role: 'reference_image' },
        { assetId: 'aud1', role: 'reference_audio' },
      ],
    },
    (id) => assets.find((a) => a.id === id),
    { forDispatch: true },
  );
  assert.equal(plan.status, 'prepared_local');
  assert.equal(plan.payload.model, LANCHI_B);
  assert.equal(plan.payload.prompt, 'Kinan @Image1 berbicara dengan suara @Audio1.');
  assert.equal(plan.payload.content.length, 2);
  assert.deepEqual(plan.payload.content[0], {
    type: 'image_url', role: 'reference_image',
    image_url: { url: 'https://example.com/ref/kinan.jpg' },
  });
  assert.deepEqual(plan.payload.content[1], {
    type: 'audio_url', role: 'reference_audio',
    audio_url: { url: 'https://example.com/ref/kinan.mp3' },
  });
  assert.equal(plan.payload.image_refs, undefined);
  assert.equal(plan.payload.audio_refs, undefined);
});
