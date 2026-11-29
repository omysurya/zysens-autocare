let RPM_MAX = 7000;
let RPM_REDLINE = 6000;
/** Car: 7000/6000. Motorcycle: 14000/12000. */
export function setRpmScale(max, redline) {
    RPM_MAX = max;
    RPM_REDLINE = redline;
}
const SPEED_MAX = 180;
const HISTORY = 120;
const FONT_SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const FONT_MONO = '"SFMono-Regular", Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
export class RpmGauge {
    canvas;
    engineText;
    ctx;
    size = 0;
    targetValue = null;
    currentValue = null;
    peakValue = 0;
    peakHoldTime = 0;
    lastTime = 0;
    animating = false;
    constructor(canvas, engineText = () => "OBD-II") {
        this.canvas = canvas;
        this.engineText = engineText;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            throw new Error("Canvas 2D tidak tersedia");
        }
        this.ctx = ctx;
        new ResizeObserver(() => this.resize()).observe(canvas);
        this.resize();
    }
    setValue(value) {
        this.targetValue = value;
        if (value !== null && value > this.peakValue) {
            this.peakValue = value;
            this.peakHoldTime = performance.now();
        }
        if (!this.animating) {
            this.lastTime = performance.now();
            this.animating = true;
            requestAnimationFrame((time) => this.loop(time));
        }
    }
    loop(time) {
        const dt = Math.min(0.1, (time - this.lastTime) / 1000);
        this.lastTime = time;
        // Decay peak value after 1.8 seconds
        if (time - this.peakHoldTime > 1800) {
            this.peakValue = Math.max(this.targetValue ?? 0, this.peakValue - (this.peakValue - (this.targetValue ?? 0)) * dt * 2.5);
        }
        if (this.targetValue === null) {
            if (this.currentValue !== null) {
                this.currentValue -= this.currentValue * Math.min(1, dt * 10);
                if (this.currentValue < 10) {
                    this.currentValue = null;
                }
            }
        }
        else {
            if (this.currentValue === null) {
                this.currentValue = this.targetValue;
            }
            else {
                const diff = this.targetValue - this.currentValue;
                if (Math.abs(diff) < 2) {
                    this.currentValue = this.targetValue;
                }
                else {
                    // Smooth spring-like lerp factor
                    this.currentValue += diff * Math.min(1, dt * 14);
                }
            }
        }
        this.draw();
        // Keep animating if difference is noticeable or peak is decaying
        const isTargetDiff = this.targetValue !== null &&
            this.currentValue !== null &&
            Math.abs(this.targetValue - this.currentValue) > 1.5;
        const isPeakDecaying = this.peakValue > (this.targetValue ?? 0) + 10 && time - this.peakHoldTime > 1800;
        if (isTargetDiff || isPeakDecaying || (this.targetValue === null && this.currentValue !== null)) {
            requestAnimationFrame((t) => this.loop(t));
        }
        else {
            this.animating = false;
        }
    }
    resize() {
        const width = Math.max(220, Math.round(this.canvas.getBoundingClientRect().width || 320));
        if (width === this.size) {
            this.draw();
            return;
        }
        const dpr = window.devicePixelRatio || 1;
        this.size = width;
        this.canvas.width = Math.round(width * dpr);
        this.canvas.height = Math.round(width * dpr);
        this.canvas.style.height = `${width}px`;
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.draw();
    }
    draw() {
        if (this.size === 0) {
            return;
        }
        const ctx = this.ctx;
        const size = this.size;
        ctx.clearRect(0, 0, size, size);
        const cx = size / 2;
        const cy = size * 0.53;
        const radius = size * 0.38;
        const start = Math.PI * 0.78;
        const sweep = Math.PI * 1.44;
        const value = this.currentValue;
        const ratio = value == null ? 0 : Math.max(0, Math.min(1, value / RPM_MAX));
        const peakRatio = Math.max(0, Math.min(1, this.peakValue / RPM_MAX));
        const thickness = Math.max(10, size * 0.038);
        // Inner subtle radial gradient glow behind gauge dial
        const dialGradient = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius * 1.15);
        dialGradient.addColorStop(0, "rgba(14, 28, 40, 0.45)");
        dialGradient.addColorStop(0.7, "rgba(8, 16, 24, 0.2)");
        dialGradient.addColorStop(1, "transparent");
        ctx.fillStyle = dialGradient;
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 1.15, 0, Math.PI * 2);
        ctx.fill();
        // Background track
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(28, 48, 64, 0.4)";
        ctx.lineWidth = thickness;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, start, start + sweep);
        ctx.stroke();
        // Outer subtle ring
        ctx.strokeStyle = "rgba(45, 75, 96, 0.25)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, radius + thickness * 0.9, start - 0.05, start + sweep + 0.05);
        ctx.stroke();
        // Redline zone warning arc (6000 - 7000 RPM)
        const redlineStartAngle = start + sweep * (RPM_REDLINE / RPM_MAX);
        ctx.strokeStyle = "rgba(244, 63, 94, 0.85)";
        ctx.lineWidth = Math.max(3, size * 0.012);
        ctx.beginPath();
        ctx.arc(cx, cy, radius + thickness * 0.9, redlineStartAngle, start + sweep);
        ctx.stroke();
        // Peak hold indicator tick
        if (peakRatio > 0.05) {
            const peakAngle = start + sweep * peakRatio;
            ctx.strokeStyle = "rgba(245, 158, 11, 0.95)";
            ctx.lineWidth = Math.max(2.5, size * 0.01);
            ctx.beginPath();
            const pIn = radius - thickness * 0.7;
            const pOut = radius + thickness * 0.7;
            ctx.moveTo(cx + Math.cos(peakAngle) * pIn, cy + Math.sin(peakAngle) * pIn);
            ctx.lineTo(cx + Math.cos(peakAngle) * pOut, cy + Math.sin(peakAngle) * pOut);
            ctx.stroke();
        }
        // Active illuminated gradient progress arc
        if (ratio > 0.005) {
            const activeGradient = ctx.createLinearGradient(cx - radius, cy + radius * 0.5, cx + radius, cy - radius * 0.5);
            activeGradient.addColorStop(0, "#06b6d4"); // Electric cyan
            activeGradient.addColorStop(0.5, "#10b981"); // Vibrant emerald
            activeGradient.addColorStop(0.8, "#f59e0b"); // Amber
            activeGradient.addColorStop(1, "#ef4444"); // Redline crimson
            ctx.save();
            ctx.shadowColor = ratio > 0.85 ? "rgba(239, 68, 68, 0.6)" : "rgba(6, 182, 212, 0.5)";
            ctx.shadowBlur = Math.max(8, size * 0.035);
            ctx.strokeStyle = activeGradient;
            ctx.lineWidth = thickness;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, start, start + sweep * ratio);
            ctx.stroke();
            ctx.restore();
        }
        // Dial Ticks and Numbers
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const majors = RPM_MAX / 1000;
        const divisions = majors * 5;
        const labelStep = majors > 8 ? 2 : 1;
        // Minor ticks (5 per 1000 RPM)
        for (let sub = 0; sub <= divisions; sub += 1) {
            if (sub % 5 === 0)
                continue; // Major tick takes this spot
            const angle = start + sweep * (sub / divisions);
            const inner = radius - size * 0.025;
            const outer = radius - size * 0.005;
            ctx.strokeStyle = sub >= (RPM_REDLINE / 1000) * 5 ? "rgba(239, 68, 68, 0.5)" : "rgba(90, 125, 145, 0.35)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
            ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
            ctx.stroke();
        }
        // Major ticks (x1000 RPM)
        for (let tick = 0; tick <= majors; tick += 1) {
            const angle = start + sweep * (tick / majors);
            const inner = radius - size * 0.055;
            const outer = radius + size * 0.005;
            const isRedline = tick >= RPM_REDLINE / 1000;
            ctx.strokeStyle = isRedline ? "rgba(244, 63, 94, 0.95)" : "rgba(148, 185, 204, 0.75)";
            ctx.lineWidth = isRedline ? 2.5 : 2;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
            ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
            ctx.stroke();
            // Number labels
            const labelRadius = radius - size * 0.115;
            ctx.fillStyle = isRedline ? "#fda4af" : "#94a3b8";
            ctx.font = `700 ${Math.round(size * 0.038)}px ${FONT_SANS}`;
            if (tick % labelStep === 0) {
                ctx.fillText(String(tick), cx + Math.cos(angle) * labelRadius, cy + Math.sin(angle) * labelRadius);
            }
        }
        // Center Needle
        const needleAngle = start + sweep * ratio;
        ctx.save();
        ctx.shadowColor = ratio > 0.85 ? "rgba(244, 63, 94, 0.7)" : "rgba(255, 255, 255, 0.4)";
        ctx.shadowBlur = 6;
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = Math.max(3, size * 0.012);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx - Math.cos(needleAngle) * radius * 0.16, cy - Math.sin(needleAngle) * radius * 0.16);
        ctx.lineTo(cx + Math.cos(needleAngle) * radius * 0.82, cy + Math.sin(needleAngle) * radius * 0.82);
        ctx.stroke();
        ctx.restore();
        // Center Hub (layered bezel)
        const hubOuter = Math.max(7, size * 0.035);
        const hubInner = Math.max(3.5, size * 0.016);
        ctx.fillStyle = "#0f1c26";
        ctx.beginPath();
        ctx.arc(cx, cy, hubOuter, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.4)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = ratio > 0.85 ? "#f43f5e" : "#00f2fe";
        ctx.beginPath();
        ctx.arc(cx, cy, hubInner, 0, Math.PI * 2);
        ctx.fill();
        // Digital RPM Readout (large, high contrast, tabular)
        ctx.fillStyle = "#f8fafc";
        ctx.font = `800 ${Math.round(size * 0.13)}px ${FONT_SANS}`;
        ctx.fillText(value == null ? "--" : Math.round(value).toString(), cx, cy + size * 0.17);
        // RPM unit & Engine tag
        ctx.fillStyle = "#38bdf8";
        ctx.font = `700 ${Math.round(size * 0.034)}px ${FONT_MONO}`;
        ctx.fillText("RPM", cx, cy + size * 0.245);
        ctx.fillStyle = "#64748b";
        ctx.font = `600 ${Math.round(size * 0.027)}px ${FONT_SANS}`;
        ctx.fillText(this.engineText(), cx, cy + size * 0.31);
    }
}
export class HistoryChart {
    canvas;
    waitingText;
    ctx;
    width = 0;
    height = 0;
    rpm = [];
    speed = [];
    frame = 0;
    constructor(canvas, waitingText = () => "Waiting for data…") {
        this.canvas = canvas;
        this.waitingText = waitingText;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            throw new Error("Canvas 2D tidak tersedia");
        }
        this.ctx = ctx;
        new ResizeObserver(() => this.resize()).observe(canvas);
        this.resize();
    }
    reset() {
        this.rpm = [];
        this.speed = [];
        this.schedule();
    }
    push(rpm, speed) {
        this.rpm.push(rpm);
        this.speed.push(speed);
        if (this.rpm.length > HISTORY) {
            this.rpm.shift();
        }
        if (this.speed.length > HISTORY) {
            this.speed.shift();
        }
        this.schedule();
    }
    schedule() {
        if (this.frame) {
            return;
        }
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            this.draw();
        });
    }
    resize() {
        const rect = this.canvas.getBoundingClientRect();
        const width = Math.max(240, Math.round(rect.width || 600));
        const height = Math.max(120, Math.round(rect.height || 170));
        if (width === this.width && height === this.height) {
            this.draw();
            return;
        }
        const dpr = window.devicePixelRatio || 1;
        this.width = width;
        this.height = height;
        this.canvas.width = Math.round(width * dpr);
        this.canvas.height = Math.round(height * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.draw();
    }
    draw() {
        if (this.width === 0) {
            return;
        }
        const ctx = this.ctx;
        const width = this.width;
        const height = this.height;
        ctx.clearRect(0, 0, width, height);
        // Grid lines (horizontal & subtle vertical divisions)
        ctx.strokeStyle = "rgba(71, 85, 105, 0.16)";
        ctx.lineWidth = 1;
        for (let line = 0; line <= 4; line += 1) {
            const y = Math.round(8 + ((height - 20) * line) / 4);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }
        for (let v = 1; v <= 5; v += 1) {
            const x = Math.round((width * v) / 6);
            ctx.beginPath();
            ctx.moveTo(x, 6);
            ctx.lineTo(x, height - 10);
            ctx.stroke();
        }
        if (this.rpm.length < 2) {
            ctx.fillStyle = "#64748b";
            ctx.font = `600 13px ${FONT_SANS}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(this.waitingText(), width / 2, height / 2);
            return;
        }
        const padTop = 10;
        const padBot = 12;
        const innerH = height - padTop - padBot;
        const count = this.rpm.length;
        const x = (index) => (index / (HISTORY - 1)) * width;
        const yRpm = (val) => padTop + innerH - (Math.max(0, Math.min(RPM_MAX, val)) / RPM_MAX) * innerH;
        const ySpeed = (val) => padTop + innerH - (Math.max(0, Math.min(SPEED_MAX, val)) / SPEED_MAX) * innerH;
        // RPM Gradient Area Fill
        const rpmGradient = ctx.createLinearGradient(0, padTop, 0, height - padBot);
        rpmGradient.addColorStop(0, "rgba(45, 212, 191, 0.32)");
        rpmGradient.addColorStop(0.7, "rgba(45, 212, 191, 0.05)");
        rpmGradient.addColorStop(1, "rgba(45, 212, 191, 0)");
        ctx.beginPath();
        ctx.moveTo(x(0), height - padBot);
        for (let i = 0; i < count; i += 1) {
            ctx.lineTo(x(i), yRpm(this.rpm[i]));
        }
        ctx.lineTo(x(count - 1), height - padBot);
        ctx.closePath();
        ctx.fillStyle = rpmGradient;
        ctx.fill();
        // RPM Line with glow
        ctx.save();
        ctx.shadowColor = "rgba(45, 212, 191, 0.5)";
        ctx.shadowBlur = 6;
        ctx.strokeStyle = "#2dd4bf";
        ctx.lineWidth = 2.2;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let i = 0; i < count; i += 1) {
            const px = x(i);
            const py = yRpm(this.rpm[i]);
            if (i === 0)
                ctx.moveTo(px, py);
            else
                ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
        // Speed Line with glow
        ctx.save();
        ctx.shadowColor = "rgba(245, 158, 11, 0.4)";
        ctx.shadowBlur = 4;
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 1.8;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let i = 0; i < count; i += 1) {
            const px = x(i);
            const py = ySpeed(this.speed[i]);
            if (i === 0)
                ctx.moveTo(px, py);
            else
                ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
        // Real-time pulse dot on the latest telemetry sample
        if (count > 0) {
            const lastIdx = count - 1;
            const lx = x(lastIdx);
            const lyRpm = yRpm(this.rpm[lastIdx]);
            const lySpeed = ySpeed(this.speed[lastIdx]);
            // RPM marker
            ctx.fillStyle = "#2dd4bf";
            ctx.beginPath();
            ctx.arc(lx, lyRpm, 3.5, 0, Math.PI * 2);
            ctx.fill();
            // Speed marker
            ctx.fillStyle = "#fbbf24";
            ctx.beginPath();
            ctx.arc(lx, lySpeed, 3, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}
