// Hand-drawn animated icon per sensor. Each icon is a small metaphor of what
// the sensor measures (STFT = scales of justice, coolant = thermometer in water,
// spark timing = spark plug ...). The card's value drives the CSS variable --v
// (0..1): it sets levels and angles, and the speed of the animation.
const S = (body) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
const O = (x, y) => `style="transform-origin:${x}px ${y}px"`;

const ICONS = {
  // Fuel trim: scales of justice. Beam leans to rich/lean, pans wobble fast.
  scales: S(`<path d="M12 4v16M8 20h8"/><g class="m-tilt" ${O(12, 6)}><g class="m-wobble" ${O(12, 6)}><path d="M3.5 6.5h17"/><path d="M6 6.5 3 13h6zM18 6.5 15 13h6z"/></g></g>`),
  // Long term trim: hourglass, the slow memory of the ECU.
  hourglass: S(`<path d="M7 3h10M7 21h10M8 3c0 5 4 6 4 9s-4 4-4 9M16 3c0 5-4 6-4 9s4 4 4 9"/><path class="m-fill m-sand-out" ${O(12, 10)} d="M9.5 5.5h5L12 10z"/><path class="m-fill m-sand-in" ${O(12, 19)} d="M9.5 19h5L12 14z"/><path class="m-flow" d="M12 10v6"/>`),
  piston: S(`<path d="M7 3v17h10V3"/><g class="m-bob"><rect x="8" y="8" width="8" height="4" rx="1"/><path d="M12 12v5"/></g>`),
  dumbbell: S(`<g class="m-bob"><path d="M7 12h10"/><rect x="3.5" y="8.5" width="3.5" height="7" rx="1"/><rect x="17" y="8.5" width="3.5" height="7" rx="1"/></g><path d="M4 20h16"/>`),
  coolant: S(`<path d="M9.5 3.5a2 2 0 0 1 4 0v8a3.6 3.6 0 1 1-4 0z"/><rect class="m-fill m-merc" ${O(11.5, 13)} x="10.7" y="5" width="1.6" height="8" rx=".8"/><path class="m-flow" d="M2 19c2-2 3.500-2 5.500 0s3.500 2 5.500 0 3.500-2 5.500 0 2.500 1.200 3 .8"/>`),
  airtemp: S(`<path d="M6 4.5a1.700 1.700 0 0 1 3.400 0v7a3.200 3.200 0 1 1-3.400 0z"/><rect class="m-fill m-merc" ${O(7.700, 13)} x="7" y="6" width="1.400" height="7" rx=".7"/><path class="m-flow" d="M12 8h6.500a2 2 0 1 0-2-2"/><path class="m-flow m-d2" d="M12 12.500h9"/><path class="m-flow m-d3" d="M12 17h5.500a2 2 0 1 1-2 2"/>`),
  sun: S(`<circle cx="12" cy="12" r="4"/><g class="m-spin m-slow" ${O(12, 12)}><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100"/></g>`),
  oilcan: S(`<path d="M3 11h10v8H3z"/><path d="M13 13.500h3.500L21 8"/><path d="M5 11V8.500h4V11"/><path class="m-fill m-fall" d="M21 11.500c.9 1.200 1.300 1.800 1.300 2.400a1.300 1.300 0 0 1-2.600 0c0-.6.400-1.200 1.300-2.400z"/>`),
  cat: S(`<rect x="3" y="8" width="18" height="10" rx="5"/><path class="m-heat" d="M8 10.500v5M12 10.500v5M16 10.500v5"/><path class="m-rise" d="M8 6c1.200-1 1.200-2 0-3"/><path class="m-rise m-d2" d="M12 6c1.200-1 1.200-2 0-3"/><path class="m-rise m-d3" d="M16 6c1.200-1 1.200-2 0-3"/>`),
  pump: S(`<rect x="4" y="3" width="9.500" height="17" rx="1.500"/><rect class="m-fill m-pulse" x="6.500" y="5.500" width="4.500" height="4" rx=".6"/><path d="M13.500 8H16a1.500 1.500 0 0 1 1.500 1.500v6a1.500 1.500 0 0 0 3 0V8L18.500 5.800M3 20h12"/>`),
  rail: S(`<rect x="2.500" y="3.500" width="19" height="4" rx="1.500"/><path d="M6 7.500v3.500M12 7.500v3.500M18 7.500v3.500"/><circle class="m-fill m-fall" cx="6" cy="14" r="1.100"/><circle class="m-fill m-fall m-d2" cx="12" cy="14" r="1.100"/><circle class="m-fill m-fall m-d3" cx="18" cy="14" r="1.100"/>`),
  manifold: S(`<rect x="3" y="3" width="18" height="4" rx="1.500"/><path class="m-flow" d="M6 7v13M10 7v13M14 7v13M18 7v13"/>`),
  baro: S(`<circle cx="12" cy="12" r="9"/><path d="M6.500 17.500l3.500-5 2.500 3 2-2.500 3 4.500z"/><path class="m-needle m-slowsway" ${O(12, 12)} d="M12 12V5.500"/><circle class="m-fill" cx="12" cy="12" r="1.200"/>`),
  flywheel: S(`<g class="m-spin" ${O(12, 12)}><circle cx="12" cy="12" r="8.500"/><path d="M12 3.500v5M19.400 16.300l-4.300-2.500M4.600 16.300l4.300-2.500"/></g><circle class="m-fill" cx="12" cy="12" r="1.800"/>`),
  tire: S(`<path class="m-flow" d="M1.500 8h5M1 12h4.500M1.500 16h5"/><g class="m-spin" ${O(15, 12)}><circle cx="15" cy="12" r="7"/><circle cx="15" cy="12" r="2.500"/><path d="M15 5v4.500M15 14.500V19M8 12h4.500M17.500 12H22"/></g>`),
  spark: S(`<path d="M10 3h4M12 3v5"/><rect x="8.500" y="8" width="7" height="4.500" rx=".8"/><path d="M10.500 12.500V16h3v-3.500M12 16v2"/><path class="m-pulse" d="M8.500 22l3.500-3.200-2.500-1.300 4-3.500"/>`),
  maf: S(`<path d="M2 7h20M2 17h20"/><path class="m-heat m-pulse" d="M12 7v2.500l2 1.200-4 2.200 2 1.200V17"/><path class="m-flow" d="M3 12h5M16 12h5"/>`),
  valve: S(`<circle cx="12" cy="12" r="8.500"/><path class="m-plate" ${O(12, 12)} d="M5.500 12h13"/><circle class="m-fill" cx="12" cy="12" r="1.200"/>`),
  actuator: S(`<circle cx="10.500" cy="13.500" r="7.500"/><path class="m-plate" ${O(10.500, 13.500)} d="M4.500 13.500h12"/><g class="m-spin" ${O(19, 5.500)}><circle cx="19" cy="5.500" r="2.200" stroke-dasharray="1.500 1"/></g>`),
  pedal: S(`<path d="M5 21.500h14"/><g class="m-pedal" ${O(12, 21)}><rect x="8" y="3.500" width="8" height="16" rx="1.500"/><path d="M10 8h4M10 11h4M10 14h4"/></g>`),
  o2: S(`<path d="M5 3h4v5H5z"/><path d="M7 8v8"/><path d="M4.500 16h5v3.500a2.500 2.500 0 0 1-5 0z"/><path class="m-wave" d="M11 9c1.300-3.500 2.700-3.500 4 0s2.700 3.500 4 0 2-2.500 3-1.500"/>`),
  lambda: S(`<path class="m-pulse" d="M8 3.500l8 16M12.300 12.200 7.500 20.500"/><path class="m-wave" d="M3 22c2-2 3-2 5 0"/>`),
  lambdaTarget: S(`<path d="M9 6l6 12M12.200 12.200 8.500 18.500"/><circle class="m-ring" cx="12" cy="12" r="9"/>`),
  stopwatch: S(`<circle cx="12" cy="13.500" r="7.500"/><path d="M10 3h4M12 3v3"/><path class="m-hand" ${O(12, 13.500)} d="M12 13.500V9"/>`),
  flame: S(`<path class="m-flicker" d="M12 3c.8 3.800 5.500 5.200 5.500 10a5.500 5.500 0 0 1-11 0c0-2.300 1.200-3.600 2.500-4.800.2 1.800 1 2.700 2 2.700C10.500 7.800 10.600 5.500 12 3z"/><path class="m-fill m-pulse" d="M12 15c1.500 1 2 2 2 3a2 2 0 0 1-4 0c0-1 .5-2 2-3z"/>`),
  road: S(`<path d="M8 3 4 21M16 3l4 18"/><path class="m-dash" d="M12 4v16"/>`),
  odometer: S(`<rect x="2.500" y="7" width="19" height="10" rx="2"/><path d="M8.800 7v10M15.200 7v10"/><path class="m-roll" d="M5.600 9.500v5M12 9.500v5M18.400 9.500v5"/>`),
  egr: S(`<g class="m-spin m-slow" ${O(12, 12)}><path d="M20 12a8 8 0 0 0-14-5.300M4 12a8 8 0 0 0 14 5.300"/><path d="M6 3v4h4M18 21v-4h-4"/></g>`),
  canister: S(`<rect x="5" y="9" width="10" height="11" rx="2.500"/><path d="M10 9V5.500h5M15 5.500h4"/><circle class="m-bub" cx="19" cy="5" r="1.200"/><circle class="m-bub m-d2" cx="20.500" cy="7" r="1"/><circle class="m-bub m-d3" cx="17.500" cy="7" r=".9"/>`),
  tank: S(`<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M16 4h3.500v3"/><rect class="m-fill m-lvlY" x="5.500" y="9.500" width="13" height="6.500" rx="1.500" style="transform-origin:12px 18px;opacity:.55"/><path class="m-slosh" d="M5 12c2-1.500 3-1.500 5 0s3 1.500 5 0 2.500-1.200 4-.2"/>`),
  evap: S(`<rect x="3" y="9" width="18" height="11" rx="3"/><path d="M16 6h3.500v3"/><circle class="m-bub" cx="8" cy="14" r="1.300"/><circle class="m-bub m-d2" cx="12" cy="15" r="1.700"/><circle class="m-bub m-d3" cx="16" cy="14" r="1.100"/>`),
  ethanol: S(`<path d="M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z"/><path class="m-pulse" d="M10.200 11.500h3.800M10.200 11.500v5h3.800M10.200 14h3"/>`),
  battery: S(`<rect x="3" y="8" width="18" height="11" rx="2"/><path d="M7 8V5.500M17 8V5.500"/><rect class="m-fill m-lvlX" ${O(5, 13.500)} x="5" y="10.500" width="14" height="6" rx="1"/><path class="m-bolt m-pulse" d="M12.700 9.500 9.500 13.500h3l-1 3.500"/>`),
  hybrid: S(`<rect x="2.500" y="9" width="16" height="10" rx="2"/><path d="M20.500 12.500v3"/><rect class="m-fill m-cell" x="4.500" y="11" width="3" height="6" rx=".6"/><rect class="m-fill m-cell m-d2" x="8.800" y="11" width="3" height="6" rx=".6"/><rect class="m-fill m-cell m-d3" x="13.100" y="11" width="3" height="6" rx=".6"/><path d="M14 6.500c0-3 3-4 6-4 0 3-1.200 5-6 4z"/>`),
  injector: S(`<path d="M9 2.500h6v5.500l-1.500 3h-3L9 8z"/><path class="m-spray" d="M9.500 14.500l-3.500 6M12 14v7M14.500 14.500l3.500 6"/>`),
  drip: S(`<path d="M3 4.500h9a4 4 0 0 1 4 4V10"/><path d="M14 10h4"/><circle class="m-fill m-fall" cx="16" cy="13" r="1.500"/><circle class="m-fill m-fall m-d2" cx="16" cy="13" r="1.500"/><circle class="m-fill m-fall m-d3" cx="16" cy="13" r="1.500"/>`),
  wrench: S(`<g class="m-sway" ${O(12, 12)}><path d="M14.500 3.500a4.500 4.500 0 0 0-4.300 5.900l-6.700 6.700a2 2 0 0 0 2.800 2.800l6.700-6.700a4.500 4.500 0 0 0 5.900-4.300l-2.700 2.700-2.500-.5-.5-2.500 2.700-2.700a4.500 4.500 0 0 0-1.400-.4z"/></g>`),
  generic: S(`<circle cx="12" cy="12" r="3"/><circle class="m-ring" cx="12" cy="12" r="7"/>`),
};

const ICON_BY_PID = {};
const assign = (icon, pids) => pids.forEach((pid) => (ICON_BY_PID[pid] = icon));
assign("scales", ["06", "08"]);
assign("hourglass", ["07", "09"]);
assign("piston", ["04"]);
assign("dumbbell", ["43"]);
assign("coolant", ["05"]);
assign("airtemp", ["0F"]);
assign("sun", ["46"]);
assign("oilcan", ["5C"]);
assign("cat", ["3C"]);
assign("pump", ["0A"]);
assign("rail", ["22", "23", "59"]);
assign("manifold", ["0B"]);
assign("baro", ["33"]);
assign("flywheel", ["0C"]);
assign("tire", ["0D"]);
assign("spark", ["0E"]);
assign("maf", ["10"]);
assign("valve", ["11", "45", "47"]);
assign("actuator", ["4C"]);
assign("pedal", ["49", "4A", "5A"]);
assign("o2", ["14", "15", "16", "17", "18", "19", "1A", "1B"]);
assign("lambda", ["24"]);
assign("lambdaTarget", ["44"]);
assign("stopwatch", ["1F", "4D", "4E"]);
assign("flame", ["30"]);
assign("road", ["21", "31"]);
assign("odometer", ["A6"]);
assign("egr", ["2C"]);
assign("canister", ["2E"]);
assign("tank", ["2F"]);
assign("evap", ["32", "53"]);
assign("ethanol", ["52"]);
assign("battery", ["42"]);
assign("hybrid", ["5B"]);
assign("injector", ["5D"]);
assign("drip", ["5E"]);
assign("wrench", ["61", "62", "63", "64"]);

// Small corner mark that tells apart sensors sharing one icon:
// bank 2 for fuel trim, bank.sensor for O2, "!" = with MIL on, "x" = since clear.
const BADGE = {
  "08": "B2", "09": "B2",
  "14": "1.1", "15": "1.2", "16": "1.3", "17": "1.4",
  "18": "2.1", "19": "2.2", "1A": "2.3", "1B": "2.4",
  "4D": "!", "21": "!", "4E": "×", "31": "×",
  "61": "↑", "63": "ref", "64": "%",
};

export const motifFor = (pid) => ICON_BY_PID[pid] ?? "generic";

export function createMotionIcon(pid) {
  const motif = motifFor(pid);
  const icon = document.createElement("span");
  icon.className = `motion m-${motif}`;
  const mark = BADGE[pid];
  icon.innerHTML = mark
    ? ICONS[motif].replace("</svg>", `<text class="m-badge" x="23.500" y="23.500">${mark}</text></svg>`)
    : ICONS[motif];
  return icon;
}

/** Feed a card a new reading. `value` undefined / NaN parks the animation. */
export function setMotion(card, meta, value) {
  const live = Number.isFinite(value);
  const range = meta.max - meta.min;
  const level = live && range > 0 ? Math.min(1, Math.max(0, (value - meta.min) / range)) : 0;
  const text = level.toFixed(2);
  if (card.dataset.motion !== text) {
    card.dataset.motion = text;
    card.style.setProperty("--v", text);
  }
  card.classList.toggle("is-live", live);
}
