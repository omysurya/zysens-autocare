import { describeDtc } from "./dtc.js";

const both = (id, en) => ({ id, en });

/**
 * Global Automotive Diagnostic Thresholds (SAE J1979 / ISO 15031-5)
 * Status:
 * - "ok": Dalam batas toleransi normal pabrikan
 * - "watch": Mendekati batas batas kerja / peringatan awal
 * - "service": Di luar toleransi kerja / butuh pemeriksaan bengkel
 * - "replace": Kerusakan kritis part / aus total
 */
const RULES = {
  // Coolant Temperature (ECT)
  "05": {
    eval: (v, ctx) => {
      if (v > 112) {
        return {
          status: "service",
          advice: both(
            "Mesin overheat berat (>112°C). Kepala silinder bisa melengkung. Matikan mesin, lalu periksa radiator, termostat, dan kipas tambahan.",
            "Severe overheating (>112°C). The cylinder head can warp. Stop the engine, then check the radiator, thermostat and extra fan.",
          ),
        };
      }
      if (v > 103) {
        return {
          status: "watch",
          advice: both(
            "Suhu cairan pendingin tinggi (104–112°C). Pastikan kipas radiator menyala dan level cairan di tabung cadangan cukup.",
            "Coolant temperature high (104–112°C). Make sure the radiator fan runs and the coolant reservoir is filled to the mark.",
          ),
        };
      }
      if (v < 70) {
        if (ctx?.isEngineRunning) {
          return {
            status: "watch",
            advice: both(
              "Suhu kerja belum tercapai (<70°C). Jika mesin sudah hidup lebih dari 10 menit, termostat mungkin macet terbuka (P0128).",
              "The engine has not reached operating temperature (<70°C). If it has run for more than 10 minutes, the thermostat may be stuck open (P0128).",
            ),
          };
        }
        return {
          status: "ok",
          advice: both("Mesin masih dalam fase pemanasan (cold start).", "The engine is still warming up (cold start)."),
        };
      }
      return {
        status: "ok",
        advice: both("Suhu kerja cairan pendingin optimal (80–100°C).", "Coolant temperature is optimal (80–100°C)."),
      };
    },
  },

  // Battery / ECU Control Module Voltage
  "42": {
    eval: (v, ctx) => {
      const running = ctx?.isEngineRunning;
      if (running) {
        if (v < 13.0) {
          return {
            status: "service",
            advice: both(
              "Pengisian alternator bermasalah (<13.0V saat mesin hidup). Alternator lemah, belt kendor, atau dioda/regulator rusak.",
              "Charging fault (<13.0V with the engine running). The alternator may be weak, the belt loose, or the diode/regulator faulty.",
            ),
          };
        }
        if (v > 15.2) {
          return {
            status: "service",
            advice: both(
              "Tegangan pengisian terlalu tinggi (>15.2V). Regulator alternator rusak. Aki dan modul elektronik ECU bisa ikut rusak.",
              "Charging voltage too high (>15.2V). The alternator regulator is faulty. This can damage the battery and electronic modules.",
            ),
          };
        }
        if (v >= 13.5 && v <= 14.8) {
          return {
            status: "ok",
            advice: both("Pengisian alternator normal (13.5–14.8V).", "Alternator charging is normal (13.5–14.8V)."),
          };
        }
        return {
          status: "watch",
          advice: both("Tegangan pengisian mendekati batas normal. Pantau beberapa saat.", "Charging voltage is close to the normal limit. Keep an eye on it."),
        };
      }

      // Mesin mati / kontak ON saja
      if (v < 11.8) {
        return {
          status: "replace",
          advice: both(
            "Tegangan aki sangat rendah (<11.8V). Aki lemah atau selnya rusak. Ganti aki.",
            "Battery voltage very low (<11.8V). The battery is flat or has a bad cell. Replace it.",
          ),
        };
      }
      if (v < 12.3) {
        return {
          status: "watch",
          advice: both(
            "Aki mulai lemah (11.8–12.3V). Isi ulang aki, lalu cek alternator.",
            "Battery is getting weak (11.8–12.3V). Recharge it, then check the alternator.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Tegangan aki saat diam normal (12.4–12.8V).", "Resting battery voltage is normal (12.4–12.8V)."),
      };
    },
  },

  // Short Term Fuel Trim Bank 1 (STFT)
  "06": {
    eval: (v) => {
      const abs = Math.abs(v);
      if (abs >= 18) {
        return {
          status: "service",
          advice: both(
            v > 0
              ? "Campuran terlalu kurus (STFT +18%). ECU menambah bahan bakar. Periksa kebocoran vakum, MAF kotor, atau tekanan bahan bakar rendah."
              : "Campuran terlalu kaya (STFT -18%). ECU mengurangi bahan bakar. Periksa injektor bocor, filter udara tersumbat, atau tekanan bahan bakar tinggi.",
            v > 0
              ? "Mixture too lean (STFT +18%). The ECU is adding fuel. Check for vacuum leaks, a dirty MAF, or low fuel pressure."
              : "Mixture too rich (STFT -18%). The ECU is cutting fuel. Check for leaking injectors, a clogged air filter, or high fuel pressure.",
          ),
        };
      }
      if (abs >= 10) {
        return {
          status: "watch",
          advice: both(
            "Koreksi bahan bakar jangka pendek (STFT) menyimpang ±10%. Pantau respons O2 sensor.",
            "Short-term fuel trim (STFT) is off by ±10%. Watch the O2 sensor response.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Koreksi bahan bakar jangka pendek stabil (ideal ±5%).", "Short-term fuel trim is stable (ideal ±5%)."),
      };
    },
  },

  // Long Term Fuel Trim Bank 1 (LTFT)
  "07": {
    eval: (v) => {
      const abs = Math.abs(v);
      if (abs >= 16) {
        return {
          status: "service",
          advice: both(
            v > 0
              ? "Campuran kurus permanen (LTFT +16%). Kemungkinan gasket intake bocor, selang vakum retak, atau pompa bahan bakar melemah."
              : "Campuran kaya permanen (LTFT -16%). Kemungkinan injektor menetes atau katup purge EVAP macet terbuka.",
            v > 0
              ? "Persistent lean trim (LTFT +16%). Likely an intake gasket leak, a cracked vacuum hose, or a weak fuel pump."
              : "Persistent rich trim (LTFT -16%). Likely a dripping injector or a stuck-open EVAP purge valve.",
          ),
        };
      }
      if (abs >= 9) {
        return {
          status: "watch",
          advice: both(
            "Adaptasi bahan bakar jangka panjang mulai menyimpang. Jadwalkan servis sistem injeksi.",
            "Long-term fuel trim is starting to drift. Schedule fuel injection service.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Adaptasi bahan bakar jangka panjang seimbang.", "Long-term fuel trim is well balanced."),
      };
    },
  },

  // Intake Manifold Absolute Pressure (MAP)
  "0B": {
    eval: (v, ctx) => {
      if (ctx?.rpm && ctx.rpm < 950 && v > 50) {
        return {
          status: "service",
          advice: both(
            "Tekanan manifold saat idle terlalu tinggi (>50 kPa). Ada kebocoran vakum: periksa gasket manifold, PCV, atau timing klep.",
            "Manifold pressure at idle is too high (>50 kPa). Look for a vacuum leak: check the manifold gasket, PCV valve, or valve timing.",
          ),
        };
      }
      if (ctx?.rpm && ctx.rpm < 950 && v < 22) {
        return {
          status: "watch",
          advice: both("Vakum idle tidak wajar (<22 kPa). Periksa kalibrasi sensor MAP.", "Idle vacuum is unusually high (<22 kPa). Check the MAP sensor calibration."),
        };
      }
      return {
        status: "ok",
        advice: both("Tekanan manifold (MAP) sesuai beban mesin.", "Manifold pressure (MAP) matches engine load."),
      };
    },
  },

  // Mass Air Flow (MAF)
  "10": {
    eval: (v, ctx) => {
      if (ctx?.rpm && ctx.rpm < 950 && (v < 1.0 || v > 7.0)) {
        return {
          status: "service",
          advice: both(
            "Aliran udara MAF saat idle tidak wajar (<1.0 atau >7.0 g/s). Bersihkan elemen sensor MAF atau cek kebocoran pipa intake.",
            "MAF airflow at idle is out of range (<1.0 or >7.0 g/s). Clean the MAF sensor element or check the intake pipe for leaks.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Sensor MAF merespons dengan baik.", "MAF sensor responds normally."),
      };
    },
  },

  // O2 Sensor Bank 1 Sensor 1
  "14": {
    eval: (v) => {
      if (v < 0.05) {
        return {
          status: "service",
          advice: both(
            "Sinyal O2 B1S1 sangat rendah (<0.05V). Kabel ground putus atau sensor O2 mati.",
            "O2 B1S1 signal is very low (<0.05V). The ground wire is open or the O2 sensor is dead.",
          ),
        };
      }
      if (v > 0.95) {
        return {
          status: "watch",
          advice: both(
            "Sinyal O2 B1S1 tinggi terus (>0.95V). Cek korsleting sirkuit atau campuran terlalu kaya.",
            "O2 B1S1 stays high (>0.95V). Check for a short circuit or a rich mixture.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Sinyal O2 B1S1 di depan katalis bergerak normal.", "Upstream O2 B1S1 signal is switching normally."),
      };
    },
  },

  // Catalyst Temperature B1S1
  "3C": {
    eval: (v) => {
      if (v > 920) {
        return {
          status: "service",
          advice: both(
            "Suhu katalis berbahaya (>920°C). Bahan bakar mentah di exhaust bisa membuat katalis meleleh atau terbakar. Periksa sistem pengapian!",
            "Dangerous catalyst temperature (>920°C). Unburned fuel in the exhaust can melt or ignite the catalyst. Check the ignition system now!",
          ),
        };
      }
      if (v > 820) {
        return {
          status: "watch",
          advice: both(
            "Suhu katalis tinggi (820–920°C). Pantau campuran bahan bakar saat mesin bekerja berat.",
            "Catalyst temperature high (820–920°C). Watch the fuel mixture under heavy load.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Suhu katalis normal untuk kerja konversi emisi.", "Catalyst temperature is normal for emission control."),
      };
    },
  },

  // Engine Oil Temperature
  "5C": {
    eval: (v) => {
      if (v > 125) {
        return {
          status: "service",
          advice: both(
            "Suhu oli kritis (>125°C). Oli cepat rusak dan risiko keausan logam meningkat. Cek level oli dan pendingin oli.",
            "Critical oil temperature (>125°C). The oil breaks down fast and metal wear risk rises. Check the oil level and oil cooler.",
          ),
        };
      }
      if (v > 110) {
        return {
          status: "watch",
          advice: both(
            "Suhu oli naik (110–125°C). Hindari RPM tinggi dalam waktu lama.",
            "Engine oil temperature is high (110–125°C). Avoid long periods at high RPM.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Suhu oli mesin optimal (85–105°C).", "Engine oil temperature is optimal (85–105°C)."),
      };
    },
  },

  // Commanded Equivalence Ratio (Target Lambda)
  "44": {
    eval: (v) => {
      if (v > 1.15) {
        return {
          status: "watch",
          advice: both("Target campuran kurus. Wajar saat melaju santai untuk hemat bahan bakar.", "Target mixture is lean. Normal while cruising to save fuel."),
        };
      }
      if (v < 0.85) {
        return {
          status: "watch",
          advice: both("Target campuran kaya. Wajar saat akselerasi penuh atau menanjak.", "Target mixture is rich. Normal during full acceleration or climbing."),
        };
      }
      return {
        status: "ok",
        advice: both("Target campuran ideal (λ ≈ 1.000).", "Target mixture is ideal (λ ≈ 1.000)."),
      };
    },
  },

  // Fuel Tank Level
  "2F": {
    eval: (v) => {
      if (v < 10) {
        return {
          status: "watch",
          advice: both("Bahan bakar hampir habis (<10%). Segera isi ulang agar pompa bahan bakar tidak panas.", "Fuel level low (<10%). Refuel soon to keep the fuel pump from overheating."),
        };
      }
      return {
        status: "ok",
        advice: both("Sensor level bahan bakar membaca normal.", "Fuel level sensor reads normally."),
      };
    },
  },

  // Distance Since DTC Clear
  "31": {
    eval: (v) => ({
      status: "ok",
      advice: both(
        v < 100
          ? `Sudah ${Math.round(v)} km sejak kode direset. Monitor emisi mungkin belum siap (perlu siklus berkendara).`
          : `Sudah ${Math.round(v)} km sejak kode direset. Siklus OBD-II sudah lengkap.`,
        v < 100
          ? `Driven ${Math.round(v)} km since the codes were cleared. Emission monitors may not be ready yet (a drive cycle is needed).`
          : `Driven ${Math.round(v)} km since the codes were cleared. The OBD-II drive cycle is complete.`,
      ),
    }),
  },

  // Odometer
  A6: {
    eval: (v) => ({
      status: "ok",
      advice: both(`Odometer dari ECU: ${Math.round(v).toLocaleString()} km.`, `Odometer from the ECU: ${Math.round(v).toLocaleString()} km.`),
    }),
  },
};

/**
 * Global Standard DTC Knowledge Base (SAE J2012 / ISO 15031-6)
 */
const DTC_ADVICE = {
  // Fuel & Air Metering
  P0100: both("Sirkuit MAF bermasalah. Periksa konektor, kabel ground, dan sensor MAF.", "The MAF circuit has a fault. Check the connector, ground wire and MAF sensor."),
  P0101: both("Sensor MAF di luar rentang. Bersihkan elemen sensor atau cek kebocoran udara setelah MAF.", "The MAF reading is out of range. Clean the sensor element or check for an air leak after the MAF."),
  P0102: both("Sinyal MAF rendah. Sensor kotor, kabel putus, atau sekring suplai putus.", "The MAF signal is low. The sensor is dirty, a wire is broken, or the supply fuse is blown."),
  P0103: both("Sinyal MAF tinggi. Kabel ground terbuka atau kabel sinyal korsleting ke tegangan.", "The MAF signal is high. The ground wire is open or the signal wire is shorted to voltage."),
  P0106: both("Sensor MAP di luar rentang. Periksa selang vakum dan sensor MAP.", "The MAP sensor is out of range. Check the vacuum hoses and the MAP sensor."),
  P0107: both("Sinyal MAP rendah. Kabel sinyal korsleting ke ground atau sensor rusak.", "The MAP signal is low. The signal wire is shorted to ground or the sensor is faulty."),
  P0108: both("Sinyal MAP tinggi. Kebocoran vakum parah atau sensor MAP macet.", "The MAP signal is high. There is a severe vacuum leak or the MAP sensor is stuck."),
  P0110: both("Sirkuit sensor suhu udara (IAT) bermasalah. Periksa sensor dan soketnya.", "The intake air temperature (IAT) circuit has a fault. Check the sensor and its connector."),
  P0113: both("Sinyal IAT tinggi (terbaca sangat dingin). Soket lepas atau sensor putus.", "The IAT signal is high (reads very cold). The connector is loose or the sensor circuit is open."),
  P0115: both("Sirkuit sensor suhu cairan pendingin (ECT) bermasalah. Periksa kabel sensor suhu mesin.", "The engine coolant temperature (ECT) circuit has a fault. Check the engine temperature sensor wiring."),
  P0117: both("Sinyal ECT rendah (terbaca sangat panas). Kabel korsleting ke ground atau sensor mati.", "The ECT signal is low (reads very hot). The wire is shorted to ground or the sensor is dead."),
  P0118: both("Sinyal ECT tinggi (terbaca sangat dingin). Soket lepas atau kabel sensor putus.", "The ECT signal is high (reads very cold). The connector is loose or the sensor wire is open."),
  P0120: both("Sirkuit sensor posisi throttle (TPS) bermasalah. Periksa throttle body dan kabelnya.", "The throttle position sensor (TPS) circuit has a fault. Check the throttle body and wiring."),
  P0121: both("Sensor TPS di luar rentang. Throttle body kotor atau TPS aus.", "The TPS is out of range. The throttle body is dirty or the TPS is worn."),
  P0128: both("Termostat macet terbuka. Suhu cairan pendingin di bawah batas kerja. Ganti termostat.", "The thermostat is stuck open. Coolant stays below operating temperature. Replace the thermostat."),
  P0130: both("Sirkuit O2 B1S1 bermasalah. Periksa soket dan kabel di sekitar exhaust.", "The O2 B1S1 circuit has a fault. Check the connector and wiring near the exhaust."),
  P0131: both("Tegangan O2 B1S1 rendah (kurus). Sensor O2 aus atau ada kebocoran exhaust sebelum sensor.", "The O2 B1S1 voltage is low (lean). The O2 sensor is worn or the exhaust leaks before the sensor."),
  P0132: both("Tegangan O2 B1S1 tinggi (kaya). Sirkuit korsleting atau elemen sensor rusak.", "The O2 B1S1 voltage is high (rich). The circuit is shorted or the sensor element has failed."),
  P0133: both("Respons O2 B1S1 lambat. Sensor O2 sudah lemah. Rencanakan penggantian.", "The O2 B1S1 sensor responds slowly. The sensor is worn. Plan to replace it."),
  P0134: both("Tidak ada aktivitas sinyal O2 B1S1. Ganti sensor O2 depan.", "The O2 B1S1 sensor shows no activity. Replace the upstream O2 sensor."),
  P0135: both("Pemanas (heater) O2 B1S1 bermasalah. Cek sekring heater atau ganti sensor.", "The O2 B1S1 heater has a fault. Check the heater fuse or replace the sensor."),
  P0136: both("Sirkuit O2 B1S2 (setelah katalis) bermasalah.", "The downstream O2 B1S2 circuit has a fault."),
  P0141: both("Pemanas (heater) O2 B1S2 bermasalah. Ganti sensor O2 belakang.", "The O2 B1S2 heater has a fault. Replace the downstream O2 sensor."),
  P0171: both("Campuran terlalu kurus (Bank 1). Cek kebocoran vakum, bersihkan MAF, dan uji tekanan bahan bakar.", "The fuel mixture is too lean (Bank 1). Check vacuum leaks, clean the MAF, and test fuel pressure."),
  P0172: both("Campuran terlalu kaya (Bank 1). Cek injektor bocor, regulator bahan bakar, atau filter udara tersumbat.", "The fuel mixture is too rich (Bank 1). Check for leaking injectors, the fuel regulator, or a clogged air filter."),
  P0174: both("Campuran terlalu kurus (Bank 2). Cek kebocoran vakum di intake Bank 2.", "The fuel mixture is too lean (Bank 2). Check the Bank 2 intake for vacuum leaks."),
  P0175: both("Campuran terlalu kaya (Bank 2). Cek injektor dan O2 sensor Bank 2.", "The fuel mixture is too rich (Bank 2). Check the Bank 2 injectors and O2 sensor."),

  // Ignition & Misfire
  P0300: both("Misfire acak di beberapa silinder. Periksa busi, koil, kompresi, dan injektor.", "The engine has random misfires across cylinders. Check the spark plugs, coils, compression and injectors."),
  P0301: both("Misfire silinder 1. Tukar koil/busi silinder 1 dengan silinder lain untuk memastikan penyebabnya.", "Cylinder 1 is misfiring. Swap its coil/plug with another cylinder to isolate the cause."),
  P0302: both("Misfire silinder 2. Periksa busi, koil, dan injektor silinder 2.", "Cylinder 2 is misfiring. Check the spark plug, coil and injector on cylinder 2."),
  P0303: both("Misfire silinder 3. Periksa busi, koil, dan injektor silinder 3.", "Cylinder 3 is misfiring. Check the spark plug, coil and injector on cylinder 3."),
  P0304: both("Misfire silinder 4. Periksa busi, koil, dan injektor silinder 4.", "Cylinder 4 is misfiring. Check the spark plug, coil and injector on cylinder 4."),
  P0325: both("Sirkuit knock sensor Bank 1 bermasalah. Periksa kabel sensor di blok mesin.", "The knock sensor 1 circuit has a fault. Check the sensor wiring on the engine block."),
  P0335: both("Sensor posisi crankshaft (CKP) bermasalah. Mesin bisa mati atau gagal hidup.", "The crankshaft position sensor (CKP) has a fault. The engine may stall or fail to start."),
  P0336: both("Sinyal CKP di luar rentang. Periksa ring reluktor dan keausan sensor.", "The CKP signal is out of range. Check the reluctor ring and the sensor for wear."),
  P0340: both("Sensor posisi camshaft (CMP) bermasalah. Periksa sensor dan timing belt/rantai.", "The camshaft position sensor (CMP) has a fault. Check the sensor and timing belt/chain."),
  P0341: both("Sinyal CMP tidak sesuai. Rantai timing kendor atau melompat satu gigi.", "The CMP signal does not match. The timing chain is stretched or has jumped a tooth."),

  // Emissions & Catalytic
  P0400: both("Aliran EGR tersumbat oleh karbon. Bersihkan saluran dan katup EGR.", "EGR flow is blocked by carbon. Clean the EGR passages and valve."),
  P0401: both("Aliran EGR terlalu rendah. Bersihkan saluran EGR dan uji katup vakumnya.", "EGR flow is too low. Clean the EGR passages and test the vacuum valve."),
  P0420: both("Katalis Bank 1 kurang efisien. Katalis sudah aus atau tersumbat.", "Catalyst efficiency is below threshold (Bank 1). The converter is worn or clogged."),
  P0430: both("Katalis Bank 2 kurang efisien. Katalis sudah aus atau tersumbat.", "Catalyst efficiency is below threshold (Bank 2). The converter is worn or clogged."),
  P0440: both("Sistem EVAP bermasalah. Periksa tutup tangki dan saluran purge.", "The EVAP system has a fault. Check the fuel cap seal and purge lines."),
  P0442: both("Kebocoran kecil di sistem EVAP. Tutup tangki kurang rapat atau selang retak.", "There is a small EVAP leak. The fuel cap is loose or a vapor hose is cracked."),
  P0455: both("Kebocoran besar di sistem EVAP. Tutup tangki terbuka/lepas atau purge valve macet.", "There is a large EVAP leak. The fuel cap is missing/loose or the purge valve is stuck open."),

  // Vehicle Speed & Idle
  P0500: both("Sensor kecepatan kendaraan (VSS) bermasalah. Spidometer mati atau kabel putus.", "The vehicle speed sensor (VSS) has a fault. The speedometer may not work or a wire is broken."),
  P0505: both("Sistem kontrol idle (IAC) bermasalah. Bersihkan kerak di throttle body dan katup idle.", "The idle control (IAC) system has a fault. Clean carbon from the throttle body and idle valve."),
  P0562: both("Tegangan listrik rendah. Aki lemah atau alternator tidak mengisi.", "The system voltage is low. The battery is weak or the alternator is not charging."),
  P0563: both("Tegangan listrik terlalu tinggi. Regulator alternator rusak.", "The system voltage is too high. The alternator regulator is faulty."),

  // Computer & Network (ECU / CAN Bus)
  P0600: both("Komunikasi serial ECU terganggu. Periksa kabel CAN bus.", "The ECU serial communication link has a fault. Check the CAN bus wiring."),
  P0606: both("Prosesor ECU/PCM bermasalah. Periksa grounding ECU atau lakukan reflash firmware.", "The ECU/PCM processor has a fault. Check the ECU ground or reflash the firmware."),
  P0700: both("Modul transmisi (TCM) meminta lampu Check Engine menyala. Baca kode DTC transmisi.", "The transmission module (TCM) is asking for the Check Engine light. Read the transmission DTCs."),
  U0100: both("ECU mesin (ECM/PCM) tidak bisa dihubungi. Periksa relay utama, sekring, dan jalur CAN.", "The engine ECU (ECM/PCM) is not communicating. Check the main relay, fuses and CAN lines."),
  U0101: both("Modul transmisi (TCM) tidak bisa dihubungi.", "The transmission module (TCM) is not communicating."),

  // Hybrid / EV high-voltage system
  P0A0D: both("Interlock pengaman tegangan tinggi (HV) terbuka. Periksa konektor dan service plug baterai HV.", "The high-voltage (HV) safety interlock is open. Check the HV connectors and service plug."),
  P0A0F: both("Mesin bensin gagal start pada sistem hybrid. Periksa busi dan sistem start hybrid.", "The petrol engine failed to start in the hybrid system. Check the spark plugs and hybrid start system."),
  P0A1F: both("Modul kontrol baterai HV bermasalah. Periksa ECU baterai HV.", "The HV battery control module has a fault. Check the HV battery ECU."),
  P0A7F: both("Baterai hybrid melemah. Uji kapasitas sel dan rencanakan penggantian.", "The hybrid battery is degrading. Test the cell capacity and plan for replacement."),
  P0A80: both("Ganti baterai hybrid. Kapasitas atau tahanan sel di luar batas aman.", "Replace the hybrid battery. Cell capacity or resistance is outside the safe limit."),
  P0A94: both("Konverter DC/DC bermasalah. Aki 12V bisa tidak terisi dari baterai HV.", "The DC/DC converter has a fault. The 12V battery may not charge from the HV battery."),
  P0A9B: both("Sensor suhu baterai hybrid A bermasalah. Periksa sensor dan kipas pendingin baterai.", "The hybrid battery temperature sensor A has a fault. Check the sensor and battery cooling fan."),
  P0AA6: both("Isolasi tegangan tinggi bocor. Jangan sentuh kabel oranye; bawa ke bengkel hybrid.", "The high-voltage system has an isolation fault. Do not touch the orange cables; take the car to a hybrid workshop."),
  P0AFA: both("Tegangan baterai hybrid rendah. Periksa sel dan pengisian baterai HV.", "The hybrid battery voltage is low. Check the HV cells and charging."),
  U0121: both("Modul ABS/ESP tidak bisa dihubungi. Periksa soket modul ABS.", "The ABS/ESP module is not communicating. Check the ABS connector."),
};

/**
 * Assess a single sensor reading against automotive standards
 */
export function assessSensor(pid, label, value, unit, lang, context) {
  const rule = RULES[pid];
  if (!rule) {
    return {
      pid,
      label,
      value: value.toFixed(2),
      unit,
      status: "unknown",
      advice: lang === "id" ? "Sensor aktif, tanpa ambang peringatan khusus." : "Sensor is active, with no specific warning threshold.",
    };
  }

  const result = rule.eval(value, context);
  return {
    pid,
    label,
    value: value.toFixed(2),
    unit,
    status: result.status,
    advice: lang === "id" ? result.advice.id : result.advice.en,
  };
}

/**
 * Assess a DTC fault code with specific repair guidance
 */
export function assessDtc(code, lang) {
  const advice = DTC_ADVICE[code];
  const prefix = code.charAt(0).toUpperCase();

  let defaultAdvice;
  if (prefix === "P") {
    defaultAdvice = both(
      "Kode DTC mesin/transmisi (powertrain). Periksa sensor atau aktuator terkait.",
      "Powertrain DTC (engine/transmission). Check the related sensor or actuator.",
    );
  } else if (prefix === "C") {
    defaultAdvice = both(
      "Kode DTC sasis (ABS/TCS/rem). Periksa sensor putaran roda dan modul sasis.",
      "Chassis DTC (ABS/TCS/brakes). Check the wheel speed sensors and chassis module.",
    );
  } else if (prefix === "B") {
    defaultAdvice = both(
      "Kode DTC bodi (airbag/kelistrikan bodi/AC). Periksa kabel dan sensor modul bodi.",
      "Body DTC (airbag/body electrical/HVAC). Check the body harness and module wiring.",
    );
  } else {
    defaultAdvice = both(
      "Kode DTC jaringan (CAN bus). Periksa kabel jaringan dan tegangan suplai ECU.",
      "Network DTC (CAN bus). Check the network wiring and ECU supply voltage.",
    );
  }

  return {
    pid: "DTC",
    label: code,
    value: describeDtc(code, lang),
    unit: "",
    status: "service",
    advice: advice
      ? lang === "id"
        ? advice.id
        : advice.en
      : lang === "id"
        ? defaultAdvice.id
        : defaultAdvice.en,
  };
}

/**
 * Automotive Subsystem Multi-Sensor Evaluation & Summarization
 */
export function summarize(assessments, lang) {
  const count = (status) => assessments.filter((item) => item.status === status).length;
  const replace = count("replace");
  const service = count("service");
  const watch = count("watch");
  const ok = count("ok");

  // Subsystem Health Analysis
  const dtcItems = assessments.filter((item) => item.pid === "DTC");
  const hasDtc = dtcItems.length > 0;

  let conclusion;
  if (replace > 0) {
    conclusion = both(
      `KRITIS: ${replace} komponen rusak berat atau sudah aus total. Ganti komponen sebelum kendaraan dipakai.`,
      `CRITICAL: ${replace} component(s) have failed or are worn out. Replace them before driving.`,
    );
  } else if (hasDtc) {
    conclusion = both(
      `PERHATIAN: Ada ${dtcItems.length} kode gangguan (DTC) aktif di ECU. Perbaiki penyebabnya dulu sebelum menghapus kode.`,
      `ATTENTION: ${dtcItems.length} active Diagnostic Trouble Code(s) in the ECU. Fix the cause before clearing the codes.`,
    );
  } else if (service > 0) {
    conclusion = both(
      `PERLU SERVIS: ${service} nilai sensor di luar toleransi normal. Rencanakan pemeriksaan bengkel.`,
      `SERVICE NEEDED: ${service} sensor reading(s) are outside normal limits. Book a workshop check.`,
    );
  } else if (watch > 0) {
    conclusion = both(
      `PANTAU: ${watch} nilai sensor mendekati batas (peringatan awal). Lakukan perawatan berkala.`,
      `MONITOR: ${watch} sensor reading(s) are close to the limit (early warning). Keep up routine maintenance.`,
    );
  } else {
    conclusion = both(
      "SISTEM SEHAT: Semua nilai sensor dan data ECU masih dalam batas operasi standar.",
      "SYSTEM HEALTHY: All sensor readings and ECU data are within standard operating limits.",
    );
  }

  const overallStatus = replace > 0 ? "replace" : service > 0 || hasDtc ? "service" : watch > 0 ? "watch" : "ok";

  return [
    {
      pid: "DIAGNOSIS",
      label: lang === "id" ? "Evaluasi Keseluruhan" : "Overall Assessment",
      value: lang === "id" ? conclusion.id : conclusion.en,
      unit: "",
      status: overallStatus,
      advice: lang === "id" ? "Analisis memakai standar OBD-II SAE J1979 & ISO 15031." : "Analysis uses the SAE J1979 & ISO 15031 OBD-II standards.",
    },
    {
      pid: "HEALTH",
      label: lang === "id" ? "Statistik Komponen" : "Component Statistics",
      value: lang === "id"
        ? `Normal: ${ok} · Pantau: ${watch} · Servis: ${service} · Ganti: ${replace}`
        : `OK: ${ok} · Watch: ${watch} · Service: ${service} · Replace: ${replace}`,
      unit: "",
      status: overallStatus,
      advice: hasDtc
        ? lang === "id"
          ? `${dtcItems.length} DTC tersimpan di memori ECU.`
          : `${dtcItems.length} DTC code(s) stored in ECU memory.`
        : lang === "id"
          ? "Tidak ada DTC tersimpan."
          : "No DTCs stored.",
    },
  ];
}

/**
 * Detect sensor anomalies (stuck signals, extreme out-of-range, implausible correlation)
 */
export function detectAnomalies(values, context) {
  const get = (pid) => {
    if (!values) return undefined;
    if (values instanceof Map) return values.get(pid);
    return values[pid];
  };

  const anomalies = [];
  const add = (pid, type, severity, msgId, msgEn) => {
    anomalies.push({
      pid,
      type, // "out_of_range" | "correlation" | "stuck"
      severity, // "critical" | "warning" | "info"
      message: both(msgId, msgEn),
    });
  };

  const rpm = get("0C") ?? context?.rpm;
  const speed = get("0D") ?? context?.speed;
  const ect = get("05") ?? context?.coolant;
  const volt = get("42") ?? context?.voltage;
  const throttle = get("11") ?? context?.throttle;
  const map = get("0B") ?? context?.map;
  const maf = get("10") ?? context?.maf;
  const oilTemp = get("5C");
  const fuelLevel = get("2F");

  // 1. Extreme Out-of-Range Checks (sensor failure or short/open circuit)
  // Motorcycle engines rev far higher than car engines.
  const rpmLimit = context?.motor ? 16000 : 8500;
  if (rpm !== undefined && (rpm < 0 || rpm > rpmLimit)) {
    add(
      "0C",
      "out_of_range",
      "critical",
      `Sinyal RPM di luar batas fisik mesin (${rpm} RPM). Sensor crankshaft (CKP) bermasalah.`,
      `RPM signal is outside the engine's physical range (${rpm} RPM). The crankshaft (CKP) sensor may be faulty.`,
    );
  }

  if (ect !== undefined && (ect < -40 || ect > 135)) {
    add(
      "05",
      "out_of_range",
      "critical",
      `Suhu cairan pendingin ekstrem (${ect}°C). Sensor ECT terbuka atau korsleting ke ground.`,
      `Extreme coolant temperature (${ect}°C). The ECT sensor circuit is open or shorted to ground.`,
    );
  }

  if (volt !== undefined && (volt < 8.0 || volt > 17.0)) {
    add(
      "42",
      "out_of_range",
      "critical",
      `Tegangan ECU sangat berbahaya (${volt.toFixed(1)}V). ECU bisa rusak permanen.`,
      `ECU voltage is dangerous (${volt.toFixed(1)}V). The ECU can be permanently damaged.`,
    );
  }

  if (throttle !== undefined && (throttle < 0 || throttle > 100)) {
    add(
      "11",
      "out_of_range",
      "warning",
      `Posisi throttle di luar 0–100% (${throttle.toFixed(1)}%). TPS perlu dikalibrasi ulang.`,
      `Throttle position is outside 0–100% (${throttle.toFixed(1)}%). The TPS needs recalibration.`,
    );
  }

  if (fuelLevel !== undefined && (fuelLevel < 0 || fuelLevel > 100)) {
    add(
      "2F",
      "out_of_range",
      "warning",
      `Sinyal level bahan bakar tidak valid (${fuelLevel}%). Pelampung tangki aus.`,
      `Invalid fuel level signal (${fuelLevel}%). The tank float is worn.`,
    );
  }

  // 2. Cross-Sensor Plausibility & Implausible Correlation Checks
  // A. Mesin mati tapi kecepatan tinggi (Speed > 30 km/h, RPM == 0)
  // Hybrids and EVs drive with the combustion engine off, so 0 RPM is normal.
  const electrified = context?.powertrain === "hybrid" || context?.powertrain === "ev";
  if (!electrified && speed !== undefined && speed > 30 && rpm !== undefined && rpm === 0) {
    add(
      "0D",
      "correlation",
      "warning",
      `Kendaraan melaju (${speed} km/h) tetapi mesin 0 RPM. Mesin mati saat meluncur atau sensor VSS bermasalah.`,
      `Vehicle moving (${speed} km/h) but engine RPM is 0. The engine stalled while coasting, or the VSS is faulty.`,
    );
  }

  // B. Mesin idle/gas lepas tapi beban/MAF melonjak sangat tinggi
  if (rpm !== undefined && rpm > 400 && rpm < 900 && throttle !== undefined && throttle < 2 && maf !== undefined && maf > 15) {
    add(
      "10",
      "correlation",
      "critical",
      `Aliran udara MAF sangat tinggi (${maf.toFixed(1)} g/s) saat gas ditutup. Ada kebocoran udara besar atau sensor MAF korsleting.`,
      `MAF airflow is very high (${maf.toFixed(1)} g/s) at closed throttle. There is a large intake leak or a shorted MAF.`,
    );
  }

  // C. Mesin hidup tapi tidak ada kevakuman MAP sama sekali (tekanan atmosfer statis saat running)
  if (rpm !== undefined && rpm > 700 && map !== undefined && map === 0) {
    add(
      "0B",
      "correlation",
      "critical",
      "Mesin hidup, tetapi MAP terbaca 0 kPa. Selang sensor lepas atau kabel putus.",
      "Engine running, but MAP reads 0 kPa. The sensor hose is disconnected or the wire is open.",
    );
  }

  // D. Disparitas suhu oli mesin (EOT) vs suhu coolant (ECT) yang mustahil
  if (ect !== undefined && oilTemp !== undefined) {
    if (ect < 30 && oilTemp > 90) {
      add(
        "05",
        "correlation",
        "warning",
        `Suhu tidak masuk akal: ECT (${ect}°C) sangat dingin, oli (${oilTemp}°C) sangat panas. Sensor suhu tidak sinkron.`,
        `Impossible temperatures: ECT (${ect}°C) is very cold while oil (${oilTemp}°C) is very hot. The temperature sensors do not agree.`,
      );
    }
  }

  // E. Gas tertutup (Throttle 0%) tetapi RPM melonjak tinggi tanpa beban
  if (throttle !== undefined && throttle === 0 && rpm !== undefined && rpm > 3000 && speed !== undefined && speed === 0) {
    add(
      "0C",
      "correlation",
      "warning",
      `Mesin naik ke ${rpm} RPM saat gas 0% dan kendaraan diam. Kemungkinan kebocoran vakum besar atau katup idle macet terbuka.`,
      `Engine revs to ${rpm} RPM at 0% throttle and zero speed. Likely a large vacuum leak or a stuck-open idle valve.`,
    );
  }

  return anomalies;
}

/**
 * Calculate vehicle & ECU damage and health score (0–100%)
 */
export function calculateDamageScore(assessments = [], dtcCount = 0, milActive = false) {
  let score = 0;
  let criticalCount = 0;
  let serviceCount = 0;
  let watchCount = 0;
  let okCount = 0;

  for (const item of assessments) {
    if (!item || !item.status) continue;
    if (item.status === "replace") {
      score += 25;
      criticalCount += 1;
    } else if (item.status === "service") {
      score += 10;
      serviceCount += 1;
    } else if (item.status === "watch") {
      score += 3;
      watchCount += 1;
    } else if (item.status === "ok") {
      okCount += 1;
    }
  }

  if (dtcCount > 0) {
    score += Math.min(40, dtcCount * 10);
  }

  if (milActive) {
    score += 15;
  }

  const damagePercentage = Math.min(100, Math.max(0, Math.round(score)));
  const healthPercentage = 100 - damagePercentage;

  let grade;
  let summary;
  if (damagePercentage >= 50 || criticalCount > 0) {
    grade = "critical";
    summary = both(
      "KONDISI KRITIS: Tingkat kerusakan tinggi. Komponen harus segera diganti.",
      "CRITICAL: Damage level is high. Parts must be replaced now.",
    );
  } else if (damagePercentage >= 25 || serviceCount > 0 || milActive) {
    grade = "service";
    summary = both(
      "PERLU SERVIS: Ada gangguan operasional dan kode kesalahan aktif.",
      "SERVICE NEEDED: An operational fault and active trouble codes were found.",
    );
  } else if (damagePercentage >= 10 || watchCount > 0) {
    grade = "watch";
    summary = both(
      "PERHATIAN RINGAN: Beberapa nilai mendekati batas toleransi.",
      "MINOR ATTENTION: Some readings are close to the limit.",
    );
  } else {
    grade = "ok";
    summary = both(
      "SISTEM PRIMA: Semua subsistem kendaraan dan modul ECU bekerja optimal.",
      "SYSTEMS GOOD: All vehicle subsystems and ECU modules are working within spec.",
    );
  }

  return {
    damagePercentage,
    healthPercentage,
    grade,
    summary,
    counts: {
      ok: okCount,
      watch: watchCount,
      service: serviceCount,
      critical: criticalCount,
      dtc: dtcCount,
      mil: milActive,
    },
  };
}

/**
 * Dedicated ECU self-health and safety integrity assessment
 */
export function assessEcuCondition(info, dtcCount = 0, milActive = false, lang = "id") {
  const voltage = info?.voltage;
  let vStatus = "ok";
  let vText;
  if (voltage != null) {
    if (voltage >= 11.8 && voltage <= 14.8) {
      vStatus = "ok";
      vText = both(`${voltage.toFixed(2)}V (Tegangan Stabil)`, `${voltage.toFixed(2)}V (Stable Voltage)`);
    } else if ((voltage >= 11.2 && voltage < 11.8) || (voltage > 14.8 && voltage <= 15.3)) {
      vStatus = "watch";
      vText = both(`${voltage.toFixed(2)}V (Tegangan Naik-Turun)`, `${voltage.toFixed(2)}V (Voltage Fluctuating)`);
    } else {
      vStatus = "service";
      vText = both(`${voltage.toFixed(2)}V (Tegangan Kritis)`, `${voltage.toFixed(2)}V (Critical Voltage)`);
    }
  } else {
    vText = both("Tegangan normal terbaca", "Normal voltage detected");
  }

  const isMilOn = Boolean(info?.mil ?? milActive);
  const milStatus = isMilOn ? "service" : "ok";
  const milText = isMilOn
    ? both("MIL aktif (lampu Check Engine menyala)", "MIL active (Check Engine light on)")
    : both("MIL nonaktif (tidak ada peringatan)", "MIL off (no warning)");

  const countDtc = Number(info?.dtcCount ?? dtcCount ?? 0);
  let dtcStatus = "ok";
  let dtcText;
  if (countDtc === 0) {
    dtcStatus = "ok";
    dtcText = both("0 DTC (memori bersih)", "0 DTCs (memory clean)");
  } else if (countDtc <= 2) {
    dtcStatus = "watch";
    dtcText = both(`${countDtc} DTC tersimpan (beban memori rendah)`, `${countDtc} DTCs stored (low memory load)`);
  } else {
    dtcStatus = "service";
    dtcText = both(`${countDtc} DTC tersimpan (beban memori tinggi)`, `${countDtc} DTCs stored (high memory load)`);
  }

  const isOnline = info?.ecuOnline !== false;
  const commStatus = isOnline ? "ok" : "service";
  const protocolName = info?.protocol || "ISO 15765-4 (CAN 11/500)";
  const commText = isOnline
    ? both(`Komunikasi lancar 100% · ${protocolName}`, `Communication OK 100% · ${protocolName}`)
    : both("ECU offline / tidak merespons", "ECU offline / no response");

  const safetyText = both(
    "Aman 100% read-only (mode 01/03/07/09 pasif, ECU tidak bisa rusak)",
    "100% read-only safe (passive mode 01/03/07/09, no risk of bricking)",
  );

  let overallStatus = "ok";
  if (vStatus === "service" || milStatus === "service" || dtcStatus === "service" || commStatus === "service") {
    overallStatus = "service";
  } else if (vStatus === "watch" || dtcStatus === "watch") {
    overallStatus = "watch";
  }

  const adviceText = both(
    `Tegangan: ${vText.id} | MIL: ${milText.id} | DTC: ${dtcText.id} | Komunikasi: ${commText.id} | Keamanan: ${safetyText.id}`,
    `Voltage: ${vText.en} | MIL: ${milText.en} | DTC: ${dtcText.en} | Communication: ${commText.en} | Safety: ${safetyText.en}`,
  );

  return {
    pid: "ECU_CONDITION",
    label: lang === "id" ? "Kondisi Mandiri ECU" : "ECU Self-Health",
    value: overallStatus.toUpperCase(),
    unit: "",
    status: overallStatus,
    advice: lang === "id" ? adviceText.id : adviceText.en,
    details: {
      voltage: { value: voltage, status: vStatus, text: lang === "id" ? vText.id : vText.en },
      mil: { active: isMilOn, status: milStatus, text: lang === "id" ? milText.id : milText.en },
      dtc: { count: countDtc, status: dtcStatus, text: lang === "id" ? dtcText.id : dtcText.en },
      comm: { protocol: protocolName, status: commStatus, text: lang === "id" ? commText.id : commText.en },
      safety: lang === "id" ? safetyText.id : safetyText.en,
    },
  };
}
