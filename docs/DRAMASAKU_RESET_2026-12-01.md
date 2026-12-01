# Dramasaku Studio — Catatan Reset (1 Des 2026)

**Branch:** `sync/aragi-e7a3b729` (repo `dramaku-studio/Dstudio`)

## Keputusan yang dipakai (mengikat)
- **Dramasaku adalah brand sendiri.** Hanya alur kerja yang dipakai: Brief > Target >
  Aset > Rencana/Mapping > Review/QC > Final Prompt. Tema hitam-merah, port 4184.
- **FOKUS HANYA Hubmodel.** Satu jalur provider saja. Jalur 888API, AIIDE, dan
  Volcengine sudah dihapus/dimatikan — tidak ada rute, lot, katalog, harga, atau UI
  yang memakainya. Semua harga, katalog model, ledger, dan tes hanya Hubmodel.
- **Saldo mulai dari nol.** Admin isi Sync Deposit sendiri setelah branch ini jalan.
- **Offline default.** Tanpa `STUDIO_OFFLINE=0`, generate terkunci. Tidak ada
  generate berbayar dari chat — hanya setelah operator klik Generate dan
  menyetujui biaya di konsol lokal.
- **Plafon Rp50.000 per klip** yang lolos QC. Maksimal 2 job per akun, antrean FIFO.

## Yang dibawa reset ini
Routing per-key (hanya Hubmodel), ledger lot + Sync Deposit + auto-settle, public
origin / reference delivery 1 jam, payload content-array + cap prompt 20.000 +
tag @Image1, kontrol admin/operator, panel Provider & Kredit yang terhubung UI,
dan UI tanpa nama provider (Video 01, Video 02, …).

Rincian per file ada di log reset (disimpan di luar repo).

## Pola provider (plug-in) — S2, 1 Des 2026
Semua Studio Kreatif memakai **satu jalur Hubmodel**; provider lain ditambah
dengan pola yang sama, tanpa mengubah tiap studio.

| Lapisan | Yang dilakukan | File |
|---|---|---|
| Katalog live | Periksa Koneksi baca `GET /v1/models` provider; model layanan hanya dari katalog itu | `provider-connection.mjs`, `studio-capabilities.mjs` |
| Key | Onboarding key per provider (grup video/kreatif), tanpa auto-deteksi format | `key-onboarding.mjs` |
| Tarif | Tarif per model di ledger (`rates`, `seedRates()`), harga video per-detik/flat | `credit-ledger.mjs`, `operator-view.mjs` (`hubmodelVideoPrice`) |
| Generate | Engine per layanan POST ke base API provider (video/gambar/chat) | `video-engine.mjs`, `image-engine.mjs`, `workflow-llm.mjs` |
| Kredit | `prices` + `estimate` + `authorize()` sebelum generate; hold → settle/release | `server.mjs`, `credits.js` |

Aturan verifikasi sebelum provider baru diaktifkan: (1) endpoint + model
terverifikasi di dokumen resmi / katalog live; (2) tarif 30 dtk 720p di bawah
plafon Rp50.000/klip; (3) ada kontak admin; (4) ada jalur pembayaran yang
bisa dipakai. Provider yang gagal satu kriteria langsung dieliminasi.

Jalur Hubmodel terverifikasi (docs https://huatianli.cc/docs/, 1 Des 2026):
- Video `POST /v1/video/generations` + `GET /v1/video/generations/{task_id}`
- Gambar `POST /v1/images/generations|edits` — gpt-image-2 ¥0,2 ≈ Rp548
- Chat/LLM `POST /v1/chat/completions` — model teks dari katalog live
  (fallback estimasi workflow: deepseek-v4-flash Rp1.000/job)
- Katalog `GET /v1/models` (Periksa Koneksi)
- **TTS/audio: TIDAK ADA endpoint/model terverifikasi** — TTS tetap OFF
  sampai ada model TTS Hubmodel terverifikasi; jangan mengarang endpoint.
- **Saldo: TIDAK ADA endpoint balance** — auto-sync dari dashboard Hubmodel
  tidak bisa; Sync Deposit manual tetap dipakai.
