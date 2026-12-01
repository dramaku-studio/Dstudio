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
