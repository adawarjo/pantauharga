# PantauHarga Kabupaten Pekalongan

Dashboard pemantauan harga kebutuhan pokok dengan sumber utama [SP2KP Kemendag](https://sp2kp.kemendag.go.id/).

## Fitur
- Dashboard harga dan ringkasan perubahan.
- Pencarian dan filter komoditas.
- Grafik riwayat hingga 90 hari (setelah data harian terkumpul).
- Ekspor CSV.
- GitHub Actions terjadwal setiap hari pukul 08.30 WIB.
- Tidak menggunakan data dummy: data kosong ditampilkan sebagai belum tersedia.

## Struktur
```text
.
├── index.html
├── assets/app.js
├── assets/style.css
├── data/latest.json
├── scripts/scrape_sp2kp.py
├── .github/workflows/update-data.yml
└── requirements.txt
```

## Deploy GitHub Pages
1. Buka **Settings → Pages**.
2. Pilih **Deploy from a branch**, branch `main`, folder `/ (root)`.
3. Simpan. Situs akan tersedia di `https://adawarjo.github.io/pantauharga/`.

## Pembaruan otomatis
Workflow berjalan setiap hari pukul 08.30 WIB dan dapat dijalankan manual melalui tab Actions. Pastikan **Settings → Actions → General → Workflow permissions** mengizinkan read/write.

## Catatan integrasi sumber
SP2KP adalah sistem pengumpulan dan pelaporan harga/stok harian. Portal publik tidak menyediakan API publik terdokumentasi yang dapat diasumsikan stabil. Scraper Playwright ini adalah adaptor awal yang mencoba memilih opsi tepat **Kabupaten Pekalongan** dan membaca tabel. Jika portal memerlukan alur tambahan atau memakai komponen non-HTML, parser perlu disesuaikan berdasarkan screenshot dan network request aktual. Jangan mengubah filter menjadi Kota Pekalongan.

## Lisensi
MIT


## Database historis JSON
- `data/latest.json`: snapshot harga terakhir.
- `data/history.json`: arsip per tanggal/komoditas/pasar.
- Periode yang diminta: 1 November 2026 sampai 2 Desember 2026.
- Arsip saat ini baru dibuat sebagai struktur kosong. Riwayat lama tidak dapat diisi dari data harian yang belum pernah direkam.
- Scraper otomatis menambahkan catatan pada hari ketika data berhasil dibaca. Untuk mengisi tanggal lampau, impor ekspor resmi SP2KP (jika tersedia) dan jangan membuat harga estimasi.
- Dashboard membaca riwayat dari `data/history.json`.
- Jika tersedia ekspor CSV resmi SP2KP, impor dengan `python scripts/import_history_csv.py ekspor_sp2kp.csv` (header minimal: `tanggal,komoditas,harga`; kolom `wilayah` harus menunjukkan Kabupaten Pekalongan).

