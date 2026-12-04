# Handoff tim — VPS khusus Dramasaku

Base source lokal: `d519e75`. Tim menarik SHA yang Neng verifikasi di Git, bukan menyalin folder Mac. Commit ini dokumentasi saja; tidak ada deployment atau push. VPS khusus Dramasaku; Aragi sepenuhnya terpisah. Preview dummy 44189 dibiarkan berjalan.

## Dapat dijalankan tim pada checkout staging baru

Sesudah akses Git dan SHA disetujui, gunakan checkout release terpisah dengan lockfile. Periksa versi/runtime:

```sh
git status --short
git rev-parse HEAD
node --version
npm ci
node --input-type=module -e "import { DatabaseSync } from 'node:sqlite'; const db=new DatabaseSync(':memory:'); db.close(); console.log('SQLite OK')"
ffmpeg -version
ffprobe -version
npm test
```

`package.json` meminta Node **>=22.13**; gunakan versi yang dipin tim dan lulus suite di OS VPS, jangan mengandalkan versi minimum tanpa uji `node:sqlite`. FFmpeg/FFprobe harus tersedia di PATH service untuk inspeksi durasi, validasi media, thumbnail/hasil. Jangan menjalankan suite terhadap env atau data produksi; suite integrasi PostgreSQL bersifat opt-in.

Entrypoint source:

| Perintah | Perilaku dan batas |
| --- | --- |
| `npm run console:start` | Bootstrap development: team login, managed Hubmodel, internalTeam, loopback; menghasilkan secret lokal sekali. Path data dipatok ke `.local-private` di checkout. Bukan launcher produksi siap pakai. |
| `npm run console:local` | Entrypoint langsung `server.mjs`, internalTeam dan paid disabled; token admin/vault dari env. Tidak otomatis mengaktifkan team login, managed mode atau public origin; jangan menyamakannya dengan console:start. |
| `npm run db:migrate` | Migrasi PostgreSQL bila jalur aplikasi yang memakai PostgreSQL memang dipilih dan DATABASE_URL disiapkan; bukan syarat console SQLite lokal. Review backup dan migrasi sebelum menjalankan. |

Console managed memakai SQLite lokal `internal-credit.sqlite`, JSON/private asset store dan vault terenkripsi. `infra/docker-compose.yml` hanya menyediakan PostgreSQL 17 dan Redis 7 dengan volume; **tidak menjalankan aplikasi Dramasaku**. Ada fallback password development di compose: jangan gunakan untuk deployment. Jangan menjalankan worker production atau compose tanpa review kebutuhan jalurnya. Belum ada bukti seluruh jalur PostgreSQL/Redis atau container deployment telah diuji di VPS.

## Konfigurasi tim — nama tanpa nilai

- `PORT`: port console. Default source Dramasaku 4184; pertahankan bind loopback.
- `STUDIO_OFFLINE`: mode offline starter; pertahankan paid terkunci. Mode internalTeam tetap memblokir paid meski flag offline diubah.
- `DRAMASAKU_PUBLIC_ORIGIN`: exact HTTPS origin yang tim kelola; diproses starter, bukan entrypoint langsung default.
- `DRAMASAKU_MANAGED_VIDEO`: guard starter menolak mematikan managed mode.
- `DRAMASAKU_HUBMODEL_MEDIA_HOSTS`: allowlist exact host hasil provider, hanya setelah kontrak diverifikasi; jangan wildcard atau tebak.
- `DRAMASAKU_PAYLOAD_SHAPE`: bentuk payload existing; jangan ubah tanpa tes kontrak/hash.
- `DRAMASAKU_LOCAL_ADMIN_TOKEN`, `DRAMASAKU_VAULT_KEY_B64`, `DRAMASAKU_VAULT_FILE`: tersedia untuk entrypoint langsung. Starter dev memakai file operator sendiri dan tidak mengikuti override vaultFile ini.
- `DATABASE_URL`, `POSTGRES_PASSWORD`: hanya untuk dependensi PostgreSQL yang dipilih; bukan dompet Hubmodel.

Secret manager milik tim harus menyuplai credential unik melalui mekanisme runtime yang direview. Jangan memasukkan nilai ke Git, chat, argumen proses, contoh env, atau log; jangan menyalin key/data sesi preview. Integrasi secret manager + launcher produksi **masih harus disiapkan/diverifikasi**. Tidak ada env khusus initial team password dalam source saat ini.

## Admin awal dan proses persisten — gate sebelum publik

Starter mempunyai password bootstrap development yang diketahui umum. Jangan mengekspos service tersebut lewat DNS/Cloudflare sebelum password tim diganti menjadi unik. Tim perlu alur provisioning privat: akses loopback melalui kanal administrasi aman → login bootstrap secara lokal → Pengaturan/Ganti Password → set credential unik di password manager → buktikan password lama ditolak dan sesi lama invalid. Jangan menuliskan password contoh/dummy di panduan kerja tim. Alternatif launcher dengan provisioning sebelum listen memerlukan implementasi/review tersendiri; jangan menganggap sudah ada.

Jalankan satu proses console saja dengan identitas OS non-root dan process manager yang tim tetapkan; tetapkan working directory, PATH FFmpeg, secret injection, restart policy dan permission data. Jangan memakai dua instance pada SQLite/data yang sama. Uji lock/start kedua sebelum rilis; jangan menganggap process manager otomatis memberi distributed lock.

Pisahkan release immutable dari volume data persisten. Karena starter dev mematok `.local-private` di root release, tim harus memverifikasi mount/path persisten saat pergantian release atau menyiapkan launcher produksi yang sesuai. Jangan restart ke folder kosong dan menganggap riwayat hilang.

Cadangkan seluruh data terkoordinasi: vault/key pool terenkripsi, password hash/operator bootstrap, workspace, SQLite beserta WAL/SHM yang relevan, `seedance-assets`, `video`, `image-results`, `tts-audio`, `production`, `workflow`, metadata paket. Material pembuka vault dikelola dan dipulihkan melalui secret manager terpisah. Jangan hanya membackup database tanpa aset atau sebaliknya. Retensi aset source 72 jam perlu dipahami tim; bukan arsip permanen.

## Cloudflare, DNS dan referensi media — pekerjaan tim

Tim menyiapkan hostname, DNS, Tunnel/Access dan validasi origin menurut RELEASE_RUNBOOK. Dashboard/API tetap terlindungi Access, login dan CSRF; port aplikasi tidak diekspos langsung. Pengujian lewat hostname publik wajib setelah provisioning aman; localhost saja tidak membuktikan cookie/Origin/Access benar.

Source `reference-delivery.mjs`: preview menampilkan path stabil `/reference-media/<asset-id>`; hanya dispatch membentuk URL HMAC dengan expiry dan signature, terikat origin, asset ID, hash konten serta waktu. Masa akses maksimum satu jam dari penerbitan dan tidak melebihi retensi aset. URL adalah akses terbatas ke objek, jangan dicatat utuh di log.

Provider tidak otomatis bisa melewati login Access. Tim harus merancang akses provider ke path signed-media saja, tanpa membypass dashboard/API; verifikasi signature/expiry, invalid URL ditolak, tidak ada listing/akses objek lain, serta aturan cache/log aman. Belum ada persetujuan atau perubahan Cloudflare dalam handoff ini. Jangan membuka bypass umum agar referensi bekerja. Cara upload dan kontrak paid Hubmodel masih pending.

## Health, smoke no-cost, log dan rollback

Setelah proses staging privat hidup, health baca-saja:

```sh
curl --fail --silent http://127.0.0.1:4184/api/health
```

Wajib `ok:true` dan `paidCallsEnabled:false`. Uji login owner → Kunci API dummy → Periksa Koneksi mocked → Buat Video → referensi → Muat ulang. Verifikasi exact HT tetap kandidat, Generate disabled, 6 MB + 4 MB / 30 detik dan satu klip 10 MB mengikuti aturan internal; durasi output dipendekkan harus memberi alasan tanpa crop/hapus lampiran. Tes invalid session/CSRF/Origin dan Access deny dilakukan tanpa provider nyata. Fixture egress harus diblokir dan penghitung paid nol. Jangan memasukkan key nyata sampai izin pemilik untuk tes katalog terpisah.

Log service hanya health, error code, task ID dan metadata operasional tanpa secret/prompt/aset/URL signed. Rotasi dan limit disk ditetapkan tim; pantau DB lock, disk, restart, job unknown, asset recovery dan stale wallet. Backup konsisten dan restore ke sandbox harus terbukti sebelum rilis. Catat SHA, skema, secret version reference, RPO/RTO dan pemilik recovery.

Rollback: blokir submit baru; pertahankan semua task ID dan bukti transaksi. Kembalikan binary ke SHA sebelumnya yang kompatibel dengan skema/data, bukan menimpa ledger terbaru dengan backup lama. Restore data hanya melalui prosedur pemilik yang mencegah hilangnya transaksi; jangan resend job ambigu. Buktikan health/auth/riwayat dan charge-once setelah rollback.

**Belum diverifikasi:** VPS/process manager, kapasitas, secret manager/provisioning admin, persistent mount, PostgreSQL opsional, restore/rollback aktual, DNS/Access dan provider retrieval signed URL. Paid juga menunggu wallet CNY, tarif resmi per exact ID, endpoint create/status, payload/limits dan approval satu klip oleh Mas. Handoff ini hanya base staging untuk tim, bukan klaim siap live.
