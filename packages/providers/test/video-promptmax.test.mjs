import test from 'node:test';
import assert from 'node:assert/strict';
import { profiles, routedModelId, routeNames, compileVideo } from '../src/video-routes.mjs';
import { compileAiideRequest } from '../src/aiide-video-plan.mjs';

// Batas prompt Hubmodel 15000 -> 20000 (29 Nov 2026, spec payload-fix):
// batas upstream Doubao/Seedance 2.5 terverifikasi 20000 karakter
// (satuan karakter, bukan token); khusus Hubmodel belum terverifikasi —
// dibuktikan tes live. Batas AIIDE tetap 4000 (tidak diubah).
// Label S: "Seedance 2.5 Full Reference 720p" -> "Seedance 2.5 Full
// Reference S 720p" agar operator bisa membedakan S dari Route 3
// (keduanya Full Reference).

const ROUTE3 = 'Seedance2.5 · 720P（全参考）';
const STABLE = 'Seedance2.5 · 720P稳定（301按秒）';
const S = 'seedance2.5-S（全参考）';
const LANCHI_B = 'seedance-2.5 · 720P · 澜驰B(¥7.5)';
const byId = (id) => profiles.find((m) => m.id === id);

test('Hubmodel: keempat profil promptMaxChars = 20000', () => {
  const hub = profiles.filter((m) => m.provider === 'hubmodel');
  assert.equal(hub.length, 4);
  for (const m of hub) assert.equal(m.promptMaxChars, 20000, m.id);
});

test('Label S eksplisit "S" dan berbeda dari Route 3; label lain tidak berubah', () => {
  assert.equal(byId(S).label, 'Seedance 2.5 Full Reference S 720p');
  assert.equal(byId(ROUTE3).label, 'Seedance 2.5 Route 3');
  assert.equal(byId(STABLE).label, 'Seedance 2.5 Stable 720p');
  assert.equal(byId(LANCHI_B).label, 'Seedance 2.5 Lanchi B 720p');
  assert.notEqual(byId(S).label, byId(ROUTE3).label);
});

test('Admin routing memakai Route 3 (routedModelId + routeNames)', () => {
  assert.equal(routedModelId('hubmodel'), ROUTE3);
  assert.equal(routeNames.hubmodel, 'Seedance 2.5 Route 3');
});

const promptInput = (n) => ({
  model: S,
  mode: 'text_to_video',
  prompt: 'x'.repeat(n),
  promptLanguage: 'id',
  ratio: '9:16',
  resolution: '720p',
  duration: 5,
  assets: [],
});
const noop = () => undefined;

test('compileVideo: prompt 6000, 14000, 16000 dan 20000 karakter diterima (model S)', () => {
  for (const n of [6000, 14000, 16000, 20000]) {
    assert.equal(compileVideo(promptInput(n), noop).status, 'prepared_local');
  }
});

test('compileVideo: prompt 20000 karakter diterima, 20001 ditolak INVALID_PROMPT', () => {
  assert.equal(compileVideo(promptInput(20000), noop).status, 'prepared_local');
  assert.throws(
    () => compileVideo(promptInput(20001), noop),
    (e) => e.code === 'INVALID_PROMPT',
  );
});

test('AIIDE: batas prompt tetap 4000 karakter (tidak berubah)', () => {
  const aiideInput = (n) => ({
    model: 'dreamina-seedance-2-5-hc',
    mode: 'text_to_video',
    prompt: 'x'.repeat(n),
    promptLanguage: 'id',
    ratio: '9:16',
    resolution: '480p',
    duration: 5,
    assets: [],
  });
  assert.equal(compileAiideRequest(aiideInput(4000), noop).status, 'prepared_local');
  assert.throws(
    () => compileAiideRequest(aiideInput(4001), noop),
    (e) => e.code === 'INVALID_PROMPT',
  );
});

// 888API max 20000 karakter — dikonfirmasi admin 888API via DM 1 Des 2026
// 11:24 WIB (disetujui Mas 1 Des 12:14 WIB). Lite/flash tetap 10000.
const MAX_888 = 'seedance2.5-720-max';
const LITE_888 = 'seedance2.5-720p-lite';
const FLASH_888 = 'seedance2.5-flash-720p';

test('888API: max promptMaxChars = 20000, lite/flash tetap 10000', () => {
  assert.equal(byId(MAX_888).promptMaxChars, 20000);
  assert.equal(byId(LITE_888).promptMaxChars, 10000);
  assert.equal(byId(FLASH_888).promptMaxChars, 10000);
});

const prompt888 = (model, n) => ({
  model,
  mode: 'text_to_video',
  prompt: 'x'.repeat(n),
  promptLanguage: 'id',
  ratio: '9:16',
  resolution: '720p',
  duration: 5,
  assets: [],
});

test('888API max: prompt 15000 dan 20000 karakter diterima, 20001 ditolak INVALID_PROMPT', () => {
  for (const n of [15000, 20000]) {
    assert.equal(compileVideo(prompt888(MAX_888, n), noop).status, 'prepared_local');
  }
  assert.throws(
    () => compileVideo(prompt888(MAX_888, 20001), noop),
    (e) => e.code === 'INVALID_PROMPT',
  );
});

test('888API lite: prompt 10000 karakter diterima, 10001 ditolak INVALID_PROMPT', () => {
  assert.equal(compileVideo(prompt888(LITE_888, 10000), noop).status, 'prepared_local');
  assert.throws(
    () => compileVideo(prompt888(LITE_888, 10001), noop),
    (e) => e.code === 'INVALID_PROMPT',
  );
});
