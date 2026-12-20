const defaultStudents = [
  { id: 1, name: "أحمد محمود", status: "present" },
  { id: 2, name: "منة الله علي", status: "late" },
  { id: 3, name: "يوسف إبراهيم", status: "present" },
  { id: 4, name: "فاطمة حسن", status: "present" },
  { id: 5, name: "عمر خالد", status: "absent" },
  { id: 6, name: "نور الدين سامي", status: "absent" },
  { id: 7, name: "مريم عادل", status: "absent" },
  { id: 8, name: "كريم سعيد", status: "present" }
];

const saved = JSON.parse(localStorage.getItem("saboura-state") || "null");
const state = saved || {
  students: defaultStudents,
  selected: [4, 5],
  theme: "light",
  sessions: []
};
state.showGrades ??= false;
state.showReactions ??= false;

const studentList = document.querySelector("#studentList");
const selectedList = document.querySelector("#selectedList");
const searchInput = document.querySelector("#studentSearch");
const presentOnly = document.querySelector("#presentOnly");
const uniqueOnly = document.querySelector("#uniqueOnly");

function save() {
  localStorage.setItem("saboura-state", JSON.stringify(state));
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("");
}

function render() {
  const query = searchInput.value.trim();
  let students = [...state.students];

  if (uniqueOnly.checked) {
    students = students.filter((student, index, all) =>
      all.findIndex(item => item.name === student.name) === index
    );
  }
  if (presentOnly.checked) {
    students = students.filter(student => ["present", "late"].includes(student.status));
  }
  if (query) {
    students = students.filter(student => student.name.includes(query));
  }

  studentList.innerHTML = students.map(student => {
    return `
      <div class="student-row" data-id="${student.id}">
        <div class="student-main">
          <div class="student-name"><span class="avatar">${escapeHtml(initials(student.name))}</span>${escapeHtml(student.name)}</div>
          ${state.showGrades ? `
            <label class="grade-control">
              <span>الدرجة <strong class="grade-value">${Number.isFinite(student.grade) ? student.grade : 0}</strong></span>
              <input type="range" min="0" max="100" step="1" value="${Number.isFinite(student.grade) ? student.grade : 0}" data-grade="${student.id}" aria-label="درجة ${escapeHtml(student.name)}" />
            </label>` : ""}
          ${state.showReactions ? `
            <div class="reaction-strip" aria-label="تفاعلات ${escapeHtml(student.name)}">
              ${reactionButton(student, "clap", "👏", "تشجيع")}
              ${reactionButton(student, "star", "⭐", "نجمة")}
              ${reactionButton(student, "idea", "💡", "فكرة")}
            </div>` : ""}
        </div>
        ${statusButton(student, "present", "✓", "حاضر")}
        ${statusButton(student, "late", "◷", "متأخر")}
        ${statusButton(student, "absent", "×", "غايب")}
        ${statusButton(student, "pending", "—", "لم يسجل")}
        <button class="select-button ${state.selected.includes(student.id) ? "selected" : ""}" type="button" data-select="${student.id}" aria-label="اختيار ${escapeHtml(student.name)}"></button>
      </div>`;
  }).join("");

  const counts = {
    present: state.students.filter(s => s.status === "present").length,
    late: state.students.filter(s => s.status === "late").length,
    absent: state.students.filter(s => s.status === "absent").length,
    pending: state.students.filter(s => s.status === "pending").length
  };
  document.querySelector("#presentCount").textContent = counts.present;
  document.querySelector("#lateCount").textContent = counts.late;
  document.querySelector("#absentCount").textContent = counts.absent;
  document.querySelector("#pendingCount").textContent = counts.pending;

  const recorded = counts.present + counts.late;
  const percent = state.students.length ? Math.round(recorded / state.students.length * 100) : 0;
  document.querySelector("#attendancePercent").textContent = `${percent}%`;
  document.querySelector("#progressRing").style.setProperty("--progress", percent);
  document.querySelector("#attendanceStat").textContent = `${recorded}/${state.students.length}`;
  document.querySelector("#studentCount").textContent = state.students.length;
  const graded = state.students.filter(student => Number.isFinite(student.grade));
  const average = graded.length
    ? Math.round(graded.reduce((total, student) => total + student.grade, 0) / graded.length)
    : 0;
  document.querySelector("#averageGrade").textContent = `${average}%`;
  document.querySelector("#toggleGrades").setAttribute("aria-pressed", String(state.showGrades));
  document.querySelector("#toggleReactions").setAttribute("aria-pressed", String(state.showReactions));

  const selected = state.selected.map(id => state.students.find(student => student.id === id)).filter(Boolean);
  selectedList.innerHTML = selected.length ? selected.map(student => `
    <div class="selected-person">
      <span class="avatar">${escapeHtml(initials(student.name))}</span>
      <span>${escapeHtml(student.name)}</span>
      <button type="button" data-remove="${student.id}" aria-label="إزالة ${escapeHtml(student.name)}">
        <svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>`).join("") : `<p class="empty-selected">ما في طلاب مختارين دلوقتي</p>`;

  save();
}

if (window.matchMedia("(pointer: fine)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.querySelectorAll(".card").forEach(card => {
    card.addEventListener("pointermove", event => {
      const bounds = card.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width;
      const y = (event.clientY - bounds.top) / bounds.height;
      card.style.setProperty("--tilt-x", `${(0.5 - y) * 3}deg`);
      card.style.setProperty("--tilt-y", `${(x - 0.5) * 3}deg`);
      card.style.setProperty("--pointer-x", `${x * 100}%`);
      card.style.setProperty("--pointer-y", `${y * 100}%`);
    });
    card.addEventListener("pointerleave", () => {
      card.style.setProperty("--tilt-x", "0deg");
      card.style.setProperty("--tilt-y", "0deg");
    });
  });
}

function statusButton(student, status, icon, label) {
  return `<button class="status-button" type="button" data-status="${student.status === status ? status : ""}" data-set-status="${status}" data-id="${student.id}" aria-label="${label}">${icon}</button>`;
}

function reactionButton(student, type, emoji, label) {
  const count = student.reactions?.[type] || 0;
  return `<button class="reaction-button" type="button" data-reaction="${type}" data-id="${student.id}" aria-label="${label} لـ ${escapeHtml(student.name)}، ${count}">${emoji}<span>${count}</span></button>`;
}

studentList.addEventListener("click", event => {
  const statusButton = event.target.closest("[data-set-status]");
  if (statusButton) {
    const student = state.students.find(item => item.id === Number(statusButton.dataset.id));
    if (student) student.status = statusButton.dataset.setStatus;
  }

  const selectButton = event.target.closest("[data-select]");
  if (selectButton) {
    const id = Number(selectButton.dataset.select);
    state.selected = state.selected.includes(id)
      ? state.selected.filter(selectedId => selectedId !== id)
      : [...state.selected, id];
  }

  const reactionButton = event.target.closest("[data-reaction]");
  if (reactionButton) {
    const student = state.students.find(item => item.id === Number(reactionButton.dataset.id));
    if (student) {
      student.reactions ||= { clap: 0, star: 0, idea: 0 };
      student.reactions[reactionButton.dataset.reaction] =
        (student.reactions[reactionButton.dataset.reaction] || 0) + 1;
    }
  }

  if (statusButton || selectButton || reactionButton) render();
});

studentList.addEventListener("input", event => {
  const slider = event.target.closest("[data-grade]");
  if (!slider) return;
  const student = state.students.find(item => item.id === Number(slider.dataset.grade));
  if (!student) return;
  student.grade = Number(slider.value);
  slider.closest(".grade-control").querySelector(".grade-value").textContent = slider.value;
  const graded = state.students.filter(item => Number.isFinite(item.grade));
  const average = Math.round(graded.reduce((total, item) => total + item.grade, 0) / graded.length);
  document.querySelector("#averageGrade").textContent = `${average}%`;
});
studentList.addEventListener("change", event => {
  if (event.target.matches("[data-grade]")) save();
});

selectedList.addEventListener("click", event => {
  const removeButton = event.target.closest("[data-remove]");
  if (!removeButton) return;
  const id = Number(removeButton.dataset.remove);
  state.selected = state.selected.filter(selectedId => selectedId !== id);
  render();
});

[searchInput, presentOnly, uniqueOnly].forEach(control =>
  control.addEventListener(control.type === "search" ? "input" : "change", render)
);

document.querySelector("#clearSelected").addEventListener("click", () => {
  state.selected = [];
  render();
});

const dialog = document.querySelector("#studentDialog");
document.querySelector("#addStudent").addEventListener("click", () => dialog.showModal());

document.querySelector("#studentForm").addEventListener("submit", event => {
  const input = document.querySelector("#studentName");
  if (!input.value.trim()) {
    event.preventDefault();
    return;
  }
  const name = input.value.trim();
  if (!state.students.some(student => student.name === name)) {
    state.students.push({ id: Date.now(), name, status: "pending" });
  }
  input.value = "";
  dialog.close();
  render();
});

const themeToggle = document.querySelector("#themeToggle");
if (state.theme === "dark") document.body.classList.add("dark");
themeToggle.addEventListener("click", () => {
  document.body.classList.toggle("dark");
  state.theme = document.body.classList.contains("dark") ? "dark" : "light";
  save();
});

let timerSeconds = 25 * 60;
let timerId = null;

function updateTimer() {
  const minutes = Math.floor(timerSeconds / 60);
  const seconds = timerSeconds % 60;
  document.querySelector("#timerMinutes").textContent = String(minutes).padStart(2, "0");
  document.querySelector("#timerSeconds").textContent = String(seconds).padStart(2, "0");
  document.title = timerId ? `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")} — سبورة` : "سبورة | AZ Future Studio";
}

function setTimer(minutes) {
  minutes = Math.max(1, Math.min(60, Math.round(minutes)));
  clearInterval(timerId);
  timerId = null;
  timerSeconds = minutes * 60;
  document.querySelector("#timerState").textContent = "اضغط للتشغيل";
  document.querySelector("#timerRange").value = minutes;
  document.querySelector("#timerRangeValue").textContent = `${minutes} دقيقة`;
  updateTimer();
  document.querySelectorAll("[data-minutes]").forEach(button =>
    button.classList.toggle("active", Number(button.dataset.minutes) === minutes)
  );
}

document.querySelector("#timerToggle").addEventListener("click", () => {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
    document.querySelector("#timerState").textContent = "متوقف مؤقتًا";
  } else {
    if (timerSeconds <= 0) timerSeconds = 25 * 60;
    timerId = setInterval(() => {
      timerSeconds -= 1;
      if (timerSeconds <= 0) {
        clearInterval(timerId);
        timerId = null;
        document.querySelector("#timerState").textContent = "انتهى الوقت";
      } else {
        document.querySelector("#timerState").textContent = "المؤقت شغّال";
      }
      updateTimer();
    }, 1000);
    document.querySelector("#timerState").textContent = "المؤقت شغّال";
  }
});

document.querySelector("#resetTimer").addEventListener("click", () => {
  const active = document.querySelector("[data-minutes].active");
  setTimer(active ? Number(active.dataset.minutes) : 25);
});

document.querySelectorAll("[data-minutes]").forEach(button =>
  button.addEventListener("click", () => setTimer(Number(button.dataset.minutes)))
);
document.querySelector("#timerRange").addEventListener("input", event => {
  const minutes = Number(event.target.value);
  document.querySelector("#timerRangeValue").textContent = `${minutes} دقيقة`;
  document.querySelectorAll("[data-minutes]").forEach(button =>
    button.classList.toggle("active", Number(button.dataset.minutes) === minutes)
  );
  timerSeconds = minutes * 60;
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
    document.querySelector("#timerState").textContent = "اضغط للتشغيل";
  }
  updateTimer();
});
document.querySelector("#toggleGrades").addEventListener("click", () => {
  state.showGrades = !state.showGrades;
  render();
});
document.querySelector("#toggleReactions").addEventListener("click", () => {
  state.showReactions = !state.showReactions;
  render();
});
document.querySelector("#startSelected").addEventListener("click", () => setTimer(10));
document.querySelector("#openTimerNav").addEventListener("click", () =>
  document.querySelector("#timerCard").scrollIntoView({ behavior: "smooth", block: "center" })
);

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.remove("show"), 2600);
}

function pickRandomStudent() {
  const available = state.students.filter(student => student.status !== "absent");
  const pool = available.length ? available : state.students;
  if (!pool.length) return;
  const student = pool[Math.floor(Math.random() * pool.length)];
  state.selected = [...new Set([...state.selected, student.id])];
  render();
  showToast(`الاختيار العشوائي: ${student.name}`);
}

document.querySelector("#pickRandom").addEventListener("click", pickRandomStudent);
document.querySelector("#randomNav").addEventListener("click", pickRandomStudent);

document.querySelector("#saveSession").addEventListener("click", () => {
  state.sessions.unshift({
    date: new Date().toISOString(),
    students: state.students.map(student => ({ ...student }))
  });
  state.sessions = state.sessions.slice(0, 30);
  save();
  showToast("تم حفظ سجل الحصة في الجهاز");
});

document.querySelector("#shareApp").addEventListener("click", async () => {
  const shareData = {
    title: "سبورة | AZ Future Studio",
    text: "تطبيق سبورة لتنظيم الحصة والحضور",
    url: location.href
  };
  if (navigator.share) {
    await navigator.share(shareData).catch(() => {});
  } else if (navigator.clipboard) {
    await navigator.clipboard.writeText(location.href);
    showToast("تم نسخ رابط الموقع");
  }
});

const dataDialog = document.querySelector("#dataDialog");
document.querySelector("#backupMenu").addEventListener("click", () => dataDialog.showModal());
document.querySelector("#closeDataDialog").addEventListener("click", () => dataDialog.close());

document.querySelector("#exportBackup").addEventListener("click", () => {
  downloadFile(
    `سبورة-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(state, null, 2),
    "application/json"
  );
  showToast("تم تحميل النسخة الاحتياطية");
});

document.querySelector("#importBackup").addEventListener("click", () =>
  document.querySelector("#backupFile").click()
);

document.querySelector("#backupFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    if (!Array.isArray(imported.students)) throw new Error("Invalid backup");
    Object.assign(state, imported);
    save();
    render();
    dataDialog.close();
    showToast("تمت استعادة النسخة بنجاح");
  } catch {
    showToast("ملف النسخة غير صالح");
  }
  event.target.value = "";
});

document.querySelector("#exportCsv").addEventListener("click", () => {
  const rows = [["الاسم", "الحالة", "الدرجة"]];
  state.students.forEach(student =>
    rows.push([student.name, student.status, student.grade ?? ""])
  );
  const csv = "\uFEFF" + rows.map(row =>
    row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")
  ).join("\n");
  downloadFile(`كشف-الحضور-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv;charset=utf-8");
  showToast("تم تصدير كشف الحضور");
});

document.querySelector("#printPage").addEventListener("click", () => window.print());

const cloudConfig = JSON.parse(localStorage.getItem("saboura-cloud") || "{}");
const cloudUrlInput = document.querySelector("#supabaseUrl");
const cloudKeyInput = document.querySelector("#supabaseKey");
cloudUrlInput.value = cloudConfig.url || "";
cloudKeyInput.value = cloudConfig.key || "";

function setCloudStatus(text, connected = false) {
  const status = document.querySelector("#cloudStatus");
  status.textContent = text;
  status.style.color = connected ? "var(--green)" : "var(--muted)";
}

function getCloudIdentity() {
  let identity = localStorage.getItem("saboura-cloud-id");
  if (!identity) {
    identity = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    localStorage.setItem("saboura-cloud-id", identity);
  }
  return identity;
}

async function uploadToCloud() {
  const url = cloudUrlInput.value.trim().replace(/\/$/, "");
  const key = cloudKeyInput.value.trim();
  if (!/^https:\/\/.+/.test(url) || !key) {
    setCloudStatus("يرجى إدخال إعدادات المشروع");
    showToast("أكمل إعدادات Supabase أولًا");
    return false;
  }

  try {
    const response = await fetch(`${url}/rest/v1/saboura_state`, {
      method: "POST",
      headers: {
        "apikey": key,
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates"
      },
      body: JSON.stringify({
        device_id: getCloudIdentity(),
        data: state,
        updated_at: new Date().toISOString()
      })
    });
    if (!response.ok) throw new Error(await response.text());
    setCloudStatus("متصل ومزامَن", true);
    showToast("تم رفع بيانات السبورة للسحابة");
    return true;
  } catch (error) {
    setCloudStatus("تعذر الاتصال");
    showToast("فشل الربط، تأكد من الجدول وسياسات RLS");
    return false;
  }
}

async function downloadFromCloud() {
  const url = cloudUrlInput.value.trim().replace(/\/$/, "");
  const key = cloudKeyInput.value.trim();
  if (!/^https:\/\/.+/.test(url) || !key) return false;

  try {
    const response = await fetch(
      `${url}/rest/v1/saboura_state?device_id=eq.${encodeURIComponent(getCloudIdentity())}&select=data,updated_at`,
      {
        headers: {
          "apikey": key,
          "Authorization": `Bearer ${key}`
        }
      }
    );
    if (!response.ok) throw new Error(await response.text());
    const rows = await response.json();
    if (rows.length && rows[0].data) {
      Object.assign(state, rows[0].data);
      save();
      render();
      setCloudStatus("متصل ومزامَن", true);
      showToast("تم استعادة آخر نسخة سحابية");
    } else {
      setCloudStatus("متصل، لا توجد نسخة سحابية", true);
    }
    return true;
  } catch {
    setCloudStatus("تعذر الاتصال");
    return false;
  }
}

document.querySelector("#saveCloud").addEventListener("click", async () => {
  const url = cloudUrlInput.value.trim().replace(/\/$/, "");
  const key = cloudKeyInput.value.trim();
  if (!/^https:\/\/.+/.test(url) || !key) {
    setCloudStatus("يرجى إدخال إعدادات المشروع");
    return;
  }
  localStorage.setItem("saboura-cloud", JSON.stringify({ url, key }));
  await uploadToCloud();
});

document.querySelector("#syncCloud").addEventListener("click", async () => {
  setCloudStatus("جارٍ المزامنة");
  await downloadFromCloud();
  await uploadToCloud();
});

if (cloudConfig.url && cloudConfig.key) {
  setCloudStatus("تم حفظ إعدادات المشروع");
}

function downloadFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

const dateFormatter = new Intl.DateTimeFormat("ar-EG", {
  weekday: "long",
  day: "numeric",
  month: "long"
});
const dateText = dateFormatter.format(new Date());
document.querySelector("#todayDate").textContent = dateText;
document.querySelector("#attendanceDate").textContent = dateText;

render();
updateTimer();
