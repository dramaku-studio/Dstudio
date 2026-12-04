# Dramasaku — runbook staging dan rilis internal

Dokumen persiapan, bukan izin deploy atau Generate. Base source: `4f08d086fa0b7a85bc68f2ffa08762f49a52f37d`, branch lokal `codex/dramasaku-p0-catalog`, tujuan Git `sync/aragi-e7a3b729`. Neng menangani push patch tersebut secara terpisah. Commit dokumen ini tidak mengubah patch atau menyatakan remote sudah sama.

## 1. Dua gerbang persetujuan

**Staging:** UI tim internal, Hubmodel saja, katalog dan fixture boleh diuji; semua submit berbayar ditolak server. Base 4f08d08 termasuk kebijakan wallet belum terverifikasi, bukan implementasi billing CNY lengkap. Mengubah env offline tidak cukup dan tidak boleh dipakai untuk melewati guard.

**Rilis berbayar:** membutuhkan implementasi dan bukti kontrak di bawah, review kode, smoke staging, lalu persetujuan eksplisit Mas Ardi untuk satu klip dengan batas biaya. Hanya Mas yang menekan Generate pertama. Persetujuan menyiapkan dokumen atau staging bukan persetujuan transaksi.

| Tanggung jawab | Pemilik / approval |
| --- | --- |
| Review source, fixture, bukti no-cost | Saku |
| Koordinasi SHA Git, review dan urutan rilis | Neng |
| Konfirmasi kontrak provider dan anggaran satu klip | Mas Ardi |
| VPS, Access, secret manager, backup/restore, monitoring | Operator infrastruktur yang ditunjuk Mas; belum ditetapkan |
| Keputusan staging dan kemudian paid go/no-go | Mas Ardi, setelah bukti reviewer dan operator lengkap |

Tidak ada operator infrastruktur atau approval tercatat berarti NO-GO untuk deploy.

## 2. Kontrak Hubmodel sebelum paid

Buat matriks bukti per exact ID, dengan sumber, tanggal pemeriksaan, reviewer dan status. Jangan menggunakan alias/nama dagang sebagai kunci API.

- Kandidat: `HT2.5-480p`, `HT2.5-720p`, `HT2.5-1080p`. Tampil hanya jika exact ID ada di katalog key terpasang; katalog bukan izin submit. `HT2.5-4k` tidak menjadi pilihan. Lanchi B tetap ditarik untuk job baru; simpan riwayat.
- Buktikan endpoint create/status, autentikasi, bentuk payload/response, task ID, status terminal, hasil/download, timeout, rate limit dan perilaku error. Tidak menebak endpoint atau alias dari model serupa.
- Catat durasi, rasio, resolusi, prompt, format/ukuran file, tipe referensi gambar/audio/video, batas per tipe/gabungan, aturan durasi referensi dan tag. Jangan generalisasi 3 lampiran atau 15.000 karakter.
- Dompet resmi Hubmodel dalam CNY: endpoint baca dan izin terbukti, unit/precision jelas, timestamp dan batas usia data disepakati. Kuota key dan ledger lokal bukan wallet. Tidak terverifikasi/stale/gagal baca = unknown dan submit terkunci, bukan nol.
- Tarif resmi setiap ID/rute/parameter: per detik atau per klip, minimum/rounding, audio/reference surcharge jika ada, dan biaya gagal/cancel. Tawaran admin 1080p ¥9/30 detik hanya catatan belum menjadi aturan quote. Jangan salin margin Aragi. Bila menampilkan konversi, sumber/timestamp kurs harus diketahui dan CNY tetap sumber utama.
- Implementasikan quote immutable yang mengikat key ID (tanpa secret), exact model, rute, parameter, tarif dan versi kontrak. Tolak quote usang/berubah; uji pembulatan termasuk selisih Rp1.
- Buktikan reservasi konkuren untuk dua staf, satu submit satu job, task ID durable, recovery sesudah restart, polling tanpa resend, hasil terlambat, settlement sekali berdasar bukti provider. Submit ambigu tanpa task ID tidak boleh dikirim ulang atau dicocokkan dengan tebakan.

Status saat dokumen dibuat: kontrak wallet, tarif dan API paid belum lengkap; billing CNY baru belum selesai. NO-GO paid.

## 3. VPS khusus Dramasaku — desain, belum diterapkan

Keputusan terbaru Mas: VPS ini khusus Dramasaku. Aragi berada di infrastruktur terpisah dan tidak termasuk pekerjaan deploy ini. Tim Mas menarik source dari Git dan menjalankan deployment; agent tidak melakukan deploy.

- Gunakan service/container dan identitas OS khusus Dramasaku; pisahkan direktori release/data, vault, session, database, port, hostname Access, log dan backup dari aplikasi lain. Jangan berbagi key, ledger atau file SQLite. Satu proses writer per database; kunci startup mencegah instance kedua pada data yang sama.
- Dramasaku saat ini menerima loopback `127.0.0.1`/`::1`, port internal 4184. Pertahankan loopback. Private container bind membutuhkan review dukungan aplikasi tersendiri; jangan membuka `0.0.0.0` atau port aplikasi ke internet.
- Operator menetapkan budget CPU/RAM/disk/IO untuk Dramasaku, batas worker/FFmpeg dan concurrency, serta rotasi log. Ukur idle dan peak dengan fixture Dramasaku di lingkungan uji; jangan melakukan load test pada Aragi aktif.
- Usulan acceptance kapasitas: beban target tim selama 30 menit tanpa OOM/restart/DB lock, RAM dan disk punya headroom minimal 30%, health p95 di bawah 1 detik. Angka ini target uji, bukan klaim VPS sudah cukup. Ukuran VPS dipilih dari hasil ukur, volume aset, retensi, backup dan bandwidth; belum ada rekomendasi ukuran pasti.
- Alarm: health gagal, disk/headroom rendah, lock DB, job stuck/unknown, asset recovery gagal, quote/wallet stale, dan mismatch settlement. Log tidak boleh memuat auth header, key, session cookie atau payload sensitif.

## 4. Access, origin dan secrets

- Gunakan Cloudflare Access untuk dashboard tim dengan allowlist identitas yang disetujui Mas, MFA melalui IdP dan durasi sesi yang ditetapkan operator. Default deny; uji akun di luar tim ditolak. Pertahankan login dan CSRF aplikasi.
- Rencanakan hostname stabil melalui Tunnel menuju loopback; jangan memakai quick tunnel sebagai rilis tim. Aktifkan validasi token Access oleh connector atau mekanisme origin yang direview. Tidak boleh ada jalur langsung yang melewati Access.
- `DRAMASAKU_PUBLIC_ORIGIN` harus persis HTTPS origin yang disetujui, tanpa path/trailing slash. Uji login, cookie Secure, Origin dan CSRF lewat hostname tersebut; keberhasilan localhost saja belum cukup.
- Referensi media yang kelak diambil provider perlu desain terpisah: provider mungkin tidak dapat melewati Access. Jangan mengecualikan dashboard/API dari Access. Tinjau URL aset bertanda tangan, masa berlaku, cakupan objek dan callback sesuai kontrak sebelum paid.
- Jangan gunakan password awal, contoh atau dummy untuk staging tim/produksi. Pemilik menetapkan credential unik sendiri. Tidak ada credential di Git, runbook, chat, argumen proses atau log.
- Simpan key dan material pembuka vault hanya melalui pengelola rahasia yang disetujui; inject saat runtime dengan akses minimum. Format vault terenkripsi lokal saat ini bukan bukti integrasi secret manager telah selesai. Adapter, permission, rotasi, audit dan pemulihan harus diuji sebelum rilis; jangan menyalin vault Mac ke VPS.

Referensi resmi untuk desain Access/Tunnel (dibaca 4 Desember 2026):
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/
- https://developers.cloudflare.com/learning-paths/clientless-access/connect-private-applications/create-tunnel/

## 5. Backup dan rollback

Operator dan Mas menyepakati RPO/RTO sebelum staging tim. Ambil backup konsisten database lewat mekanisme DB/snapshot terkoordinasi, termasuk WAL bila relevan; jangan menyalin file SQLite aktif secara sembarang. Sertakan manifest versi/skema, aset dan metadata job yang dibutuhkan, serta referensi secret version tanpa nilai secret. Enkripsi backup, pisahkan tujuan penyimpanan dan izin Dramasaku, tetapkan retensi serta uji restore ke sandbox.

Sebelum rilis: simpan SHA sebelumnya, manifest dependency, skema/migrasi, backup teruji dan rencana kompatibilitas rollback. Jangan drop tabel/riwayat. Migrasi irreversible atau downgrade belum diuji adalah NO-GO.

Rollback dipicu auth bypass, key exposure, salah quote/charge, duplikasi job, kerusakan data atau health tidak stabil. Pertama blokir submit baru; pertahankan task ID dan bukti job berjalan/ambigu. Rollback binary ke SHA terverifikasi yang kompatibel dengan data. Jangan restore ledger lama ke produksi bila itu menghapus transaksi baru; lakukan recovery maju atau rekonsiliasi berbasis bukti dengan penanggung jawab. Jangan resend job saat rollback. Verifikasi health, akses, riwayat dan biaya sekali; laporkan ke Mas. Ini prosedur untuk operator yang sudah mendapat approval, bukan perintah menjalankannya sekarang.

## 6. Urutan staging dan smoke tanpa biaya

1. Neng verifikasi remote SHA dan review perubahan; operator checkout release terpisah pada SHA yang disetujui, tidak mengedit checkout aktif. Review workflow Git agar push tidak memicu deploy tidak disengaja.
2. Saku jalankan suite offline memakai dummy key/data dan transport yang menolak internet. Siapkan manifest hasil tes dan diff yang direview. Secret scan hanya pada source yang akan dirilis, jangan membuka secret runtime.
3. Operator buktikan backup/restore, kapasitas, isolasi, Access dan secret injection dalam staging setelah mendapat approval. Gunakan data fixture baru; jangan menyalin data pengguna.
4. Health lokal `/api/health`: `ok:true`, `paidCallsEnabled:false`. Health tidak membuktikan kesiapan paid. Uji unauthenticated API, sesi invalid/expired, CSRF salah, origin salah dan identitas Access di luar tim ditolak.
5. Dari browser pengguna yang disetujui: login → Kunci API → simpan key dummy → Periksa Koneksi → tiga exact HT kandidat berlabel belum siap → pindah Buat Video/Gerak/Workflow → Muat ulang. Halaman tidak blank/lag, kandidat HT tidak menjadi pilihan Generate, semua tombol paid terkunci. Jangan klik Generate live.
6. Dengan mocked transports, uji katalog kosong/lambat/auth gagal, alias/missing ID/4k, dua klik, dua staf, saldo kurang/unknown/stale, quote berubah, aset invalid, timeout ambigu, hasil terlambat, restart dan pemulihan galeri. Pantau penghitung outbound: **nol provider paid requests**; endpoint submit fixture harus ditolak selama guard staging aktif.
7. Tes katalog nyata hanya setelah izin khusus pemilik, melalui UI dan GET resmi tanpa redirect; tidak membaca key atau mencoba submit. Pisahkan hasil ini dari fixture dan hasil paid. Tidak ada top-up untuk membuktikan staging.

## 7. Exit criteria dan bukti handoff

| Gate | Bukti wajib | Status awal |
| --- | --- | --- |
| Source staging | SHA remote cocok, diff reviewed, dokumentasi terpisah | Push 4f08d08 ditangani Neng; verifikasi nanti |
| Offline QC | 447 total: 445 pass, 0 fail, 2 PostgreSQL opt-in skip | Lulus base lokal; integrasi DB target belum diuji |
| UI dummy | Periksa Koneksi: 6 fixture, 1 profil, tiga HT kandidat, 4k bukan kandidat; Generate disabled | Lulus menurut handoff Neng di Chrome; tidak diulang untuk dokumentasi |
| Infrastruktur | isolasi, capacity, Access allow/deny, secret manager, restore/rollback | Belum diuji/deploy |
| Provider contract & billing | seluruh matriks bagian 2, CNY quote/reservation/receipt tests | Pending; paid tetap terkunci |
| Paid canary | approval Mas, exact ID+parameter+quote+cap; Mas klik sekali; satu task ID, MP4, settlement sekali | Belum diizinkan/dijalankan |
| Tim live | canary direview, monitoring dan pemilik insiden siap, Mas menyetujui | NO-GO |

Catat waktu, SHA, environment, jenis bukti (fixture/catalog/paid), reviewer, hasil dan blocker tanpa secret. Untuk paid canary yang kelak diizinkan: bila hasil ambigu, STOP dan periksa bukti; jangan menekan Generate kedua. Lulus staging tidak otomatis mengubah status menjadi live.

Dokumen ini diverifikasi lewat review struktur dan `git diff --check`; tidak ada perubahan runtime, tes akun provider, deployment, tunnel, top-up atau Generate. Pengujian browser pengguna untuk base sudah dilaporkan di handoff; VPS, Access dan alur paid belum dapat diverifikasi dalam pekerjaan dokumentasi ini.

## Tambahan kandidat: aturan internal referensi video

Untuk exact Route 3 `Seedance2.5 · 720P（全参考）` dan S `seedance2.5-S（全参考）`: gabungan durasi aktual seluruh klip sumber harus ≤ durasi hasil terpilih (maksimum 30 detik), gabungan ukuran video ≤ 10.000.000 byte/job. Ini aturan internal Studio, bukan kontrak resmi Hubmodel. Tidak ada crop, pembuangan lampiran atau retry submit otomatis.

Compiler server memvalidasi metadata dari resolver penyimpanan Studio, sebelum hold/dispatch dan sebelum penyediaan referensi publik. Browser tidak memasok sumber kebenaran byte/durasi. Metadata belum diperiksa ditolak; unggah melalui Studio agar file diverifikasi/FFprobe dijalankan. Tidak ada fetch URL eksternal untuk menebak metadata. Payload dan idempotensi lama dipertahankan; guard paid tetap aktif.

Keterangan kandidat HT: teks, 30 gambar, 10 audio, output 4–30 detik, video referensi tidak didukung. Keterangan sesuai arahan pemilik dan belum membuktikan kontrak upload/endpoint/tarif provider. HT tetap bukan profil dispatch. S tidak diaktifkan oleh aturan ini jika belum operational.

Syarat produksi tambahan: buktikan FFprobe dan integritas aset pada lingkungan tujuan, batas upload/request dan signed-reference delivery sesuai kontrak, serta uji UI untuk perubahan durasi/model tanpa kehilangan lampiran. Cara upload dan batas provider masih menunggu konfirmasi; jangan membuka paid hanya karena fixture lulus.

QC tambahan referensi: 450 total, 448 lulus, 0 gagal, 2 PostgreSQL opt-in skip; log lokal `/tmp/dstudio-ref-tests.log` tidak masuk Git. Boundary fixture: dua video tepat 30 detik/10.000.000 byte, kelebihan satu detik/byte, metadata hilang, durasi hasil dipendekkan, dan HT ditolak. Fixture engine existing tetap mengirim satu submit dan mem-poll task yang sama sampai MP4; renderer/validasi UI diuji melalui VM. Tampilan browser perubahan baru dan provider nyata belum diverifikasi; bukan bukti siap paid/deploy.
