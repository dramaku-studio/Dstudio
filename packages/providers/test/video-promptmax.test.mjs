import test from 'node:test';
import assert from 'node:assert/strict';
import { profiles, routedModelId, routeNames, compileVideo } from '../src/video-routes.mjs';

// Batas prompt Hubmodel 20000 karakter (29 Nov 2026, spec payload-fix):
// batas upstream Doubao/Seedance 2.5 terverifikasi 20000 karakter
// (satuan karakter, bukan token); khusus Hubmodel belum terverifikasi —
// dibuktikan tes live.
// Label S: "Seedance 2.5 Full Reference S 720p" agar operator bisa
// membedakan S dari Route 3 (keduanya Full Reference).

const ROUTE3 = 'Seedance2.5 · 720P（全参考）';
const S = 'seedance2.5-S（全参考）';
const LANCHI_B = 'seedance-2.5 · 720P · 澜驰B(¥7.5)';
const byId = (id) => profiles.find((m) => m.id === id);

test('Hubmodel: ketiga profil promptMaxChars = 20000', () => {
  const hub = profiles.filter((m) => m.provider === 'hubmodel');
  assert.equal(hub.length, 3);
  for (const m of hub) assert.equal(m.promptMaxChars, 20000, m.id);
  // Stable DIHAPUS 2 Des 2026: ID-nya tidak ada lagi di katalog live.
  assert.equal(byId('Seedance2.5 · 720P稳定（301按秒）'), undefined);
});

test('Label S eksplisit "S" dan berbeda dari Route 3; label lain tidak berubah', () => {
  assert.equal(byId(S).label, 'Seedance 2.5 Full Reference S 720p');
  assert.equal(byId(ROUTE3).label, 'Seedance 2.5 Route 3');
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

