// ==================== CẤU HÌNH GIAO DIỆN & BACKEND API ====================
let API_BASE_URL = "http://localhost:3000/api";
const DEVICE_ID = "SmartDryingRack_N14_ESP32";

let chartInstance = null;
let syncTimer = null;
let currentLimit = 30;

// Biến trạng thái runtime đồng bộ với thiết bị ESP32 / Wokwi
let currentRackPct = 100;
let currentRaining = false;
let currentWindStorm = false;
let currentState = "IDLE";
let isDeviceOnline = false;

// Lịch hẹn 5 slots: dữ liệu thật nằm ở bảng schedules trên Server (GET/POST /api/schedules)
let scheduleSlots = [];

const STATE_BADGE = {
  IDLE: "badge-sunny", DETECTING: "badge-warning", RETRACTING: "badge-wind", RETRACTED: "badge-idle",
  RAIN_DELAY: "badge-cloudy", EXTENDING: "badge-wind", NIGHT_MODE: "badge-night", MANUAL: "badge-warning",
  ERROR: "badge-danger"
};
let lastAlertId = 0;

// ==================== KHỞI TẠO BIỂU ĐỒ CHART.JS (DATABASE QUERY) ====================
function initChart() {
  const ctx = document.getElementById("historyChart").getContext("2d");
  chartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        { label: "Nhiệt độ (°C)", borderColor: "#ef4444", backgroundColor: "rgba(239,68,68,0.1)", data: [], tension: 0.3, pointRadius: 2 },
        { label: "Độ ẩm (%)", borderColor: "#3b82f6", backgroundColor: "rgba(59,130,246,0.1)", data: [], tension: 0.3, pointRadius: 2 },
        { label: "LDR Nắng (%)", borderColor: "#f59e0b", backgroundColor: "rgba(245,158,11,0.1)", data: [], tension: 0.3, pointRadius: 2 },
        { label: "Mưa (%)", borderColor: "#10b981", backgroundColor: "rgba(16,185,129,0.1)", data: [], tension: 0.3, pointRadius: 2 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { grid: { color: "#334155" }, ticks: { color: "#94a3b8" } },
        y: { grid: { color: "#334155" }, ticks: { color: "#94a3b8" }, min: 0, max: 100 }
      },
      plugins: {
        legend: { labels: { color: "#f8fafc" } }
      }
    }
  });
}

function renderChartData(records) {
  if (!chartInstance || !records) return;

  const labels = [];
  const tempData = [];
  const humData = [];
  const ldrData = [];
  const rainData = [];

  records.forEach((r) => {
    const timeStr = r.recorded_at ? new Date(r.recorded_at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
    labels.push(timeStr);
    tempData.push(r.temp);
    humData.push(r.humidity);

    // Chuẩn hóa quang trở LDR (0 - 1000 Lux = 0 - 100%)
    const ldrPct = Math.min(100, Math.round((r.ldr / 1000) * 100));
    const rainPct = r.rain < 2000 ? Math.min(100, Math.round(((2000 - r.rain) / 2000) * 100)) : 0;

    ldrData.push(ldrPct);
    rainData.push(rainPct);
  });

  chartInstance.data.labels = labels;
  chartInstance.data.datasets[0].data = tempData;
  chartInstance.data.datasets[1].data = humData;
  chartInstance.data.datasets[2].data = ldrData;
  chartInstance.data.datasets[3].data = rainData;
  chartInstance.update();
}

// ==================== TẦNG DỊCH VỤ REST API & DATABASE QUERIES ====================
async function fetchDeviceStatus() {
  try {
    const res = await fetch(`${API_BASE_URL}/device/${DEVICE_ID}/status`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const result = await res.json();

    if (result.success && result.data) {
      updateBadge("serverBadge", "Server: Đã kết nối", "badge-connected");
      const dev = result.data;
      isDeviceOnline = (dev.status === "ONLINE");

      if (isDeviceOnline) {
        updateBadge("deviceBadge", "ESP32: ONLINE", "badge-connected");
        document.getElementById("deviceStatusText").innerText = "ONLINE (Đang kết nối)";
        document.getElementById("deviceStatusText").style.color = "#10b981";
      } else {
        updateBadge("deviceBadge", "ESP32: OFFLINE", "badge-disconnected");
        document.getElementById("deviceStatusText").innerText = "OFFLINE (Mất tín hiệu)";
        document.getElementById("deviceStatusText").style.color = "#ef4444";
      }

      if (dev.last_seen) {
        const d = new Date(dev.last_seen);
        document.getElementById("lastSeenText").innerText = d.toLocaleTimeString("vi-VN");
      }

      // Trạng thái FSM, uptime và chế độ lấy từ bản tin keep_alive gần nhất
      if (dev.fsm_state) {
        currentState = dev.fsm_state;
        updateBadge("stateBadge", `ST_${dev.fsm_state}`, isDeviceOnline ? (STATE_BADGE[dev.fsm_state] || "badge-idle") : "badge-idle");
      }
      if (dev.uptime_s !== null && dev.uptime_s !== undefined) {
        document.getElementById("uptimeText").innerText = formatUptime(dev.uptime_s);
      }
      if (dev.auto_mode !== null && dev.auto_mode !== undefined) {
        document.getElementById("modeText").innerText = dev.auto_mode ? "TỰ ĐỘNG" : "THỦ CÔNG";
      }
    }
  } catch (err) {
    updateBadge("serverBadge", "Server: Mất kết nối", "badge-disconnected");
    updateBadge("deviceBadge", "ESP32: OFFLINE", "badge-disconnected");
    document.getElementById("deviceStatusText").innerText = "Lỗi kết nối Backend Server";
  }
}

function formatUptime(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h > 0 ? `${h}h ${m}m ${s}s` : (m > 0 ? `${m}m ${s}s` : `${s}s`);
}

// Nhật ký cảnh báo lưu trong bảng alerts (do Server ghi khi phát ntfy/Telegram)
async function fetchServerAlerts() {
  try {
    const res = await fetch(`${API_BASE_URL}/alerts?deviceId=${DEVICE_ID}&limit=10`);
    if (!res.ok) return;
    const result = await res.json();
    if (!result.success || !Array.isArray(result.data)) return;
    result.data
      .filter((a) => a.id > lastAlertId)
      .reverse()
      .forEach((a) => {
        const t = new Date(a.created_at).toLocaleTimeString("vi-VN");
        addAlert(a.level, `[CSDL] ${a.message}`, t);
      });
    if (result.data.length) lastAlertId = Math.max(lastAlertId, ...result.data.map((a) => a.id));
  } catch (err) {
    // Bỏ qua lỗi kết nối tạm thời
  }
}

async function fetchLatestSensors() {
  try {
    const res = await fetch(`${API_BASE_URL}/sensors/latest?deviceId=${DEVICE_ID}`);
    if (!res.ok) return;
    const result = await res.json();

    if (result.success && result.data) {
      handleSensorData(result.data);
    }
  } catch (err) {
    // Bỏ qua lỗi kết nối tạm thời
  }
}

async function fetchHistoricalData(limit = currentLimit) {
  try {
    const res = await fetch(`${API_BASE_URL}/sensors/history?deviceId=${DEVICE_ID}&limit=${limit}`);
    if (!res.ok) return;
    const result = await res.json();

    if (result.success && Array.isArray(result.data)) {
      renderChartData(result.data);
    }
  } catch (err) {
    console.error("Lỗi lấy lịch sử CSDL:", err);
  }
}

async function fetchDryingAnalysis() {
  try {
    const res = await fetch(`${API_BASE_URL}/analysis/drying-summary?deviceId=${DEVICE_ID}`);
    if (!res.ok) return;
    const result = await res.json();

    if (result.success && result.data) {
      const a = result.data;
      document.getElementById("kpiTotalSamples").innerText = a.total_records || 0;
      document.getElementById("kpiAvgTemp").innerText = a.avg_temp ? a.avg_temp.toFixed(1) : "--";
      document.getElementById("kpiAvgHum").innerText = a.avg_hum ? Math.round(a.avg_hum) : "--";
      document.getElementById("kpiMinHum").innerText = a.min_hum ? `${Math.round(a.min_hum)}%` : "--%";
      document.getElementById("kpiAvgDryingIndex").innerText = a.avg_drying_index ? Math.round(a.avg_drying_index) : "--";
      document.getElementById("kpiMaxDryingIndex").innerText = a.max_drying_index !== null ? a.max_drying_index : "--";
    }
  } catch (err) {
    console.error("Lỗi lấy phân tích CSDL:", err);
  }
}

// ==================== XỬ LÝ DỮ LIỆU TELEMETRY & GIAO DIỆN ====================
function handleSensorData(data) {
  if (data.rack_pct !== undefined) currentRackPct = data.rack_pct;

  // Cập nhật giá trị số & Gauge bars (Mưa: Khô >=2000 -> 0%, Mưa càng to <2000 -> % càng cao)
  const rainIntensityPct = data.rain < 2000
    ? Math.min(100, Math.round(((2000 - data.rain) / 2000) * 100))
    : 0;
  document.getElementById("valRain").innerText = `${data.rain} (${data.rain < 2000 ? `Mưa ${rainIntensityPct}%` : "Khô ráo"})`;
  document.getElementById("barRain").style.width = `${rainIntensityPct}%`;

  document.getElementById("valLdr").innerText = `${data.ldr} lx`;
  document.getElementById("barLdr").style.width = Math.min(100, Math.round((data.ldr / 1000) * 100)) + "%";

  document.getElementById("valWind").innerText = `${data.wind} (${data.wind > 2500 ? "Gió lớn!" : "Bình thường"})`;
  document.getElementById("barWind").style.width = Math.min(100, Math.round((data.wind / 4095) * 100)) + "%";

  document.getElementById("valTempHum").innerText = `${data.temp.toFixed(1)}°C | ${Math.round(data.humidity)}%`;
  document.getElementById("barHum").style.width = Math.min(100, Math.round(data.humidity)) + "%";

  // Cập nhật Smart Drying Index
  const dryingIndex = data.drying_index !== undefined ? data.drying_index : 0;
  document.getElementById("dryingIndexValue").innerText = dryingIndex;

  const circle = document.getElementById("indexCircle");
  circle.setAttribute("stroke-dasharray", `${dryingIndex}, 100`);

  // Phối màu chỉ số sấy khô
  let strokeColor = "#ef4444";
  let descText = "Không thích hợp phơi đồ (Trời mưa / Ẩm ướt)";
  let badgeText = "Xấu";
  let badgeCls = "badge-danger";

  if (dryingIndex >= 75) {
    strokeColor = "#10b981";
    descText = "Điều kiện lý tưởng! Nắng to, gió ráo, đồ khô nhanh.";
    badgeText = "Lý tưởng";
    badgeCls = "badge-sunny";
  } else if (dryingIndex >= 50) {
    strokeColor = "#f59e0b";
    descText = "Điều kiện bình thường, phơi đồ mất khoảng 3-4 giờ.";
    badgeText = "Bình thường";
    badgeCls = "badge-cloudy";
  } else if (dryingIndex >= 30) {
    strokeColor = "#ea580c";
    descText = "Độ ẩm cao hoặc trời râm mát, quần áo lâu khô.";
    badgeText = "Lâu khô";
    badgeCls = "badge-warning";
  }

  circle.style.stroke = strokeColor;
  document.getElementById("dryingIndexDesc").innerText = descText;
  updateBadge("weatherBadge", badgeText, badgeCls);

  // Cập nhật vị trí thanh dàn phơi và hoạt họa SVG
  updateRackVisual(currentRackPct);
}

// Cập nhật hoạt họa chuyển động mô phỏng dàn phơi bằng SVG
function updateRackVisual(pct) {
  document.getElementById("rackPctText").innerText = `${pct}%`;
  document.getElementById("rackPctBar").style.width = `${pct}%`;

  // Độ dài kéo giãn từ 50px (thu hết 0%) đến 280px (mở hết 100%)
  const minX = 50;
  const maxX = 280;
  const currentX = minX + ((maxX - minX) * (pct / 100));

  const movableRack = document.getElementById("movableRack");
  if (movableRack) {
    movableRack.setAttribute("transform", `translate(${currentX}, 0)`);
  }

  const arm1 = document.getElementById("arm1");
  const arm2 = document.getElementById("arm2");
  if (arm1 && arm2) {
    arm1.setAttribute("x2", currentX + 7);
    arm2.setAttribute("x2", currentX + 7);
  }
}

function updateBadge(id, text, className) {
  const el = document.getElementById(id);
  if (el) {
    el.innerText = text;
    el.className = `badge ${className}`;
  }
}

function addAlert(level, msg, timeStr) {
  const list = document.getElementById("alertHistoryList");
  const time = timeStr || new Date().toLocaleTimeString("vi-VN");
  const item = document.createElement("div");

  let cls = "alert-info";
  if (level === "WARNING") cls = "alert-warning";
  if (level === "DANGER") cls = "alert-danger";

  item.className = `alert-item ${cls}`;
  item.innerHTML = `<span class="alert-time">[${time}]</span><span class="alert-msg"></span>`;
  item.querySelector(".alert-msg").textContent = msg;

  list.insertBefore(item, list.firstChild);
  if (list.children.length > 20) list.removeChild(list.lastChild);
}

// ==================== PHÁT LỆNH ĐIỀU KHIỂN (CONTROL GUI) ====================
async function sendControlCommand(action) {
  addAlert("INFO", `Đang gửi lệnh ${action.toUpperCase()} tới Server...`);

  try {
    const res = await fetch(`${API_BASE_URL}/control/command`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: DEVICE_ID,
        action: action,
        source: "web_dashboard"
      })
    });

    const result = await res.json();
    if (result.success) {
      addAlert("INFO", `Server đã chuyển lệnh: ${action.toUpperCase()} (Log #${result.logId || ""})`);
      // Đồng bộ lại ngay sau 500ms
      setTimeout(syncAll, 500);
    } else {
      addAlert("WARNING", `Lỗi từ Server: ${result.error || "Không thể thực thi"}`);
    }
  } catch (err) {
    addAlert("DANGER", `Lỗi kết nối khi gửi lệnh: ${err.message}`);
  }
}

// ==================== ĐỒNG BỘ TOÀN BỘ DỮ LIỆU ====================
async function syncAll() {
  API_BASE_URL = document.getElementById("apiBaseUrl").value.trim() || "http://localhost:3000/api";
  await fetchDeviceStatus();
  await fetchLatestSensors();
  await fetchDryingAnalysis();
  await fetchHistoricalData(currentLimit);
  await fetchServerAlerts();
}

function startAutoSync() {
  if (syncTimer) clearInterval(syncTimer);
  const intervalMs = parseInt(document.getElementById("syncInterval").value, 10) || 2000;
  syncTimer = setInterval(syncAll, intervalMs);
}

// ==================== KHỞI TẠO BỘ LỌC BIỂU ĐỒ & LỊCH ====================
function initFilterButtons() {
  const buttons = document.querySelectorAll(".btn-filter");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentLimit = parseInt(btn.getAttribute("data-limit"), 10) || 30;
      fetchHistoricalData(currentLimit);
    });
  });
}

function renderScheduleTable() {
  const tbody = document.getElementById("scheduleTableBody");
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!scheduleSlots.length) {
    tbody.innerHTML = `<tr><td colspan="6">Chưa tải được lịch hẹn từ Server.</td></tr>`;
    return;
  }

  scheduleSlots.forEach((slot) => {
    const tr = document.createElement("tr");
    const lastRun = slot.last_run_date ? `<br><small>Đã chạy: ${new Date(slot.last_run_date).toLocaleDateString("vi-VN")}</small>` : "";
    tr.innerHTML = `
      <td>#${slot.index + 1}</td>
      <td><input type="text" id="schedLabel_${slot.index}" style="width: 140px;"></td>
      <td>
        <input type="number" id="schedH_${slot.index}" min="0" max="23" value="${slot.hour}" style="width: 60px;">:
        <input type="number" id="schedM_${slot.index}" min="0" max="59" value="${slot.minute}" style="width: 60px;">
      </td>
      <td>
        <select id="schedAct_${slot.index}">
          <option value="extend" ${slot.action === 'extend' ? 'selected' : ''}>Kéo ra</option>
          <option value="retract" ${slot.action === 'retract' ? 'selected' : ''}>Thu vào</option>
        </select>
      </td>
      <td>
        <input type="checkbox" id="schedEn_${slot.index}" ${slot.enabled ? 'checked' : ''}>
      </td>
      <td>
        <button class="btn btn-outline" onclick="saveScheduleSlot(${slot.index})">Lưu</button>${lastRun}
      </td>
    `;
    tbody.appendChild(tr);
    document.getElementById(`schedLabel_${slot.index}`).value = slot.label;
  });
}

async function loadSchedules() {
  try {
    const res = await fetch(`${API_BASE_URL}/schedules?deviceId=${DEVICE_ID}`);
    const result = await res.json();
    if (result.success && Array.isArray(result.data)) {
      scheduleSlots = result.data.map((r) => ({
        index: r.slot, label: r.label, hour: r.hour, minute: r.minute,
        action: r.action, enabled: !!r.enabled, last_run_date: r.last_run_date
      }));
    }
  } catch (err) {
    addAlert("WARNING", `Không tải được lịch hẹn từ Server: ${err.message}`);
  }
  renderScheduleTable();
}

window.saveScheduleSlot = async function(index) {
  const body = {
    deviceId: DEVICE_ID,
    slot: index,
    label: document.getElementById(`schedLabel_${index}`).value.trim(),
    hour: parseInt(document.getElementById(`schedH_${index}`).value, 10),
    minute: parseInt(document.getElementById(`schedM_${index}`).value, 10),
    action: document.getElementById(`schedAct_${index}`).value,
    enabled: document.getElementById(`schedEn_${index}`).checked
  };
  try {
    const res = await fetch(`${API_BASE_URL}/schedules`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const result = await res.json();
    if (result.success) {
      const hm = `${String(body.hour).padStart(2, "0")}:${String(body.minute).padStart(2, "0")}`;
      addAlert("INFO", `Đã lưu lịch Slot #${index + 1} (${body.label}) ${hm} → ${body.action === "extend" ? "Kéo ra" : "Thu vào"} [${body.enabled ? "BẬT" : "TẮT"}] vào CSDL Server.`);
      loadSchedules();
    } else {
      addAlert("WARNING", `Server từ chối lịch hẹn: ${result.error}`);
    }
  } catch (err) {
    addAlert("DANGER", `Lỗi kết nối khi lưu lịch hẹn: ${err.message}`);
  }
};

// ==================== CẤU HÌNH NGƯỠNG (POST /api/config -> MQTT dphoi_n14/config) ====================
const CONFIG_FIELDS = [
  { key: "rain_th", input: "cfgRainThresh", label: "lblRainThresh", fmt: (v) => v },
  { key: "wind_th", input: "cfgWindThresh", label: "lblWindThresh", fmt: (v) => v },
  { key: "lux_night", input: "cfgLdrNight", label: "lblLdrNight", fmt: (v) => `${v} lx` },
  { key: "lux_day", input: "cfgLdrDay", label: "lblLdrDay", fmt: (v) => `${v} lx` },
  { key: "rain_delay_s", input: "cfgRainDelay", label: "lblRainDelay", fmt: (v) => v < 60 ? `${v} giây` : `${Math.floor(v / 60)} phút${v % 60 ? ` ${v % 60} giây` : ""}` },
  { key: "hold_s", input: "cfgHold", label: "lblHold", fmt: (v) => `${Math.round(v / 60)} phút` }
];

function showConfigStatus(status) {
  const map = { APPLIED: ["ESP32 đã áp dụng", "badge-connected"], PENDING: ["Chờ ESP32 xác nhận", "badge-warning"], REJECTED: ["ESP32 từ chối", "badge-danger"] };
  const [text, cls] = map[status] || ["Chưa có cấu hình", "badge-idle"];
  updateBadge("configStatusBadge", text, cls);
}

async function loadConfig(updateInputs = true) {
  try {
    const res = await fetch(`${API_BASE_URL}/config?deviceId=${DEVICE_ID}`);
    const result = await res.json();
    if (!result.success || !result.data) return;
    if (updateInputs) {
      CONFIG_FIELDS.forEach((f) => {
        const el = document.getElementById(f.input);
        if (el && result.data[f.key] !== undefined) {
          el.value = result.data[f.key];
          document.getElementById(f.label).innerText = f.fmt(Number(el.value));
        }
      });
    }
    showConfigStatus(result.data.status);
    return result.data.status;
  } catch (err) {
    updateBadge("configStatusBadge", "Không tải được", "badge-disconnected");
  }
}

function initConfigPanel() {
  CONFIG_FIELDS.forEach((f) => {
    const el = document.getElementById(f.input);
    if (!el) return;
    el.addEventListener("input", () => {
      document.getElementById(f.label).innerText = f.fmt(Number(el.value));
    });
  });

  document.getElementById("btnSaveConfig").onclick = async () => {
    const body = { deviceId: DEVICE_ID };
    CONFIG_FIELDS.forEach((f) => { body[f.key] = Number(document.getElementById(f.input).value); });
    if (body.lux_day <= body.lux_night) {
      addAlert("WARNING", "Ngưỡng sáng mở lại phải lớn hơn ngưỡng tối.");
      return;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const result = await res.json();
      if (!result.success) {
        addAlert("WARNING", `Server từ chối cấu hình: ${result.error}`);
        return;
      }
      showConfigStatus("PENDING");
      addAlert("INFO", result.sent
        ? "Đã lưu cấu hình và gửi xuống ESP32 qua MQTT (dphoi_n14/config). Đang chờ xác nhận..."
        : "Đã lưu cấu hình vào CSDL. ESP32 chưa xác thực, cấu hình sẽ được gửi khi thiết bị kết nối lại.");
      // Kiểm tra ack từ ESP32 sau 3 giây
      setTimeout(async () => {
        const st = await loadConfig(false);
        if (st === "APPLIED") addAlert("INFO", "ESP32 đã xác nhận áp dụng cấu hình ngưỡng mới (config/ack).");
      }, 3000);
    } catch (err) {
      addAlert("DANGER", `Lỗi kết nối khi lưu cấu hình: ${err.message}`);
    }
  };
}

// ==================== ENTRY POINT ====================
document.addEventListener("DOMContentLoaded", () => {
  initChart();
  initFilterButtons();
  initConfigPanel();
  loadSchedules();
  loadConfig();

  // Nút đồng bộ thủ công
  document.getElementById("btnSyncNow").onclick = syncAll;

  // Lắng nghe thay đổi chu kỳ đồng bộ
  document.getElementById("syncInterval").onchange = startAutoSync;

  // Nút điều khiển GUI
  document.getElementById("btnExtend").onclick = () => sendControlCommand("extend");
  document.getElementById("btnRetract").onclick = () => sendControlCommand("retract");
  document.getElementById("btnStop").onclick = () => sendControlCommand("stop");
  document.getElementById("btnAutoMode").onclick = () => sendControlCommand("auto");
  document.getElementById("btnManualMode").onclick = () => sendControlCommand("manual");
  document.getElementById("btnReset").onclick = () => sendControlCommand("reset");

  // Nút gửi thông báo thử nghiệm điện thoại (ntfy.sh & Telegram)
  const btnTestAlert = document.getElementById("btnTestAlert");
  if (btnTestAlert) {
    btnTestAlert.onclick = async () => {
      try {
        btnTestAlert.innerText = "Đang phát cảnh báo...";
        const res = await fetch(`${API_BASE_URL.replace('/api', '')}/api/test/telegram`, { method: "POST" });
        const data = await res.json();
        if (data.success) {
          addAlert("INFO", `📲 Đã phát cảnh báo thành công tới kênh ntfy.sh/${data.topic || 'danphoi_n14'}! Mở điện thoại để kiểm tra.`);
        } else {
          addAlert("DANGER", `Lỗi cảnh báo: ${data.error || data.reason}`);
        }
      } catch (err) {
        addAlert("DANGER", `Không thể kết nối API cảnh báo: ${err.message}`);
      } finally {
        btnTestAlert.innerText = "📲 BÁO ĐỘNG ĐIỆN THOẠI";
      }
    };
  }

  // Bắt đầu đồng bộ dữ liệu ngay lập tức
  syncAll();
  startAutoSync();
});