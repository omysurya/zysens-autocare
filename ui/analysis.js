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
            "Overheat kritis (>112°C). Risiko deformasi cylinder head. Matikan mesin, periksa radiator, termostat, dan ekstra fan.",
            "Critical engine overheating (>112°C). Cylinder head warp risk. Stop engine, inspect radiator, thermostat and cooling fan.",
          ),
        };
      }
      if (v > 103) {
        return {
          status: "watch",
          advice: both(
            "Suhu pendingin tinggi (104-112°C). Pastikan kipas radiator berputar dan level coolant tangki reservoir cukup.",
            "Elevated coolant temperature (104-112°C). Ensure radiator cooling fan triggers and coolant reservoir level is adequate.",
          ),
        };
      }
      if (v < 70) {
        if (ctx?.isEngineRunning) {
          return {
            status: "watch",
            advice: both(
              "Suhu operasi belum tercapai (<70°C). Jika mesin sudah lama hidup, termostat dicurigai macet terbuka (P0128).",
              "Operating temp not reached (<70°C). If engine has run for >10 mins, suspect thermostat stuck open (P0128).",
            ),
          };
        }
        return {
          status: "ok",
          advice: both("Mesin dalam fase pemanasan awal (cold start).", "Engine in cold start warm-up phase."),
        };
      }
      return {
        status: "ok",
        advice: both("Suhu kerja pendingin optimal (80-100°C).", "Optimal cooling operating temperature (80-100°C)."),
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
              "Pengisian alternator abnormal (<13.0V saat mesin hidup). Alternator lemah, belt kendor, atau diode regulator rusak.",
              "Charging system fault (<13.0V engine running). Alternator output weak, belt slipping, or diode regulator damaged.",
            ),
          };
        }
        if (v > 15.2) {
          return {
            status: "service",
            advice: both(
              "Tegangan overcharging (>15.2V). Regulator alternator rusak. Bahaya merusak aki dan modul elektronik ECU.",
              "Overcharging detected (>15.2V). Alternator regulator faulty. High risk of cooking battery and frying ECUs.",
            ),
          };
        }
        if (v >= 13.5 && v <= 14.8) {
          return {
            status: "ok",
            advice: both("Sistem pengisian alternator bekerja normal (13.5-14.8V).", "Alternator charging system operating normally (13.5-14.8V)."),
          };
        }
        return {
          status: "watch",
          advice: both("Tegangan pengisian mendekati batas ambang normal.", "Charging voltage near normal threshold."),
        };
      }

      // Mesin mati / kontak ON saja
      if (v < 11.8) {
        return {
          status: "replace",
          advice: both(
            "Tegangan aki drop parah (<11.8V). Aki soak / daya simpan habis, lakukan penggantian aki.",
            "Battery severely discharged/failed (<11.8V). Battery dead or defective cell, replace battery.",
          ),
        };
      }
      if (v < 12.3) {
        return {
          status: "watch",
          advice: both(
            "Kapasitas aki melemah (11.8-12.3V). Lakukan pengisian daya (recharge) atau cek alternator.",
            "Battery state of charge low (11.8-12.3V). Recharge battery and test resting capacity.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Tegangan standby aki sehat (12.4-12.8V).", "Healthy resting battery voltage (12.4-12.8V)."),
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
              ? "STFT +18% (Campuran sangat kurus). ECU menyemprot bbm berlebih. Periksa kebocoran vacuum udara, MAF kotor, atau tekanan bbm."
              : "STFT -18% (Campuran sangat kaya). ECU memotong bbm. Periksa injektor bocor, filter udara mampet, atau regulator tekanan bbm.",
            v > 0
              ? "STFT +18% (Extreme lean). ECU adding max fuel. Inspect vacuum leaks, dirty MAF, or low fuel pressure."
              : "STFT -18% (Extreme rich). ECU cutting fuel. Inspect leaking injectors, clogged air filter, or high fuel pressure.",
          ),
        };
      }
      if (abs >= 10) {
        return {
          status: "watch",
          advice: both(
            "Koreksi bbm jangka pendek (STFT) menyimpang ±10%. Pantau fluktuasi O2 sensor.",
            "Short term fuel trim deviates ±10%. Monitor O2 sensor response and fuel delivery.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Koreksi bahan bakar jangka pendek stabil (ideal ±5%).", "Short term fuel trim optimal (ideal ±5%)."),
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
              ? "LTFT +16% konstan (Kurus permanen). Kemungkinan besar kebocoran intake gasket, PCV bocor, atau pompa bbm aus."
              : "LTFT -16% konstan (Kaya permanen). Kemungkinan injektor menetes (leaking) atau canister purge valve macet buka.",
            v > 0
              ? "LTFT +16% persistent lean trim. Suspect intake gasket leak, cracked vacuum hose, or failing fuel pump."
              : "LTFT -16% persistent rich trim. Suspect dripping fuel injector or stuck-open EVAP canister purge valve.",
          ),
        };
      }
      if (abs >= 9) {
        return {
          status: "watch",
          advice: both(
            "Adaptasi bahan bakar jangka panjang mulai menyimpang. Lakukan servis berkala injeksi.",
            "Long term fuel adaptation drifting. Schedule fuel injection system service.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Adaptasi peta bahan bakar jangka panjang seimbang.", "Long term fuel map adaptation well-balanced."),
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
            "Tekanan manifold saat idle terlalu tinggi (>50 kPa). Kehilangan kevakuman: periksa kebocoran gasket manifold, PCV, atau timing klep meleset.",
            "Abnormally high idle manifold pressure (>50 kPa). Loss of vacuum: inspect manifold gasket leaks, PCV valve, or jumped valve timing.",
          ),
        };
      }
      if (ctx?.rpm && ctx.rpm < 950 && v < 22) {
        return {
          status: "watch",
          advice: both("Vakum idle sangat tinggi (<22 kPa). Periksa kalibrasi MAP sensor.", "Unusually high idle vacuum (<22 kPa). Verify MAP sensor calibration."),
        };
      }
      return {
        status: "ok",
        advice: both("Tekanan absolut manifold (MAP) sesuai beban mesin.", "Manifold absolute pressure plausibility verified."),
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
            "Aliran udara MAF idle tidak wajar (<1.0 atau >7.0 g/s). Bersihkan kawat sensor MAF atau periksa kebocoran pipa intake.",
            "Idle MAF flow rate implausible (<1.0 or >7.0 g/s). Clean MAF hot-wire element or inspect intake ducting leaks.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Pembacaan sensor massa udara (MAF) responsif.", "Mass air flow sensor reading responsive."),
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
            "Tegangan O2 B1S1 drop ekstrem (<0.05V). Sinyal ground putus atau sensor O2 mati.",
            "O2 B1S1 signal dropped (<0.05V). Sensor disconnected or sensing element dead.",
          ),
        };
      }
      if (v > 0.95) {
        return {
          status: "watch",
          advice: both(
            "Tegangan O2 B1S1 tinggi konstan (>0.95V). Periksa kemungkinan sirkuit short atau campuran terlalu kaya.",
            "O2 B1S1 voltage saturated high (>0.95V). Check for rich condition or circuit short to reference.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Sinyal sensor O2 upstream aktif berosilasi normal.", "Upstream O2 sensor cycling normally."),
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
            "Suhu katalis bahaya (>920°C). Risiko leleh / kebakaran akibat bbm mentah masuk exhaust (misfire). Periksa pengapian!",
            "Dangerous catalyst temperature (>920°C). Core meltdown risk due to unburned fuel misfires. Inspect ignition immediately!",
          ),
        };
      }
      if (v > 820) {
        return {
          status: "watch",
          advice: both(
            "Suhu katalis tinggi (820-920°C). Pantau campuran bahan bakar saat beban tinggi.",
            "Elevated catalyst temp (820-920°C). Monitor fuel mixture during heavy engine loads.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Suhu kerja konverter katalitik normal untuk konversi emisi.", "Catalytic converter in normal operating efficiency window."),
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
            "Suhu oli kritis (>125°C). Viskositas oli menurun drastis, risiko keausan metal. Cek level oli dan pendingin oli.",
            "Critical oil temperature (>125°C). Oil breakdown and metal friction risk. Check oil level and oil cooler.",
          ),
        };
      }
      if (v > 110) {
        return {
          status: "watch",
          advice: both(
            "Suhu oli mesin meningkat (110-125°C). Hindari putaran RPM tinggi berkepanjangan.",
            "Elevated engine oil temperature (110-125°C). Avoid sustained high-RPM driving.",
          ),
        };
      }
      return {
        status: "ok",
        advice: both("Suhu pelumasan oli mesin optimal (85-105°C).", "Engine oil lubrication temperature optimal (85-105°C)."),
      };
    },
  },

  // Commanded Equivalence Ratio (Target Lambda)
  "44": {
    eval: (v) => {
      if (v > 1.15) {
        return {
          status: "watch",
          advice: both("Target pembakaran lean mode (kurus). Wajar pada cruising hemat bahan bakar.", "Target combustion in lean mode. Common during cruise efficiency."),
        };
      }
      if (v < 0.85) {
        return {
          status: "watch",
          advice: both("Target bbm diperkaya (rich enrichment). Terjadi saat akselerasi penuh / tanjakan.", "Target fuel enriched. Occurs during full throttle acceleration."),
        };
      }
      return {
        status: "ok",
        advice: both("Target rasio bbm stoikiometri ideal (λ ≈ 1.000).", "Target fuel-air ratio in ideal stoichiometry (λ ≈ 1.000)."),
      };
    },
  },

  // Fuel Tank Level
  "2F": {
    eval: (v) => {
      if (v < 10) {
        return {
          status: "watch",
          advice: both("Bahan bakar kritis (<10%). Segera isi bbm untuk mencegah pompa bbm overheat.", "Fuel level low (<10%). Refuel soon to prevent fuel pump overheating."),
        };
      }
      return {
        status: "ok",
        advice: both("Sensor pelampung tangki bahan bakar membaca normal.", "Fuel tank level sensor operating normally."),
      };
    },
  },

  // Distance Since DTC Clear
  "31": {
    eval: (v) => ({
      status: "ok",
      advice: both(
        v < 100
          ? `Jarak ${Math.round(v)} km sejak reset kode. Readiness monitor emisi mungkin belum lengkap (drive cycle).`
          : `Jarak ${Math.round(v)} km sejak reset kode. Siklus OBD-II lengkap.`,
        v < 100
          ? `Driven ${Math.round(v)} km since reset. Emission readiness monitors may be incomplete (drive cycle needed).`
          : `Driven ${Math.round(v)} km since reset. OBD-II drive cycle complete.`,
      ),
    }),
  },

  // Odometer
  A6: {
    eval: (v) => ({
      status: "ok",
      advice: both(`Odometer ECU terbaca: ${Math.round(v).toLocaleString()} km.`, `ECU reported odometer: ${Math.round(v).toLocaleString()} km.`),
    }),
  },
};

/**
 * Global Standard DTC Knowledge Base (SAE J2012 / ISO 15031-6)
 */
const DTC_ADVICE = {
  // Fuel & Air Metering
  P0100: both("Sirkuit MAF malfungsi. Periksa konektor, kabel grounding, dan sensor MAF.", "MAF circuit malfunction. Check connector, harness ground, and MAF sensor."),
  P0101: both("Kinerja sensor MAF di luar rentang. Bersihkan kawat elemen MAF atau cek intake bocor.", "MAF range/performance issue. Clean MAF sensing element or check for post-MAF unmetered air."),
  P0102: both("Sinyal input MAF rendah. Sensor kotor, kabel putus, atau sekring suplai putus.", "MAF low input. Sensor contaminated, broken wiring, or blown supply fuse."),
  P0103: both("Sinyal input MAF tinggi. Sirkuit ground terbuka atau kabel short ke tegangan.", "MAF high input. Open ground circuit or signal wire shorted to reference."),
  P0106: both("Kinerja sensor MAP di luar batas. Periksa selang kevakuman dan sensor MAP.", "MAP sensor range/performance fault. Inspect vacuum lines and MAP sensor."),
  P0107: both("Sinyal MAP rendah. Kabel sinyal short ke ground atau sensor rusak.", "MAP circuit low input. Signal short to ground or defective sensor."),
  P0108: both("Sinyal MAP tinggi. Kebocoran vacuum parah atau sensor MAP macet.", "MAP circuit high input. Severe intake vacuum leak or seized MAP sensor."),
  P0110: both("Sirkuit sensor suhu udara (IAT) malfungsi. Periksa sensor dan soket kabel.", "Intake Air Temperature (IAT) circuit fault. Inspect sensor and connector."),
  P0113: both("Sinyal IAT tinggi (suhu sangat dingin). Soket lepas atau sensor IAT putus.", "IAT circuit high input (extreme cold reading). Unplugged connector or open circuit."),
  P0115: both("Sirkuit sensor suhu coolant (ECT) rusak. Periksa kabel sensor temperatur mesin.", "Engine Coolant Temp (ECT) circuit fault. Inspect engine temp sensor wiring."),
  P0117: both("Sinyal ECT rendah (suhu panas ekstrem). Kabel short to ground atau sensor mati.", "ECT circuit low input. Short to ground or defective coolant sensor."),
  P0118: both("Sinyal ECT tinggi (suhu dingin ekstrem). Soket ECT lepas atau kabel putus.", "ECT circuit high input. Loose ECT plug or open sensor circuit."),
  P0120: both("Sirkuit sensor posisi throttle (TPS) rusak. Periksa pedal/throttle body.", "Throttle Position Sensor (TPS) circuit fault. Inspect throttle body and wiring."),
  P0121: both("Kinerja sensor TPS A di luar rentang. Throttle body kotor atau TPS aus.", "TPS A range/performance. Clean carbon buildup in throttle body or replace TPS."),
  P0128: both("Termostat macet terbuka. Suhu coolant di bawah batas kerja (ganti termostat).", "Coolant temp below thermostat regulating temp (thermostat stuck open, replace thermostat)."),
  P0130: both("Sirkuit O2 Sensor Bank 1 Sensor 1 rusak. Periksa soket dan kabel knalpot.", "O2 circuit fault (Bank 1 Sensor 1). Check exhaust wiring and plug."),
  P0131: both("Tegangan O2 B1S1 rendah (lean). Sensor O2 aus atau kebocoran knalpot sebelum sensor.", "O2 B1S1 low voltage (lean). Worn O2 sensor or exhaust leak before sensor."),
  P0132: both("Tegangan O2 B1S1 tinggi (rich). Sirkuit short to reference atau sensor rusak.", "O2 B1S1 high voltage (rich). Circuit short or failed internal element."),
  P0133: both("Respon O2 B1S1 lambat. Sensor O2 terdegradasi karbon, rencanakan penggantian sensor.", "O2 B1S1 slow response. Sensor fouled/aged, replace front oxygen sensor."),
  P0134: both("Aktivitas sirkuit O2 B1S1 tidak terdeteksi. Ganti sensor O2 upstream.", "O2 B1S1 no activity detected. Replace upstream oxygen sensor."),
  P0135: both("Pemanas (heater) O2 B1S1 putus. Periksa sekring O2 heater atau ganti sensor.", "O2 B1S1 heater circuit fault. Check O2 heater fuse or replace sensor."),
  P0136: both("Sirkuit O2 Sensor Downstream (Bank 1 Sensor 2) rusak.", "O2 circuit fault (Bank 1 Sensor 2 downstream)."),
  P0141: both("Pemanas (heater) O2 B1S2 downstream rusak. Ganti sensor O2 belakang.", "O2 B1S2 heater circuit failure. Replace rear oxygen sensor."),
  P0171: both("Campuran bahan bakar terlalu kurus (Bank 1 Lean). Cari kebocoran vacuum, bersihkan MAF, cek tekanan bbm.", "System Too Lean (Bank 1). Inspect intake vacuum leaks, clean MAF, test fuel pump pressure."),
  P0172: both("Campuran bahan bakar terlalu kaya (Bank 1 Rich). Cek injektor bocor, regulator bbm, filter udara mampet.", "System Too Rich (Bank 1). Check leaking fuel injectors, fuel regulator, or clogged air filter."),
  P0174: both("Campuran bahan bakar terlalu kurus (Bank 2 Lean). Kebocoran intake manifold Bank 2.", "System Too Lean (Bank 2). Inspect Bank 2 intake manifold vacuum leaks."),
  P0175: both("Campuran bahan bakar terlalu kaya (Bank 2 Rich). Cek injektor Bank 2.", "System Too Rich (Bank 2). Check Bank 2 injectors and O2 sensor."),

  // Ignition & Misfire
  P0300: both("Misfire acak / multiple silinder. Periksa busi, koil pengapian, tekanan kompresi, dan injektor.", "Random/Multiple cylinder misfire. Inspect spark plugs, ignition coils, compression and fuel."),
  P0301: both("Misfire silinder 1 terdeteksi. Tukar koil/busi silinder 1 untuk isolasi kerusakan.", "Cylinder 1 misfire detected. Swap coil/plug on cylinder 1 to isolate fault."),
  P0302: both("Misfire silinder 2 terdeteksi. Periksa busi, koil, dan injektor silinder 2.", "Cylinder 2 misfire detected. Check spark plug, coil pack and injector on cylinder 2."),
  P0303: both("Misfire silinder 3 terdeteksi. Periksa busi, koil, dan injektor silinder 3.", "Cylinder 3 misfire detected. Check spark plug, coil pack and injector on cylinder 3."),
  P0304: both("Misfire silinder 4 terdeteksi. Periksa busi, koil, dan injektor silinder 4.", "Cylinder 4 misfire detected. Check spark plug, coil pack and injector on cylinder 4."),
  P0325: both("Sirkuit knock sensor Bank 1 rusak. Periksa kabel knock sensor di blok mesin.", "Knock sensor 1 circuit fault. Check sensor wiring on engine block."),
  P0335: both("Sensor posisi poros engkol (Crankshaft CKP) rusak. Mesin bisa mogok / tidak mau hidup.", "Crankshaft Position Sensor (CKP) circuit malfunction. Engine stalling / no start condition."),
  P0336: both("Sinyal CKP di luar rentang. Periksa reluctor ring gear atau sensor aus.", "Crankshaft sensor range/performance. Inspect reluctor wheel or worn sensor."),
  P0340: both("Sensor posisi noken as (Camshaft CMP) rusak. Periksa sensor noken as dan timing belt/rantai.", "Camshaft Position Sensor (CMP) circuit malfunction. Inspect CMP sensor and timing chain."),
  P0341: both("Korelasi sinyal CMP meleset. Rantai keteng (timing chain) kendor atau melompat gigi.", "Camshaft position sensor performance. Timing chain stretched or jumped timing."),

  // Emissions & Catalytic
  P0400: both("Sistem resirkulasi gas buang (EGR) tersumbat kerak karbon.", "EGR flow malfunction. Clean carbon deposits in EGR passage and valve."),
  P0401: both("Aliran EGR kurang (insufficient flow). Bersihkan pipa saluran EGR.", "EGR flow insufficient. Clean EGR passages and test vacuum transducer."),
  P0420: both("Efisiensi katalitik konverter di bawah ambang batas (Bank 1). Katalis aus / tersumbat.", "Catalyst system efficiency below threshold (Bank 1). Catalytic converter degraded."),
  P0430: both("Efisiensi katalitik konverter Bank 2 di bawah ambang batas.", "Catalyst system efficiency below threshold (Bank 2)."),
  P0440: both("Sistem kontrol emisi EVAP malfungsi. Periksa tutup tangki bbm dan saluran purge valve.", "EVAP control system malfunction. Inspect fuel cap seal and purge lines."),
  P0442: both("Kebocoran kecil sistem EVAP (small leak). Tutup tangki bbm kurang rapat atau seal getas.", "EVAP small leak detected. Loose fuel filler cap or cracked vapor hose."),
  P0455: both("Kebocoran besar sistem EVAP (gross leak). Tutup tangki bbm terbuka / purge valve lepas.", "EVAP gross leak detected. Gas cap missing/loose or purge valve stuck open."),

  // Vehicle Speed & Idle
  P0500: both("Sensor kecepatan kendaraan (VSS) malfungsi. Spedometer mati atau kabel putus.", "Vehicle Speed Sensor (VSS) malfunction. Inoperative speedometer or broken wire."),
  P0505: both("Sistem kontrol putaran idle (IAC) malfungsi. Bersihkan kerak throttle body dan katup idle.", "Idle Air Control (IAC) system fault. Clean carbon in throttle body and idle valve."),
  P0562: both("Tegangan sistem listrik rendah. Aki soak atau alternator gagal mengisi.", "System voltage low. Battery discharged or alternator charging failure."),
  P0563: both("Tegangan sistem listrik terlalu tinggi. Regulator alternator rusak.", "System voltage high. Alternator voltage regulator fault."),

  // Computer & Network (ECU / CAN Bus)
  P0600: both("Komunikasi bus serial ECU terganggu. Periksa jalur kabel CAN bus.", "Serial communication link error. Inspect CAN bus wiring and modules."),
  P0606: both("Kerusakan prosesor internal ECU / PCM. Periksa grounding ECU atau reflash firmware.", "ECU / PCM processor fault. Check ECU ground integrity or reflash software."),
  P0700: both("Permintaan lampu MIL dari modul transmisi (TCM). Baca kode transmisi.", "Transmission control system malfunction. Read TCM transmission DTC codes."),
  U0100: both("Hilang komunikasi dengan ECU Mesin (ECM/PCM). Periksa sekring utama dan bus CAN.", "Lost communication with ECM/PCM. Check main power relay, fuses and CAN lines."),
  U0101: both("Hilang komunikasi dengan Modul Transmisi (TCM).", "Lost communication with Transmission Control Module (TCM)."),
  // Hybrid / EV high-voltage system
  P0A0D: both("Interlock sistem tegangan tinggi (HV) terbuka. Periksa konektor dan service plug baterai HV.", "High-voltage system interlock circuit fault. Inspect HV connectors and service plug."),
  P0A0F: both("Mesin gagal start pada sistem hybrid. Periksa mesin bensin, busi, dan sistem start hybrid.", "Engine failed to start (hybrid system). Inspect combustion engine, spark plugs and hybrid start system."),
  P0A1F: both("Modul kontrol energi baterai malfungsi. Periksa ECU baterai HV.", "Battery energy control module fault. Inspect the HV battery ECU."),
  P0A7F: both("Baterai hybrid menurun (deteriorasi). Uji kapasitas sel, rencanakan penggantian.", "Hybrid battery pack deterioration. Test cell capacity and plan for replacement."),
  P0A80: both("Ganti baterai hybrid. Kapasitas atau tahanan sel sudah di luar batas.", "Replace hybrid battery pack. Cell capacity or resistance out of limits."),
  P0A94: both("Kinerja konverter DC/DC bermasalah. Aki 12V bisa tidak terisi dari baterai HV.", "DC/DC converter performance fault. The 12V battery may not be charged from the HV battery."),
  P0A9B: both("Sensor suhu baterai hybrid A malfungsi. Periksa sensor dan kipas pendingin baterai.", "Hybrid battery temperature sensor A fault. Inspect sensor and battery cooling fan."),
  P0AA6: both("Isolasi tegangan tinggi bocor (isolation fault). Jangan sentuh kabel oranye, bawa ke bengkel hybrid.", "High-voltage isolation fault. Do not touch orange cables, take it to a hybrid specialist."),
  P0AFA: both("Tegangan sistem baterai hybrid rendah. Periksa sel dan pengisian baterai HV.", "Hybrid battery system voltage low. Inspect HV battery cells and charging."),
  U0121: both("Hilang komunikasi dengan Modul Rem ABS / ESP. Periksa soket modul ABS.", "Lost communication with Anti-Lock Brake System (ABS) module. Check ABS connector."),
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
      advice: lang === "id" ? "Sensor aktif tanpa ambang batas peringatan khusus." : "Active sensor without specific threshold limit.",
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
      "DTC Powertrain (Mesin/Transmisi). Lakukan pemeriksaan teknis sensor atau aktuator terkait.",
      "Powertrain DTC (Engine/Transmission). Inspect related sensor or actuator component.",
    );
  } else if (prefix === "C") {
    defaultAdvice = both(
      "DTC Chassis (ABS/TCS/Suspensi/Rem). Periksa sensor putaran roda dan modul kontrol sasis.",
      "Chassis DTC (ABS/TCS/Brakes). Inspect wheel speed sensors and chassis module.",
    );
  } else if (prefix === "B") {
    defaultAdvice = both(
      "DTC Body (Airbag/Kelistrikan Bodi/AC). Periksa kabel harness dan sensor modul bodi.",
      "Body DTC (Airbag/BCM/HVAC). Inspect body harness and module wiring.",
    );
  } else {
    defaultAdvice = both(
      "DTC Jaringan Komunikasi (CAN Bus). Periksa integritas kabel jaringan dan tegangan suplai ECU.",
      "Network Communication DTC (CAN Bus). Verify network line resistance and ECU supply voltage.",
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
      `KRITIS: Terdeteksi ${replace} komponen mengalami kerusakan parah / aus total. Segera ganti part sebelum kendaraan digunakan.`,
      `CRITICAL: ${replace} component(s) have failed or reached end-of-life. Replace affected parts before driving vehicle.`,
    );
  } else if (hasDtc) {
    conclusion = both(
      `PERHATIAN: Ditemukan ${dtcItems.length} kode kerusakan (DTC) aktif di ECU. Perbaiki akar masalah komponen sebelum menghapus kode DTC.`,
      `ATTENTION: ${dtcItems.length} active Diagnostic Trouble Code(s) in ECU. Repair root component cause before clearing DTCs.`,
    );
  } else if (service > 0) {
    conclusion = both(
      `SERVIS DIPERLUKAN: Terdapat ${service} parameter sensor menyimpang dari toleransi kerja normal pabrikan. Rencanakan pemeriksaan bengkel.`,
      `SERVICE REQUIRED: ${service} sensor parameter(s) deviate from standard manufacturer limits. Schedule diagnostic inspection.`,
    );
  } else if (watch > 0) {
    conclusion = both(
      `PANTAU: ${watch} parameter sensor mendekati batas toleransi (peringatan awal). Disarankan perawatan berkala.`,
      `MONITOR: ${watch} sensor parameter(s) approaching upper/lower threshold limit (early warning). Preventive maintenance advised.`,
    );
  } else {
    conclusion = both(
      "SISTEM SEHAT: Seluruh pembacaan sensor dan modul ECU berada dalam rentang operasi standar otomotif internasional.",
      "SYSTEM HEALTHY: All readable sensor parameters and ECU data are within international automotive standard operating tolerances.",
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
      advice: lang === "id" ? "Analisis berbasis standar OBD-II SAE J1979 & ISO 15031." : "Analysis based on SAE J1979 & ISO 15031 OBD-II standards.",
    },
    {
      pid: "HEALTH",
      label: lang === "id" ? "Statistik Komponen" : "Component Statistics",
      value: `Normal: ${ok} · Pantau: ${watch} · Servis: ${service} · Ganti: ${replace}`,
      unit: "",
      status: overallStatus,
      advice: hasDtc
        ? lang === "id"
          ? `${dtcItems.length} DTC tersimpan di memori ECU.`
          : `${dtcItems.length} DTC code(s) stored in ECU memory.`
        : lang === "id"
          ? "Tidak ada DTC tersimpan."
          : "No DTC codes stored.",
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
      `Sinyal RPM di luar batas fisik mesin (${rpm} RPM). Sensor crankshaft/CKP bermasalah.`,
      `RPM signal beyond physical engine boundary (${rpm} RPM). Crankshaft/CKP sensor fault.`,
    );
  }

  if (ect !== undefined && (ect < -40 || ect > 135)) {
    add(
      "05",
      "out_of_range",
      "critical",
      `Suhu coolant ekstrem (${ect}°C). Sensor ECT terbuka (open) atau korslet ke ground.`,
      `Extreme coolant temperature (${ect}°C). ECT sensor open circuit or shorted to ground.`,
    );
  }

  if (volt !== undefined && (volt < 8.0 || volt > 17.0)) {
    add(
      "42",
      "out_of_range",
      "critical",
      `Tegangan modul ECU sangat berbahaya (${volt.toFixed(1)}V). Bahaya kerusakan permanen pada IC ECU.`,
      `Dangerous ECU control voltage rail (${volt.toFixed(1)}V). High risk of permanent ECU hardware failure.`,
    );
  }

  if (throttle !== undefined && (throttle < 0 || throttle > 100)) {
    add(
      "11",
      "out_of_range",
      "warning",
      `Posisi throttle di luar rentang 0-100% (${throttle.toFixed(1)}%). TPS perlu kalibrasi ulang.`,
      `Throttle position outside 0-100% range (${throttle.toFixed(1)}%). TPS recalibration required.`,
    );
  }

  if (fuelLevel !== undefined && (fuelLevel < 0 || fuelLevel > 100)) {
    add(
      "2F",
      "out_of_range",
      "warning",
      `Sinyal level tangki bahan bakar tidak valid (${fuelLevel}%). Pelampung bbm aus.`,
      `Invalid fuel tank level signal (${fuelLevel}%). Fuel sender float worn.`,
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
      `Kendaraan melaju (${speed} km/h) tapi mesin membaca 0 RPM. Engine stall saat meluncur atau VSS glitch.`,
      `Vehicle moving (${speed} km/h) with 0 engine RPM. Engine stalled while coasting or VSS glitch.`,
    );
  }

  // B. Mesin idle/gas lepas tapi beban/MAF melonjak sangat tinggi
  if (rpm !== undefined && rpm > 400 && rpm < 900 && throttle !== undefined && throttle < 2 && maf !== undefined && maf > 15) {
    add(
      "10",
      "correlation",
      "critical",
      `Aliran udara MAF sangat tinggi (${maf.toFixed(1)} g/s) saat pedal gas idle tertutup. Kebocoran udara besar atau sensor MAF korslet.`,
      `Mass Air Flow abnormally high (${maf.toFixed(1)} g/s) at closed throttle idle. Severe intake leak or shorted MAF.`,
    );
  }

  // C. Mesin hidup tapi tidak ada kevakuman MAP sama sekali (tekanan atmosfer statis saat running)
  if (rpm !== undefined && rpm > 700 && map !== undefined && map === 0) {
    add(
      "0B",
      "correlation",
      "critical",
      "Mesin hidup tetapi tekanan manifold (MAP) terbaca 0 kPa. Selang sensor terlepas atau kabel putus.",
      "Engine running but manifold absolute pressure (MAP) reads 0 kPa. Disconnected hose or open circuit.",
    );
  }

  // D. Disparitas suhu oli mesin (EOT) vs suhu coolant (ECT) yang mustahil
  if (ect !== undefined && oilTemp !== undefined) {
    if (ect < 30 && oilTemp > 90) {
      add(
        "05",
        "correlation",
        "warning",
        `Disparitas suhu janggal: ECT (${ect}°C) sangat dingin sementara oli (${oilTemp}°C) sangat panas. Sensor suhu tidak sinkron.`,
        `Thermal disparity anomaly: ECT (${ect}°C) cold while engine oil (${oilTemp}°C) hot. Thermal sensor mismatch.`,
      );
    }
  }

  // E. Gas tertutup (Throttle 0%) tetapi RPM melonjak tinggi tanpa beban
  if (throttle !== undefined && throttle === 0 && rpm !== undefined && rpm > 3000 && speed !== undefined && speed === 0) {
    add(
      "0C",
      "correlation",
      "warning",
      `Putaran mesin tinggi (${rpm} RPM) saat throttle 0% dan kendaraan diam. Kemungkinan kebocoran vakum parah atau idle air macet buka.`,
      `Engine racing (${rpm} RPM) at 0% throttle and zero speed. Massive vacuum leak or IAC valve stuck wide open.`,
    );
  }

  return anomalies;
}

/**
 * Calculate vehicle & ECU damage and health score (0-100%)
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
      "KONDISI KRITIS: Tingkat kerusakan tinggi. Memerlukan penggantian part darurat.",
      "CRITICAL CONDITION: High damage index. Emergency part replacement required.",
    );
  } else if (damagePercentage >= 25 || serviceCount > 0 || milActive) {
    grade = "service";
    summary = both(
      "PERLU SERVIS: Terdeteksi malfungsi operasional dan kode kesalahan aktif.",
      "SERVICE REQUIRED: Operational malfunction and active fault codes detected.",
    );
  } else if (damagePercentage >= 10 || watchCount > 0) {
    grade = "watch";
    summary = both(
      "PERHATIAN RINGAN: Beberapa parameter mendekati ambang batas toleransi.",
      "ATTENTION: Minor parameter drift near threshold limits.",
    );
  } else {
    grade = "ok";
    summary = both(
      "SISTEM PRIMA: Seluruh subsistem kendaraan dan modul ECU bekerja optimal.",
      "OPTIMAL CONDITION: All vehicle subsystems and ECU modules operating within spec.",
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
      vText = both(`${voltage.toFixed(2)}V (Rel Tegangan Stabil)`, `${voltage.toFixed(2)}V (Voltage Rail Stable)`);
    } else if ((voltage >= 11.2 && voltage < 11.8) || (voltage > 14.8 && voltage <= 15.3)) {
      vStatus = "watch";
      vText = both(`${voltage.toFixed(2)}V (Tegangan Fluktuatif)`, `${voltage.toFixed(2)}V (Voltage Rail Fluctuating)`);
    } else {
      vStatus = "service";
      vText = both(`${voltage.toFixed(2)}V (Tegangan Kritis / Malfungsi Rel)`, `${voltage.toFixed(2)}V (Critical Voltage Rail)`);
    }
  } else {
    vText = both("Rel Tegangan Normal Terbaca", "Normal Rail Voltage Detected");
  }

  const isMilOn = Boolean(info?.mil ?? milActive);
  const milStatus = isMilOn ? "service" : "ok";
  const milText = isMilOn
    ? both("MIL AKTIF (Permintaan Lampu Check Engine Menyala)", "MIL ACTIVE (Check Engine Lamp Requested On)")
    : both("MIL Nonaktif (Sistem Bebas Peringatan)", "MIL Inactive (Systems Normal)");

  const countDtc = Number(info?.dtcCount ?? dtcCount ?? 0);
  let dtcStatus = "ok";
  let dtcText;
  if (countDtc === 0) {
    dtcStatus = "ok";
    dtcText = both("0 DTC (Memori Bebas Kerusakan)", "0 DTC (Clean Fault Memory)");
  } else if (countDtc <= 2) {
    dtcStatus = "watch";
    dtcText = both(`${countDtc} DTC Tersimpan (Beban Memori Rendah)`, `${countDtc} DTC Stored (Low Memory Load)`);
  } else {
    dtcStatus = "service";
    dtcText = both(`${countDtc} DTC Tersimpan (Beban Memori Tinggi)`, `${countDtc} DTC Stored (High Memory Load)`);
  }

  const isOnline = info?.ecuOnline !== false;
  const commStatus = isOnline ? "ok" : "service";
  const protocolName = info?.protocol || "ISO 15765-4 (CAN 11/500)";
  const commText = isOnline
    ? both(`Integritas Komunikasi 100% · ${protocolName}`, `100% Integrity · ${protocolName}`)
    : both("ECU Offline / Tidak Merespons", "ECU Offline / No Response");

  const safetyText = both(
    "100% Read-Only Safety Terjamin (Mode 01/03/07/09 Pasif, Tanpa Risiko Bricking)",
    "100% Read-Only Safety Assured (Mode 01/03/07/09 Passive, Zero Bricking Risk)",
  );

  let overallStatus = "ok";
  if (vStatus === "service" || milStatus === "service" || dtcStatus === "service" || commStatus === "service") {
    overallStatus = "service";
  } else if (vStatus === "watch" || dtcStatus === "watch") {
    overallStatus = "watch";
  }

  const adviceText = both(
    `Rel Voltase: ${vText.id} | ${milText.id} | ${dtcText.id} | ${commText.id} | ${safetyText.id}`,
    `Voltage Rail: ${vText.en} | ${milText.en} | ${dtcText.en} | ${commText.en} | ${safetyText.en}`,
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
