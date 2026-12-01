import {
  assessDtc,
  assessEcuCondition,
  assessSensor,
  calculateDamageScore,
  detectAnomalies,
  summarize,
} from "./analysis.js";
import {
  clearDtcs,
  connect,
  connectionInfo,
  detectSerialAdapters,
  disconnect,
  exportReport,
  listSerialPorts,
  readDtcs,
  readMode06,
  readFreezeFrame,
  readPids,
  refreshEcu,
  scanBle,
  setLanguage,
  saveDialog,
  setWindowTitle,
} from "./api.js";
import { describeDtc } from "./dtc.js";
import { HistoryChart, RpmGauge, setRpmScale } from "./gauge.js";
import { t } from "./i18n.js";
import { createMotionIcon, setMotion } from "./motion.js";
import { FIXED_PIDS, PID_BY_ID, PID_CATALOG, formatValue, pidLabel } from "./pids.js";
import { VEHICLE_YEARS, brandsFor, decodeVin, describeCalibration, suggestEngine } from "./vehicles.js";
let lang = localStorage.getItem("obd.lang") === "en" ? "en" : "id";
const tr = (key, vars) => t(lang, key, vars);
function cleanErrorMessage(error, context = "") {
    if (!error) {
        return lang === "id" ? "Terjadi kesalahan tidak terduga." : "An unexpected error occurred.";
    }
    const raw = (error instanceof Error ? error.message : String(error)).trim();
    const lower = raw.toLowerCase();

    // 1. Connection / Disconnection / Socket closed / Broken pipe
    if (
        lower.includes("broken pipe") ||
        lower.includes("connection lost") ||
        lower.includes("disconnected") ||
        lower.includes("closed") ||
        lower.includes("adapter_io") ||
        lower.includes("io error") ||
        lower.includes("os error 32") ||
        lower.includes("os error 54") ||
        lower.includes("os error 57") ||
        lower.includes("not connected")
    ) {
        return lang === "id"
            ? "Koneksi ke adapter atau ECU terputus. Pastikan adapter terpasang rapat dan kontak kendaraan tetap ON."
            : "Connection to adapter or ECU lost. Ensure adapter is firmly connected and vehicle ignition remains ON.";
    }

    // 2. Timeout / No response
    if (lower.includes("timeout") || lower.includes("adapter_timeout") || lower.includes("timed out") || lower.includes("no data")) {
        return lang === "id"
            ? "Waktu tunggu habis. ECU belum memberikan respons."
            : "Communication timed out. ECU did not respond.";
    }

    // 3. Busy port / Resource in use
    if (lower.includes("busy") || lower.includes("resource temporarily unavailable") || lower.includes("already in use") || lower.includes("os error 16")) {
        return lang === "id"
            ? "Port komunikasi sedang digunakan oleh aplikasi lain."
            : "Communication port is currently in use by another application.";
    }

    // 4. File / Export / Permissions
    if (lower.includes("permission denied") || lower.includes("os error 13") || lower.includes("access denied") || lower.includes("export_io")) {
        return lang === "id"
            ? "Akses penyimpanan file ditolak. Pastikan folder memiliki izin tulis."
            : "Storage access denied. Ensure destination folder has write permissions.";
    }
    if (lower.includes("no such file") || lower.includes("os error 2") || lower.includes("not found")) {
        return lang === "id"
            ? "Lokasi file atau folder penyimpanan tidak ditemukan."
            : "Target file path or folder was not found.";
    }

    // 5. Bluetooth / BLE
    if (lower.includes("bluetooth") || lower.includes("ble") || lower.includes("scan")) {
        return lang === "id"
            ? "Pemindaian Bluetooth gagal. Pastikan Bluetooth aktif dan izin perangkat diberikan."
            : "Bluetooth scanning failed. Verify Bluetooth is enabled and permissions granted.";
    }

    // 6. Codebase leaks (stack traces, paths, internal Rust symbols)
    if (raw.includes("::") || raw.includes("/") || raw.includes("\\") || raw.includes("line ") || raw.includes("at ")) {
        if (context === "export") {
            return lang === "id"
                ? "Gagal menyimpan file laporan. Silakan periksa ruang disk dan coba lagi."
                : "Failed to save report file. Please verify disk space and try again.";
        }
        if (context === "dtc") {
            return lang === "id"
                ? "Gagal membaca kode kerusakan dari ECU. Periksa sambungan adapter."
                : "Failed to read trouble codes from ECU. Check adapter connection.";
        }
        return lang === "id"
            ? "Operasi tidak dapat diselesaikan. Silakan coba kembali."
            : "Operation could not be completed. Please try again.";
    }

    return raw;
}
const errorMessage = (error) => cleanErrorMessage(error);
const CURRENT_VERSION = "v1.0.1";

let pendingUpdate = null;

function renderUpdateBanner(update) {
    const banner = $("#update-banner");
    $("#update-tag").textContent = `v${update.version}`;
    $("#update-title").textContent = lang === "id" ? "Pembaruan Versi Baru Tersedia" : "New Version Available";
    $("#update-notes").textContent =
        (update.body || "").trim() ||
        (lang === "id" ? "Pembaruan performa dan diagnostik." : "Diagnostic and stability improvements.");
    const installBtn = $("#update-download-btn");
    installBtn.disabled = false;
    installBtn.textContent = lang === "id" ? "Pasang & Mulai Ulang" : "Install & Restart";
    installBtn.onclick = () => void installUpdate();
    $("#update-dismiss-btn").onclick = () => banner.classList.add("hidden");
    banner.classList.remove("hidden");
}

async function installUpdate() {
    const installBtn = $("#update-download-btn");
    installBtn.disabled = true;
    let total = 0;
    let done = 0;
    try {
        await pendingUpdate.downloadAndInstall((event) => {
            if (event.event === "Started") {
                total = event.data.contentLength ?? 0;
            } else if (event.event === "Progress") {
                done += event.data.chunkLength;
                const pct = total ? ` ${Math.min(100, Math.round((done / total) * 100))}%` : "";
                installBtn.textContent = (lang === "id" ? "Mengunduh…" : "Downloading…") + pct;
            } else if (event.event === "Finished") {
                installBtn.textContent = lang === "id" ? "Memasang…" : "Installing…";
            }
        });
        await window.__TAURI__.process.relaunch();
    } catch {
        installBtn.disabled = false;
        installBtn.textContent = lang === "id" ? "Pasang & Mulai Ulang" : "Install & Restart";
        showToast(lang === "id" ? "Pembaruan gagal dipasang." : "Update failed to install.", true);
    }
}

async function checkForUpdates(manual = false) {
    const versionBtn = $("#version-btn");
    const updater = window.__TAURI__?.updater;
    if (!updater) {
        return;
    }
    try {
        if (manual && versionBtn) {
            versionBtn.textContent = lang === "id" ? "Memeriksa..." : "Checking...";
        }
        const update = await updater.check();
        if (update) {
            pendingUpdate = update;
            renderUpdateBanner(update);
            if (manual) {
                showToast(lang === "id" ? `Versi baru ditemukan: v${update.version}` : `New version found: v${update.version}`);
            }
        } else if (manual) {
            showToast(lang === "id" ? "Anda sudah memakai versi terbaru." : "You are on the latest version.");
        }
    } catch {
        if (manual) {
            showToast(lang === "id" ? "Belum bisa memeriksa pembaruan. Periksa koneksi internet atau coba lagi nanti." : "Could not check for updates. Check your internet connection or try again later.", true);
        }
    } finally {
        if (versionBtn) {
            versionBtn.textContent = CURRENT_VERSION;
        }
    }
}
const $ = (selector) => {
    const element = document.querySelector(selector);
    if (!element) {
        throw new Error(tr("err.element", { selector }));
    }
    return element;
};
let profile = loadProfile();
// Declared before RpmGauge: its engine-label callback runs during construction.
let info = null;
let demoVehicle = null;
const gauge = new RpmGauge($("#rpm-gauge"), () => engineName());
const chart = new HistoryChart($("#history-chart"), () => tr("chart.waiting"));
let dtcReport = null;
let freezeFrame = null;
let supported = new Set();
const values = new Map();
const rawValues = new Map();
let mode06 = [];
let renderTick = 0;
let rotating = [];
let rotateIndex = 0;
let pollTimer;
let pollBusy = false;
let errorStreak = 0;
let toastTimer;
let lastTransport = "ble";
// Must match DEMO_MOTO_VIN in obd-core/src/demo.rs.
const DEMO_MOTO_VIN = "MH1JM2310PK123456";
function activeType() {
    return info?.mode === "demo" && demoVehicle ? demoVehicle : profile.type;
}
let sampleTimes = [];
let lastHzUpdate = 0;
let sensorSearchQuery = "";
const miniElementCache = new Map();
function loadProfile() {
    try {
        const raw = localStorage.getItem("obd.profile");
        if (raw) {
            const parsed = JSON.parse(raw);
            return {
                type: parsed.type === "motor" ? "motor" : "car",
                brand: parsed.brand ?? "",
                model: parsed.model ?? "",
                year: parsed.year ?? null,
                vin: parsed.vin ?? "",
                engine: parsed.engine ?? "",
            };
        }
    }
    catch {
        // Profil lama yang rusak diabaikan.
    }
    return { type: "car", brand: "", model: "", year: null, vin: "", engine: "" };
}
// Demo uses its own identity: never show the saved profile (e.g. a Yaris) on a motorcycle demo.
function shownProfile() {
    if (info?.mode !== "demo" || !demoVehicle) {
        return profile;
    }
    const decoded = info.vin ? decodeVin(info.vin) : null;
    const motor = demoVehicle === "motor";
    return {
        ...profile,
        brand: decoded?.brand ?? "",
        model: motor ? "Vario 160" : "Vios",
        year: decoded?.year ?? null,
        engine: motor ? "eSP+ 160cc" : "1NZ-FE",
    };
}
function vehicleName() {
    const shown = shownProfile();
    const name = [shown.brand, shown.model].filter(Boolean).join(" ");
    return name || tr("vehicle.generic");
}
function engineName() {
    return shownProfile().engine || tr("vehicle.engineUnknown");
}
function applyDynamicLabels() {
    const motor = activeType() === "motor";
    setRpmScale(motor ? 14000 : 7000, motor ? 12000 : 6000);
    $("#gauge-chip").textContent = `${motor ? 14000 : 7000} redline`;
    // Vehicle/engine details only make sense while an adapter is connected.
    const shown = shownProfile();
    $("#brand-sub").textContent = info && shown.engine ? `Autocare ${shown.engine} · OBD-II` : "Autocare · OBD-II";
    const vehicleTab = document.querySelector('.tab[data-view="vehicle"] span');
    if (vehicleTab) {
        vehicleTab.textContent = tr(motor ? "tab.vehicleMotor" : "tab.vehicle");
    }
    $("#empty-desc").textContent = tr("empty.desc");
    $("#vehicle-heading").textContent = shown.year
        ? tr("vehicle.heading", { vehicle: vehicleName(), year: shown.year })
        : vehicleName();
    $("#vehicle-sub").textContent = tr("vehicle.sub", { engine: engineName() });
    const title = info ? `${tr("app.title")} · ${vehicleName()}` : tr("app.title");
    void setWindowTitle(title);
    gauge.setValue(values.get("0C") ?? null);
}
function applyI18n() {
    document.documentElement.lang = lang;
    document.title = tr("app.title");
    document.querySelectorAll("[data-i18n]").forEach((element) => {
        const key = element.dataset.i18n;
        if (key) {
            element.textContent = tr(key);
        }
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
        const key = element.dataset.i18nPlaceholder;
        if (key) {
            element.placeholder = tr(key);
        }
    });
    const langLabel = document.querySelector("#lang-label");
    if (langLabel) {
        langLabel.textContent = lang === "id" ? "EN" : "ID";
    }
    else {
        $("#lang-btn").textContent = lang === "id" ? "EN" : "ID";
    }
}
function setHint(element, text) {
    element.innerHTML = "";
    const paragraph = document.createElement("p");
    paragraph.className = "hint";
    paragraph.textContent = text;
    element.append(paragraph);
}
function setStatus(kind, text) {
    $("#status-pill").className = `pill ${kind}`;
    $("#status-text").textContent = text;
}
function showToast(message, isError = false) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.toggle("error", isError);
    toast.classList.remove("hidden");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.add("hidden"), 4200);
}
function setSheetStatus(message, isError = false) {
    const status = $("#connect-status");
    if (!message) {
        status.classList.add("hidden");
        return;
    }
    status.innerHTML = "";
    status.classList.toggle("error", isError);
    if (!isError) {
        const spinner = document.createElement("span");
        spinner.className = "spinner";
        status.append(spinner);
    }
    const text = document.createElement("span");
    text.textContent = message;
    status.append(text);
    status.classList.remove("hidden");
}
function setSheetBusy(busy) {
    document.querySelectorAll("#connect-sheet button.btn").forEach((button) => {
        button.disabled = busy;
    });
}
function openSheet() {
    $("#connect-sheet").classList.remove("hidden");
    setSheetStatus(null);
    selectTransport(lastTransport);
}
function closeSheet() {
    document.querySelectorAll(".sheet").forEach((sheet) => sheet.classList.add("hidden"));
}
const PAYPAL_DONATE = "https://www.paypal.com/donate/?business=moelyhana%40gmail.com&item_name=ZySens+Autocare&currency_code=USD";
const GITHUB_SPONSORS = "https://github.com/sponsors/omysurya";
const SAWERIA_DONATE = "https://saweria.co/omysurya";
// PayPal Donate is not available for Indonesia; those users get Saweria instead.
const PAYPAL_UNSUPPORTED_REGIONS = ["ID"];
const ID_TIMEZONES = ["Asia/Jakarta", "Asia/Pontianak", "Asia/Makassar", "Asia/Jayapura"];
function userRegion() {
    try {
        if (ID_TIMEZONES.includes(Intl.DateTimeFormat().resolvedOptions().timeZone)) {
            return "ID";
        }
    } catch {
        // fall through to the language region
    }
    const match = (navigator.language || "").match(/[-_]([A-Za-z]{2})$/);
    return match ? match[1].toUpperCase() : "";
}
function applyDonateRegion() {
    const paypal = !PAYPAL_UNSUPPORTED_REGIONS.includes(userRegion());
    $("#donate-amounts").classList.toggle("hidden", !paypal);
    $("#donate-paypal").classList.toggle("hidden", !paypal);
    $("#donate-saweria").classList.toggle("hidden", paypal);
    $("#donate-hint").textContent = tr(paypal ? "donate.hint" : "donate.hintSaweria");
    if (paypal) {
        selectDonateAmount(donateAmount);
    } else {
        $("#donate-custom-wrap").classList.add("hidden");
    }
}
let donateAmount = "10";
async function openExternal(url) {
    const opener = window.__TAURI__?.opener;
    if (opener?.openUrl) {
        await opener.openUrl(url);
    } else {
        window.open(url, "_blank", "noopener");
    }
}
function selectDonateAmount(value) {
    donateAmount = value;
    document.querySelectorAll("#donate-amounts button").forEach((button) => {
        button.classList.toggle("active", button.dataset.amount === value);
    });
    $("#donate-custom-wrap").classList.toggle("hidden", value !== "custom");
}
function donateViaPaypal() {
    let amount = donateAmount;
    if (amount === "custom") {
        const parsed = Number($("#donate-custom").value);
        if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10000) {
            showToast(tr("donate.invalid"), true);
            return;
        }
        amount = String(Math.round(parsed));
    }
    void openExternal(`${PAYPAL_DONATE}&amount=${amount}`);
}
function selectTransport(name) {
    lastTransport = name;
    $("#protocol-field").classList.toggle("hidden", name === "demo");
    localStorage.setItem("obd.transport", name);
    document.querySelectorAll("#transport-tabs button").forEach((button) => {
        button.classList.toggle("active", button.dataset.transport === name);
    });
    ["ble", "wifi", "serial", "demo"].forEach((transport) => {
        $(`#transport-${transport}`).classList.toggle("hidden", transport !== name);
    });
}
function updateTabs() {
    const unlocked = Boolean(info?.ecuOnline);
    document.querySelectorAll(".tab").forEach((tab) => {
        if (tab.dataset.view === "dashboard") {
            return;
        }
        tab.disabled = !unlocked;
        tab.title = unlocked ? "" : tr("tab.locked");
    });
    if (!unlocked) {
        switchView("dashboard");
    }
}
function switchView(name) {
    const target = document.querySelector(`.tab[data-view="${name}"]`);
    if (target?.disabled) {
        return;
    }
    document.querySelectorAll(".tab").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.view === name);
    });
    document.querySelectorAll(".view").forEach((view) => {
        view.classList.toggle("hidden", view.id !== `view-${name}`);
    });
    if (name === "vehicle") {
        renderVehicle();
    }
}
function stopPolling() {
    if (pollTimer !== undefined) {
        window.clearTimeout(pollTimer);
        pollTimer = undefined;
    }
    pollBusy = false;
}
function resetConnectionUi() {
    stopPolling();
    sampleTimes = [];
    const rateEl = document.querySelector("#telemetry-rate");
    if (rateEl) {
        rateEl.classList.add("hidden");
    }
    miniElementCache.clear();
    info = null;
    dtcReport = null;
    freezeFrame = null;
    supported = new Set();
    values.clear();
    rawValues.clear();
    mode06 = [];
    renderTick = 0;
    rotating = [];
    rotateIndex = 0;
    errorStreak = 0;
    gauge.setValue(null);
    chart.reset();
    setStatus("offline", tr("status.offline"));
    $("#connect-btn").textContent = tr("btn.connect");
    $("#empty-state").classList.remove("hidden");
    $("#dashboard-content").classList.add("hidden");
    $("#ecu-offline").classList.add("hidden");
    $("#pid-grid").innerHTML = "";
    $("#sensor-grid").innerHTML = "";
    $("#analysis-list").innerHTML = "";
    $("#sensor-count").textContent = "";
    $("#sensor-empty").classList.add("hidden");
    $("#meta-strip").innerHTML = "";
    $("#supported-count").textContent = "";
    $("#speed-value").textContent = "--";
    $("#speed-bar-fill").style.width = "0%";
    document.querySelectorAll(".mini [data-value]").forEach((element) => {
        element.textContent = "--";
    });
    renderMil();
    resetDtcLists();
    demoVehicle = null;
    renderEcuHealthOffline();
    applyDynamicLabels();
    updateTabs();
}
function renderEcuHealthOffline() {
    $("#ecu-score-val").textContent = "--";
    $("#ecu-score-val").className = "ecu-score-num";
    $("#ecu-score-fill").style.width = "0%";
    $("#ecu-damage-val").textContent = "--";
    const badge = $("#ecu-health-badge");
    badge.textContent = lang === "id" ? "Belum terhubung" : "Not connected";
    badge.className = "badge";
    $("#ecu-anomaly-container").className = "anomaly-box clean";
    $("#ecu-anomaly-title").textContent = tr("vehicle.anomalyTitle");
    $("#ecu-anomaly-desc").textContent = lang === "id"
        ? "Hubungkan adapter untuk memulai pemeriksaan."
        : "Connect an adapter to start the check.";
}
function onConnected(result) {
    stopPolling();
    info = result;
    demoVehicle = result.mode === "demo" ? (result.vin === DEMO_MOTO_VIN ? "motor" : "car") : null;
    dtcReport = null;
    freezeFrame = null;
    // Demo VIN is fake: never write it into the saved vehicle profile.
    if (result.vin && result.mode !== "demo") {
        applyVinFromEcu(result.vin);
    }
    supported = new Set(result.supported.map((pid) => pid.toUpperCase()));
    values.clear();
    rawValues.clear();
    mode06 = [];
    renderTick = 0;
    errorStreak = 0;
    rotateIndex = 0;
    const demo = result.mode === "demo";
    let statusText = "status.online";
    let statusKind = "online";
    if (demo) {
        statusText = "status.demo";
        statusKind = "demo";
    }
    else if (!result.ecuOnline) {
        statusText = "status.ecuOff";
        statusKind = "demo";
    }
    setStatus(statusKind, tr(statusText));
    $("#connect-btn").textContent = tr("btn.disconnect");
    $("#empty-state").classList.add("hidden");
    $("#dashboard-content").classList.remove("hidden");
    $("#ecu-offline").classList.toggle("hidden", result.ecuOnline);
    rotating = PID_CATALOG.map((meta) => meta.pid).filter((pid) => supported.has(pid) && pid !== "0C" && pid !== "0D");
    if (rotating.length === 0) {
        rotating = ["05", "42", "04", "11", "0F", "10", "0E", "0B"];
    }
    gauge.setValue(null);
    chart.reset();
    renderPidGrid();
    renderSensors();
    renderVehicle();
    renderMeta();
    renderMil();
    resetDtcLists();
    applyDynamicLabels();
    updateTabs();
    if (result.ecuOnline) {
        startPolling();
    }
    closeSheet();
}
function startPolling() {
    stopPolling();
    pollTimer = window.setTimeout(poll, 60);
}
function recordTelemetrySample(count) {
    const now = performance.now();
    for (let i = 0; i < count; i += 1) {
        sampleTimes.push(now);
    }
    sampleTimes = sampleTimes.filter((t) => now - t <= 2000);
    if (now - lastHzUpdate > 350 && sampleTimes.length >= 2) {
        lastHzUpdate = now;
        const duration = (sampleTimes[sampleTimes.length - 1] - sampleTimes[0]) / 1000;
        if (duration > 0.05) {
            const hz = (sampleTimes.length - 1) / duration;
            const rateEl = document.querySelector("#telemetry-rate");
            const textEl = document.querySelector("#rate-text");
            if (rateEl && textEl) {
                rateEl.classList.remove("hidden");
                textEl.textContent = `${hz.toFixed(1)} Hz`;
            }
        }
    }
}
async function poll() {
    if (!info || pollBusy) {
        return;
    }
    pollBusy = true;
    const batch = ["0C", "0D"];
    for (let index = 0; index < 6 && rotating.length > 0; index += 1) {
        batch.push(rotating[rotateIndex % rotating.length]);
        rotateIndex += 1;
    }
    try {
        const samples = await readPids(batch);
        samples.forEach((sample) => {
            const key = sample.pid.toUpperCase();
            if (sample.raw) {
                rawValues.set(key, sample.raw);
            }
            else {
                values.set(key, sample.value);
                rawValues.delete(key);
            }
        });
        if (samples.length > 0) {
            recordTelemetrySample(samples.length);
        }
        errorStreak = 0;
        renderLive();
        renderTick += 1;
        if (renderTick % 3 === 0) {
            renderSensors();
            if (!$("#view-vehicle").classList.contains("hidden")) {
                renderVehicle();
            }
        }
    }
    catch (error) {
        errorStreak += 1;
        if (errorStreak >= 2) {
            pollBusy = false;
            const message = error instanceof Error ? error.message : String(error);
            showToast(tr("err.connectionLost", { message }), true);
            resetConnectionUi();
            return;
        }
    }
    finally {
        pollBusy = false;
    }
    if (info) {
        pollTimer = window.setTimeout(poll, 160);
    }
}
function renderLive() {
    const rpm = values.get("0C");
    const speed = values.get("0D");
    gauge.setValue(rpm ?? null);
    $("#speed-value").textContent = speed === undefined ? "--" : Math.round(speed).toString();
    $("#speed-bar-fill").style.width = `${Math.min(100, ((speed ?? 0) / 180) * 100)}%`;
    for (const pid of ["05", "42", "04", "11"]) {
        const meta = PID_BY_ID.get(pid);
        if (!meta) {
            continue;
        }
        let cached = miniElementCache.get(pid);
        if (!cached) {
            const card = document.querySelector(`.mini[data-pid="${pid}"]`);
            const valEl = card?.querySelector("[data-value]");
            if (card && valEl) {
                cached = { card, value: valEl };
                miniElementCache.set(pid, cached);
            }
        }
        if (cached) {
            const val = values.get(pid);
            cached.value.textContent = formatValue(meta, val);
            setMotion(cached.card, meta, val);
            // Diagnostic threshold indicators
            cached.card.classList.remove("warn-amber", "warn-red");
            if (val !== undefined) {
                if (pid === "05") {
                    // Coolant temperature
                    if (val > 105)
                        cached.card.classList.add("warn-red");
                    else if (val > 98)
                        cached.card.classList.add("warn-amber");
                }
                else if (pid === "42") {
                    // Battery voltage
                    if (val < 11.6 || val > 15.2)
                        cached.card.classList.add("warn-red");
                    else if (val < 12.0 || val > 14.8)
                        cached.card.classList.add("warn-amber");
                }
                else if (pid === "04" && val > 85) {
                    // Engine load
                    cached.card.classList.add("warn-amber");
                }
                else if (pid === "11" && val > 80) {
                    // Throttle position
                    cached.card.classList.add("warn-amber");
                }
            }
        }
    }
    document.querySelectorAll("#pid-grid .pid").forEach((card) => {
        const pid = card.dataset.pid;
        const meta = pid ? PID_BY_ID.get(pid) : undefined;
        if (!meta || !pid) {
            return;
        }
        const value = values.get(pid);
        const element = card.querySelector("[data-value]");
        if (element) {
            element.textContent = formatValue(meta, value);
        }
        card.classList.toggle("unavailable", value === undefined);
        setMotion(card, meta, value);
    });
    if (rpm !== undefined || speed !== undefined) {
        chart.push(rpm ?? 0, speed ?? 0);
    }
}
function sensorAssessments() {
    const items = [];
    const rpm = values.get("0C") ?? 0;
    const context = {
        rpm,
        isEngineRunning: rpm > 400,
        voltage: values.get("42"),
        coolant: values.get("05"),
        stft: values.get("06"),
        ltft: values.get("07"),
        map: values.get("0B"),
        maf: values.get("10"),
    };
    for (const meta of PID_CATALOG) {
        if (!supported.has(meta.pid)) {
            continue;
        }
        const value = values.get(meta.pid);
        if (value !== undefined) {
            items.push(assessSensor(meta.pid, pidLabel(meta, lang), value, meta.unit, lang, context));
        }
        else if (rawValues.has(meta.pid)) {
            items.push({
                pid: meta.pid,
                label: pidLabel(meta, lang),
                value: rawValues.get(meta.pid) ?? "",
                unit: tr("sensor.raw"),
                status: "unknown",
                advice: "",
            });
        }
    }
    return items;
}
function renderAnalysis(items) {
    const list = $("#analysis-list");
    list.innerHTML = "";
    const all = [...items];
    if (info) {
        all.push(assessEcuCondition(info, dtcReport ? dtcReport.stored.length : (info.dtcCount ?? 0), info.mil, lang));
    }
    if (dtcReport) {
        for (const code of [
            ...dtcReport.stored,
            ...dtcReport.pending,
            ...dtcReport.permanent,
        ]) {
            all.push(assessDtc(code, lang));
        }
    }
    const rows = [...all, ...summarize(all.filter((item) => item.status !== "unknown"), lang)];
    for (const row of rows) {
        const item = document.createElement("div");
        item.className = "analysis-row";
        const body = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = `${row.pid} · ${row.label} ${row.value} ${row.unit}`.trim();
        const advice = document.createElement("p");
        advice.textContent = row.advice;
        body.append(title, advice);
        const badge = document.createElement("span");
        badge.className = `badge ${row.status}`;
        badge.textContent = tr(`status.${row.status}`);
        item.append(body, badge);
        list.append(item);
    }
}
function filterSensorCards() {
    const cards = document.querySelectorAll("#sensor-grid .pid");
    let visibleCount = 0;
    cards.forEach((card) => {
        const text = card.textContent?.toLowerCase() ?? "";
        const match = !sensorSearchQuery || text.includes(sensorSearchQuery);
        card.style.display = match ? "" : "none";
        if (match) {
            visibleCount += 1;
        }
    });
    const emptyEl = document.querySelector("#sensor-empty");
    if (emptyEl && cards.length > 0) {
        emptyEl.classList.toggle("hidden", visibleCount > 0);
    }
}
function renderSensors() {
    const grid = $("#sensor-grid");
    const items = sensorAssessments();
    $("#sensor-empty").classList.toggle("hidden", items.length > 0);
    $("#sensor-count").textContent = `${items.length} ${lang === "id" ? "sensor" : "sensors"}`;
    // Reuse the cards while the sensor list is unchanged so animations keep
    // running instead of restarting on every refresh.
    const signature = `${lang}|${items.map((item) => item.pid).join(",")}`;
    if (grid.dataset.signature !== signature) {
        grid.innerHTML = "";
        grid.dataset.signature = signature;
        for (const item of items) {
            const card = document.createElement("div");
            card.className = "pid";
            card.dataset.pid = item.pid;
            const label = document.createElement("span");
            label.className = "pid-label";
            label.textContent = `${item.pid} · ${item.label}`;
            const value = document.createElement("div");
            value.className = "pid-value";
            const badge = document.createElement("span");
            card.append(createMotionIcon(item.pid), label, value, badge);
            grid.append(card);
        }
    }
    items.forEach((item, index) => {
        const card = grid.children[index];
        const value = card.querySelector(".pid-value");
        value.textContent = item.value;
        if (item.unit) {
            const unit = document.createElement("span");
            unit.className = "unit";
            unit.textContent = ` ${item.unit}`;
            value.append(unit);
        }
        const badge = card.querySelector(".badge, span:last-child");
        badge.className = `badge ${item.status}`;
        badge.textContent = tr(`status.${item.status}`);
        card.className = `pid st-${item.status}`;
        const meta = PID_BY_ID.get(item.pid);
        if (meta) {
            setMotion(card, meta, Number(item.value));
        }
    });
    filterSensorCards();
    renderAnalysis(items);
}
function renderPidGrid() {
    const grid = $("#pid-grid");
    grid.innerHTML = "";
    const secondary = PID_CATALOG.filter((meta) => !FIXED_PIDS.includes(meta.pid) && (supported.size === 0 || supported.has(meta.pid)));
    if (secondary.length === 0) {
        grid.innerHTML = `<p class="muted">${tr("data.noExtra")}</p>`;
    }
    for (const meta of secondary) {
        const card = document.createElement("div");
        card.className = "pid unavailable";
        card.dataset.pid = meta.pid;
        const label = document.createElement("span");
        label.className = "pid-label";
        label.textContent = pidLabel(meta, lang);
        const value = document.createElement("div");
        value.className = "pid-value";
        const number = document.createElement("span");
        number.dataset.value = "";
        number.textContent = "--";
        const unit = document.createElement("span");
        unit.className = "unit";
        unit.textContent = ` ${meta.unit}`;
        value.append(number, unit);
        card.append(createMotionIcon(meta.pid), label, value);
        grid.append(card);
    }
    const known = PID_CATALOG.filter((meta) => supported.has(meta.pid)).length;
    $("#supported-count").textContent = tr("data.activePids", { n: known });
}
function renderMeta() {
    if (!info) {
        return;
    }
    const strip = $("#meta-strip");
    strip.innerHTML = "";
    const rows = [
        [tr("vehicle.protocol"), info.protocol || "—"],
        ["ELM", info.elmVersion || "—"],
        ["ECU", info.ecuOnline ? tr("status.online") : tr("status.ecuOff")],
        [tr("vehicle.vin"), info.vin ?? "—"],
        [tr("vehicle.target"), info.target],
    ];
    for (const [label, value] of rows) {
        const item = document.createElement("span");
        const key = document.createElement("b");
        key.textContent = `${label}: `;
        item.append(key, document.createTextNode(value));
        strip.append(item);
    }
    const change = document.createElement("button");
    change.className = "btn";
    change.textContent = tr("btn.changeAdapter");
    change.style.marginLeft = "auto";
    change.addEventListener("click", openSheet);
    strip.append(change);
}
function renderVehicle() {
    if (!info) {
        return;
    }
    const list = $("#vehicle-info");
    list.innerHTML = "";
    const calMeta = describeCalibration(info.calibrationId);
    const calDisplay = calMeta
        ? `${calMeta.partNumber} · ${calMeta.brand} (${calMeta.component})`
        : (info.calibrationId ?? "—");

    const rows = [
        [tr("vehicle.vin"), info.vin ?? tr("vehicle.notAvailable")],
        [tr("vehicle.protocol"), info.protocol || "—"],
        [tr("vehicle.obdStandard"), info.obdStandard ?? "—"],
        [tr("vehicle.powertrain"), powertrainText(info)],
        [tr("vehicle.adapter"), `${info.elmVersion || "ELM327"} · ${info.mode}`],
        [tr("vehicle.target"), info.target],
        [tr("vehicle.voltage"), info.voltage == null ? "—" : `${info.voltage.toFixed(2)} V`],
        [tr("vehicle.calibration"), calDisplay],
        [tr("vehicle.pidCount"), `${supported.size} ` + (lang === "id" ? "kode" : "codes")],
        [tr("vehicle.brand"), shownProfile().brand || "—"],
        [tr("vehicle.model"), shownProfile().model || "—"],
        [tr("vehicle.year"), shownProfile().year ? String(shownProfile().year) : "—"],
    ];
    for (const [label, value] of rows) {
        const wrapper = document.createElement("div");
        const term = document.createElement("dt");
        term.textContent = label;
        const detail = document.createElement("dd");
        detail.textContent = value;
        wrapper.append(term, detail);
        list.append(wrapper);
    }
    const chips = $("#supported-pids");
    chips.innerHTML = "";
    const known = PID_CATALOG.filter((meta) => supported.has(meta.pid)).sort((a, b) => a.pid.localeCompare(b.pid));
    for (const meta of known) {
        const chip = document.createElement("span");
        chip.className = "chip";
        const code = document.createElement("b");
        code.textContent = meta.pid;
        chip.append(code, document.createTextNode(` ${pidLabel(meta, lang)}`));
        chips.append(chip);
    }
    if (known.length === 0) {
        chips.innerHTML = `<p class="muted">${tr("data.noPids")}</p>`;
    }
    $("#supported-pid-count").textContent = `${known.length} PID`;

    // Render ECU Self-Health Assessment Card
    const dtcCount = dtcReport ? dtcReport.stored.length : (info.dtcCount ?? 0);
    const ecuCondition = assessEcuCondition(info, dtcCount, info.mil, lang);
    const damage = calculateDamageScore(sensorAssessments(), dtcCount, info.mil);
    const anomalies = detectAnomalies(values, {
        rpm: values.get("0C"),
        speed: values.get("0D"),
        coolant: values.get("05"),
        voltage: values.get("42"),
        throttle: values.get("11"),
        map: values.get("0B"),
        maf: values.get("10"),
        motor: activeType() === "motor",
        powertrain: info?.powertrain,
    });

    const scoreVal = $("#ecu-score-val");
    if (scoreVal) {
        scoreVal.textContent = `${damage.healthPercentage}%`;
        scoreVal.className = `ecu-score-num ${damage.grade}`;
    }
    const damageVal = $("#ecu-damage-val");
    if (damageVal) {
        damageVal.textContent = `${damage.damagePercentage}%`;
    }
    const scoreFill = $("#ecu-score-fill");
    if (scoreFill) {
        scoreFill.style.width = `${damage.healthPercentage}%`;
        scoreFill.className = `ecu-score-bar-fill ${damage.grade}`;
    }
    const healthBadge = $("#ecu-health-badge");
    if (healthBadge) {
        healthBadge.className = `badge ${ecuCondition.status}`;
        healthBadge.textContent = ecuCondition.status === "ok"
            ? (lang === "id" ? "Sistem normal" : "System OK")
            : ecuCondition.status === "watch"
            ? (lang === "id" ? "Pantau" : "Watch")
            : (lang === "id" ? "Periksa" : "Service");
    }

    const healthGrid = $("#ecu-health-grid");
    if (healthGrid) {
        healthGrid.innerHTML = "";
        const items = [
            {
                title: lang === "id" ? "Stabilitas Rel Tegangan" : "Voltage Rail Stability",
                value: ecuCondition.details.voltage.text,
                status: ecuCondition.details.voltage.status,
            },
            {
                title: lang === "id" ? "Status Permintaan MIL" : "MIL Request Status",
                value: ecuCondition.details.mil.text,
                status: ecuCondition.details.mil.status,
            },
            {
                title: lang === "id" ? "Beban Memori DTC" : "DTC Memory Load",
                value: ecuCondition.details.dtc.text,
                status: ecuCondition.details.dtc.status,
            },
            {
                title: lang === "id" ? "Integritas Komunikasi" : "Communication Integrity",
                value: ecuCondition.details.comm.text,
                status: ecuCondition.details.comm.status,
            },
            {
                title: lang === "id" ? "Jaminan Keselamatan" : "Safety Assurance",
                value: ecuCondition.details.safety,
                status: "ok",
            },
        ];
        for (const item of items) {
            const card = document.createElement("div");
            card.className = "ecu-health-item";
            const title = document.createElement("span");
            title.className = "ecu-health-item-title";
            title.textContent = item.title;
            const val = document.createElement("div");
            val.className = "ecu-health-item-val";
            const badge = document.createElement("span");
            badge.className = `badge ${item.status}`;
            badge.textContent = tr(`status.${item.status}`);
            val.append(badge, document.createTextNode(item.value));
            card.append(title, val);
            healthGrid.append(card);
        }
    }

    const anomBox = $("#ecu-anomaly-container");
    const anomTitle = $("#ecu-anomaly-title");
    const anomDesc = $("#ecu-anomaly-desc");
    if (anomBox && anomTitle && anomDesc) {
        if (anomalies.length > 0) {
            anomBox.className = "anomaly-box";
            anomTitle.textContent = lang === "id"
                ? `Terdeteksi ${anomalies.length} Anomali Sensor`
                : `${anomalies.length} Sensor Anomaly(ies) Detected`;
            anomDesc.innerHTML = "";
            for (const a of anomalies) {
                const p = document.createElement("p");
                p.style.margin = "4px 0";
                const b = document.createElement("b");
                b.textContent = `[${a.pid} - ${a.type.toUpperCase()}] `;
                p.append(b, document.createTextNode(lang === "id" ? a.message.id : a.message.en));
                anomDesc.append(p);
            }
        } else {
            anomBox.className = "anomaly-box clean";
            anomTitle.textContent = tr("vehicle.anomalyTitle");
            anomDesc.textContent = tr("vehicle.anomalyClean");
        }
    }
}
function renderMil() {
    const element = $("#mil-status");
    const detail = $("#mil-detail");
    if (!info) {
        element.textContent = "--";
        element.className = "mil";
        detail.textContent = tr("diag.desc");
        return;
    }
    element.textContent = info.mil ? tr("diag.on") : tr("diag.off");
    element.className = `mil ${info.mil ? "on" : "off"}`;
    detail.textContent = info.mil
        ? tr("diag.milOn", { n: info.dtcCount })
        : tr("diag.milOff");
}
function resetDtcLists() {
    renderDtcList("#dtc-stored", []);
    renderDtcList("#dtc-pending", []);
    renderDtcList("#dtc-permanent", []);
    $("#dtc-stored-count").textContent = "0";
    $("#dtc-pending-count").textContent = "0";
    $("#dtc-permanent-count").textContent = "0";
    ["#dtc-stored", "#dtc-pending", "#dtc-permanent", "#freeze-list"].forEach((selector) => {
        $(selector).classList.add("empty-list");
        $(selector).textContent = tr("diag.notRead");
    });
    $("#freeze-dtc").textContent = "";
}
function renderFreezeFrame(frame) {
    const list = $("#freeze-list");
    list.innerHTML = "";
    $("#freeze-dtc").textContent = frame?.dtc ?? "";
    const rows = (frame?.values ?? []).filter((item) => PID_BY_ID.has(item.pid));
    list.classList.toggle("empty-list", rows.length === 0 && !frame?.dtc);
    if (rows.length === 0 && !frame?.dtc) {
        list.textContent = tr("diag.noFreeze");
        return;
    }
    for (const item of rows) {
        const meta = PID_BY_ID.get(item.pid);
        const row = document.createElement("div");
        row.className = "dtc";
        const value = document.createElement("code");
        value.textContent = `${formatValue(meta, item.value)} ${meta.unit}`;
        const label = document.createElement("p");
        label.textContent = pidLabel(meta, lang);
        row.append(value, label);
        list.append(row);
    }
}
function renderDtcList(selector, codes) {
    const list = $(selector);
    list.innerHTML = "";
    list.classList.toggle("empty-list", codes.length === 0);
    if (codes.length === 0) {
        list.textContent = tr("diag.noCodes");
        return;
    }
    for (const code of codes) {
        const item = document.createElement("div");
        item.className = "dtc";
        const value = document.createElement("code");
        value.textContent = code;
        const description = document.createElement("p");
        description.textContent = describeDtc(code, lang);
        item.append(value, description);
        list.append(item);
    }
}
async function refreshDtcs() {
    if (!info) {
        showToast(tr("toast.noConnection"), true);
        return;
    }
    const button = $("#read-dtc");
    button.disabled = true;
    button.textContent = tr("diag.reading");
    try {
        const report = await readDtcs();
        dtcReport = report;
        renderDtcList("#dtc-stored", report.stored);
        renderDtcList("#dtc-pending", report.pending);
        renderDtcList("#dtc-permanent", report.permanent);
        $("#dtc-stored-count").textContent = String(report.stored.length);
        $("#dtc-pending-count").textContent = String(report.pending.length);
        $("#dtc-permanent-count").textContent = String(report.permanent.length);
        try {
            freezeFrame = report.stored.length > 0 ? await readFreezeFrame() : null;
        }
        catch {
            freezeFrame = null;
        }
        renderFreezeFrame(freezeFrame);
        info.dtcCount = report.stored.length;
        renderMil();
        renderAnalysis(sensorAssessments());
        renderVehicle();
    }
    catch (error) {
        showToast(tr("err.readDtc", { message: errorMessage(error) }), true);
    }
    finally {
        button.disabled = false;
        button.textContent = tr("btn.readDtcs");
    }
}
async function clearAllDtcs() {
    if (!info) {
        showToast(tr("toast.noConnection"), true);
        return;
    }
    if (!window.confirm(tr("diag.confirm"))) {
        return;
    }
    const button = $("#clear-dtc");
    button.disabled = true;
    try {
        await clearDtcs();
        info.mil = false;
        info.dtcCount = 0;
        dtcReport = null;
    freezeFrame = null;
        renderMil();
        resetDtcLists();
        renderAnalysis(sensorAssessments());
        renderVehicle();
        showToast(tr("toast.dtcCleared"));
    }
    catch (error) {
        showToast(tr("err.clearDtc", { message: errorMessage(error) }), true);
    }
    finally {
        button.disabled = false;
    }
}
async function doConnect(config, label) {
    setSheetBusy(true);
    setSheetStatus(tr("msg.connecting", { label }));
    try {
        const result = await connect(config, $("#obd-protocol").value);
        onConnected(result);
        showToast(result.mode === "demo"
            ? tr("toast.demo")
            : result.ecuOnline
                ? tr("toast.connected")
                : tr("toast.adapterOnly"));
    }
    catch (error) {
        const message = errorMessage(error);
        setSheetStatus(tr("msg.failed", { message }), true);
        showToast(tr("err.prefix", { message }), true);
    }
    finally {
        setSheetBusy(false);
    }
}
async function disconnectNow() {
    stopPolling();
    try {
        await disconnect();
    }
    catch {
        // State lokal tetap dibersihkan walau adapter sudah hilang.
    }
    resetConnectionUi();
    showToast(tr("toast.disconnected"));
}
async function retryEcu() {
    const button = $("#ecu-retry");
    button.disabled = true;
    button.textContent = tr("diag.reading");
    try {
        const result = await refreshEcu();
        onConnected(result);
        showToast(tr("toast.connected"));
    }
    catch (error) {
        showToast(tr("err.retry", { message: errorMessage(error) }), true);
    }
    finally {
        button.disabled = false;
        button.textContent = tr("btn.retry");
    }
}
async function scan() {
    const button = $("#scan-btn");
    const list = $("#ble-list");
    button.disabled = true;
    setHint(list, tr("btn.scanning", { ms: 6 }));
    try {
        const devices = await scanBle(6000);
        renderDevices(list, devices);
    }
    catch (error) {
        setHint(list, tr("err.scan", { message: errorMessage(error) }));
    }
    finally {
        button.disabled = false;
    }
}
function renderDevices(list, devices) {
    list.innerHTML = "";
    if (devices.length === 0) {
        setHint(list, tr("sheet.noBle"));
        return;
    }
    for (const device of devices) {
        const button = document.createElement("button");
        button.className = "device";
        const left = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = device.name || tr("device.unnamed");
        const address = document.createElement("span");
        address.textContent = device.address;
        left.append(name, address);
        const rssi = document.createElement("span");
        rssi.className = "rssi";
        rssi.textContent = device.rssi == null ? "— dBm" : `${device.rssi} dBm`;
        button.append(left, rssi);
        button.addEventListener("click", () => {
            void doConnect({ kind: "ble", address: device.address }, device.name || device.address);
        });
        list.append(button);
    }
}
async function refreshSerialPorts() {
    const list = $("#serial-list");
    setHint(list, tr("msg.readingPorts"));
    try {
        const ports = await listSerialPorts();
        list.innerHTML = "";
        if (ports.length === 0) {
            setHint(list, tr("sheet.noPorts"));
            return;
        }
        for (const port of ports) {
            const button = document.createElement("button");
            button.className = "device";
            const left = document.createElement("div");
            const name = document.createElement("strong");
            name.textContent = port.label;
            const kind = document.createElement("span");
            const ids = port.vid == null || port.pid == null
                ? ""
                : ` · ${port.vid.toString(16).toUpperCase().padStart(4, "0")}:${port.pid
                    .toString(16)
                    .toUpperCase()
                    .padStart(4, "0")}`;
            kind.textContent = `${port.kind}${ids} · ${port.path}`;
            left.append(name, kind);
            button.append(left);
            button.addEventListener("click", () => {
                $("#serial-path").value = port.path;
            });
            list.append(button);
        }
    }
    catch (error) {
        setHint(list, tr("err.ports", { message: errorMessage(error) }));
    }
}
async function detectSerial() {
    const button = $("#serial-detect");
    const list = $("#serial-list");
    button.disabled = true;
    setHint(list, tr("msg.detecting"));
    try {
        const found = await detectSerialAdapters();
        list.innerHTML = "";
        if (found.length === 0) {
            setHint(list, tr("sheet.noAdapters"));
            return;
        }
        for (const adapter of found) {
            const item = document.createElement("button");
            item.className = "device";
            const left = document.createElement("div");
            const name = document.createElement("strong");
            name.textContent = adapter.version;
            const detail = document.createElement("span");
            detail.textContent = `${adapter.path} · ${adapter.baud} baud`;
            left.append(name, detail);
            item.append(left);
            item.addEventListener("click", () => {
                $("#serial-path").value = adapter.path;
                $("#serial-baud").value = String(adapter.baud);
                void doConnect({ kind: "serial", path: adapter.path, baud: adapter.baud }, adapter.version);
            });
            list.append(item);
        }
    }
    catch (error) {
        setHint(list, tr("err.detect", { message: errorMessage(error) }));
    }
    finally {
        button.disabled = false;
    }
}
function connectWifi() {
    const host = $("#wifi-host").value.trim();
    const port = Number($("#wifi-port").value);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
        showToast(tr("err.invalidWifi"), true);
        return;
    }
    localStorage.setItem("obd.wifi.host", host);
    localStorage.setItem("obd.wifi.port", String(port));
    void doConnect({ kind: "wifi", host, port }, `${host}:${port}`);
}
function connectSerial() {
    const path = $("#serial-path").value.trim();
    const baud = Number($("#serial-baud").value);
    if (!path) {
        showToast(tr("err.emptySerial"), true);
        return;
    }
    localStorage.setItem("obd.serial.path", path);
    localStorage.setItem("obd.serial.baud", String(baud));
    void doConnect({ kind: "serial", path, baud }, path);
}
function restoreSettings() {
    const savedTransport = localStorage.getItem("obd.transport");
    if (savedTransport && ["ble", "wifi", "serial", "demo"].includes(savedTransport)) {
        lastTransport = savedTransport;
    }
    const savedProtocol = localStorage.getItem("obd.protocol");
    if (savedProtocol) {
        $("#obd-protocol").value = savedProtocol;
    }
    const host = localStorage.getItem("obd.wifi.host");
    if (host) {
        $("#wifi-host").value = host;
    }
    const port = localStorage.getItem("obd.wifi.port");
    if (port) {
        $("#wifi-port").value = port;
    }
    const serialPath = localStorage.getItem("obd.serial.path");
    if (serialPath) {
        $("#serial-path").value = serialPath;
    }
    const baud = localStorage.getItem("obd.serial.baud");
    if (baud) {
        $("#serial-baud").value = baud;
    }
    selectTransport(lastTransport);
}
function renderBrandOptions() {
    const brandSelect = $("#vehicle-brand");
    brandSelect.innerHTML = "";
    const pickBrand = document.createElement("option");
    pickBrand.value = "";
    pickBrand.textContent = lang === "id" ? "— Pilih merk —" : "— Select make —";
    brandSelect.append(pickBrand);
    for (const brand of brandsFor(profile.type)) {
        const option = document.createElement("option");
        option.value = brand.name;
        option.textContent = brand.name;
        brandSelect.append(option);
    }
    brandSelect.value = profile.brand;
}
function initVehicleUi() {
    $("#vehicle-type").value = profile.type;
    renderBrandOptions();
    const yearSelect = $("#vehicle-year");
    yearSelect.innerHTML = "";
    const anyYear = document.createElement("option");
    anyYear.value = "";
    anyYear.textContent = lang === "id" ? "— Tahun —" : "— Year —";
    yearSelect.append(anyYear);
    for (const year of VEHICLE_YEARS) {
        const option = document.createElement("option");
        option.value = String(year);
        option.textContent = String(year);
        yearSelect.append(option);
    }
    yearSelect.value = profile.year ? String(profile.year) : "";
    $("#vehicle-vin").value = profile.vin;
    $("#vehicle-engine").value = profile.engine;
    renderModelOptions();
}
function renderModelOptions() {
    const select = $("#vehicle-model");
    select.innerHTML = "";
    const anyModel = document.createElement("option");
    anyModel.value = "";
    anyModel.textContent = lang === "id" ? "— Tipe —" : "— Model —";
    select.append(anyModel);
    const brand = brandsFor(profile.type).find((entry) => entry.name === profile.brand);
    for (const model of brand?.models ?? []) {
        const option = document.createElement("option");
        option.value = model;
        option.textContent = model;
        select.append(option);
    }
    select.value = profile.model;
}
function saveProfile() {
    localStorage.setItem("obd.profile", JSON.stringify(profile));
    applyDynamicLabels();
    renderVehicle();
}
function applyVin() {
    const value = $("#vehicle-vin").value.trim().toUpperCase();
    profile.vin = value;
    const decoded = decodeVin(value);
    const hint = $("#vehicle-hint");
    if (!decoded) {
        hint.textContent = tr("vehicle.vinUnknown");
        saveProfile();
        return;
    }
    if (decoded.brand) {
        profile.type = decoded.type ?? profile.type;
        $("#vehicle-type").value = profile.type;
        profile.brand = decoded.brand;
        renderBrandOptions();
        renderModelOptions();
    }
    if (decoded.year) {
        profile.year = decoded.year;
        $("#vehicle-year").value = String(decoded.year);
    }
    hint.textContent = tr("vehicle.vinOk", {
        brand: decoded.brand ?? "—",
        year: decoded.year ?? "—",
    });
    saveProfile();
}
function applyVinFromEcu(vin) {
    if (!vin || profile.vin) {
        return;
    }
    const decoded = decodeVin(vin);
    if (!decoded?.brand) {
        return;
    }
    profile.vin = vin;
    profile.type = decoded.type ?? profile.type;
    $("#vehicle-type").value = profile.type;
    profile.brand = decoded.brand;
    renderBrandOptions();
    if (decoded.year) {
        profile.year = decoded.year;
    }
    localStorage.setItem("obd.profile", JSON.stringify(profile));
    $("#vehicle-vin").value = vin;
    $("#vehicle-brand").value = decoded.brand;
    if (decoded.year) {
        $("#vehicle-year").value = String(decoded.year);
    }
    renderModelOptions();
    $("#vehicle-hint").textContent = tr("vehicle.vinOk", {
        brand: decoded.brand,
        year: decoded.year ?? "—",
    });
    applyDynamicLabels();
    renderVehicle();
}
function powertrainText(source) {
    if (!source?.powertrain) {
        return "—";
    }
    const label = tr(`powertrain.${source.powertrain}`);
    return source.fuelType ? `${label} · ${source.fuelType}` : label;
}
function freezeRows() {
    const rows = [];
    if (freezeFrame?.dtc) {
        rows.push({ key: tr("diag.freezeDtc"), value: `${freezeFrame.dtc} — ${describeDtc(freezeFrame.dtc, lang)}` });
    }
    for (const item of freezeFrame?.values ?? []) {
        const meta = PID_BY_ID.get(item.pid);
        if (meta) {
            rows.push({
                key: `${meta.pid} ${pidLabel(meta, lang)}`,
                value: `${formatValue(meta, item.value)} ${meta.unit}`.trim(),
            });
        }
    }
    return rows;
}
function buildExportPayload(report) {
    const source = info;
    const rows = (pairs) => pairs.map(([key, value]) => ({ key, value }));
    const dtcs = [];
    const groups = [
        [tr("diag.stored"), report.stored],
        [tr("diag.pending"), report.pending],
        [tr("diag.permanent"), report.permanent],
    ];
    for (const [label, codes] of groups) {
        for (const code of codes) {
            dtcs.push({ key: label, value: `${code} — ${describeDtc(code, lang)}` });
        }
    }
    if (dtcs.length === 0) {
        dtcs.push({ key: tr("diag.noCodes"), value: "—" });
    }
    const sensors = [];
    for (const meta of PID_CATALOG) {
        if (!supported.has(meta.pid)) {
            continue;
        }
        const key = `${meta.pid} ${pidLabel(meta, lang)}`;
        const value = values.get(meta.pid);
        const raw = rawValues.get(meta.pid);
        if (value !== undefined) {
            sensors.push({ key, value: `${formatValue(meta, value)} ${meta.unit}`.trim() });
        }
        else if (raw) {
            sensors.push({ key, value: `${tr("sensor.raw")}: ${raw}` });
        }
    }
    const analysisItems = sensorAssessments();
    if (source) {
        analysisItems.push(assessEcuCondition(source, report.stored.length, source.mil, lang));
    }
    for (const code of [...report.stored, ...report.pending, ...report.permanent]) {
        analysisItems.push(assessDtc(code, lang));
    }
    const analysis = [
        ...analysisItems,
        ...summarize(analysisItems.filter((item) => item.status !== "unknown"), lang),
    ].map((item) => ({
        key: `${item.pid} ${item.label}`,
        value: `${tr(`status.${item.status}`)} | ${item.value} ${item.unit} | ${item.advice}`
            .replace(/\s+/g, " ")
            .trim(),
    }));
    return {
        title: tr("app.title"),
        vehicle: rows([
            [tr("vehicle.brand"), shownProfile().brand || "—"],
            [tr("vehicle.model"), shownProfile().model || "—"],
            [tr("vehicle.year"), shownProfile().year ? String(shownProfile().year) : "—"],
            [tr("vehicle.engine"), engineName()],
            [tr("vehicle.vin"), profile.vin || source?.vin || "—"],
        ]),
        ecu: rows([
            [tr("vehicle.protocol"), source?.protocol || "—"],
            ["ELM", source?.elmVersion || "—"],
            [tr("vehicle.voltage"), source?.voltage == null ? "—" : `${source.voltage.toFixed(2)} V`],
            [tr("vehicle.vin"), source?.vin || "—"],
            [tr("vehicle.calibration"), source?.calibrationId || "—"],
            [tr("vehicle.obdStandard"), source?.obdStandard || "—"],
            [tr("vehicle.powertrain"), powertrainText(source)],
            [tr("vehicle.pidCount"), String(supported.size)],
            ["MIL", source?.mil ? tr("diag.on") : tr("diag.off")],
            ["DTC", String(source?.dtcCount ?? 0)],
            [tr("vehicle.target"), source?.target || "—"],
            ["ECU", source?.ecuOnline ? tr("status.online") : tr("status.ecuOff")],
        ]),
        pids: PID_CATALOG.filter((meta) => values.has(meta.pid)).map((meta) => ({
            key: `${meta.pid} ${pidLabel(meta, lang)}`,
            value: `${formatValue(meta, values.get(meta.pid))} ${meta.unit}`.trim(),
        })),
        dtcs,
        sensors,
        analysis,
        mode06: mode06.map((row, index) => ({ key: `TID ${index + 1}`, value: row })),
        freeze: freezeRows(),
        generatedAt: new Date().toISOString(),
    };
}
async function exportData() {
    if (!info) {
        showToast(tr("toast.noConnection"), true);
        return;
    }
    const format = $("#export-format").value;
    const extension = format === "xlsx" ? "xlsx" : format;
    const path = await saveDialog({
        defaultPath: `ecu-report.${extension}`,
        filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
    });
    if (!path) {
        return;
    }
    const button = $("#export-btn");
    button.disabled = true;
    const origText = button.textContent;
    button.textContent = lang === "id" ? "Mengekspor..." : "Exporting...";
    try {
        let report = dtcReport;
        if (!report) {
            try {
                if (info) {
                    report = await readDtcs();
                } else {
                    report = { stored: [], pending: [], permanent: [] };
                }
            } catch {
                report = { stored: [], pending: [], permanent: [] };
            }
        }
        if (info && !freezeFrame && report.stored.length > 0) {
            try {
                freezeFrame = await readFreezeFrame();
            } catch {
                freezeFrame = null;
            }
        }
        try {
            if (info) {
                mode06 = await readMode06();
            } else {
                mode06 = [];
            }
        } catch {
            mode06 = [];
        }
        await exportReport(path, format, buildExportPayload(report));
        if (!info) {
            showToast(
                lang === "id"
                    ? "Koneksi terputus, namun data telemetri terakhir berhasil diekspor."
                    : "Connection lost, but latest telemetry snapshot was successfully exported."
            );
        } else {
            showToast(tr("toast.exportOk", { path }));
        }
    } catch (error) {
        showToast(cleanErrorMessage(error, "export"), true);
    } finally {
        button.disabled = false;
        button.textContent = origText;
    }
}
function bindEvents() {
    $("#connect-btn").addEventListener("click", () => {
        if (info) {
            void disconnectNow();
        }
        else {
            openSheet();
        }
    });
    $("#empty-connect").addEventListener("click", openSheet);
    $("#donate-btn").addEventListener("click", () => {
        applyDonateRegion();
        $("#donate-sheet").classList.remove("hidden");
    });
    $("#donate-saweria").addEventListener("click", () => void openExternal(SAWERIA_DONATE));
    document.querySelectorAll("#donate-amounts button").forEach((button) => {
        button.addEventListener("click", () => selectDonateAmount(button.dataset.amount));
    });
    $("#donate-paypal").addEventListener("click", donateViaPaypal);
    $("#donate-github").addEventListener("click", () => void openExternal(GITHUB_SPONSORS));
    document.querySelectorAll("[data-close]").forEach((element) => {
        element.addEventListener("click", closeSheet);
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            closeSheet();
        }
    });
    document.querySelectorAll(".tab").forEach((tab) => {
        tab.addEventListener("click", () => switchView(tab.dataset.view ?? "dashboard"));
    });
    document.querySelectorAll("#transport-tabs button").forEach((button) => {
        button.addEventListener("click", () => {
            selectTransport(button.dataset.transport ?? "ble");
        });
    });
    $("#scan-btn").addEventListener("click", () => void scan());
    $("#wifi-connect").addEventListener("click", connectWifi);
    $("#serial-refresh").addEventListener("click", () => void refreshSerialPorts());
    $("#serial-detect").addEventListener("click", () => void detectSerial());
    $("#serial-connect").addEventListener("click", connectSerial);
    $("#demo-car").addEventListener("click", () => doConnect({ kind: "demo", vehicle: "car" }, "demo mobil"));
    $("#demo-motor").addEventListener("click", () => doConnect({ kind: "demo", vehicle: "motor" }, "demo motor"));
    $("#read-dtc").addEventListener("click", () => void refreshDtcs());
    $("#clear-dtc").addEventListener("click", () => void clearAllDtcs());
    $("#ecu-retry").addEventListener("click", () => void retryEcu());
    const searchInput = document.querySelector("#sensor-search");
    if (searchInput) {
        searchInput.addEventListener("input", () => {
            sensorSearchQuery = searchInput.value.trim().toLowerCase();
            filterSensorCards();
        });
    }
    $("#lang-btn").addEventListener("click", () => {
        lang = lang === "id" ? "en" : "id";
        localStorage.setItem("obd.lang", lang);
        window.location.reload();
    });
    $("#vin-apply").addEventListener("click", applyVin);
    $("#export-btn").addEventListener("click", () => void exportData());
    $("#vehicle-type").addEventListener("change", (event) => {
        profile.type = event.target.value === "motor" ? "motor" : "car";
        profile.brand = "";
        profile.model = "";
        profile.engine = "";
        renderBrandOptions();
        renderModelOptions();
        $("#vehicle-engine").value = "";
        saveProfile();
    });
    $("#obd-protocol").addEventListener("change", (event) => {
        localStorage.setItem("obd.protocol", event.target.value);
    });
    $("#vehicle-brand").addEventListener("change", (event) => {
        profile.brand = event.target.value;
        profile.model = "";
        profile.engine = suggestEngine(profile.brand, "");
        renderModelOptions();
        $("#vehicle-engine").value = profile.engine;
        saveProfile();
    });
    $("#vehicle-model").addEventListener("change", (event) => {
        profile.model = event.target.value;
        profile.engine = suggestEngine(profile.brand, profile.model);
        $("#vehicle-engine").value = profile.engine;
        saveProfile();
    });
    $("#vehicle-engine").addEventListener("change", (event) => {
        profile.engine = event.target.value.trim();
        saveProfile();
    });
    $("#vehicle-year").addEventListener("change", (event) => {
        const value = event.target.value;
        profile.year = value ? Number(value) : null;
        saveProfile();
    });
    window.addEventListener("beforeunload", () => {
        if (info) {
            stopPolling();
            try {
                void disconnect();
            } catch {
                // silent cleanup on close
            }
        }
    });
    window.addEventListener("pagehide", () => {
        if (info) {
            stopPolling();
            try {
                void disconnect();
            } catch {
                // silent cleanup on close
            }
        }
    });
    const versionBtn = document.querySelector("#version-btn");
    if (versionBtn) {
        versionBtn.addEventListener("click", () => void checkForUpdates(true));
    }
}
async function restoreExistingConnection() {
    try {
        const existing = await connectionInfo();
        if (existing) {
            onConnected(existing);
        }
    }
    catch {
        // Browser preview tanpa Tauri: biarkan layar kosong.
    }
}
async function bootstrap() {
    applyI18n();
    initVehicleUi();
    applyDynamicLabels();
    restoreSettings();
    document.querySelectorAll(".mini[data-pid]").forEach((card) => {
        card.querySelector(".metric-icon")?.replaceWith(createMotionIcon(card.dataset.pid));
    });
    bindEvents();
    resetConnectionUi();
    try {
        await setLanguage(lang);
    }
    catch {
        // Browser preview tanpa Tauri: backend tetap memakai bahasa default.
    }
    await restoreExistingConnection();
    void checkForUpdates(false);
}
void bootstrap();
