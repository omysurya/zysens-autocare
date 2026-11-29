# Architecture & Technical Specifications

Dokumen arsitektur teknis sistem **ZySens Autocare** berdasarkan standar rekayasa perangkat lunak dan protokol diagnostik otomotif internasional (**SAE J1979** / **ISO 15031-5**).

---

## 1. Ikhtisar Arsitektur Sistem

ZySens Autocare dirancang dengan arsitektur berlapis (*layered architecture*) yang memisahkan logika komunikasi perangkat keras, perantara antarmuka asli (*native bridge*), dan antarmuka pengguna (*pure static frontend*).

```
+-------------------------------------------------------------+
|                      Frontend Layer                         |
|      Pure Static HTML5, Modern CSS, ES Modules (Vanilla)    |
|               (Zero Node.js / Zero npm Bundler)             |
+------------------------------+------------------------------+
                               | IPC (Tauri v2 Commands)
+------------------------------v------------------------------+
|                    Application / Bridge Layer               |
|            src-tauri (Rust Framework & OS Integration)      |
|  - Lifecycle Management (Window close graceful teardown)     |
|  - Async Worker Tokio Channel (BLE transport isolation)     |
|  - Multi-format Report Generator (TXT, CSV, XLSX)          |
+------------------------------+------------------------------+
                               | Rust Crate Dependency
+------------------------------v------------------------------+
|                     Core Diagnostic Engine                  |
|                 crates/obd-core (Pure Rust)                 |
|  - ELM327 AT Command State Machine & Timeout Manager        |
|  - SAE J1979 / ISO 15031-5 Mode Decoders (01,03,04,06,07,09)|
|  - Transport Abstraction (TCP, Serial, BLE, Mock/Demo)      |
+------------------------------+------------------------------+
                               | Hardware Bus / Protocol
+------------------------------v------------------------------+
|                Automotive Electronic Control Unit           |
|        CAN Bus (ISO 15765-4) / K-Line / J1850 PWM/VPW       |
+-------------------------------------------------------------+
```

---

## 2. Rincian Komponen Subsistem

### A. Core Engine (`crates/obd-core`)
Pustaka murni Rust tanpa ketergantungan antarmuka grafis:
- **`transport.rs`**: Trait abstraksi I/O byte-stream (`Transport`) dengan batas baca non-blocking pendek (50 ms) untuk menjamin penegakan deadline perintah yang presisi.
- **`elm.rs`**: Mesin penerjemah set perintah AT ELM327. Mengatur inisialisasi bus otomatis (`ATZ`, `ATE0`, `ATH0`, `ATSP0`), deteksi protokol, deteksi voltase suplai pin 16 OBD, serta pemetaan PID yang didukung melalui *bitmask chaining* (`0100` → `0120` → `0140`).
- **`pid.rs`**: Parser decoding nilai sensor Mode 01 berbasis formula presisi standar SAE J1979 (RPM, Speed, ECT, MAP, MAF, O2, Fuel Trim, Equivalence Ratio, dsb).
- **`dtc.rs`**: Ekstraksi dan pengelompokan kode gangguan diagnostik Mode 03 (*Stored*), Mode 07 (*Pending*), dan Mode 0A (*Permanent*).
- **`probe.rs`**: Pemindaian otomatis port serial lokal pada berbagai baud rate standar (38400, 9600, 115200, 57600) untuk mendeteksi adapter aktif secara otomatis.
- **`demo.rs`**: Generator telemetri dan adapter simulasi virtual untuk pengujian komprehensif tanpa perangkat keras.

### B. Desktop Native Bridge (`src-tauri`)
Lapisan pengintegrasi sistem operasi berbasis Tauri v2:
- **Worker Thread BLE Terisolasi**: `tauri-plugin-blec` dijalankan pada thread pekerja mandiri dengan runtime Tokio terisolasi untuk mencegah *nested runtime deadlock* pada pemanggilan perintah IPC asinkron.
- **Manajemen Siklus Hidup (*Window Lifecycle*)**: Menggunakan hook `WindowEvent::CloseRequested` untuk memastikan pelepasan mutex koneksi perangkat keras secara instan saat aplikasi ditutup, mencegah port serial atau socket TCP tertahan dalam status terkunci di level sistem operasi.
- **Ekspor Data Mandiri (`export.rs`)**: Pembuatan buku kerja Excel (*real XLSX workbook*) multi-lembar (Vehicle, ECU, PIDs, DTCs, Sensors, Analysis, Mode06) menggunakan crate native `rust_xlsxwriter` tanpa ketergantungan runtime eksternal.

### C. Antarmuka Statis (`ui/`)
Antarmuka pengguna berbasis standar web modern murni:
- **Zero Node.js/npm Footprint**: Tauri langsung memuat berkas statis dari direktori `ui/` tanpa proses kompilasi bundler eksternal, menghasilkan jejak memori yang sangat hemat dan waktu peluncuran sub-detik.
- **Rendering Berperforma Tinggi**: Visualisasi instrumen ukur (Gauge RPM dan grafik telemetri riwayat) memanfaatkan canvas rendering berbasis akselerasi grafis native 60 FPS.

---

## 3. Protokol & Standar Diagnostik yang Diimplementasikan

| Mode Diagnostik | Standar Acuan | Deskripsi & Implementasi |
| --- | --- | --- |
| **Mode 01** | SAE J1979 | Pembacaan data telemetri langsung (*live sensor telemetry*) ~45 PID standar. |
| **Mode 03** | SAE J2012 | Pembacaan kode gangguan emisi tersimpan (*Stored DTCs*). |
| **Mode 04** | SAE J1979 | Pembersihan memori DTC dan reset status lampu MIL (eksekusi hanya dengan konfirmasi eksplisit pengguna). |
| **Mode 06** | ISO 15031-5 | Pembacaan hasil uji monitor on-board (*on-board diagnostic test results for specific monitored systems*). |
| **Mode 07** | SAE J1979 | Pembacaan kode gangguan siklus berjalan (*Pending DTCs / continuous monitor*). |
| **Mode 09** | SAE J1979 | Identifikasi informasi kendaraan: PID `02` (VIN 17 karakter) dan PID `04` (Calibration ID / ECU Part Number). |
| **Mode 0A** | SAE J1979 | Pembacaan kode gangguan permanen yang tidak dapat dihapus sebelum siklus perbaikan diverifikasi ECU (*Permanent DTCs*). |

---

## 4. Logika Diagnostik & Analisis Korelasi

### A. Penilaian Mandiri Kesehatan ECU (*ECU Self-Health Assessment*)
Algoritma evaluasi mandiri kondisi kelistrikan dan integritas modul kontrol (`assessEcuCondition`):
1. **Stabilitas Rel Tegangan**:
   - `11.8V - 14.8V`: Status **OK** (Sistem pengisian alternator dan baterai prima).
   - `11.2V - 11.7V` atau `14.9V - 15.3V`: Status **WATCH** (Fluktuasi tegangan mendekati ambang batas).
   - `< 11.2V` atau `> 15.3V`: Status **SERVICE** (Kritis: risiko kegagalan IC modul atau overcharging).
2. **Status Permintaan MIL**: Pemantauan bit bendera permintaan lampu MIL aktif dari byte status Mode 01 PID 01.
3. **Beban Memori DTC**: Pengukuran densitas kode kesalahan (0 = Bersih, 1–2 = Beban Ringan, >2 = Beban Berat).
4. **Integritas Komunikasi**: Pengujian keutuhan frame transmisi data serial/CAN tanpa *packet drop*.
5. **Garansi 100% Read-Only Safety**: Membatasi komunikasi pada instruksi query pasif sehingga terbebas dari risiko penulisan peta memori (*bricking*) ECU.

### B. Deteksi Anomali Lintas Sensor (*Cross-Sensor Correlation Engine*)
Fungsi `detectAnomalies(values, context)` mengevaluasi rasionalitas fisik parameter secara simultan:
- **Deteksi Sinyal Macet & Out-of-Range**: Verifikasi batas fisik ECT (-40°C hingga 135°C), voltase (8V hingga 17V), RPM (0 hingga 8500 RPM), dan TPS (0% hingga 100%).
- **Inkonsistensi Kecepatan & Putaran Mesin**: Peringatan korelasi saat Speed > 30 km/jam namun RPM terbaca 0 (indikasi *engine stall* saat meluncur atau gangguan sinyal VSS).
- **Inkonsistensi Aliran Udara & Beban**: Beban MAF > 15 g/s saat putaran idle dan throttle tertutup (0%) mengindikasikan kebocoran intake masif pasca-sensor atau korsleting internal MAF.
- **Hilangnya Kevakuman Manifold**: MAP terbaca 0 kPa saat mesin menyala (RPM > 700) mendeteksi selang vakum sensor terlepas atau putus jalur sirkuit.
- **Disparitas Termal Janggal**: ECT dingin (< 30°C) bersamaan dengan suhu oli mesin tinggi (> 90°C) mengindikasikan ketidaksinkronan sensor temperatur.

### C. Algoritma Indeks Kerusakan & Kesehatan Sistem
Fungsi `calculateDamageScore` menghitung status kesehatan (0–100%) secara kuantitatif:
$$\text{Damage Score} = \sum (\text{Replace} \times 25) + \sum (\text{Service} \times 10) + \sum (\text{Watch} \times 3) + \min(40, \text{DTC} \times 10) + (\text{MIL} \times 15)$$
$$\text{Health Score} = 100 - \min(100, \text{Damage Score})$$

---

## 5. Matriks Kompatibilitas Perangkat Keras & Media Koneksi

| Chipset Controller | Interface Media | Baud Rate / Parameter | Penanganan Platform |
| --- | --- | --- | --- |
| **Genuine ELM327 / STN Family** | Bluetooth Classic (SPP) | 38400 / 115200 bps | Di-pairing melalui Bluetooth OS; terbaca sebagai virtual serial port pada desktop. |
| **BLE UART Modules** | Bluetooth Low Energy | UUID FFE0/FFE1, FFF0/FFF1, Nordic 6E400001 | Didukung langsung secara native di macOS, Windows, Linux, dan iOS/Android. |
| **USB Serial Bridges (FTDI, CP210x, CH34x)** | USB CDC / Virtual COM | 38400, 115200, 9600 | Driver bawaan (CDC-ACM/FTDI) atau driver OEM terpasang di sistem operasi host. |
| **Wi-Fi ELM327 Bridges** | IEEE 802.11b/g (TCP Socket) | IP default `192.168.0.10:35000` | Komunikasi socket TCP stream langsung dengan timeout 3 detik per transaksi. |

---

## 6. Prosedur Pembangunan & Kompilasi

### Kompilasi Binary Rilis Mandiri (macOS / Linux / Windows)
```bash
# Kompilasi backend Tauri teroptimasi penuh:
cargo build --release --manifest-path src-tauri/Cargo.toml
```

### Eksekusi Pengujian Otomatis
```bash
# Menjalankan seluruh rangkaian unit test engine diagnostik:
cargo test -p obd-core --lib -- --skip tcp_transport_round_trip
```

### Otomasi CI/CD Multi-Platform
Pembangunan paket rilis lintas sistem operasi dikelola otomatis via GitHub Actions (`.github/workflows/release.yml`) menggunakan build matrix:
- **macOS (Apple Silicon & Intel)**: Kompilasi binary native universal.
- **Linux (Ubuntu 22.04 LTS)**: Kompilasi terintegrasi dengan dependensi WebKit2GTK 4.1 dan GTK3.
- **Windows (x64 MSVC)**: Kompilasi binary executable mandiri dengan integrasi runtime WebView2.

---

## 7. Standar Kepercayaan & Keamanan Sistem Operasi (*OS Trust Standards*)

Agar aplikasi dan installer tidak ditandai sebagai program yang mencurigakan (*untrusted application / false positive*) oleh sistem keamanan modern (Apple Gatekeeper, Windows Defender SmartScreen, dan Linux Package Managers), konfigurasi paket telah diselaraskan dengan standar industri global:

### A. macOS (Apple Gatekeeper & Notarization Compliance)
- **Hardened Runtime**: Diaktifkan secara bawaan (`bundle.macOS.hardenedRuntime: true`) untuk memenuhi persyaratan keamanan macOS 10.15+.
- **Entitlements Terverifikasi (`src-tauri/Entitlements.plist`)**:
  - `com.apple.security.network.client`: Akses komunikasi socket TCP ke adapter Wi-Fi.
  - `com.apple.security.device.bluetooth`: Izin akses modul Bluetooth LE dan Bluetooth SPP.
  - `com.apple.security.device.serial` & `usb`: Izin akses port virtual serial converter.
  - `com.apple.security.files.user-selected.read-write`: Izin penyimpanan berkas laporan hasil ekspor.
- **Deklarasi Izin Info.plist**: Menyediakan string deskripsi transparan untuk `NSBluetoothAlwaysUsageDescription`, `NSBluetoothPeripheralUsageDescription`, dan `NSLocalNetworkUsageDescription`.

### B. Windows (Microsoft SmartScreen & UAC Mitigation)
- **NSIS `currentUser` Mode**: Installer dikonfigurasi untuk pemasangan per-user (`%LOCALAPPDATA%\Programs`) tanpa meminta eskalasi Administrator (*UAC elevation prompt*). Pemasangan non-elevated meminimalkan resistensi reputasi pada Windows Defender SmartScreen.
- **Metadata PE Binary Lengkap**: Header binary disematkan informasi resmi:
  - `Publisher`: "ZySens Autocare"
  - `LegalCopyright`: "Copyright © 2024-2026 ZySens Autocare"
  - `FileDescription`: "ZySens Autocare — multi-vehicle OBD-II diagnostic tool"
  - `Version`: `1.0.0`
  - Ikon resolusi tinggi berformat `.ico` multi-layer (16x16 hingga 256x256).
- **Manifest `asInvoker`**: Menolak eksekusi administratif yang tidak dibutuhkan, menjamin eksekusi aman di lingkungan korporat maupun personal.

### C. Linux (Freedesktop & Package Manager Compliance)
- **Debian Control Dependencies**: Menyatakan pustaka bersama (*shared libraries*) resmi sistem operasi (`libwebkit2gtk-4.1-0`, `libgtk-3-0`, `libayatana-appindicator3-1`, `librsvg2-common`) sehingga instalasi via `apt` atau `dpkg` berjalan mulus tanpa konflik pustaka usang.
- **Standar Kategori XDG**: Didaftarkan ke kategori `Utility;Engineering;Automotive;` pada desktop entry `.desktop`.
