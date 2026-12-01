# Mapping sinkronisasi engine Dramasaku — 1 Desember 2026

## Acuan Git

- Sumber: `warkai-id/aragicreative`, branch `codex/aragi-mobile-header`, commit `e7a3b729e9d3416703a24c3479d41516e61d2950`.
- Tujuan: `dramaku-studio/Dstudio`, baseline `300ea2a8672309985404aaf7d93e16eda900c8ec`, branch `codex/dramasaku-aragi-sync`.
- `origin/main` Aragi bukan acuan sinkronisasi ini.

## Pemetaan kode

| Area Dramasaku | Adaptasi dari Aragi | Hasil |
| --- | --- | --- |
| `packages/providers` | `video-routes.mjs`, adapter dan plan AIIDE, tes model | Rute 888API → Hubmodel → AIIDE, profil lite/max/flash, Lanchi B, translasi tag referensi, batas prompt Hubmodel, tanpa Yunhui/Gway di routing aktif. |
| `packages/security` dan `apps/control-server/key-onboarding.mjs` | Penyimpanan key dan klasifikasi provider | Key terenkripsi, pemeriksaan katalog, dan routing per key. |
| `apps/control-server/video-control*.{js,mjs}`, `provider-cards.mjs`, `aiide-video.mjs`, `server.mjs` | Kontrol route, antrean, status, payload, endpoint | Prioritas dan sakelar per model, antrean provider, panel tugas admin, batas biaya, consent per job. |
| `apps/control-server/credit-ledger.mjs`, `auto-approve.mjs`, `operator-view.mjs` | Saldo rupiah, lot provider, reserve/settle | Auto-settle atas durasi MP4 terukur; overrun perlu review admin; kegagalan biaya masuk `needs_settlement`. |
| `packages/workflow`, `workflow-store.mjs`, `workflow.js` | Profil produksi dan klip, revisi, referensi, QC | Struktur workflow terbaru tersedia tanpa mengganti konsep proyek Dramasaku. |
| Modul gambar, gerak, previz, akun operator, Google auth | Struktur dan endpoint dari Aragi | Fitur tersedia dengan konfigurasi Dramasaku; login password tim tetap menjadi pintu awal jika OAuth belum dikonfigurasi. |

## Identitas dan batas lokal

- Logo asli, nama, beranda, warna merah dan charcoal, port `4184`, nama paket, cookie sesi, serta `DRAMASAKU_*` dipakai di Dramasaku. `apps/web` dan fixture demo khusus Dramasaku dipertahankan.
- ID kontrak seperti `aragi-seedance-2.5`, `aragi.previz.plan.v1`, dan `aragi-production-v2` dipertahankan untuk kompatibilitas payload dan interoperabilitas. Preset `ARAGI FL` tetap beratribusi pada sumbernya dan bukan identitas aplikasi.
- Startup `npm run dev` memakai mode offline secara default. `STUDIO_OFFLINE=0` hanya membuka gerbang pemeriksaan provider; key, katalog, route, biaya, dan persetujuan tetap diperlukan. Sinkronisasi ini tidak melakukan generate berbayar atau deployment.
- Tidak ada `.env`, `.local-private`, key, secret OAuth, saldo/database produksi, atau data pengguna yang disalin. Migrasi SQL di `packages/db/migrations` tidak berubah; format file lokal dan alur akun/kredit perlu review tersendiri sebelum memakai data instalasi lama. Uji UI memakai direktori sementara.

## QC dan batas verifikasi

- Tes memakai mock lokal. Dua ekspektasi tes auto-settle pada sumber salah membaca durasi fixture MP4 sebagai 1 detik; FFprobe mengukur 2 detik. Tes Dramasaku disesuaikan ke durasi dan biaya terukur tanpa mengubah perhitungan produksi.
- Pemetaan i18n sumber memiliki koma yang hilang sehingga skrip browser gagal. Dramasaku memperbaikinya dan menambahkan tes bentuk pasangan terjemahan.
- `STUDIO_OFFLINE=1 npm test`: 404 tes, 402 lulus, 0 gagal, 2 PostgreSQL skip. `git diff --check` bersih.
- Browser lokal dengan penyimpanan sementara: login tim, beranda, logo dan palet Dramasaku, panel route/model, pergantian bahasa ID/EN, serta label saldo diperiksa tanpa error konsol. Tidak ada provider key atau request berbayar dalam uji ini.
- Panggilan provider live, katalog akun aktual, database PostgreSQL, migrasi data lama, serta penerbitan publik belum diverifikasi.
