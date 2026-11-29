export const PID_CATALOG = [
  { pid: "04", label: "Beban mesin", unit: "%", min: 0, max: 100, decimals: 0 },
  { pid: "05", label: "Coolant", unit: "°C", min: -40, max: 130, decimals: 0 },
  { pid: "06", label: "STFT B1", unit: "%", min: -25, max: 25, decimals: 1 },
  { pid: "07", label: "LTFT B1", unit: "%", min: -25, max: 25, decimals: 1 },
  { pid: "0A", label: "Tekanan bahan bakar", unit: "kPa", min: 0, max: 765, decimals: 0 },
  { pid: "0B", label: "MAP", unit: "kPa", min: 0, max: 255, decimals: 0 },
  { pid: "0C", label: "RPM", unit: "rpm", min: 0, max: 7000, decimals: 0 },
  { pid: "0D", label: "Kecepatan", unit: "km/h", min: 0, max: 180, decimals: 0 },
  { pid: "0E", label: "Timing advance", unit: "°", min: -64, max: 64, decimals: 1 },
  { pid: "0F", label: "Intake air", unit: "°C", min: -40, max: 100, decimals: 0 },
  { pid: "10", label: "MAF", unit: "g/s", min: 0, max: 100, decimals: 1 },
  { pid: "11", label: "Throttle", unit: "%", min: 0, max: 100, decimals: 0 },
  { pid: "14", label: "O2 B1S1", unit: "V", min: 0, max: 1.275, decimals: 2 },
  { pid: "1F", label: "Durasi hidup mesin", unit: "s", min: 0, max: 65535, decimals: 0 },
  { pid: "21", label: "Jarak dengan MIL", unit: "km", min: 0, max: 65535, decimals: 0 },
  { pid: "2F", label: "Level bahan bakar", unit: "%", min: 0, max: 100, decimals: 0 },
  { pid: "30", label: "Pemanasan sejak clear", unit: "x", min: 0, max: 255, decimals: 0 },
  { pid: "31", label: "Jarak sejak clear", unit: "km", min: 0, max: 65535, decimals: 0 },
  { pid: "32", label: "Tekanan uap EVAP", unit: "kPa", min: -8192, max: 8191, decimals: 0 },
  { pid: "33", label: "Tekanan barometrik", unit: "kPa", min: 0, max: 255, decimals: 0 },
  { pid: "3C", label: "Suhu katalis B1S1", unit: "°C", min: -40, max: 6513, decimals: 0 },
  { pid: "42", label: "Tegangan ECU", unit: "V", min: 0, max: 16, decimals: 2 },
  { pid: "43", label: "Beban absolut", unit: "%", min: 0, max: 100, decimals: 0 },
  { pid: "44", label: "Rasio target lambda", unit: "λ", min: 0, max: 2, decimals: 3 },
  { pid: "45", label: "Throttle relatif", unit: "%", min: 0, max: 100, decimals: 0 },
  { pid: "46", label: "Suhu ambient", unit: "°C", min: -40, max: 100, decimals: 0 },
  { pid: "47", label: "Throttle absolut B", unit: "%", min: 0, max: 100, decimals: 0 },
  { pid: "49", label: "Posisi pedal D", unit: "%", min: 0, max: 100, decimals: 0 },
  { pid: "4A", label: "Posisi pedal E", unit: "%", min: 0, max: 100, decimals: 0 },
  { pid: "4C", label: "Target aktuator throttle", unit: "%", min: 0, max: 100, decimals: 0 },
  { pid: "51", label: "Kadar etanol", unit: "%", min: 0, max: 100, decimals: 1 },
  { pid: "52", label: "Tekanan EVAP absolut", unit: "kPa", min: 0, max: 655, decimals: 2 },
  { pid: "5C", label: "Suhu oli mesin", unit: "°C", min: -40, max: 210, decimals: 0 },
  { pid: "5E", label: "Konsumsi bahan bakar", unit: "L/h", min: 0, max: 3212, decimals: 1 },
  { pid: "61", label: "Permintaan torsi", unit: "Nm", min: -125, max: 130, decimals: 0 },
  { pid: "62", label: "Torsi aktual mesin", unit: "Nm", min: -125, max: 130, decimals: 0 },
  { pid: "63", label: "Torsi referensi", unit: "Nm", min: 0, max: 65535, decimals: 0 },
  { pid: "64", label: "Persentase torsi mesin", unit: "%", min: -125, max: 130, decimals: 0 },
  { pid: "A6", label: "Odometer", unit: "km", min: 0, max: 4294967, decimals: 0 },
];

export const PID_BY_ID = new Map(PID_CATALOG.map((meta) => [meta.pid, meta]));

export const FIXED_PIDS = ["0C", "0D", "05", "42", "04", "11"];

export function formatValue(meta, value) {
  if (value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  return value.toFixed(meta.decimals);
}

const LABEL_EN = {
  "04": "Engine load",
  "05": "Coolant",
  "06": "STFT B1",
  "07": "LTFT B1",
  "0A": "Fuel pressure",
  "0B": "MAP",
  "0C": "RPM",
  "0D": "Speed",
  "0E": "Timing advance",
  "0F": "Intake air",
  "10": "MAF",
  "11": "Throttle",
  "14": "O2 B1S1",
  "1F": "Run time",
  "21": "Distance with MIL",
  "2F": "Fuel level",
  "30": "Warm-ups since clear",
  "31": "Distance since clear",
  "32": "EVAP vapor pressure",
  "33": "Barometric pressure",
  "3C": "Cat temp B1S1",
  "42": "ECU voltage",
  "43": "Absolute load",
  "44": "Commanded equivalence ratio",
  "45": "Relative throttle",
  "46": "Ambient temperature",
  "47": "Absolute throttle B",
  "49": "Pedal position D",
  "4A": "Pedal position E",
  "4C": "Commanded throttle actuator",
  "51": "Ethanol percentage",
  "52": "Absolute EVAP pressure",
  "5C": "Engine oil temperature",
  "5E": "Fuel rate",
  "61": "Driver demand torque",
  "62": "Actual torque",
  "63": "Reference torque",
  "64": "Engine torque",
  A6: "Odometer",
};

export function pidLabel(meta, lang) {
  return lang === "en" ? (LABEL_EN[meta.pid] ?? meta.label) : meta.label;
}
