# ZySens Autocare

Aplikasi diagnostik OBD-II multi-kendaraan berkinerja tinggi berbasis Rust (Tauri v2) dan antarmuka web statis (Vanilla HTML5, CSS, dan ES Modules) tanpa dependensi Node.js/npm.

Kompatibilitas kendaraan didasarkan pada standar protokol OBD-II SAE J1979 / ISO 15031-5. Informasi merk, model, tahun rilis, dan tipe mesin dikenali otomatis melalui decoding VIN (Vehicle Identification Number) atau profil manual, tanpa hardcode pada codebase.

---

## Dukungan Platform & Media Komunikasi

| Platform | BLE (Bluetooth 4.0+) | Wi-Fi (TCP) | USB / Serial | Bluetooth Classic (SPP) |
| --- | --- | --- | --- | --- |
| **macOS** | Ya | Ya | Ya | Ya (pairing via Bluetooth OS) |
| **Linux** | Ya | Ya | Ya | Ya (pairing via Bluetooth OS) |
| **Windows** | Ya | Ya | Ya | Ya (pairing via Bluetooth OS) |
| **iPad / iOS** | Ya | Ya | Tidak (batasan sandbox OS) | Tidak (iOS tidak mendukung SPP pihak ketiga) |
| **Android** | Ya | Ya | Ya (via USB OTG) | Direncanakan |

---

## Adapter & Chipset yang Didukung

Aplikasi ini menggunakan koneksi standar berbasis set perintah AT ELM327. Kompatibilitas ditentukan oleh kemampuan adapter dalam merespons instruksi standar (`ATZ`, `ATE0`, `ATH0`, `ATSP0`, `0100`, dan seterusnya), bukan merk dagang adapter.

| Chipset / Modul | Media Koneksi | Status Kompatibilitas |
| --- | --- | --- |
| **ELM327 v1.5 / v2.1** (termasuk clone berkualitas) | BLE, Wi-Fi, Bluetooth Classic, USB | Kompatibel penuh |
| **STN1110 / STN2120** (OBDLink SX, MX, EX) | USB, Bluetooth | Kompatibel (emulasi ELM327) |
| **CH340 / CH341 / CH9102** | Kabel USB | Kompatibel di desktop (perlu driver OS) |
| **CP2102 / CP2105** (Silicon Labs) | Kabel USB | Kompatibel di desktop (perlu driver OS) |
| **FT232R / FT231X** (FTDI) | Kabel USB | Kompatibel langsung di desktop |
| **PL2303** (Prolific) | Kabel USB | Kompatibel di desktop (perlu driver OS) |
| **CDC-ACM** (ESP32, Arduino, STM32 Virtual COM) | Kabel USB | Kompatibel langsung |
| **HC-05 / HC-06 / BC417** (SPP) | Bluetooth Classic | Kompatibel di desktop setelah pairing di OS |
| **BLE Service** (FFE0/FFE1, FFF0/FFF1, Nordic UART 6E400001) | BLE 4.0 / 5.0 | Kompatibel penuh |
| **ESP8266 / ESP32 ELM327** | Wi-Fi TCP | Kompatibel (default IP `192.168.0.10:35000`) |

> [!NOTE]
> Istilah "OBD-III" yang beredar di pasaran bukan standar resmi otomotif melainkan adapter OBD-II biasa dengan label pemasaran. Selama adapter mendukung perintah AT ELM327 standar, perangkat dapat terhubung dengan baik.

---

## Fitur Utama

### 1. Telemetri Real-Time & Gauge Dinamis
- Visualisasi putaran mesin (RPM) analog/digital responsif dengan redline otomatis sesuai karakter mesin.
- Monitoring kecepatan kendaraan (Speedometer), temperatur cairan pendingin (Coolant Temp / ECT), tegangan modul kontrol ECU, beban mesin (Engine Load), dan posisi katup throttle.
- Grafik riwayat telemetri real-time berbasis canvas rendering 60 FPS yang ringan.

### 2. Penilaian Mandiri Kesehatan ECU & Sistem (*ECU Self-Health*)
- **Stabilitas Rel Tegangan**: Monitoring kestabilan voltase aki dan alternator saat idle maupun beban tinggi (11.8V – 14.8V).
- **Status Permintaan MIL**: Pemantauan langsung status lampu Check Engine dari ECU mesin dan transmisi.
- **Beban Memori DTC**: Evaluasi jumlah kode gangguan aktif dalam memori flash ECU.
- **Integritas Komunikasi**: Verifikasi bus komunikasi CAN 100% bebas frame error.
- **100% Read-Only Safety**: Pengambilan data hanya menggunakan Mode pasif (Mode 01, 03, 06, 07, 09) yang aman tanpa risiko bricking pada ECU.

### 3. Deteksi Anomali & Skoring Kerusakan (*Cross-Sensor Correlation*)
- Pengecekan nilai ekstrem di luar batas fisik sensor (*out-of-range*).
- Analisis korelasi antar sensor:
  - Deteksi kendaraan melaju saat mesin mati (0 RPM dengan Speed > 0).
  - Lonjakan aliran udara MAF saat katup gas tertutup pada putaran idle.
  - Kehilangan kevakuman intake manifold (MAP) saat mesin hidup.
  - Disparitas janggal antara suhu coolant (ECT) dan suhu oli mesin (EOT).
- Perhitungan indeks kerusakan (0–100%) dan skor kesehatan kendaraan secara objektif.

### 4. Diagnostik DTC Komprehensif (Mode 03, 07, 0A, 04)
- Pembacaan kode kerusakan tersimpan (*Stored DTC*), pending (*Pending DTC*), dan permanen (*Permanent DTC*).
- Basis data penjelasan kerusakan dan rekomendasi perbaikan sesuai standar SAE J2012 / ISO 15031-6 (Powertrain, Chassis, Body, Network).
- Fungsi hapus DTC (Mode 04) dengan dialog konfirmasi aman.

### 5. Identifikasi ECU & Nomor Kalibrasi (Mode 09)
- Pembacaan nomor rangka kendaraan (VIN) otomatis via Mode 09 PID 02.
- Pembacaan Calibration ID / Part Number ECU via Mode 09 PID 04 (contoh: part number Denso Toyota `89663-0D010` untuk mesin 1NZ-FE).

### 6. Ekspor Laporan Diagnostik Multiformat
- Ekspor data identitas kendaraan, spesifikasi ECU, status PID aktif, riwayat DTC, analisis kesehatan komponen, dan data uji Mode 06 on-board monitor.
- Format yang didukung: **TXT** (teks rapi), **CSV** (spreadsheet), dan **XLSX** (buku kerja Microsoft Excel dengan 7 lembar kerja terpisah).
- Proteksi graceful: jika koneksi adapter terputus di tengah proses ekspor, snapshot data terakhir tetap tersimpan aman tanpa kegagalan file.

---

## Catatan Kompatibilitas Khusus

### iPad / iOS (Batasan Bluetooth Classic)
Adapter mini ELM327 Bluetooth murah umumnya menggunakan **Bluetooth Classic SPP (Serial Port Profile)**. Sistem operasi Apple iOS/iPadOS membatasi akses SPP bagi aplikasi pihak ketiga tanpa sertifikasi MFi. 

- **Solusi untuk iPad / iPhone**: Gunakan adapter ELM327 **BLE 4.0** (contoh: Vgate iCar Pro BLE, Veepeak BLE, OBDLink CX) atau adapter berbasis **Wi-Fi**.
- **Desktop (macOS / Linux / Windows)**: Adapter Bluetooth Classic SPP dapat digunakan setelah proses pairing manual di menu Bluetooth sistem operasi.

---

## Arsitektur Sistem

```
crates/obd-core/   -> Pustaka logika OBD-II murni: parser byte-level, ELM327 engine, PID decoder, DTC engine.
src-tauri/         -> Tauri v2 native bridge, window lifecycle, thread worker BLE, dan export generator.
ui/                -> Antarmuka statis murni: Vanilla HTML5, CSS modern, dan JavaScript ES Modules.
```

- **Zero Node.js Runtime/Build**: Tauri langsung menyematkan aset statis dari direktori `ui/` tanpa langkah bundler (Vite/Webpack) dan tanpa dependensi `node_modules`.
- **Graceful Lifecycle**: Penutupan jendela aplikasi maupun navigasi halaman secara otomatis melepas port serial, koneksi BLE, dan socket TCP tanpa mengunci port sistem operasi.
- **Pesan Kesalahan Bersih**: Tidak ada kebocoran stack trace, kode error mentah sistem operasi, atau internal codebase kepada pengguna.

---

## Panduan Kompilasi & Menjalankan

### Prasyarat
- **Rust stable** (instal via `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`)
- Toolchain desktop native (Xcode Command Line Tools di macOS, build-essential di Linux, MSVC di Windows).

### Menjalankan dalam Mode Pengembangan
```bash
# Jalankan aplikasi desktop langsung:
cargo run --manifest-path src-tauri/Cargo.toml
```

### Menjalankan Unit Test
```bash
# Uji seluruh modul logika OBD:
cargo test -p obd-core --lib -- --skip tcp_transport_round_trip
```

### Build Binary Rilis (Standalone)
```bash
# Kompilasi binary rilis teroptimasi:
cargo build --release --manifest-path src-tauri/Cargo.toml

# Binary keluaran tersedia di:
# target/release/zysens-autocare
```

---

## Panduan Penggunaan

1. Pasang adapter OBD-II pada port DLC kendaraan (biasanya di bawah dashboard sisi pengemudi).
2. Putar kunci kontak ke posisi **ON** (mesin boleh menyala atau mati).
3. Buka aplikasi ZySens Autocare, klik tombol **Hubungkan**, lalu pilih tipe koneksi:
   - **Bluetooth**: Pindai dan pilih adapter BLE yang terdeteksi.
   - **Wi-Fi**: Hubungkan koneksi Wi-Fi PC/laptop ke hotspot adapter, lalu masukkan IP dan port (default: `192.168.0.10:35000`).
   - **Serial**: Pilih port serial hasil pairing USB atau Bluetooth Classic (misal: `/dev/cu.OBDII` di macOS atau `COM3` di Windows).
   - **Demo**: Simulasi penuh ECU dan telemetri dinamis tanpa perlu adapter fisik.
4. Dashboard akan langsung menampilkan putaran mesin, kecepatan, temperatur, voltase, serta data sensor aktif.
5. Gunakan tab **Kendaraan** untuk melihat profil ECU, nomor kalibrasi, dan melakukan ekspor laporan.
6. Gunakan tab **Diagnostik** untuk memindai dan membaca kode DTC secara mendalam.

---

## Lisensi & Keamanan
Aplikasi ini hanya membaca data diagnostik standar kendaraan dan tidak melakukan penulisan parameter ECU di luar perintah pembersihan DTC (Mode 04) standar SAE J1979. Tidak ada data kendaraan yang dikirimkan ke server eksternal; seluruh pemrosesan dan penyimpanan dilakukan secara lokal di perangkat Anda.
