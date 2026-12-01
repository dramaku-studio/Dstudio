import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initialControl,
  normalizeControl,
  settingsUpdate,
  routeSummary,
  modelEnabled,
  enabledRouteModels,
  routeModels,
  clipLimit,
} from '../video-control.mjs';

// Routing per-key (spec 1 Des 2026, disetujui Mas Ardi):
// - 3 rute, prioritas 888api=1, hubmodel=2, aiide=3; manual default 888api.
// - Sakelar On/Off per model di entri control rute (default ON).
// - Plafon per klip Rp50.000 (sebelumnya Rp30.000).
// - Pemuatan control: tambah rute yang hilang, buang rute yang tidak ada,
//   perbaiki manual/mode — tanpa mengubah pilihan admin yang lain.

test('initialControl: 3 rute, prioritas 888api=1, hubmodel=2, aiide=3, manual 888api, plafon 50000', () => {
  assert.equal(clipLimit, 50000);
  const control = initialControl();
  assert.equal(control.mode, 'manual');
  assert.equal(control.manual, '888api');
  assert.deepEqual(Object.keys(control.routes), ['888api', 'hubmodel', 'aiide']);
  assert.equal(control.routes['888api'].priority, 1);
  assert.equal(control.routes.hubmodel.priority, 2);
  assert.equal(control.routes.aiide.priority, 3);
  for (const route of Object.values(control.routes)) {
    assert.equal(route.enabled, false);
    assert.equal(route.quote, null);
    assert.equal(route.credit, null);
  }
});

test('normalizeControl: tambah rute hilang + buang rute tak dikenal + pertahankan pilihan admin', () => {
  const stored = {
    mode: 'manual',
    manual: 'hubmodel',
    routes: {
      hubmodel: {
        enabled: true,
        limit: 1,
        priority: 2,
        quote: 30000,
        credit: 10000,
        autoApprove: true,
        models: { 'seedance2.5-S（全参考）': { enabled: false } },
      },
      aiide: { enabled: false, limit: 1, priority: 3, quote: null, credit: null, autoApprove: false },
      'rute-lama': { enabled: true, limit: 1, priority: 9, quote: 1000, credit: 1000 },
    },
  };
  const next = normalizeControl(stored);
  assert.deepEqual(Object.keys(next.routes), ['888api', 'hubmodel', 'aiide']);
  assert.equal(next.manual, 'hubmodel');
  assert.equal(next.routes.hubmodel.enabled, true);
  assert.equal(next.routes.hubmodel.quote, 30000);
  assert.equal(next.routes.hubmodel.credit, 10000);
  assert.equal(next.routes.hubmodel.autoApprove, true);
  assert.deepEqual(next.routes.hubmodel.models, { 'seedance2.5-S（全参考）': { enabled: false } });
  assert.equal(next.routes['888api'].enabled, false);
  assert.equal(next.routes['888api'].priority, 1);
  assert.equal(next.routes['888api'].quote, null);
});

test('normalizeControl: manual/mode tidak valid diperbaiki ke 888api/manual', () => {
  const next = normalizeControl({ mode: 'bogus', manual: 'rute-lama', routes: {} });
  assert.equal(next.mode, 'manual');
  assert.equal(next.manual, '888api');
  assert.equal(normalizeControl({ mode: 'auto', manual: 'aiide', routes: {} }).manual, 'aiide');
});

const baseInput = (over = {}) => ({
  provider: '888api',
  enabled: true,
  limit: 1,
  priority: 1,
  quote: 50000,
  credit: 100000,
  mode: 'manual',
  manual: '888api',
  ...over,
});

test('settingsUpdate: quote 50000 diterima, 50001 ditolak', () => {
  const ok = settingsUpdate(initialControl(), baseInput({ quote: 50000 }));
  assert.equal(ok.routes['888api'].quote, 50000);
  assert.throws(
    () => settingsUpdate(initialControl(), baseInput({ quote: 50001 })),
    (e) => e.code === 'VIDEO_ROUTE_INVALID',
  );
});

test('settingsUpdate: sakelar model divalidasi + dipertahankan bila tidak dikirim', () => {
  const withModels = settingsUpdate(
    initialControl(),
    baseInput({
      models: {
        'seedance2.5-720p-lite': { enabled: false },
        'seedance2.5-720-max': { enabled: true },
      },
    }),
  );
  assert.deepEqual(
    enabledRouteModels('888api', withModels.routes['888api']),
    ['seedance2.5-720-max', 'seedance2.5-flash-720p'],
  );
  assert.throws(
    () => settingsUpdate(initialControl(), baseInput({ models: { 'model-tidak-ada': { enabled: false } } })),
    (e) => e.code === 'VIDEO_ROUTE_INVALID',
  );
  assert.throws(
    () => settingsUpdate(initialControl(), baseInput({ models: { 'seedance2.5-720p-lite': { enabled: 'ya' } } })),
    (e) => e.code === 'VIDEO_ROUTE_INVALID',
  );
  const kept = settingsUpdate(withModels, baseInput({ quote: 40000 }));
  assert.deepEqual(kept.routes['888api'].models, withModels.routes['888api'].models);
  assert.equal(kept.routes['888api'].quote, 40000);
});

test('routeSummary: semua model OFF -> rute tidak siap + modelList berisi status sakelar', () => {
  const allOff = settingsUpdate(
    initialControl(),
    baseInput({
      models: {
        'seedance2.5-720p-lite': { enabled: false },
        'seedance2.5-720-max': { enabled: false },
        'seedance2.5-flash-720p': { enabled: false },
      },
    }),
  );
  const summary = routeSummary(allOff, []);
  const api888 = summary.find((r) => r.id === '888api');
  assert.equal(api888.contractReady, false);
  assert.equal(api888.modelList.length, 3);
  assert.ok(api888.modelList.every((m) => m.enabled === false));
  assert.deepEqual(
    api888.modelList.map((m) => m.id),
    ['seedance2.5-720p-lite', 'seedance2.5-720-max', 'seedance2.5-flash-720p'],
  );
  const oneOn = settingsUpdate(
    initialControl(),
    baseInput({ models: { 'seedance2.5-720p-lite': { enabled: false } } }),
  );
  assert.equal(routeSummary(oneOn, []).find((r) => r.id === '888api').contractReady, true);
});

test('modelEnabled: tanpa entri = ON; routeModels memuat metadata + status sakelar', () => {
  assert.equal(modelEnabled(undefined, 'seedance2.5-720p-lite'), true);
  assert.equal(modelEnabled({}, 'seedance2.5-720p-lite'), true);
  assert.equal(
    modelEnabled({ models: { 'seedance2.5-720p-lite': { enabled: false } } }, 'seedance2.5-720p-lite'),
    false,
  );
  const list = routeModels('888api', { models: { 'seedance2.5-720-max': { enabled: false } } });
  assert.equal(list.length, 3);
  assert.equal(list.find((m) => m.id === 'seedance2.5-720-max').enabled, false);
  assert.equal(list.find((m) => m.id === 'seedance2.5-720p-lite').enabled, true);
  assert.deepEqual(list.find((m) => m.id === 'seedance2.5-720p-lite').resolutions, ['720p']);
});
