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
- Splash loading memakai arah visual blognodata.my.id sebagai referensi inspirasi, bukan klaim replika pixel-perfect.

## Deployment

Project Vercel bernama **MyWallet** menggunakan source statis dari direktori `source/`. Tidak ada custom domain yang dikonfigurasi oleh repository ini.
