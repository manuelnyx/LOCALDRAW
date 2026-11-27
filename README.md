# Lucky Draw Modern System

Aplikasi undian acara modern berbasis arsitektur **Offline-First Local Cache (IndexedDB)**. Seluruh data event, peserta, konfigurasi hadiah, dan riwayat pemenang disimpan langsung di penyimpanan lokal browser perangkat operator—sehingga sistem berjalan **100% lancar tanpa memerlukan server database eksternal maupun koneksi internet**.

---

## Fitur Utama

1. **Offline-First Local Cache Infrastructure:** Menggunakan IndexedDB (`Dexie.js`) di perangkat lokal. Tidak ada risiko gagal koneksi database saat acara berlangsung.
2. **Tiered Reward & Batch Drawing:** Konfigurasi hadiah lengkap dengan kategori (*Grand Prize*, *Major Prize*, *Regular / Doorprize*), total kuota pemenang, deskripsi/sponsor, dan jumlah penarikan per putaran (*batch size*).
3. **Smart Attendance & Auto-Redraw:** Verifikasi pemenang secara langsung (*Present* / *Absent*). Jika ada peserta yang tidak hadir, sistem hanya mengundi ulang sejumlah slot yang belum terisi.
4. **Dual-Screen Synchronized Control:** Panel Admin berfungsi sebagai *remote control* yang tersinkronisasi secara *real-time* (`BroadcastChannel`) dengan Layar Publik di proyektor/TV LED, dilengkapi tombol **Fullscreen** satu klik.
5. **Import & Export Excel/CSV:** Mendukung import daftar peserta dari `.xlsx` / `.csv` serta export laporan pemenang ke Excel/CSV dan backup JSON penuh.

---

## Menjalankan Aplikasi

```bash
npm install
npm run dev
```

Buka `http://localhost:3000` di browser untuk melihat Landing Page **Lucky Draw Modern System**, lalu masuk ke **Control Panel Admin** (`/admin`).
