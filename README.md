# SainsLab G2C
Website IPA Getaran, Gelombang, dan Cahaya — versi sumber animasi.

## Menjalankan
Buka folder ini di VS Code, lalu gunakan Live Server pada index.html. Jangan memindahkan index.html sendiri tanpa folder pendukung.

## Struktur
- index.html: markup dan payload JSON Battle Quiz (iframe srcdoc).
- css/: 29 stylesheet sesuai urutan asli.
- js/: 13 script sesuai urutan asli; sebagian HTML dinamis tetap berada dalam JavaScript.
- assets/: gambar, GIF, audio dan video bawaan (82 berkas unik).
- asset-manifest.json: daftar aset dan checksum.
- vercel.json: konfigurasi situs statis.

## GitHub dan Vercel
Buat repository kosong di GitHub. Jalankan dari folder ini:
```
git init
git add .
git commit -m "Initial SainsLab G2C"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```
Di Vercel, import repository tersebut, pilih Framework Preset Other, root directory folder yang berisi index.html, tanpa build command, output directory `.` jika diminta, lalu Deploy.

## Batasan penting
Ini adalah versi frontend statis. Akun, nilai, kelompok, pengaturan dan sumber animasi menggunakan localStorage pada browser masing-masing. Tidak ada database bersama atau autentikasi server. Akun guru bawaan dan kata sandinya terlihat di kode JavaScript; jangan gunakan untuk data siswa sungguhan sebelum autentikasi dan database aman diterapkan. Data lokal lama tidak otomatis pindah ke domain Vercel. Pastikan izin/lisensi semua media sebelum publikasi, termasuk musik dan video. Tidak ada kunci layanan baru yang ditambahkan.

## Pemeriksaan
Seluruh 13 file JavaScript lolos node --check. Pengujian browser melalui server lokal terblokir oleh lingkungan pengujian; fungsi lengkap belum diverifikasi. Aset data URI base64 statis diekstrak tanpa mengubah byte asli; data URI SVG dinamis tetap di kode. Urutan script dan stylesheet dipertahankan.
