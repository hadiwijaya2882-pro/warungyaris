# Memasang sinkron cloud (Supabase)

Aplikasi tetap jalan tanpa cloud. Sinkron hanya dibutuhkan kalau warung memakai lebih dari satu HP/tablet, atau ingin data aman di luar perangkat.

## 1. Buat tabel (sekali saja)
1. Buka project Supabase Anda, menu **SQL Editor** > **New query**.
2. Tempel seluruh isi `supabase/schema.sql`, tekan **Run**. Harus muncul "Success. No rows returned".
   Berkas ini aman dijalankan ulang.

## 2. Atur login email
Menu **Authentication** > **Sign In / Providers** > **Email**: pastikan aktif.

Pilih salah satu:
- **Paling cepat**: matikan **Confirm email**. Akun toko langsung bisa dipakai setelah dibuat.
- **Lebih aman**: biarkan Confirm email menyala. Setelah menekan "Buat akun toko", buka email dari Supabase dan klik tautannya, lalu tekan **Masuk** di aplikasi.
  Atur **Authentication** > **URL Configuration** > **Site URL** ke alamat aplikasi Anda (mis. `https://yaris.netlify.app`), supaya tautan konfirmasi membuka aplikasi.

## 3. Pasang aplikasi di https
Unggah seluruh folder ke hosting statis gratis (Netlify, GitHub Pages, Cloudflare Pages). Https juga dibutuhkan untuk kamera.

## 4. Masuk di setiap perangkat
Halaman **Data** > **Sinkron cloud**:
- Perangkat pertama: isi email & kata sandi (minimal 6 karakter), tekan **Buat akun toko**.
- Perangkat lain: email & kata sandi yang SAMA, tekan **Masuk**.
- Kalau perangkat masih berisi data contoh bawaan, aplikasi menawarkan untuk mengosongkannya dulu.

Status sinkron tampil di panel itu dan di bawah menu samping (desktop).

## Yang perlu diketahui
- **Kunci**: aplikasi memakai *publishable key* (`sb_publishable_...`). Kunci ini memang untuk aplikasi browser; data dilindungi Row Level Security, jadi tanpa login tidak ada yang bisa dibaca. **Jangan pernah** menaruh *secret key* (`sb_secret_...`) atau `service_role` di aplikasi.
- **Offline**: semua perubahan disimpan di perangkat dan dikirim otomatis saat internet kembali.
- **Kapan sinkron**: saat aplikasi dibuka, 2 detik setelah ada perubahan, tiap 30 detik, dan saat internet kembali. Tombol "Sinkron sekarang" untuk memaksa.
- **Konflik**: per rekaman, yang terakhir diubah menang. Penjualan, belanja, dan riwayat kasbon selalu rekaman baru, jadi tidak pernah saling menimpa; stok dihitung dari pergerakan sehingga sama di semua perangkat.
  Batasannya: bila dua perangkat mengubah DATA BARANG yang sama (mis. satu mengganti nama, satu mengganti harga) sebelum sempat sinkron, perubahan yang terakhir menimpa seluruh data barang itu.
- **Shift** milik perangkat masing-masing: shift yang dibuka di kasir A tidak menjadi shift aktif di kasir B, tapi riwayatnya terlihat di Laporan semua perangkat.
- **Server lain**: alamat & kunci bisa diganti di "Pengaturan server" (harus https).
