/* global document, window, fetch, setInterval */

const FIREBASE_BASE_URL = "https://puyuh-smart-default-rtdb.asia-southeast1.firebasedatabase.app/puyuh_smart";

const URL_SENSOR    = `${FIREBASE_BASE_URL}/sensor.json`;
const URL_KONTROL   = `${FIREBASE_BASE_URL}/kontrol.json`;
const URL_JADWAL    = `${FIREBASE_BASE_URL}/jadwal.json`;
const URL_PERANGKAT = `${FIREBASE_BASE_URL}/perangkat.json`;

// Zona waktu Indonesia: "Asia/Jakarta" (WIB), "Asia/Makassar" (WITA), atau "Asia/Jayapura" (WIT)
const ZONA_WAKTU_ID = "Asia/Makassar";

// Elemen UI
const connBadgeEl       = document.getElementById("connBadge");
const waterLevelValEl   = document.getElementById("waterLevelVal");
const capacityValEl     = document.getElementById("capacityVal");
const distanceValEl     = document.getElementById("distanceVal");
const lastUpdateValEl   = document.getElementById("lastUpdateVal");
const pumpStatusValEl   = document.getElementById("pumpStatusVal");
const deviceStatusValEl = document.getElementById("deviceStatusVal");

const btnModeAuto     = document.getElementById("btnModeAuto");
const btnModeManual   = document.getElementById("btnModeManual");
const btnPumpOn       = document.getElementById("btnPumpOn");
const btnPumpOff      = document.getElementById("btnPumpOff");
const thresholdForm   = document.getElementById("thresholdForm");
const minLevelInput   = document.getElementById("minLevelInput");
const maxLevelInput   = document.getElementById("maxLevelInput");
const controlMsgEl    = document.getElementById("controlMsg");

const scheduleForm   = document.getElementById("scheduleForm");
const schedEnabledEl = document.getElementById("schedEnabled");
const startTimeEl    = document.getElementById("startTime");
const endTimeEl      = document.getElementById("endTime");
const schedMsgEl     = document.getElementById("schedMsg");

let currentMode = "AUTO";
let isEditingThreshold = false;
let isEditingSchedule = false;
let isRefreshing = false;

function normalisasiJam24(val, fallback = "00:00") {
  if (typeof val !== "string") return fallback;
  const trimmed = val.trim();
  if (trimmed === "24:00") return "24:00";
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(trimmed);
  return match ? `${match[1]}:${match[2]}` : fallback;
}

function formatWaktuIndonesia(rawTs) {
  if (typeof rawTs !== "string" || rawTs.length === 0) return "--";
  const isoCandidate = rawTs.includes("T") ? rawTs : rawTs.replace(" ", "T");
  const d = new Date(isoCandidate);
  if (Number.isNaN(d.getTime())) return rawTs;

  return d.toLocaleString("id-ID", {
    timeZone: ZONA_WAKTU_ID,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
}

function setBadge(ok, text) {
  if (!connBadgeEl) return;
  connBadgeEl.textContent = text;
  connBadgeEl.className = ok ? "badge badge-ok" : "badge badge-err";
}

function updateModeButtons(mode) {
  currentMode = mode === "MANUAL" ? "MANUAL" : "AUTO";
  if (btnModeAuto) btnModeAuto.classList.toggle("btn-active", currentMode === "AUTO");
  if (btnModeManual) btnModeManual.classList.toggle("btn-active", currentMode === "MANUAL");
}

function setPumpDisplay(isOn) {
  if (pumpStatusValEl) {
    pumpStatusValEl.textContent = isOn ? "ON" : "OFF";
  }
}

function setControlMessage(msg) {
  if (controlMsgEl) controlMsgEl.textContent = msg;
}

function setScheduleMessage(msg) {
  if (schedMsgEl) schedMsgEl.textContent = msg;
}

async function patchFirebase(url, payload) {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

async function refreshDashboard() {
  if (isRefreshing) return;
  isRefreshing = true;

  try {
    const fetchOpts = { cache: "no-store" };
    const [sensorRes, kontrolRes, jadwalRes, perangkatRes] = await Promise.all([
      fetch(URL_SENSOR, fetchOpts),
      fetch(URL_KONTROL, fetchOpts),
      fetch(URL_JADWAL, fetchOpts),
      fetch(URL_PERANGKAT, fetchOpts)
    ]);

    if (!sensorRes.ok || !kontrolRes.ok || !jadwalRes.ok) {
      throw new Error("Gagal membaca data dari Firebase");
    }

    const sensor    = await sensorRes.json();
    const kontrol   = await kontrolRes.json();
    const jadwal    = await jadwalRes.json();
    const perangkat = perangkatRes.ok ? await perangkatRes.json() : null;

    setBadge(true, "Terhubung Firebase");

    if (sensor) {
      if (typeof sensor.waterLevel === "number" && waterLevelValEl) {
        waterLevelValEl.textContent = `${sensor.waterLevel}%`;
      }
      if (typeof sensor.capacityLiters === "number" && capacityValEl) {
        capacityValEl.textContent = `Kapasitas: ${sensor.capacityLiters} L`;
      }
      if (typeof sensor.distanceCm === "number" && distanceValEl) {
        distanceValEl.textContent = `${sensor.distanceCm.toFixed(1)} cm`;
      }
      if (sensor.lastUpdate && lastUpdateValEl) {
        lastUpdateValEl.textContent = `Update: ${formatWaktuIndonesia(sensor.lastUpdate)}`;
      }
    }

    if (kontrol) {
      updateModeButtons(kontrol.mode || currentMode);
      setPumpDisplay(Boolean(kontrol.pumpStatus));

      if (!isEditingThreshold) {
        if (typeof kontrol.minLevelNyala === "number" && minLevelInput) {
          minLevelInput.value = String(kontrol.minLevelNyala);
        }
        if (typeof kontrol.maxLevelMati === "number" && maxLevelInput) {
          maxLevelInput.value = String(kontrol.maxLevelMati);
        }
      }
    }

    if (jadwal && !isEditingSchedule) {
      if (typeof jadwal.enabled === "boolean" && schedEnabledEl) {
        schedEnabledEl.checked = jadwal.enabled;
      }
      if (jadwal.startTime && startTimeEl) {
        const normStart = normalisasiJam24(jadwal.startTime, "00:00");
        startTimeEl.value = normStart === "24:00" ? "23:59" : normStart;
      }
      if (jadwal.endTime && endTimeEl) {
        const normEnd = normalisasiJam24(jadwal.endTime, "24:00");
        endTimeEl.value = normEnd === "24:00" ? "23:59" : normEnd;
      }
    }

    if (perangkat && deviceStatusValEl) {
      const espLabel = perangkat.esp32Online ? "Online" : "Offline";
      const rtcLabel = perangkat.rtcStatus || "--";
      deviceStatusValEl.textContent = `ESP32: ${espLabel} | RTC: ${rtcLabel}`;
    }
  } catch (err) {
    setBadge(false, "Error Koneksi");
    if (window.console && typeof window.console.error === "function") {
      window.console.error(err);
    }
  } finally {
    isRefreshing = false;
  }
}

if (btnModeAuto) {
  btnModeAuto.addEventListener("click", async () => {
    updateModeButtons("AUTO");
    setControlMessage("Mengirim mode AUTO...");
    try {
      await patchFirebase(URL_KONTROL, { mode: "AUTO" });
      setControlMessage("Mode diubah ke AUTO.");
      refreshDashboard();
    } catch (err) {
      setControlMessage("Gagal mengubah mode ke AUTO.");
    }
  });
}

if (btnModeManual) {
  btnModeManual.addEventListener("click", async () => {
    updateModeButtons("MANUAL");
    setControlMessage("Mengirim mode MANUAL...");
    try {
      await patchFirebase(URL_KONTROL, { mode: "MANUAL" });
      setControlMessage("Mode diubah ke MANUAL.");
      refreshDashboard();
    } catch (err) {
      setControlMessage("Gagal mengubah mode ke MANUAL.");
    }
  });
}

if (btnPumpOn) {
  btnPumpOn.addEventListener("click", async () => {
    updateModeButtons("MANUAL");
    setPumpDisplay(true);
    setControlMessage("Mengirim perintah Pompa ON...");
    try {
      await patchFirebase(URL_KONTROL, { mode: "MANUAL", manualPump: true, pumpStatus: true });
      setControlMessage("Perintah Pompa ON dikirim (Mode MANUAL).");
    } catch (err) {
      setControlMessage("Gagal menyalakan pompa.");
    }
  });
}

if (btnPumpOff) {
  btnPumpOff.addEventListener("click", async () => {
    updateModeButtons("MANUAL");
    setPumpDisplay(false);
    setControlMessage("Mengirim perintah Pompa OFF...");
    try {
      await patchFirebase(URL_KONTROL, { mode: "MANUAL", manualPump: false, pumpStatus: false });
      setControlMessage("Perintah Pompa OFF dikirim (Mode MANUAL).");
    } catch (err) {
      setControlMessage("Gagal mematikan pompa.");
    }
  });
}

[minLevelInput, maxLevelInput].forEach((el) => {
  if (!el) return;
  el.addEventListener("focus", () => { isEditingThreshold = true; });
  el.addEventListener("blur", () => { isEditingThreshold = false; });
});

[schedEnabledEl, startTimeEl, endTimeEl].forEach((el) => {
  if (!el) return;
  el.addEventListener("focus", () => { isEditingSchedule = true; });
  el.addEventListener("blur", () => { isEditingSchedule = false; });
});

if (thresholdForm) {
  thresholdForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const minVal = minLevelInput ? Number(minLevelInput.value) : 40;
    const maxVal = maxLevelInput ? Number(maxLevelInput.value) : 95;

    try {
      await patchFirebase(URL_KONTROL, {
        minLevelNyala: minVal,
        maxLevelMati: maxVal
      });
      isEditingThreshold = false;
      setControlMessage(`Batas level disimpan (Nyala <= ${minVal}%, Mati >= ${maxVal}%).`);
      refreshDashboard();
    } catch (err) {
      setControlMessage("Gagal menyimpan batas level.");
    }
  });
}

if (scheduleForm) {
  scheduleForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawStart = startTimeEl ? startTimeEl.value : "00:00";
    const rawEnd   = endTimeEl ? endTimeEl.value : "24:00";
    const startVal = normalisasiJam24(rawStart, "00:00");
    const endVal   = normalisasiJam24(rawEnd, "24:00");

    const payload = {
      enabled: schedEnabledEl ? Boolean(schedEnabledEl.checked) : true,
      startTime: startVal,
      endTime: endVal
    };

    try {
      await patchFirebase(URL_JADWAL, payload);
      isEditingSchedule = false;
      setScheduleMessage(
        `Jadwal tersimpan (${payload.startTime} - ${payload.endTime} WIB/WITA/WIT, ${payload.enabled ? "Aktif" : "Nonaktif"}).`
      );
      refreshDashboard();
    } catch (err) {
      setScheduleMessage("Gagal menyimpan jadwal.");
    }
  });
}

refreshDashboard();
setInterval(refreshDashboard, 1000);