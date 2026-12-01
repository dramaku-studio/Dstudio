# Sync Fondasi Aragi → Dramasaku Studio

**Tanggal:** 1 Desember 2026
**Branch:** `sync/aragi-e7a3b729` (repo `dramaku-studio/Dstudio`)
**Sumber:** `warkai-id/aragicreative`, branch `codex/aragi-mobile-header`, head `e7a3b729` (1 Des 2026 12:39 WIB)
**Target:** `dramaku-studio/Dstudio`, main head `300ea2a` (12 Nov 2026)

## 1. Keputusan yang dipakai

- **Dramasaku brand berbeda dari Aragi.** Yang diduplikat hanya STRUKTUR (arsitektur, routing, ledger, public origin), bukan brand. Nama, judul, tema hitam-merah, dan port 4184 tetap Dramasaku. Tidak ada nama "Aragi Studio" di UI, judul, atau nama env yang terlihat user.
- **Dramasaku FOKUS HANYA Hubmodel.** Satu jalur provider saja. Aragi punya 2 model/jalur; Dramasaku tidak ikut. Jalur 888API dan AIIDE TIDAK aktif di Dramasaku — kodenya ikut tersalin sebagai fondasi nonaktif, tapi tidak ada rute, lot, atau UI yang memakainya.
- **Saldo mulai dari nol.** Kode lot + ledger ikut tersalin, tapi saldo/balance TIDAK ikut. Admin isi Sync Deposit sendiri setelah branch ini jalan.
- **Offline default dipertahankan.** `STUDIO_OFFLINE=1` tetap mengunci generate. Tidak ada generate berbayar dari chat.

## 2. Yang dibawa sync ini

Routing per-key (hanya Hubmodel), ledger lot + Sync Deposit + auto-settle, public origin / reference delivery 1 jam, payload content-array + cap prompt 20.000 + tag @Image1, kontrol admin/operator, dan UI user tanpa nama provider (Video 01, Video 02, …).

Total perubahan: **38 file — 13 file diubah, 25 file baru, +4.788 / −72 baris** (dihitung terhadap main `300ea2a`; dokumen ini termasuk dalam 25 file baru).

### File baru (25)

| File | Baris | Isi |
|---|---|---|
| `docs/ARAGI_SYNC_2026-12-01.md` | — | Dokumen mapping ini |
| `apps/control-server/admin-keys.js` | +498 | Pengelolaan key + kartu provider + lot (belum di-load UI, lihat §7) |
| `apps/control-server/auto-approve.mjs` | +59 | Auto-approve request saldo dari lot |
| `apps/control-server/credit-ledger.mjs` | +207 | Ledger SQLite: lot, fund, settle, rate |
| `apps/control-server/credits.js` | +231 | Skrip browser wallet/kredit (belum di-load UI, lihat §7) |
| `apps/control-server/operator-view.mjs` | +129 | Label operator: Video 01… tanpa nama provider |
| `apps/control-server/provider-cards.mjs` | +435 | Kartu provider + strip tugas |
| `apps/control-server/reference-delivery.mjs` | +23 | URL referensi HMAC 1 jam via public origin |
| `apps/control-server/studio-capabilities.mjs` | +161 | Kemampuan studio per provider |
| `apps/control-server/video-control.mjs` | +216 | Routing per-key + kontrol video (Hubmodel saja) |
| `apps/control-server/video-control.js` | +212 | Skrip browser kontrol video (belum di-load UI, lihat §7) |
| `apps/control-server/video-control-client.js` | +212 | Klien kontrol video (kode mati di sumber, ikut tersalin, tidak di-load) |
| `packages/providers/src/video-routes.mjs` | +406 | Rute + profil model + payload |
| `packages/providers/src/video-feedback.mjs` | +50 | Umpan balik hasil video |
| `packages/providers/src/aiide-image-plan.mjs` | +129 | Rencana gambar (dependensi operator-view) |
| `packages/media/src/browser-video.mjs` | +94 | Util video browser (dependensi aiide-video) |
| `apps/control-server/test/aiide-video-autosettle.test.mjs` | +188 | Tes auto-settle (Hubmodel saja) |
| `apps/control-server/test/operator-view.test.mjs` | +74 | Tes label operator |
| `apps/control-server/test/reference-delivery.test.mjs` | +141 | Tes URL referensi HMAC |
| `apps/control-server/test/router-b2.test.mjs` | +220 | Tes kontrak router B |
| `apps/control-server/test/studio-capabilities.test.mjs` | +176 | Tes kemampuan studio |
| `apps/control-server/test/video-control-routing.test.mjs` | +165 | Tes routing (Hubmodel saja) |
| `apps/control-server/test/video-control.test.mjs` | +56 | Tes kontrol video |
| `packages/providers/test/video-promptmax.test.mjs` | +81 | Tes batas prompt (Hubmodel + AIIDE-4000) |
| `packages/providers/test/video-routing-per-key.test.mjs` | +83 | Tes routing per-key (Hubmodel saja) |

### File diubah (13)

| File | +/− | Perubahan |
|---|---|---|
| `apps/control-server/server.mjs` | +185 / −6 | Tambal sulam: public origin, credits, video-control, reference-media, status video baru |
| `apps/control-server/aiide-video.mjs` | +280 / −42 | Mesin video versi sumber + guard rute + virtual id Dramasaku |
| `apps/control-server/ui.html` | +7 / −3 | Seksi `#video-central` tersembunyi + opsi Hubmodel di 3 select key |
| `apps/control-server/app.js` | +3 / −3 | Periksa Koneksi untuk Hubmodel; default grup video → Hubmodel |
| `apps/control-server/provider-connection.mjs` | +4 / −3 | Endpoint Hubmodel + 888API (diagnostik) |
| `apps/control-server/key-onboarding.mjs` | +1 / −1 | Provider 888api + hubmodel |
| `packages/security/src/key-pools.mjs` | +1 / −1 | Daftar provider 888api + hubmodel |
| `packages/providers/src/aiide-video-plan.mjs` | +7 / −4 | Durasi maks Seedance 2.5: 5 → 15 dtk; normalisasi tag @image1 |
| `packages/providers/src/aiide-video-adapter.mjs` | +7 / −5 | Ekspor `responseJson` + penanganan feedback |
| `apps/control-server/test/provider-connection.test.mjs` | +15 / −0 | Tambah tes Hubmodel (tes 888API tidak dibawa) |
| `apps/control-server/test/seedance-controls.test.mjs` | +25 / −3 | Versi sumber |
| `scripts/start-local-console.mjs` | +3 / −1 | Param `managedVideo` + `publicOrigin` + log |
| `.env.example` | +4 / −0 | `DRAMASAKU_PUBLIC_ORIGIN=` + `DRAMASAKU_MANAGED_VIDEO=1` |

## 3. Adaptasi Dramasaku

- **Nama env public origin:** `DRAMASAKU_PUBLIC_ORIGIN` (bukan `ARAGI_PUBLIC_ORIGIN`). Tidak ada fallback ke nama Aragi. Isi dengan URL tunnel Cloudflare, misal `https://xxx.trycloudflare.com` (https, tanpa path).
- **Penamaan ulang:** `window.AragiLang` → `window.DramasakuLang`; `aragi*` → `dramasaku*` (`dramasakuCredits`, `dramasakuProviderCardAction`, dst.); label HMAC `aragi-reference-v1` → `dramasaku-reference-v1`; model virtual `aragi-seedance-2.5` → `dramasaku-seedance-2.5`; teks "Studio Aragi" / "Job Aragi" → "Studio Dramasaku" / "Job Dramasaku".
- **Model auth tetap single-operator.** Dramasaku tidak punya akun multi-user / Google login. Rute skrip admin (`/admin-keys.js`, `/provider-cards.mjs`, `/credits.js`, `/video-control.js`) diletakkan setelah cek sesi `ds_session` (bukan model peran admin Aragi). Cookie sesi tetap `ds_session`.
- **Managed video AKTIF secara default.** Starter memakai `DRAMASAKU_MANAGED_VIDEO` default 1. Alasannya: mode lama (`managedVideo` mati) hanya mengizinkan submit AIIDE — bertentangan dengan fokus Hubmodel. Set `DRAMASAKU_MANAGED_VIDEO=0` untuk kembali ke mode lama. Perhatian: jangan bolak-balik flag ini — job managed tersimpan di SQLite video-ledger, job lama di JSON.
- **Blok kredit dipangkas.** `/api/credits/prices` dan `/api/credits/estimate` TIDAK dibawa (butuh mesin gambar/suara yang tidak di-port). Yang dibawa: `/me`, `/request`, `/admin`, `/lots`, `/fund`, `/settle`, `/lot`, `/sync-route-credit`, `/rate`.

## 4. Penegakan Hubmodel saja (5 lapis)

1. `packages/providers/src/video-routes.mjs` — `routeNames` hanya `{ hubmodel: "Seedance 2.5 Route 3" }`. Tabel profil/origin provider lain tetap ada sebagai data fondasi nonaktif.
2. `apps/control-server/video-control.mjs` — fallback manual `"888api"` → `"hubmodel"`; `initialControl` manual `"hubmodel"`.
3. `apps/control-server/aiide-video.mjs` — guard submit: `if(!route) throw bad('VIDEO_ROUTE_DISABLED',409)` (submit 888API/AIIDE gagal bersih, bukan TypeError).
4. `apps/control-server/server.mjs` — `/api/credits/lot` menolak provider selain hubmodel (422 `CREDIT_PROVIDER_UNSUPPORTED`).
5. `apps/control-server/credit-ledger.mjs` + `apps/control-server/credits.js` — daftar provider lot hanya `['hubmodel']`.

Key 888API/AIIDE masih bisa tersimpan di pool (penyimpanan key + Periksa Koneksi generik, dipakai juga tes koneksi lama) — tapi key itu tidak punya rute, tidak muncul di UI video, dan tidak bisa dipakai generate.

## 5. Harga Hubmodel (dari tabel harga di kode sumber)

Kurs: ¥1 ≈ Rp2.742. Plafon: Rp50.000 per klip jadi yang lolos QC.

| Model | Tarif | 30 detik | Keterangan |
|---|---|---|---|
| Route 3 | ¥0,468/dtk | ¥14,04 ≈ Rp38.500 | Full reference, 720p, 4–30 dtk |
| Stable | ¥0,43/dtk | ¥12,90 ≈ Rp35.400 | Stabil, 720p, 5–30 dtk |
| S | ¥0,35/dtk | ¥10,50 ≈ Rp28.791 | Full reference S, 720p, 5–30 dtk |
| Lanchi B | flat ¥7,5/video | ¥7,5 ≈ Rp20.565 | 720p, 5–30 dtk |

Harga di atas dipakai ulang dari kode sumber; tarif S sudah terverifikasi live lewat Tes 01/02 sebelumnya. Saldo Hubmodel akun `gatchadramasaku` terakhir terlihat ¥6,66 (1 Des 2026 15:02 WIB) — tidak cukup untuk satu klip 30 detik; isi Sync Deposit dulu.

## 6. File yang sengaja TIDAK dipindah

| File / modul | Alasan |
|---|---|
| `server.mjs` Aragi utuh (781 baris) | Mengimpor modul yang tidak ada di Dramasaku (Google auth, image engine, previz, production accounts, motion). Disalin utuh akan crash saat import. Dipakai tambal sulam pada `server.mjs` Dramasaku. |
| `ui.html` Aragi utuh | Menghapus halaman Proyek & Cerita dan Storyboard & Karakter Dramasaku; menambah login Google + wallet. Hanya seksi `#video-central` tersembunyi yang disisipkan. |
| `app.js` Aragi utuh | Binding key-pool ganda dengan `app.js` Dramasaku. Hanya 2 patch satu baris yang diambil. |
| `packages/providers/test/video-888api.test.mjs` | Tes jalur 888API — tidak dibawa (Hubmodel saja). |
| `creative-users.test.mjs`, `video-central.test.mjs` | Butuh Google OAuth (`./support/google.mjs`) — tidak di-port. |
| `previz-plan.test.mjs`, `warkai-previz.test.mjs` | Modul previz/warkai tidak di-port. |
| `workflow-http.test.mjs` | Versi Dramasaku dipertahankan (versi Aragi butuh `/api/previz/plan`). |
| `UI_TEMA.txt` Aragi | Tema Aragi (hitam-biru langit) — tidak disalin. Dramasaku tetap hitam-merah. |
| `.env`, `.local-private/`, saldo, key | Rahasia dan data produksi tidak pernah masuk repo. |

## 7. Yang belum di branch ini (follow-up)

- **Wiring UI:** `admin-keys.js`, `video-control.js`, dan `credits.js` ikut tersalin TAPI belum di-load `ui.html`. Alasannya: memuatnya sekarang akan double-bind handler key-pool dan menulis ulang label tombol generate. Tindak lanjut: gabungkan wiring-nya ke `app.js` Dramasaku (hapus binding lama di sana), lalu load skripnya, buka seksi `#video-central`, dan tambah seksi wallet (`#wallet`) + admin kredit (`#credit-admin`) dengan hookup `session()`.
- **Workflow dispatch** untuk model non-AIIDE masih memakai `compileAiideRequest` lama.
- Previz / warkai, Google OAuth, image engine, motion studio — tidak di-port.

## 8. Yang belum terverifikasi

- **`npm test` belum dijalankan.** Aturan kerja: tidak ada eksekusi kode repo di VM. Semua 35 file JS hanya dicek sintaks (`node --check`, 0 gagal) dan tidak ada sisa brand Aragi di luar dokumen ini (brand scrub 0 pelanggaran).
- **Daftar lengkap semua beda `300ea2a` vs `e7a3b729` tidak dihitung.** GitHub API tidak menyediakan diff antar repo. Cakupan sync ini: 33 file commit head + file dependensi yang ditemukan lewat penelusuran import.
- **Fixture tes reference-delivery.** Tes memakai `apps/control-server/test/fixtures/fixture-video.mp4` (biner) — tidak ikut tersalin lewat API teks. Salin manual dari repo sumber sebelum menjalankan tes itu.
- **Harga 888API lite/max meragukan.** Harga live 888API (1 Des 2026 15:52 WIB) TIDAK memuat lite (¥3,5) dan max (¥5) — hanya flash ¥0,20/dtk, quality-call ¥6,3, omni-call ¥6,5, full ¥6,3, magi-2 ¥3. Angka lite/max masih ada di tabel harga fondasi sebagai data lama — jangan dikutip sebagai harga live. Tidak berdampak ke Dramasaku (888API nonaktif).
- **Field referensi 888API.** Dokumen resmi 888API memakai `images`/`videos`/`audios`; kode Aragi mengirim `*_refs`. Perbaikan itu milik repo Aragi dulu, lalu re-sync. Jalur Hubmodel Dramasaku memakai content-array, tidak terdampak.
- **Tampilan Rp30.000 di `video-control.js`.** Skrip masih menulis "Total komitmen biaya klip melebihi Rp30.000" sementara plafon kode Rp50.000 — inkonsistensi tampilan bawaan Aragi, ikut tersalin apa adanya.
- **Tes live generate belum dijalankan** di branch ini (menunggu pull + restart di PC + Sync Deposit).

## 9. Langkah berikutnya di PC Mas Ardi

1. `git fetch origin` lalu `git checkout sync/aragi-e7a3b729` (atau `git pull` branch itu).
2. `npm run dev` (starter memakai `DRAMASAKU_MANAGED_VIDEO` default 1; port tetap 4184).
3. Buka `http://127.0.0.1:4184`, login dengan password awal `654321`.
4. Cek: routing hanya menampilkan Hubmodel; tambah key Hubmodel di Pengaturan (opsi Hubmodel sudah ada di form key); Periksa Koneksi untuk key Hubmodel.
5. Isi Sync Deposit (lot Hubmodel, CNY) lewat admin kredit, lalu jalankan Tes A 10 detik model S seperti biasa.
6. Untuk referensi via tunnel: set `DRAMASAKU_PUBLIC_ORIGIN=https://xxx.trycloudflare.com` sebelum start konsol, lalu jalankan tunnel Cloudflare ke port 4184.
