# MyWallet

MyWallet membantu Anda mencatat keuangan pribadi dengan bahasa sehari-hari. Cukup tulis transaksi seperti “beli nasi 15rb” atau “bayar utang ke Budi 100rb”; MyWallet akan membantu mencatat pemasukan, pengeluaran, utang, dan piutang.

Aplikasi ini dapat digunakan offline, menampilkan ringkasan keuangan dalam satu tempat, serta membantu Anda menyimpan cadangan dan memindahkan data dengan mudah.

## Menjalankan lokal

Source produksi ada di `source/` dan tidak memerlukan framework atau instalasi dependensi:

```bash
cd source
python3 -m http.server 8000
```

Buka `http://localhost:8000`. Service worker hanya didaftarkan pada origin HTTP/HTTPS yang didukung browser.

## Detail teknis: parser dan spreadsheet

- `source/local-parser.js` adalah parser bahasa Indonesia yang sepenuhnya lokal. Hasilnya memakai schema parser baru (`new/settlement`, `person`, `wallet/payment_method`), lalu diadaptasi ke schema transaksi internal MyWallet tanpa mengubah cadangan lama.
- Nominal mendukung format titik/koma, `rb/ribu/k`, `jt/juta`, serta slang `goceng`, `ceban`, `noban`, `gocap`, dan `cepek`. Nominal yang tidak terbaca tidak diisi angka secara otomatis.
- Pengaturan → Data & Cadangan dapat mengekspor JSON, CSV, dan XLSX, serta mengimpor JSON, CSV, XLSX/XLS. Impor spreadsheet dibaca dengan SheetJS yang di-vendor di `source/vendor/`; impor CSV mendukung header Indonesia dan delimiter koma/titik koma. Berkas tidak diunggah ke server.

## AI Money Asistent (bubble AI)

- Bubble **AI Money Asistent** berbentuk lingkaran dengan ikon robot (tanpa bintang atau label visual) dan dapat digeser dengan pointer/touch atau tombol panah saat fokus. Ukurannya dapat diubah 40–96 px dari tepi kanan-bawah atau dengan tombol `+`/`-` saat bubble difokuskan. Panel chat adalah floating window: geser melalui header, minimize ke bubble, maximize/restore, serta resize dari sudut kiri-atas atau kanan-bawah. Posisi dan ukuran tetap terjaga saat percakapan dirender ulang dan di-clamp pada visual viewport Android.
- Percakapan **Pertanyaan/Jawaban** disusun berurutan dalam satu alur. Layout satu kolom di panel sempit dan pasangan dua kolom saat panel cukup lebar melalui container query; keyboard, focus trap, live region, serta reduced motion/transparency tetap didukung.
- Asisten memakai provider serta API key yang sudah tersimpan di **Pengaturan → Smart Input & AI Money Asistent — Mesin AI**. Tidak ada API key kedua. Tanpa konfigurasi AI, chat meminta pengguna memasukkan API key dahulu; chat umum tidak lagi diam-diam memakai fallback lokal. Smart Input di beranda tetap memakai parser lokal offline.
- Pengguna dapat menanyakan finance secara umum, mencatat pemasukan, pengeluaran, utang, piutang, dan pelunasan, atau meminta ringkasan bulan ini. Pertanyaan finance umum, sapaan, dan developer/blog tetap berupa chat; respons provider yang salah bentuk tidak membuat preview transaksi. Contoh `gw abis jajan 20.000` diproses melalui schema Smart Input dan menunggu konfirmasi/edit di dalam panel sebelum disimpan.
- Input suara bahasa Indonesia tersedia di panel AI dengan Web Speech API yang sama dengan Smart Input. Setiap transaksi tetap menunggu konfirmasi. Pelunasan divalidasi ulang terhadap catatan yang masih belum lunas sebelum data diubah.
- Personalisasi mengenalkan MyWallet, developer **nodatanotdev**, dan ajakan kunjungi [blognodata.my.id](http://blognodata.my.id).
- Riwayat chat hanya berada di memori halaman. API key disamarkan dari pesan/error dan tidak diekspor; endpoint kustom dengan query credential juga dibersihkan saat ekspor JSON.
- Provider Gemini dan OpenAI-compatible memiliki jalur respons teks untuk chat bebas. Smart Input tetap menggunakan jalur JSON seperti sebelumnya.
- Modul logika berada di `source/ai-assistant.js`; regresi berada di `tests/ai-assistant.test.mjs`.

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
