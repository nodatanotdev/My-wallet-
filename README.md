# MyWallet

MyWallet adalah PWA pencatat keuangan pribadi berbahasa Indonesia: pemasukan, pengeluaran, utang, piutang, Smart Input, laporan, ekspor/impor, dan penyimpanan offline di perangkat.

## Menjalankan lokal

Source produksi ada di `source/` dan tidak memerlukan framework atau instalasi dependensi:

```bash
cd source
python3 -m http.server 8000
```

Buka `http://localhost:8000`. Service worker hanya didaftarkan pada origin HTTP/HTTPS yang didukung browser.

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

- Produksi: https://mywallet-ochre.vercel.app/
- Tidak ada custom domain yang dikonfigurasi.
- `applicationId` Capacitor tetap `id.rapiuang.app`; target deployment ini adalah PWA/web, bukan build APK baru.
