import test from 'node:test';
import assert from 'node:assert/strict';
import { AIIDE_MODELS, compileAiideRequest } from '../src/aiide-video-plan.mjs';

// Regresi: AIIDE Seedance 2.5 maxDuration 5 -> 15 (26 Nov 2026).
// AIIDE mendukung long-form untuk 2.5; 15 mengikuti batas maks profil
// AIIDE lain (Mini/2.0 = 15). 2.0 non-mini TETAP 5; Mini TETAP 15.
// Resolusi 2.5 non-mini TETAP 480p saja.
// PERHATIAN: batas baru ini BELUM teruji berbayar live — kalau API AIIDE
// menolak >5 detik, task bisa Failed dan tetap ditagih.

const models = Object.fromEntries(AIIDE_MODELS.map((m) => [m.id, m]));
function compile(model, duration) {
  return compileAiideRequest(
    {
      model,
      mode: 'text_to_video',
      prompt: 'A camera slowly follows the subject.',
      ratio: '16:9',
      resolution: '480p',
      duration,
      assets: [],
    },
    () => null,
  );
}

test('Seedance 2.5 (Dreamina + Doubao) menerima durasi 15 detik', () => {
  for (const id of ['dreamina-seedance-2-5-hc', 'doubao-seedance-2-5-260628']) {
    assert.equal(models[id].maxDuration, 15);
    assert.equal(models[id].minDuration, 5);
    assert.deepEqual(models[id].resolutions, ['480p']);
    assert.equal(compile(id, 15).payload.metadata.duration, 15);
    assert.equal(compile(id, 5).payload.metadata.duration, 5);
  }
});

test('Seedance 2.5 tetap menolak durasi 20 detik', () => {
  for (const id of ['dreamina-seedance-2-5-hc', 'doubao-seedance-2-5-260628']) {
    assert.throws(() => compile(id, 20), { code: 'INVALID_DURATION' });
  }
});

test('Seedance 2.0 non-mini tetap maks 5 detik; Mini tetap 15 detik', () => {
  for (const id of ['dreamina-seedance-2-0-fast-hc', 'dreamina-seedance-2-0-hc']) {
    assert.equal(models[id].maxDuration, 5);
    assert.equal(compile(id, 5).payload.metadata.duration, 5);
    assert.throws(() => compile(id, 15), { code: 'INVALID_DURATION' });
  }
  for (const id of ['dreamina-seedance-2-0-mini-hc', 'doubao-seedance-2-0-mini-260615']) {
    assert.equal(models[id].maxDuration, 15);
    assert.equal(compile(id, 15).payload.metadata.duration, 15);
  }
});
