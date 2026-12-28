# MyWallet

MyWallet adalah APK/WEB (PWA) yang berguna untuk pencatat keuangan pribadi berbahasa Indonesia: pemasukan, pengeluaran, utang, piutang, Smart Input, laporan, ekspor/impor Ke Excell, dan penyimpanan local  offline di perangkat.
 
Aplikasi ini memakai agent ai lokal untuk memahami transaksi Bahasa Indonesia, termasuk utang/piutang dan pelunasan, tanpa mengirim data ke server. Pengaturan Data & Cadangan juga mendukung impor spreadsheet XLSX/XLS secara lokal melalui SheetJS, sementara cadangan dan ekspor JSON/CSV tetap tersedia.

## Menjalankan lokal

Source produksi ada di `source/` dan tidak memerlukan framework atau instalasi dependensi:

```bash
cd source
python3 -m http.server 8000
```

Buka `http://localhost:8000`. Service worker hanya didaftarkan pada origin HTTP/HTTPS yang didukung browser.

## Ai lokal dan impor spreadsheets Excell

- `source/local-parser.js` adalah ai lokal bahasa Indonesia yang sepenuhnya lokal. Hasilnya memakai schema parser baru (`new/settlement`, `person`, `wallet/payment_method`), lalu diadaptasi ke schema transaksi internal MyWallet tanpa mengubah cadangan lama.
- Nominal mendukung format titik/koma, `rb/ribu/k`, `jt/juta`, serta slang `goceng`, `ceban`, `noban`, `gocap`, dan `cepek`. Nominal yang tidak terbaca tidak diisi angka secara otomatis.
- Pengaturan → Data & Cadangan menerima JSON, CSV, dan XLSX/XLS. Impor spreadsheet dibaca dengan SheetJS yang di-vendor di `source/vendor/`; JSON/CSV dan ekspornya tetap didukung. Berkas tidak diunggah ke server.

## Menjalankan test

Test tidak membutuhkan package manager atau dependensi tambahan:

```bash
node --test tests/*.test.mjs
```

Dataset parser berada di `tests/fixtures/parser-cases.json` (134 variasi), sedangkan uji workbook XLSX memakai library lokal yang sama dengan aplikasi.

## Perilaku dan identitas

- Nama produk dan logo: **MyWallet**.
- Tema terang: **Glass Vault**; tema gelap: **Obsidian Gold**.
- Pada first-ever launch, nama wajib diisi sebelum aplikasi dapat dibuka. Setelah nama tersimpan, cold start berikutnya langsung masuk; nama dapat diubah di Pengaturan tetapi tidak boleh dikosongkan.
- Data lama tetap dibaca dari storage RapiUang agar migrasi tidak menghapus transaksi. Cadangan baru menggunakan nama MyWallet dan tetap menerima cadangan lama.
- `applicationId` Capacitor dipertahankan sebagai `id.rapiuang.app`; `appName` menjadi MyWallet. Build APK baru belum menjadi bagian deployment web ini.
- Versi aplikasi tetap **1.0.0**. Splash loading menampilkan kredit kecil `by nodata`.
- Starfield lokal dan efek Liquid Glass disesuaikan untuk tema Glass Vault/Obsidian Gold; implementasi bintang bersifat original dan mendukung reduced motion serta reduced transparency.

## Deployment

Project Vercel menggunakan slug lowercase **`mywallet`** karena Vercel hanya mengizinkan nama project lowercase; identitas produk dan logo tetap **MyWallet**. Deployment menggunakan source statis dari direktori `source/`.

- Produksi: https://mywalletdigital.vercel.app/
- Alias produksi: https://mywallet-ochre.vercel.app/
- Tidak ada custom domain yang dikonfigurasi.
- `applicationId` Capacitor tetap `id.rapiuang.app`; target deployment ini adalah PWA/web, bukan build APK baru.
