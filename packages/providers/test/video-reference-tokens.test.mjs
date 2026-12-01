import test from 'node:test';
import assert from 'node:assert/strict';
import { compileVideo } from '../src/video-routes.mjs';
import { compileAiideRequest } from '../src/aiide-video-plan.mjs';

// Token referensi yang dikirim ke Hubmodel HARUS @Image1/@Audio1
// (kapital, tanpa spasi) — bentuk kanonis Seedance 2.5 (Runware:
// "@Image1 through @Image30 ... the model binds each reference to the
// role you give it"). BUKAN "@Image 1" (ber-spasi) dan BUKAN "@image1"
// (kecil). Perubahan 29 Nov 2026 (spec payload-fix): sebelumnya @image1
// (patch token 411fa66, 26 Nov 2026) — ternyata bentuk kanonisnya kapital.
// Referensi Hubmodel dikirim sebagai content array (tipe + role, URL di
// dalam { url }), bukan array URL polos — flag options.payloadShape
// ("content" | "legacy", default "content") mengembalikan bentuk lama
// (image_refs/audio_refs, persis Tes 02 v2) untuk rollback.

const S = 'seedance2.5-S（全参考）';
const assets = [
  { id: 'img1', kind: 'image', mime: 'image/jpeg', sha256: 'aa01', providerReference: 'https://example.com/ref/dapur.jpg' },
  { id: 'img2', kind: 'image', mime: 'image/jpeg', sha256: 'aa02', providerReference: 'https://example.com/ref/ibu.jpg' },
  { id: 'img3', kind: 'image', mime: 'image/jpeg', sha256: 'aa03', providerReference: 'https://example.com/ref/kinan.jpg' },
  { id: 'img4', kind: 'image', mime: 'image/jpeg', sha256: 'aa04', providerReference: 'https://example.com/ref/hob.jpg' },
  { id: 'img5', kind: 'image', mime: 'image/jpeg', sha256: 'aa05', providerReference: 'https://example.com/ref/kertas.jpg' },
  { id: 'aud1', kind: 'audio', mime: 'audio/mpeg', sha256: 'bb01', providerReference: 'https://example.com/ref/kinan.mp3' },
];
const resolve = (id) => assets.find((a) => a.id === id);
const baseInput = {
  model: S,
  mode: 'reference',
  promptLanguage: 'id',
  ratio: '9:16',
  resolution: '720p',
  duration: 30,
  assets: [
    { assetId: 'img1', role: 'reference_image' },
    { assetId: 'img2', role: 'reference_image' },
    { assetId: 'img3', role: 'reference_image' },
    { assetId: 'img4', role: 'reference_image' },
    { assetId: 'img5', role: 'reference_image' },
    { assetId: 'aud1', role: 'reference_audio' },
  ],
};

test('Hubmodel (default content): prompt terkirim memakai @Image1/@Audio1', () => {
  const plan = compileVideo(
    { ...baseInput, prompt: 'Kinan @image3, Ibu @image2, suara @audio1.' },
    resolve,
    { forDispatch: true },
  );
  assert.equal(plan.payload.prompt, 'Kinan @Image3, Ibu @Image2, suara @Audio1.');
  assert.doesNotMatch(plan.payload.prompt, /@Image /);
  assert.doesNotMatch(plan.payload.prompt, /@image3/);
  // Referensi sebagai content array (bukan image_refs/audio_refs polos)
  assert.equal(plan.payload.content.length, 6);
  assert.deepEqual(plan.payload.content[0], {
    type: 'image_url', role: 'reference_image',
    image_url: { url: 'https://example.com/ref/dapur.jpg' },
  });
  assert.deepEqual(plan.payload.content[2], {
    type: 'image_url', role: 'reference_image',
    image_url: { url: 'https://example.com/ref/kinan.jpg' },
  });
  assert.deepEqual(plan.payload.content[5], {
    type: 'audio_url', role: 'reference_audio',
    audio_url: { url: 'https://example.com/ref/kinan.mp3' },
  });
  assert.equal(plan.payload.image_refs, undefined);
  assert.equal(plan.payload.audio_refs, undefined);
  assert.ok(!plan.payload.content.some((item) => item.type === 'text'));
});

test('Hubmodel: varian kapital/spasi (@Image 1, @IMAGE 2, @audio 1) dinormalisasi ke @Image1', () => {
  const plan = compileVideo(
    { ...baseInput, prompt: 'Lihat @Image 1 lalu @IMAGE 2 dan dengar @audio 1.' },
    resolve,
    { forDispatch: true },
  );
  assert.equal(plan.payload.prompt, 'Lihat @Image1 lalu @Image2 dan dengar @Audio1.');
});

test('Hubmodel: flag legacy mengembalikan field image_refs/audio_refs bentuk Tes 02 v2', () => {
  const plan = compileVideo(
    { ...baseInput, prompt: 'Kinan @image3, Ibu @image2, suara @audio1.' },
    resolve,
    { forDispatch: true, payloadShape: 'legacy' },
  );
  // Tag tetap dinormalisasi ke bentuk kanonis @Image1
  assert.equal(plan.payload.prompt, 'Kinan @Image3, Ibu @Image2, suara @Audio1.');
  assert.equal(plan.payload.content, undefined);
  assert.equal(plan.payload.image_refs.length, 5);
  assert.equal(plan.payload.audio_refs.length, 1);
  assert.deepEqual(plan.payload.image_refs, [
    'https://example.com/ref/dapur.jpg',
    'https://example.com/ref/ibu.jpg',
    'https://example.com/ref/kinan.jpg',
    'https://example.com/ref/hob.jpg',
    'https://example.com/ref/kertas.jpg',
  ]);
  assert.deepEqual(plan.payload.audio_refs, ['https://example.com/ref/kinan.mp3']);
});

test('Hubmodel: referensi video masuk content sebagai video_url/reference_video', () => {
  const videoAssets = [
    { id: 'img1', kind: 'image', mime: 'image/jpeg', sha256: 'aa01', providerReference: 'https://example.com/ref/kinan.jpg' },
    { id: 'vid1', kind: 'video', mime: 'video/mp4', sha256: 'cc01', providerReference: 'https://example.com/ref/gerak.mp4' },
  ];
  const plan = compileVideo(
    {
      model: S, mode: 'reference', promptLanguage: 'id', ratio: '9:16',
      resolution: '720p', duration: 10,
      prompt: 'Kinan @image1 bergerak seperti @video1.',
      assets: [
        { assetId: 'img1', role: 'reference_image' },
        { assetId: 'vid1', role: 'reference_video' },
      ],
    },
    (id) => videoAssets.find((a) => a.id === id),
    { forDispatch: true },
  );
  assert.equal(plan.payload.prompt, 'Kinan @Image1 bergerak seperti @Video1.');
  assert.equal(plan.payload.content.length, 2);
  assert.deepEqual(plan.payload.content[1], {
    type: 'video_url', role: 'reference_video',
    video_url: { url: 'https://example.com/ref/gerak.mp4' },
  });
});

test('AIIDE: prompt terkirim memakai @image1/@audio1, bukan "@Image 1"', () => {
  const aiideAssets = [
    { id: 'image', kind: 'image', mime: 'image/png', bytes: 1000, sha256: 'a', url: 'https://example.com/ref/img1.jpg' },
    { id: 'a', kind: 'audio', mime: 'audio/mpeg', durationSeconds: 10, bytes: 1000, sha256: 'a', url: 'https://example.com/ref/a.mp3' },
  ];
  const plan = compileAiideRequest(
    {
      model: 'dreamina-seedance-2-0-mini-hc',
      mode: 'reference',
      prompt: '@image1 moves to @audio1',
      ratio: '16:9',
      resolution: '480p',
      duration: 5,
      assets: aiideAssets.map((a) => ({ assetId: a.id, role: 'reference_' + a.kind })),
    },
    (id) => aiideAssets.find((a) => a.id === id),
    { mockReferences: true },
  );
  assert.equal(plan.payload.prompt, '@image1 moves to @audio1');
});
