## ZySens Autocare v1.0.2: Lebih Banyak Mobil, Motor, dan Tampilan Lebih Rapi

Pembaruan ini membuat aplikasi bisa membaca lebih banyak jenis kendaraan, termasuk motor, mobil lama, dan mobil hybrid/listrik. Tampilan dan penjelasan juga dibuat lebih mudah dipahami.

### Yang Baru
- **Dukung motor:** pilih jenis kendaraan (mobil atau motor). Tampilan RPM menyesuaikan skala motor.
- **Mobil lama makin banyak yang bisa dibaca:** dukungan untuk mobil Jepang (JOBD) dan mobil keluaran lama, termasuk adapter ELM327 dengan firmware lama.
- **Mobil hybrid dan listrik:** aplikasi mengenali jenis penggerak dan menampilkan data baterai tegangan tinggi serta kode gangguan khusus hybrid/EV.
- **Data saat gangguan terjadi (Freeze Frame):** lihat kondisi mobil tepat ketika lampu *Check Engine* menyala. Data ini juga ikut tersimpan di laporan.
- **Standar OBD tampil lengkap:** aplikasi menunjukkan standar yang dipakai mobil Anda (misalnya EOBD, KOBD, IOBD, OBDBr).
- **Lebih banyak data sensor:** sensor tambahan ikut terbaca. Jika satu sensor gagal dibaca, sensor lain tetap berjalan.
- **Ikon dan animasi sensor baru:** setiap jenis sensor punya ikon dan gerak sendiri, jadi lebih mudah dikenali.
- **Tombol Demo Mobil dan Demo Motor:** coba aplikasi tanpa kendaraan. Tab terkunci sampai Anda terhubung.
- **Donasi sesuai wilayah:** pengguna di Indonesia diarahkan ke Saweria. Pengguna di luar Indonesia diarahkan ke PayPal.

### Perbaikan
- **Kode gangguan lebih akurat:** kode gangguan pada mobil dengan jaringan CAN kini terbaca benar, termasuk kode yang jumlahnya banyak.
- **Kode gangguan mobil lama tidak lagi gagal terbaca.**
- **Tombol Donasi** kini membuka halaman Saweria dengan benar.
- **Penjelasan Indonesia dan Inggris** ditulis ulang dengan kalimat lebih singkat dan jelas.
- **Judul jendela dan subjudul** tidak lagi menampilkan data mesin sebelum Anda terhubung.
- **Layar kosong** kini menampilkan teks yang jelas.
- **Tampilan lebih rapi:** warna lebih netral, teks lebih mudah dibaca, tombol dan pilihan koneksi diberi ikon, serta tata letak menyesuaikan ukuran jendela.

### Cara Menghubungkan
Mendukung adapter ELM327 lewat **Bluetooth LE**, **Wi-Fi**, dan **kabel USB**. Tersedia juga **mode demo** untuk mencoba aplikasi tanpa kendaraan.

### Aman & Privat
- Aplikasi hanya **membaca** data kendaraan dan tidak mengubah pengaturan komputer kendaraan (ECU).
- Data kendaraan diproses di perangkat Anda dan tidak dikirim ke internet. Satu-satunya koneksi internet adalah pengecekan pembaruan aplikasi.

### Unduh
| Perangkat | Berkas |
| --- | --- |
| Mac (Apple Silicon & Intel) | `.dmg` |
| Windows | `.exe` (installer) |
| Linux | `.AppImage` atau `.deb` |

Pengguna versi sebelumnya akan mendapat pemberitahuan pembaruan di dalam aplikasi.

### Catatan Pemasangan
Rilis ini belum memakai tanda tangan pengembang berbayar, jadi sistem mungkin menampilkan peringatan saat pertama dibuka:
- **Mac:** klik kanan aplikasi, pilih **Buka**, lalu konfirmasi **Buka** sekali.
- **Windows:** pada layar SmartScreen, klik **Informasi lebih lanjut**, lalu **Tetap jalankan**.
