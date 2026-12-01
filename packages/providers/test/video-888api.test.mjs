import test from 'node:test';
import assert from 'node:assert/strict';
import { profiles, routedModelId, origins, routeNames, compileVideo, channelAdapter } from '../src/video-routes.mjs';

// Jalur 888API (888api.xin) — disiapkan 30 Nov 2026, BELUM ada API key,
// jadi belum ada tes live. Fakta harga/model dari kartu harga resmi
// 888API (terakhir dibaca langsung 26 Nov 2026; dikonfirmasi tidak berubah
// 30 Nov 2026 di cek mingguan; re-verifikasi ronde ini GAGAL — situs timeout).
// - lite: seedance2.5-720p-lite, flat ¥3,5/video (4–30 dtk) ≈ Rp9.597
// - max: seedance2.5-720-max, flat ¥5/video ≈ Rp13.710
// - flash: seedance2.5-flash-720p, ¥0,20/dtk (30 dtk = ¥6 ≈ Rp16.452),
//   refs terbatas: 10 gambar, 5 audio, TANPA video.
// - prompt maks: lite + flash 10.000 karakter (kartu harga); max 20.000
//   karakter — dikonfirmasi admin 888API (DM 1 Des 2026 11:24 WIB);
//   kelebihan batas -> error, bukan dipotong diam-diam.
//   9:16 di kartu lite/max BELUM terkonfirmasi — dibuktikan tes live.
// - endpoint: POST /v1/videos (legacy /v1/videos/generations dipertahankan).
// - bentuk referensi *_refs (legacy Hubmodel) BELUM terverifikasi dari docs;
//   dibuktikan tes live; alternatifnya content array seperti Hubmodel.
// Tarif flat/per-detik dicatat di eightApiDocsPrice (server.mjs) +
// researchPrice (operator-view.mjs); profil di sini tidak menyimpan harga,
// jadi tes harga ada di operator-view.test.mjs.

const LITE = 'seedance2.5-720p-lite';
const MAX = 'seedance2.5-720-max';
const FLASH = 'seedance2.5-flash-720p';
const ROUTE3 = 'Seedance2.5 · 720P（全参考）';
const byId = (id) => profiles.find((m) => m.id === id);
const noop = () => undefined;

test('888API: ketiga profil ada dengan ID persis kartu harga + batas sesuai kartu', () => {
  const promptMax = { [LITE]: 10000, [MAX]: 20000, [FLASH]: 10000 };
  for (const [id, label] of [[LITE, 'Seedance 2.5 Lite 720p'], [MAX, 'Seedance 2.5 Max 720p'], [FLASH, 'Seedance 2.5 Flash 720p']]) {
    const m = byId(id);
    assert.ok(m, 'profil ' + id + ' harus ada');
    assert.equal(m.provider, '888api');
    assert.equal(m.label, label);
    assert.equal(m.promptMaxChars, promptMax[id]);
    assert.equal(m.minDuration, 4);
    assert.equal(m.maxDuration, 30);
    assert.deepEqual(m.resolutions, ['720p']);
    assert.deepEqual(m.ratioOptions, ['9:16', '16:9', '1:1']);
    assert.deepEqual(m.referenceAudioFormats, ['audio/mpeg']);
    assert.deepEqual(m.modes, ['text_to_video', 'reference']);
  }
  assert.equal(byId(LITE).maxImages, 30);
  assert.equal(byId(LITE).maxVideos, 10);
  assert.equal(byId(LITE).maxAudios, 10);
  assert.equal(byId(MAX).maxImages, 30);
  assert.equal(byId(MAX).maxVideos, 10);
  assert.equal(byId(MAX).maxAudios, 10);
  // Flash: refs terbatas — 10 gambar, 5 audio, TANPA video.
  assert.equal(byId(FLASH).maxImages, 10);
  assert.equal(byId(FLASH).maxVideos, 0);
  assert.equal(byId(FLASH).maxAudios, 5);
});

test('888API: origin + routeName terdaftar; rute default = lite; Hubmodel tidak berubah', () => {
  assert.equal(origins['888api'], 'https://888api.xin');
  assert.equal(routeNames['888api'], 'Seedance 2.5 888API');
  assert.equal(routedModelId('888api'), LITE);
  assert.equal(routedModelId('hubmodel'), ROUTE3);
});

const textInput = (model, over = {}) => ({
  model,
  mode: 'text_to_video',
  prompt: 'Kinan memasak di dapur.',
  promptLanguage: 'id',
  ratio: '9:16',
  resolution: '720p',
  duration: 30,
  assets: [],
  ...over,
});

test('compileVideo 888API lite: 4 dtk dan 30 dtk diterima; payload memakai ID persis + resolution', () => {
  for (const duration of [4, 30]) {
    const plan = compileVideo(textInput(LITE, { duration }), noop);
    assert.equal(plan.status, 'prepared_local');
    assert.equal(plan.model, LITE);
    assert.equal(plan.provider, '888api');
    assert.equal(plan.payload.model, LITE);
    assert.equal(plan.payload.resolution, '720p');
    assert.equal(plan.payload.duration, duration);
    assert.equal(plan.payload.aspect_ratio, '9:16');
    assert.equal(plan.input.generateAudio, false);
  }
  const max = compileVideo(textInput(MAX, { duration: 30 }), noop);
  assert.equal(max.payload.model, MAX);
  const flash = compileVideo(textInput(FLASH, { duration: 30 }), noop);
  assert.equal(flash.payload.model, FLASH);
});

test('compileVideo 888API: durasi 3 dtk, rasio 4:3, dan 480p ditolak', () => {
  assert.throws(
    () => compileVideo(textInput(LITE, { duration: 3 }), noop),
    (e) => e.code === 'VIDEO_SETTINGS_UNSUPPORTED',
  );
  assert.throws(
    () => compileVideo(textInput(LITE, { ratio: '4:3' }), noop),
    (e) => e.code === 'VIDEO_SETTINGS_UNSUPPORTED',
  );
  assert.throws(
    () => compileVideo(textInput(LITE, { resolution: '480p' }), noop),
    (e) => e.code === 'VIDEO_SETTINGS_UNSUPPORTED',
  );
});

test('compileVideo 888API: prompt 10000 diterima, 10001 ditolak INVALID_PROMPT; max 20000, S tetap 20000', () => {
  assert.equal(compileVideo(textInput(LITE, { prompt: 'x'.repeat(10000) }), noop).status, 'prepared_local');
  assert.throws(
    () => compileVideo(textInput(LITE, { prompt: 'x'.repeat(10001) }), noop),
    (e) => e.code === 'INVALID_PROMPT',
  );
  // Max: 20.000 karakter dikonfirmasi admin 888API (DM 1 Des 2026 11:24 WIB).
  assert.equal(compileVideo(textInput(MAX, { prompt: 'x'.repeat(20000) }), noop).status, 'prepared_local');
  assert.throws(
    () => compileVideo(textInput(MAX, { prompt: 'x'.repeat(20001) }), noop),
    (e) => e.code === 'INVALID_PROMPT',
  );
  // Batas per-profil: S (Hubmodel) tetap 20000 — penegakan baru tidak
  // mengubah profil lama.
  assert.equal(compileVideo(textInput('seedance2.5-S（全参考）', { prompt: 'x'.repeat(20000) }), noop).status, 'prepared_local');
  assert.throws(
    () => compileVideo(textInput('seedance2.5-S（全参考）', { prompt: 'x'.repeat(20001) }), noop),
    (e) => e.code === 'INVALID_PROMPT',
  );
});

test('compileVideo 888API lite: mode reference memakai *_refs (legacy), bukan content array', () => {
  const assets = [
    { id: 'img1', kind: 'image', mime: 'image/jpeg', sha256: 'aa01', providerReference: 'https://example.com/ref/kinan.jpg' },
    { id: 'aud1', kind: 'audio', mime: 'audio/mpeg', sha256: 'bb01', providerReference: 'https://example.com/ref/kinan.mp3' },
  ];
  const plan = compileVideo(
    {
      model: LITE, mode: 'reference', promptLanguage: 'id', ratio: '9:16',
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
  assert.equal(plan.payload.model, LITE);
  assert.equal(plan.payload.prompt, 'Kinan @Image1 berbicara dengan suara @Audio1.');
  assert.equal(plan.payload.content, undefined);
  assert.deepEqual(plan.payload.image_refs, ['https://example.com/ref/kinan.jpg']);
  assert.deepEqual(plan.payload.audio_refs, ['https://example.com/ref/kinan.mp3']);
  assert.equal(plan.payload.images, undefined);
  assert.equal(plan.payload.audios, undefined);
});

test('compileVideo 888API flash: video ref ditolak REF_LIMIT; gambar+audio diterima', () => {
  const assets = [
    { id: 'img1', kind: 'image', mime: 'image/jpeg', sha256: 'aa01', providerReference: 'https://example.com/ref/kinan.jpg' },
    { id: 'vid1', kind: 'video', mime: 'video/mp4', sha256: 'cc01', providerReference: 'https://example.com/ref/kinan.mp4' },
  ];
  assert.throws(
    () => compileVideo(
      {
        model: FLASH, mode: 'reference', promptLanguage: 'id', ratio: '9:16',
        resolution: '720p', duration: 10, prompt: 'Kinan @image1 @video1.',
        assets: [
          { assetId: 'img1', role: 'reference_image' },
          { assetId: 'vid1', role: 'reference_video' },
        ],
      },
      (id) => assets.find((a) => a.id === id),
    ),
    (e) => e.code === 'REF_LIMIT',
  );
  const ok = compileVideo(
    {
      model: FLASH, mode: 'reference', promptLanguage: 'id', ratio: '9:16',
      resolution: '720p', duration: 10, prompt: 'Kinan @image1.',
      assets: [{ assetId: 'img1', role: 'reference_image' }],
    },
    (id) => assets.find((a) => a.id === id),
  );
  assert.equal(ok.status, 'prepared_local');
});

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('channelAdapter 888API: submit POST ke https://888api.xin/v1/videos + polling status', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    if (opts?.method === 'POST') return jsonResponse({ task_id: 'task-888-1' });
    return jsonResponse({ status: 'succeeded', video_url: 'https://cdn.example.com/v.mp4' });
  };
  const adapter = channelAdapter('888api', 'sk-test-888api', fetchImpl);
  const submitted = await adapter.submit({ payload: { model: LITE, prompt: 'Kinan memasak.', duration: 5 } });
  assert.equal(submitted.providerTaskId, 'task-888-1');
  assert.equal(calls[0].url, 'https://888api.xin/v1/videos');
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].opts.headers.authorization, 'Bearer sk-test-888api');
  assert.equal(JSON.parse(calls[0].opts.body).model, LITE);
  const status = await adapter.getStatus('task-888-1');
  assert.equal(status.state, 'succeeded');
  assert.equal(status.videoUrl, 'https://cdn.example.com/v.mp4');
  assert.equal(calls[1].url, 'https://888api.xin/v1/videos/task-888-1');
});
