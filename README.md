# Kurang Satu

Tempat mencari teman mabar: profil gamer, lobby dengan kursi per role, skuad, dan ajakan main.

## Isi repo

| Bagian | Isi |
|---|---|
| `index.html` | Seluruh tampilan dan alur aplikasi |
| `js/penghubung.js` | Penghubung ke Supabase, termasuk masuk dan daftar |
| `js/config.js` | URL proyek dan kunci *publishable* Supabase |
| `supabase/migrations/` | Tabel dan aturan akses database |
| `tes/` | Uji database dan alur dua pemain |

## Menjalankan

Tanpa isi di `js/config.js`, situs berjalan di mode coba dan data hanya tersimpan di perangkat.

```bash
npm install
npm test
npx serve .
```

## Aturan data

- Pemain harus masuk untuk membaca data pemain lain, dan hanya bisa mengubah datanya sendiri.
- ID dan link lobby hanya terbaca oleh tuan rumah dan pemain yang duduk.
- Urutan kursi memakai jam server.
- Daftar pemain yang disembunyikan hanya terbaca pemiliknya.

## Sebelum rilis umum

- Pasang SMTP sendiri di Supabase. Email bawaannya hanya dikirim ke anggota tim proyek.
- Isi *Site URL* dan *Redirect URLs* di pengaturan Auth sesuai alamat hosting.
- Tambahkan akun pengelola ke tabel `pengelola` lewat SQL Editor.
