# Aturan kerja tim Kurang Satu

- Jangan push langsung ke `main`. Kerjakan di cabang baru, lalu buka pull request. Pemilik yang menggabungkan.
- Satu pull request berisi satu perubahan terfokus, dengan penjelasan bahasa Indonesia yang sederhana.
- Jalankan `npm test` sebelum push. Tambah uji untuk perilaku baru.
- Perubahan database selalu berupa berkas migrasi baru di `supabase/migrations/`. Jangan mengubah migrasi yang sudah ada, dan jangan menjalankannya di Supabase tanpa persetujuan pemilik.
- Jangan menaruh kunci `secret`, `service_role`, password, atau data pemain di repo.
- Pertahankan gaya tampilan: tembok toska, kursi merah, lantai kuning, huruf Dela Gothic One dan Onest.
- Teks di layar memakai bahasa Indonesia santai dan jelas.
