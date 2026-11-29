# ZySens Autocare

Pembaca OBD-II multi-kendaraan, memakai adapter ELM327. Backend Rust (Tauri v2),
frontend TypeScript. Nama produk: ZySens Autocare. Merk, tipe, tahun, dan kode
mesin diambil dari profil kendaraan atau VIN, bukan ditanam di kode.

## Platform

| Platform | BLE | Wi-Fi TCP | Kabel USB / serial | Bluetooth Classic (SPP) |
| --- | --- | --- | --- | --- |
| Android | ya | ya | belum (butuh jembatan USB host) | belum |
| iPad / iOS | ya | ya | tidak (tidak ada API OS) | tidak (tidak ada API OS) |
| macOS | ya | ya | ya | ya (pairing di OS) |
| Linux | ya | ya | ya | ya (pairing di OS) |
| Windows | ya | ya | ya | ya (pairing di OS) |

## Chip dan adapter pembaca

Aplikasi ini berbicara lewat perintah AT ELM327, jadi yang menentukan
kompatibilitas bukan nama produk, melainkan adapter itu menjawab perintah
`ATZ`, `ATI`, `0100`, dan seterusnya.

| Chip / modul | Media | Status |
| --- | --- | --- |
| ELM327 v1.5 / v2.1 (termasuk clone) | Bluetooth Classic, BLE, USB, Wi-Fi | ya |
| STN1110 / STN2120 (OBDLink SX, MX) | USB, Bluetooth | ya (perintah ELM327) |
| CH340 / CH341 / CH9102 | kabel USB | ya di desktop; butuh driver OS |
| CP2102 / CP2105 | kabel USB | ya di desktop; butuh driver OS |
| FT232R / FT231X | kabel USB | ya di desktop |
| PL2303 | kabel USB | ya di desktop; butuh driver OS |
| CDC-ACM (ESP32, Arduino, STM32 VCP) | kabel USB | ya di desktop |
| HC-05 / HC-06 / BC417 (SPP) | Bluetooth Classic | ya di desktop setelah pairing OS |
| FFE0/FFE1, FFF0/FFF1+FFF2 | BLE | ya |
| Nordic UART (6E400001) | BLE | ya |
| ESP8266 / ESP32 ELM327 Wi-Fi | Wi-Fi TCP | ya (default `192.168.0.10:35000`) |

Tidak ada standar OBD-III yang dipakai mobil produksi. Adapter yang dijual
dengan label "OBD3" umumnya adalah adapter OBD-II dengan command set ELM327;
selama ia menjawab perintah AT, aplikasi ini mendukungnya lewat salah satu
media di atas.

Tombol **Deteksi otomatis** pada tab Serial mencoba tiap port pada 38400,
9600, 115200, dan 57600 baud, lalu menampilkan banner adapter yang menjawab.
Kabel USB dengan chip CH340/CP2102/PL2303 perlu driver terpasang di macOS;
FTDI dan CDC-ACM umumnya sudah bawaan OS.

Kalau adapter menjawab tetapi ECU tidak (kontak mati), aplikasi tetap
terhubung ke adapter, menampilkan identitas dan tegangan, lalu tombol
**Coba lagi** muncul di dashboard setelah kontak dinyalakan.

## Bahasa

Tombol **EN/ID** di kanan atas mengganti seluruh antarmuka antara Bahasa
Indonesia dan English. Pilihan disimpan di localStorage. Deskripsi DTC dan
label PID juga ikut berganti bahasa.

Frontend mengirim pilihan itu ke backend lewat command `set_language`. Semua
pesan error dari koneksi, BLE, Wi-Fi, serial, DTC, dan ekspor — termasuk log
`stderr` — mengikuti bahasa yang sama. Core `obd-core` mengembalikan kode error
stabil (`ecu_no_response`, `adapter_timeout`, dan lain-lain); app menerjemahkannya
di `src-tauri/src/i18n.rs`. Untuk log sebelum frontend sempat mengirim bahasa,
pakai environment variable `ZYSENS_LANG=en` (default: English).

## Profil kendaraan dan VIN

Tab **Kendaraan** menyediakan daftar merk, tipe, dan tahun (1996–2026) untuk
berbagai pabrikan, plus input VIN 17 karakter dan kode mesin. VIN dikenali lewat
kode WMI (3 karakter pertama) dan tahun dari karakter ke-10. Kode mesin diisi
dari katalog merk/tipe bila tersedia dan bisa diubah manual. Kalau ECU mengirim
VIN, aplikasi mencoba mengisi profil otomatis.

Merk, tipe, tahun, dan mesin yang dipilih dipakai di judul jendela, sub-judul
aplikasi, gauge, pesan koneksi, dan laporan ekspor — tidak ada text kendaraan
yang ditanam tetap di antarmuka.

Kompatibilitas ECU ditentukan oleh protokol OBD-II standar (Mode 01/03/04/07/
0A/09), bukan oleh merk kendaraan. PID proprietary tiap pabrikan (misalnya
Toyota Mode 21) tidak dibaca, jadi profil merk hanya memengaruhi label dan
identifikasi, bukan kemampuan protokol.

## Sensor dan analisis kondisi

Tab **Sensor** menampilkan semua PID standar yang dilaporkan ECU, bukan hanya
beberapa PID utama. Data yang tidak punya formula di-decode disimpan sebagai
nilai hex mentah, jadi tetap ikut diekspor.

- Mode 01: ~45 PID standar (suhu, tegangan, fuel trim, MAF/MAP, O2, katalis,
  throttle/pedal, EVAP, torsi, odometer, dan lain-lain).
- Mode 03/07/0A: DTC tersimpan, pending, permanent.
- Mode 06: hasil monitor on-board (test ID) sebagai baris hex.
- Analisis: setiap pembacaan dibandingkan ambang batasnya dan diberi status
  **Normal / Pantau / Servis / Ganti**. Kode DTC yang diketahui也 diberi
  rekomendasi komponen (O2, MAF, busi/koil, katalis, EVAP, dan sebagainya).
  Kesimpulan akhir merangkum jumlah tiap status.

Akurasi analisis bergantung pada data standar OBD-II. PID proprietary pabrikan
(misalnya Toyota Mode 21) tidak dibaca, jadi tidak semua sensor khusus pabrikan
bisa dinilai. Status "Ganti" bersifat indikasi awal — tetap perlu diagnosis
langsung sebelum mengganti sparepart.

## Ekspor laporan

Tab **Kendaraan → Ekspor detail ECU** menyimpan identitas ECU, semua pembacaan
sensor, analisis kondisi, hasil Mode 06, dan DTC ke file `.txt`, `.csv`, atau
`.xlsx`. Workbook XLSX berisi tujuh sheet: Vehicle, ECU, PIDs, DTCs, Sensors,
Analysis, Mode06. Lokasi file dipilih lewat dialog sistem native.

## Penting: Bluetooth Classic tidak jalan di iPad

ELM327 "mini" Bluetooth yang umum dijual memakai **Bluetooth Classic SPP**.
iOS/iPadOS tidak mengizinkan aplikasi pihak ketiga memakai SPP, jadi adapter itu
tidak akan terlihat di iPad.

Pilihan yang benar:

- **iPad / iPhone**: pakai ELM327 **BLE 4.0** (biasanya bernama `Vgate iCar Pro
  BLE`, `Veepeak BLE`, `OBDLink CX`) atau ELM327 **Wi-Fi**.
- **Android**: BLE didukung. Bluetooth Classic SPP belum diimplementasikan di
  aplikasi ini; untuk adapter SPP pakai Wi-Fi atau build native tambahan.
- **Desktop**: BLE didukung. Adapter SPP di-pair lewat OS, lalu pilih port
  serial yang muncul (mis. `/dev/cu.ELM327-...` di macOS, `COM3` di Windows).

## Arsitektur

```
crates/obd-core   logika OBD murni: transport, ELM327, PID, DTC (diuji unit)
src-tauri         Tauri commands + transport BLE (tauri-plugin-blec)
ui                frontend Vanilla HTML5, CSS & ES Modules (tanpa Node.js)
```

- `obd-core::Transport` adalah byte stream dengan read pendek (50 ms), sehingga
  `Elm327` yang memegang deadline tiap perintah.
- Transport BLE berjalan di thread worker dengan runtime Tokio sendiri, lalu
  berkomunikasi lewat channel. Ini menghindari nested runtime di command Tauri.
- Polling PID dikendalikan frontend (batch kecil tiap ~160 ms), bukan thread
  background di Rust.
- Mode **Demo** menyediakan adapter dan ECU simulasi, jadi UI bisa dicoba tanpa
  mobil.

## Build

Prasyarat: Rust stable (tanpa Node.js / npm).

```bash
# Jalankan aplikasi desktop secara langsung (Native Rust):
cargo run --manifest-path src-tauri/Cargo.toml

# Uji logika OBD:
cargo test -p obd-core
cargo run -p obd-core --example probe -- /dev/cu.OBDII 38400
```

Di Linux, tambahkan user ke grup `dialout` agar port serial bisa dibuka:

```bash
sudo usermod -aG dialout "$USER"
```

Di macOS dan iOS, peluncuran pertama akan meminta izin Bluetooth (dan izin
jaringan lokal untuk adapter Wi-Fi).

Android:

```bash
npm run tauri android init
npm run tauri android dev
```

iOS/iPad (butuh macOS + Xcode):

```bash
npm run tauri ios init
npm run tauri ios dev
```

## Pakai

1. Kontak ON (mesin boleh hidup atau mati).
2. Buka aplikasi, tekan **Hubungkan**, pilih transport:
   - **Bluetooth**: pindai, pilih adapter BLE.
   - **Wi-Fi**: sambungkan tablet/PC ke Wi-Fi adapter, isi IP dan port
     (ELM327 Wi-Fi umumnya `192.168.0.10:35000`).
   - **Serial**: pilih port hasil pairing Bluetooth Classic di OS.
   - **Demo**: tanpa hardware.
3. Dashboard menampilkan RPM, kecepatan, coolant, tegangan, dan PID lain yang
   dilaporkan ECU.
4. Tab **Diagnostik** membaca stored/pending/permanent DTC dan bisa menghapusnya
   (Mode 04). Menghapus kode tidak memperbaiki kerusakan.

## Catatan teknis

- PID yang dipakai hanya Mode 01 standar, DTC Mode 03/07/0A, dan Mode 09
  (VIN + Calibration ID). PID proprietary Toyota (Mode 21) tidak dipakai.
- Bitmap PID didukung di-chain `0100` → `0120` → `0140` sesuai bit terakhir.
- Adapter clone bisa lambat atau menolak perintah; aplikasi memakai timeout per
  perintah dan menampilkan pesan error dari adapter.
- Tidak ada data yang dikirim ke jaringan selain koneksi langsung ke adapter.
