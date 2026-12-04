/** Regresi: "videoText is not defined" (2 Des 2026).
 *  app.js memanggil videoText saat init, tapi definisinya dulu ada di
 *  video-control-client.js yang dimuat SETELAH app.js di ui.html.
 *  Definisi kini ada di i18n.js (dimuat pertama) dan tidak boleh ada
 *  definisi kedua di skrip lain — dua `const videoText` di scope global
 *  akan jadi SyntaxError. */
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const load = (name) => readFile(join(root, name), "utf8");

test("urutan defer ui.html: i18n.js sebelum app.js sebelum video-control-client.js", async () => {
  const ui = await load("ui.html");
  const order = ["i18n.js", "app.js", "video-control-client.js"].map((f) => {
    const i = ui.indexOf(`src="/${f}"`);
    assert.notEqual(i, -1, `${f} harus dimuat di ui.html`);
    return i;
  });
  assert.ok(order[0] < order[1] && order[1] < order[2], "i18n.js harus dimuat sebelum app.js dan video-control-client.js");
});

test("videoText didefinisikan tepat sekali, di i18n.js (top-level)", async () => {
  const i18n = await load("i18n.js");
  const client = await load("video-control-client.js");
  const def = /^\s*const videoText\s*=/m;
  assert.match(i18n, def, "i18n.js harus mendefinisikan videoText");
  assert.doesNotMatch(client, def, "video-control-client.js tidak boleh lagi mendefinisikan videoText");
  // Definisi harus di luar IIFE i18n.js agar terlihat skrip lain.
  const iifeEnd = i18n.lastIndexOf("})();");
  assert.ok(i18n.search(def) > iifeEnd, "definisi videoText harus setelah penutup IIFE i18n.js");
  for (const f of ["app.js", "admin-keys.js", "video-mentions.js"]) {
    assert.doesNotMatch(await load(f), def, `${f} tidak boleh mendefinisikan videoText sendiri`);
  }
});

test("definisi videoText yang dipindah tetap memilih id/en sesuai bahasa", async () => {
  const i18n = await load("i18n.js");
  const line = i18n.match(/^\s*const videoText.*$/m)[0];
  const windowStub = { DramasakuLang: { language: "id" } };
  vm.runInNewContext(`${line};window.__t=videoText;`, { window: windowStub });
  assert.equal(windowStub.__t("Halo", "Hello"), "Halo");
  windowStub.DramasakuLang.language = "en";
  assert.equal(windowStub.__t("Halo", "Hello"), "Hello");
});
