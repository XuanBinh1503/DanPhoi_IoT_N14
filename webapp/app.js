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

// Lịch mặc định 5 slots
const DEFAULT_SCHEDULE_SLOTS = [
  { index: 0, label: "Sáng sớm", hour: 6, minute: 0, action: "extend", enabled: true },
  { index: 1, label: "Tối muộn", hour: 21, minute: 0, action: "retract", enabled: true },
  { index: 2, label: "Buổi trưa", hour: 12, minute: 0, action: "retract", enabled: false },
  { index: 3, label: "Chiều mát", hour: 16, minute: 30, action: "extend", enabled: false },
  { index: 4, label: "Lịch dự phòng", hour: 18, minute: 0, action: "retract", enabled: false }
];

let scheduleSlots = (() => {
  try {
    const saved = localStorage.getItem("dphoi_schedules");
    if (saved) return JSON.parse(saved);
  } catch (e) {
    console.warn("Không thể tải lịch từ localStorage:", e);
  }
  return DEFAULT_SCHEDULE_SLOTS;
})();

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
    }
  } catch (err) {
    updateBadge("serverBadge", "Server: Mất kết nối", "badge-disconnected");
    updateBadge("deviceBadge", "ESP32: OFFLINE", "badge-disconnected");
    document.getElementById("deviceStatusText").innerText = "Lỗi kết nối Backend Server";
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

function addAlert(level, msg) {
  const list = document.getElementById("alertHistoryList");
  const time = new Date().toLocaleTimeString("vi-VN");
  const item = document.createElement("div");

  let cls = "alert-info";
  if (level === "WARNING") cls = "alert-warning";
  if (level === "DANGER") cls = "alert-danger";

  item.className = `alert-item ${cls}`;
  item.innerHTML = `<span class="alert-time">[${time}]</span><span class="alert-msg">${msg}</span>`;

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

  scheduleSlots.forEach((slot) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>#${slot.index + 1}</td>
      <td><input type="text" id="schedLabel_${slot.index}" value="${slot.label}" style="width: 100px;"></td>
      <td>
        <input type="number" id="schedH_${slot.index}" min="0" max="23" value="${slot.hour}" style="width: 45px;">:
        <input type="number" id="schedM_${slot.index}" min="0" max="59" value="${slot.minute}" style="width: 45px;">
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
        <button class="btn btn-outline" onclick="saveScheduleSlot(${slot.index})">Lưu</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

window.saveScheduleSlot = function(index) {
  const labelInput = document.getElementById(`schedLabel_${index}`);
  const hourInput = document.getElementById(`schedH_${index}`);
  const minuteInput = document.getElementById(`schedM_${index}`);
  const actSelect = document.getElementById(`schedAct_${index}`);
  const enCheckbox = document.getElementById(`schedEn_${index}`);

  if (scheduleSlots[index]) {
    if (labelInput) scheduleSlots[index].label = labelInput.value.trim();
    if (hourInput) scheduleSlots[index].hour = parseInt(hourInput.value, 10) || 0;
    if (minuteInput) scheduleSlots[index].minute = parseInt(minuteInput.value, 10) || 0;
    if (actSelect) scheduleSlots[index].action = actSelect.value;
    if (enCheckbox) scheduleSlots[index].enabled = enCheckbox.checked;

    try {
      localStorage.setItem("dphoi_schedules", JSON.stringify(scheduleSlots));
    } catch (e) {
      console.error("Lỗi ghi localStorage:", e);
    }
    addAlert("INFO", `Đã lưu thành công cấu hình lịch hẹn Slot #${index + 1} (${scheduleSlots[index].label}) vào bộ nhớ trình duyệt.`);
  }
};

// ==================== ENTRY POINT ====================
document.addEventListener("DOMContentLoaded", () => {
  initChart();
  initFilterButtons();
  renderScheduleTable();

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