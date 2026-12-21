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
const demoState = JSON.parse(JSON.stringify(state));
state.showGrades ??= false;
state.showReactions ??= false;
let authSession = null;
let authProfile = null;
let cloudWriteTimer = null;
let suppressCloudSync = false;
let skipStateSave = false;
let activeStateUserId = null;

const studentList = document.querySelector("#studentList");
const selectedList = document.querySelector("#selectedList");
const searchInput = document.querySelector("#studentSearch");
const presentOnly = document.querySelector("#presentOnly");
const uniqueOnly = document.querySelector("#uniqueOnly");

function save() {
  if (skipStateSave) return;
  const serializedState = JSON.stringify(state);
  if (authSession?.user?.id && activeStateUserId === authSession.user.id) {
    localStorage.setItem(`saboura-state-${authSession.user.id}`, serializedState);
  } else {
    localStorage.setItem("saboura-state", serializedState);
  }
  if (authSession && authProfile && !suppressCloudSync) {
    clearTimeout(cloudWriteTimer);
    cloudWriteTimer = setTimeout(() => {
      uploadToCloud().catch(() => showToast("تعذرت مزامنة البيانات"));
    }, 700);
  }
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

let cloudConfig = {};
try {
  cloudConfig = JSON.parse(localStorage.getItem("saboura-cloud") || "{}");
} catch {
  localStorage.removeItem("saboura-cloud");
}
const cloudUrlInput = document.querySelector("#supabaseUrl");
const cloudKeyInput = document.querySelector("#supabaseKey");
cloudUrlInput.value = cloudConfig.url || "";
cloudKeyInput.value = cloudConfig.key || "";

try {
  authSession = JSON.parse(sessionStorage.getItem("saboura-auth") || "null");
} catch {
  sessionStorage.removeItem("saboura-auth");
}

function currentCloudConfig() {
  return {
    url: cloudUrlInput.value.trim().replace(/\/$/, ""),
    key: cloudKeyInput.value.trim()
  };
}

function setCloudStatus(text, connected = false) {
  const status = document.querySelector("#cloudStatus");
  status.textContent = text;
  status.style.color = connected ? "var(--green)" : "var(--muted)";
}

function saveCloudConfig() {
  const config = currentCloudConfig();
  if (!/^https:\/\/[^/]+$/.test(config.url) || !config.key) {
    throw new Error("أدخل رابط Supabase ومفتاح النشر العام");
  }
  cloudConfig = config;
  localStorage.setItem("saboura-cloud", JSON.stringify(config));
  return config;
}

async function authRequest(path, body) {
  const config = currentCloudConfig();
  if (!config.url || !config.key) throw new Error("احفظ إعدادات Supabase أولًا");
  const response = await fetch(`${config.url}/auth/v1/${path}`, {
    method: "POST",
    headers: {
      "apikey": config.key,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.msg || result.message || result.error_description || "تعذر تسجيل الدخول");
  }
  return result;
}

function storeSession(session) {
  authSession = {
    ...session,
    expires_at: Date.now() + Number(session.expires_in || 3600) * 1000
  };
  sessionStorage.setItem("saboura-auth", JSON.stringify(authSession));
}

function clearSession() {
  if (authSession?.user?.id && activeStateUserId === authSession.user.id) {
    localStorage.setItem(`saboura-state-${authSession.user.id}`, JSON.stringify(state));
  }
  authSession = null;
  authProfile = null;
  activeStateUserId = null;
  sessionStorage.removeItem("saboura-auth");
  sessionStorage.removeItem("saboura-active-user");
  document.querySelector("#workspacePanel").hidden = true;
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, JSON.parse(JSON.stringify(demoState)));
  document.body.classList.toggle("dark", state.theme === "dark");
  render();
}

async function refreshSessionIfNeeded() {
  if (!authSession?.refresh_token) throw new Error("سجّل الدخول للمتابعة");
  if (authSession.expires_at > Date.now() + 60_000) return;
  const result = await authRequest("token?grant_type=refresh_token", {
    refresh_token: authSession.refresh_token
  });
  storeSession(result);
}

async function cloudRequest(path, options = {}) {
  const config = currentCloudConfig();
  if (!config.url || !config.key) throw new Error("احفظ إعدادات Supabase أولًا");
  if (!authSession?.access_token) throw new Error("سجّل الدخول للمتابعة");
  await refreshSessionIfNeeded();

  const headers = {
    "apikey": config.key,
    "Authorization": `Bearer ${authSession.access_token}`,
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;
  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  if (!response.ok) {
    let message = text;
    try {
      const error = JSON.parse(text);
      message = error.message || error.details || error.hint || text;
    } catch {}
    throw new Error(message || `Supabase request failed (${response.status})`);
  }
  if (!text) return null;
  return JSON.parse(text);
}

async function downloadFromCloud() {
  if (!authSession?.user?.id) return false;
  const rows = await cloudRequest(
    `saboura_workspaces?user_id=eq.${encodeURIComponent(authSession.user.id)}&select=data,updated_at`
  );
  if (rows.length && rows[0].data) {
    if (!Array.isArray(rows[0].data.students) || !Array.isArray(rows[0].data.selected)) {
      throw new Error("بيانات مساحة الحساب غير صالحة؛ لن أستبدل البيانات المحلية");
    }
    suppressCloudSync = true;
    try {
      for (const key of Object.keys(state)) delete state[key];
      Object.assign(state, rows[0].data);
      save();
    } finally {
      suppressCloudSync = false;
    }
    document.body.classList.toggle("dark", state.theme === "dark");
    render();
  }
  return rows.length > 0;
}

async function uploadToCloud(showMessage = false) {
  if (!authSession?.user?.id) {
    setCloudStatus("سجّل الدخول للمزامنة");
    if (showMessage) showToast("سجّل الدخول أولًا لمزامنة بيانات حسابك");
    return false;
  }
  try {
    await cloudRequest("saboura_workspaces?on_conflict=user_id", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: {
        user_id: authSession.user.id,
        data: state,
        updated_at: new Date().toISOString()
      }
    });
    setCloudStatus("متصل ومزامَن", true);
    if (showMessage) showToast("تمت مزامنة مساحة حسابك");
    return true;
  } catch (error) {
    setCloudStatus("تعذر الاتصال");
    if (showMessage) showToast(error.message || "تعذرت المزامنة");
    return false;
  }
}

document.querySelector("#saveCloud").addEventListener("click", async () => {
  try {
    saveCloudConfig();
    setCloudStatus("تم حفظ الإعدادات");
    if (authSession) {
      await restoreWorkspace();
      await uploadToCloud(true);
    } else {
      showToast("تم حفظ إعدادات Supabase");
    }
  } catch (error) {
    setCloudStatus("تحقق من بيانات المشروع");
    showToast(error.message);
  }
});

document.querySelector("#syncCloud").addEventListener("click", async () => {
  setCloudStatus("جارٍ المزامنة");
  try {
    const restored = await downloadFromCloud();
    if (!restored) await uploadToCloud();
    else setCloudStatus("تمت استعادة نسخة الحساب", true);
  } catch (error) {
    setCloudStatus("تعذر الاتصال");
    showToast(error.message || "تعذرت المزامنة");
  }
});

if (cloudConfig.url && cloudConfig.key) {
  setCloudStatus(authSession ? "تحقق من الجلسة" : "الإعداد جاهز لتسجيل الدخول");
}

const workspacePanel = document.querySelector("#workspacePanel");
const workspaceMetrics = document.querySelector("#workspaceMetrics");
const workspaceActions = document.querySelector("#workspaceActions");
const workspaceContent = document.querySelector("#workspaceContent");
const accountRoleSelect = document.querySelector("#accountRole");
const organizationNameField = document.querySelector("#organizationNameField");
let workspaceData = { organization: null, classes: [], members: [], profiles: [], staff: [], attendance: [], todayAttendance: [], assignments: [], submissions: [], announcements: [], resources: [], invoices: [] };

function roleTitle(role) {
  return ({ student: "طالب", teacher: "مدرس", center: "إدارة سنتر" })[role] || "مستخدم";
}

function showWorkspace() {
  document.querySelector(".hero-grid").hidden = true;
  document.querySelector(".content-grid").hidden = true;
  workspacePanel.hidden = false;
  document.querySelector("#workspaceNav").classList.add("active");
  workspacePanel.scrollIntoView({ behavior: "smooth", block: "start" });
}

function showClassroomDashboard() {
  workspacePanel.hidden = true;
  document.querySelector(".hero-grid").hidden = false;
  document.querySelector(".content-grid").hidden = false;
  document.querySelector("#workspaceNav").classList.remove("active");
}

function setAuthenticatedProfile(profile) {
  authProfile = profile;
  document.querySelector("#workspaceName").textContent = profile.display_name;
  document.querySelector("#workspaceRole").textContent = roleTitle(profile.role);
  document.querySelector("#workspaceTitle").textContent =
    profile.role === "student" ? "مساحة الطالب" :
    profile.role === "center" ? "إدارة السنتر" : "لوحة المدرس";
  document.querySelector("#workspaceNav").classList.add("active");
}

function activateAccountState() {
  const nextUserId = authSession.user.id;
  const activeUserId = activeStateUserId;
  if (activeUserId === nextUserId) return;
  if (activeUserId) {
    localStorage.setItem(`saboura-state-${activeUserId}`, JSON.stringify(state));
  }
  let accountState = null;
  try {
    accountState = JSON.parse(localStorage.getItem(`saboura-state-${nextUserId}`) || "null");
  } catch {
    localStorage.removeItem(`saboura-state-${nextUserId}`);
  }
  if (!accountState || !Array.isArray(accountState.students) || !Array.isArray(accountState.selected)) {
    accountState = {
      students: [],
      selected: [],
      theme: "light",
      sessions: [],
      showGrades: false,
      showReactions: false
    };
  }
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, accountState);
  activeStateUserId = nextUserId;
  sessionStorage.setItem("saboura-active-user", nextUserId);
  document.body.classList.toggle("dark", state.theme === "dark");
  skipStateSave = true;
  try {
    render();
  } finally {
    skipStateSave = false;
  }
}

async function restoreWorkspace() {
  if (!authSession?.user?.id) return false;
  activateAccountState();
  const profileRows = await cloudRequest(
    `saboura_profiles?user_id=eq.${encodeURIComponent(authSession.user.id)}&select=user_id,display_name,role,organization_id`
  );
  if (!profileRows.length) {
    throw new Error("لم يُنشأ ملف الحساب بعد. شغّل supabase/setup.sql ثم أكّد بريدك الإلكتروني.");
  }
  setAuthenticatedProfile(profileRows[0]);
  await downloadFromCloud();
  await loadWorkspace();
  save();
  setCloudStatus("الحساب متصل", true);
  showWorkspace();
  return true;
}

async function loadWorkspace() {
  if (!authProfile) return;
  workspaceContent.innerHTML = `<p class="workspace-empty">جارٍ تحميل مساحة الحساب…</p>`;
  const [classes, organizationRows] = await Promise.all([
    cloudRequest("saboura_classes?select=*&order=created_at.desc"),
    authProfile.organization_id
      ? cloudRequest(`saboura_organizations?id=eq.${authProfile.organization_id}&select=id,name,staff_code`)
      : Promise.resolve([])
  ]);
  const organization = organizationRows[0] || null;
  const classIds = classes.map(item => item.id);
  const inClasses = classIds.length ? `in.(${classIds.join(",")})` : null;
  const tasks = inClasses
    ? [
      cloudRequest(`saboura_class_members?select=class_id,user_id&class_id=${inClasses}`),
      cloudRequest(`saboura_attendance?select=*&class_id=${inClasses}&order=attendance_date.desc&limit=1000`),
      cloudRequest(`saboura_attendance?select=*&class_id=${inClasses}&attendance_date=eq.${new Date().toISOString().slice(0, 10)}`),
      cloudRequest(`saboura_assignments?select=*&class_id=${inClasses}&order=created_at.desc`),
      cloudRequest(`saboura_announcements?select=*&class_id=${inClasses}&order=created_at.desc`),
      cloudRequest(`saboura_resources?select=*&class_id=${inClasses}&order=created_at.desc`),
      cloudRequest(`saboura_submissions?select=*&order=submitted_at.desc`),
      cloudRequest(`saboura_invoices?select=*&order=created_at.desc`)
    ]
    : Array.from({ length: 8 }, () => Promise.resolve([]));
  const [members, attendance, todayAttendance, assignments, announcements, resources, submissions, invoices] = await Promise.all(tasks);
  const profileIds = [...new Set(members.map(item => item.user_id))];
  const profiles = profileIds.length
    ? await cloudRequest(`saboura_profiles?select=user_id,display_name&user_id=in.(${profileIds.join(",")})`)
    : [];
  const staff = authProfile.role === "center" && authProfile.organization_id
    ? await cloudRequest(`saboura_profiles?select=user_id,display_name,role&organization_id=eq.${authProfile.organization_id}&user_id=neq.${authSession.user.id}`)
    : [];
  workspaceData = { organization, classes, members, profiles, staff, attendance, todayAttendance, assignments, submissions, announcements, resources, invoices };
  renderWorkspace();
}

function renderWorkspace() {
  if (!authProfile) return;
  const { classes, members, attendance, todayAttendance, assignments, submissions, announcements, resources, invoices, profiles } = workspaceData;
  const mySubmissions = submissions.filter(item => item.student_id === authSession.user.id);
  const studentsCount = members.length;
  const openAssignments = assignments.filter(item => !mySubmissions.some(submission => submission.assignment_id === item.id && submission.score !== null)).length;
  const unpaid = invoices.filter(invoice => invoice.status === "unpaid");
  const averageAttendance = attendance.length
    ? Math.round(attendance.filter(item => ["present", "late"].includes(item.status)).length / attendance.length * 100)
    : 0;
  const metrics = authProfile.role === "student"
    ? [[classes.length, "صفوفك"], [openAssignments, "مهام مفتوحة"], [mySubmissions.filter(item => item.score !== null).length, "درجات منشورة"], [attendance.filter(item => item.student_id === authSession.user.id && item.status === "present").length, "مرات الحضور"]]
    : authProfile.role === "center"
      ? [[classes.length, "الفصول النشطة"], [studentsCount, "مقاعد الطلاب"], [unpaid.length, "فواتير معلّقة"], [averageAttendance + "%", "حضور اليوم"]]
      : [[classes.length, "فصولك"], [studentsCount, "مقاعد الطلاب"], [assignments.length, "الواجبات"], [averageAttendance + "%", "حضور اليوم"]];
  workspaceMetrics.innerHTML = metrics.map(([value, label]) =>
    `<div class="workspace-metric"><strong>${escapeHtml(String(value))}</strong><span>${escapeHtml(label)}</span></div>`
  ).join("");

  workspaceActions.innerHTML = renderWorkspaceActions();
  workspaceContent.innerHTML = renderWorkspaceContent();
  workspaceActions.querySelectorAll("select[name='class_id']").forEach(select => {
    select.addEventListener("change", () => updateMemberOptions(select));
    updateMemberOptions(select);
  });
}

function classOptions() {
  return workspaceData.classes.map(item =>
    `<option value="${item.id}">${escapeHtml(item.name)}</option>`
  ).join("");
}

function classNameForReport(id) {
  return workspaceData.classes.find(item => item.id === id)?.name || "";
}

function renderWorkspaceActions() {
  if (authProfile.role === "student") {
    return `
      <form class="workspace-form" data-action="join-class">
        <h3>الانضمام إلى صف</h3>
        <label>كود المدرس<input name="join_code" required maxlength="12" placeholder="مثال: A1B2C3D" /></label>
        <button class="primary-button" type="submit">انضمام للصف</button>
      </form>
      <form class="workspace-form workspace-note" data-action="save-study-plan">
        <h3>مذكرتي وهدفي الأسبوعي</h3>
        <label>هدفي هذا الأسبوع<input name="goal" maxlength="120" value="${escapeHtml(state.studentGoal || "")}" placeholder="مثال: حل 3 تدريبات" /></label>
        <label>ملاحظاتي<textarea name="notes" maxlength="3000" placeholder="ملاحظات خاصة بحسابك">${escapeHtml(state.studentNotes || "")}</textarea></label>
        <button class="primary-button" type="submit">حفظ خطتي</button>
      </form>`;
  }

  const joinCenter = authProfile.role === "teacher" ? `
    <form class="workspace-form" data-action="join-center">
      <h3>الانضمام إلى سنتر</h3>
      <label>كود المدرسين<input name="staff_code" required maxlength="12" placeholder="كود السنتر" /></label>
      <button class="primary-button" type="submit">ربط حسابي بالسنتر</button>
    </form>` : "";
  const classCreate = `
    <form class="workspace-form" data-action="create-class">
      <h3>إنشاء فصل جديد</h3>
      <label>اسم الفصل<input name="name" required maxlength="80" placeholder="مثال: رياضيات — الصف الأول" /></label>
      <label>المادة<input name="subject" maxlength="60" placeholder="رياضيات" /></label>
      <label>المرحلة<input name="grade_level" maxlength="60" placeholder="الصف أو المرحلة" /></label>
      <label>الموعد والمكان<input name="schedule" maxlength="120" placeholder="الأحد 5 مساءً — قاعة 2" /></label>
      <button class="primary-button" type="submit">إنشاء كود الصف</button>
    </form>`;
  const taskCreate = `
    <form class="workspace-form" data-action="create-assignment">
      <h3>واجب أو اختبار</h3>
      <label>الفصل<select name="class_id" required>${classOptions()}</select></label>
      <label>العنوان<input name="title" required maxlength="120" /></label>
      <label>التعليمات<textarea name="description" maxlength="2000"></textarea></label>
      <label>آخر موعد<input name="due_at" type="datetime-local" /></label>
      <label>الدرجة النهائية<input name="points" type="number" min="1" max="1000" value="100" required /></label>
      <button class="primary-button" type="submit">نشر المهمة</button>
    </form>`;
  const announcement = `
    <form class="workspace-form" data-action="create-announcement">
      <h3>إعلان للصف</h3>
      <label>الفصل<select name="class_id" required>${classOptions()}</select></label>
      <label>العنوان<input name="title" required maxlength="120" /></label>
      <label>التفاصيل<textarea name="message" required maxlength="2000"></textarea></label>
      <button class="primary-button" type="submit">نشر الإعلان</button>
    </form>`;
  const resource = `
    <form class="workspace-form" data-action="create-resource">
      <h3>مشاركة مصدر تعليمي</h3>
      <label>الفصل<select name="class_id" required>${classOptions()}</select></label>
      <label>عنوان المصدر<input name="title" required maxlength="120" /></label>
      <label>الرابط<input name="url" type="url" required placeholder="https://" /></label>
      <button class="primary-button" type="submit">إضافة المصدر</button>
    </form>`;
  const invoice = authProfile.role === "center" ? `
    <form class="workspace-form" data-action="create-invoice">
      <h3>تسجيل مصروف دراسي</h3>
      <label>الفصل<select name="class_id" required>${classOptions()}</select></label>
      <label>الطالب<select name="student_id" required><option value="">اختر الطالب</option></select></label>
      <label>الوصف<input name="description" required maxlength="120" placeholder="رسوم شهرية" /></label>
      <label>القيمة بالجنيه<input name="amount" type="number" min="0" step="0.01" required /></label>
      <label>تاريخ الاستحقاق<input name="due_date" type="date" /></label>
      <button class="primary-button" type="submit">تسجيل الفاتورة</button>
    </form>` : "";
  return classCreate + taskCreate + announcement + resource + invoice + joinCenter;
}

function renderWorkspaceContent() {
  const { organization, classes, members, profiles, staff, attendance, todayAttendance, assignments, submissions, announcements, resources, invoices } = workspaceData;
  const profileById = new Map(profiles.map(profile => [profile.user_id, profile]));
  const className = id => workspaceData.classes.find(item => item.id === id)?.name || "";
  const classCards = classes.length ? classes.map(item => {
    const roster = members.filter(member => member.class_id === item.id);
    const rosterRows = roster.map(member => {
      const profile = profileById.get(member.user_id);
      const isTeacher = authProfile.role !== "student";
      const currentRecord = todayAttendance.find(entry => entry.class_id === item.id && entry.student_id === member.user_id);
      return `<div class="workspace-roster-row">
        <span>${escapeHtml(profile?.display_name || "طالب")}</span>
        ${isTeacher ? `<span class="attendance-actions">
          ${["present", "late", "absent"].map(status => `<button type="button" class="${currentRecord?.status === status ? "active" : ""}" data-attendance="${status}" data-class="${item.id}" data-student="${member.user_id}">${({ present: "حاضر", late: "متأخر", absent: "غائب" })[status]}</button>`).join("")}
        </span>` : `<span>${currentRecord ? ({ present: "حاضر", late: "متأخر", absent: "غائب", pending: "لم يسجل" })[currentRecord.status] : "لا يوجد تسجيل اليوم"}</span>`}
      </div>`;
    }).join("");
    return `<article class="workspace-item">
      <div class="workspace-item-row"><h4>${escapeHtml(item.name)}</h4><button type="button" data-copy-code="${escapeHtml(item.join_code)}">نسخ كود ${escapeHtml(item.join_code)}</button></div>
      <p>${escapeHtml(item.subject || "بدون مادة")} · ${escapeHtml(item.grade_level || "كل المراحل")} · ${escapeHtml(item.schedule || "لم يحدد موعد")}</p>
      <div class="workspace-roster">${rosterRows || `<p class="workspace-empty">لم ينضم طلاب بعد. شارك كود الصف.</p>`}</div>
    </article>`;
  }).join("") : `<p class="workspace-empty">لا توجد فصول بعد.</p>`;
  const assignmentCards = assignments.map(item => {
    const submission = submissions.find(entry => entry.assignment_id === item.id && entry.student_id === authSession.user.id);
    if (authProfile.role === "student") {
      return `<article class="workspace-item">
        <h4>${escapeHtml(item.title)} · ${escapeHtml(className(item.class_id))}</h4>
        <p>${escapeHtml(item.description || "لا توجد تعليمات")}<br>آخر موعد: ${item.due_at ? new Date(item.due_at).toLocaleString("ar-EG") : "غير محدد"} · ${item.points} درجة</p>
        ${submission ? `<p>حالتك: ${submission.score === null ? "تم التسليم، بانتظار التصحيح" : `الدرجة ${submission.score} · ${escapeHtml(submission.feedback || "بدون ملاحظات")}`}</p>` : ""}
        <form class="workspace-submission" data-action="submit-assignment">
          <input type="hidden" name="assignment_id" value="${item.id}" />
          <textarea name="answer" required maxlength="5000" placeholder="اكتب إجابتك أو ملاحظتك">${escapeHtml(submission?.answer || "")}</textarea>
          <button type="submit">${submission ? "تحديث التسليم" : "تسليم المهمة"}</button>
        </form>
      </article>`;
    }
    const assignmentSubmissions = submissions.filter(entry => entry.assignment_id === item.id);
    return `<article class="workspace-item">
      <h4>${escapeHtml(item.title)} · ${escapeHtml(className(item.class_id))}</h4>
      <p>${escapeHtml(item.description || "لا توجد تعليمات")}<br>عدد التسليمات: ${assignmentSubmissions.length} · ${item.points} درجة</p>
      ${assignmentSubmissions.map(entry => `<form class="workspace-submission" data-action="grade-submission">
        <input type="hidden" name="submission_id" value="${entry.id}" />
        <strong>${escapeHtml(profileById.get(entry.student_id)?.display_name || "طالب")}</strong>
        <p>${escapeHtml(entry.answer)}</p>
        <label>الدرجة والملاحظات
          <input name="score" type="number" min="0" max="${item.points}" value="${entry.score ?? ""}" placeholder="الدرجة" required />
          <textarea name="feedback" maxlength="1000" placeholder="ملاحظات للطالب">${escapeHtml(entry.feedback || "")}</textarea>
        </label>
        <button type="submit">حفظ التصحيح</button>
      </form>`).join("")}
    </article>`;
  }).join("");
  const newsCards = [
    ...announcements.map(item => `<article class="workspace-item"><h4>${escapeHtml(item.title)} · ${escapeHtml(className(item.class_id))}</h4><p>${escapeHtml(item.message)}</p></article>`),
    ...resources.map(item => `<article class="workspace-item"><h4>${escapeHtml(item.title)}</h4><p>${escapeHtml(className(item.class_id))}</p><a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">فتح المصدر</a></article>`)
  ].join("") || `<p class="workspace-empty">لا توجد إعلانات أو مصادر حتى الآن.</p>`;
  const invoiceCards = invoices.map(item => `
    <article class="workspace-item workspace-item-row">
      <div><h4>${escapeHtml(item.description)}</h4><p>${escapeHtml(className(item.class_id))} · ${Number(item.amount).toLocaleString("ar-EG")} ج.م · ${item.due_date || "بدون موعد"}</p></div>
      ${authProfile.role === "center" && item.status === "unpaid"
        ? `<button type="button" data-invoice-status="paid" data-invoice="${item.id}">تأكيد السداد</button>`
        : `<span>${item.status === "paid" ? "مدفوع" : item.status === "waived" ? "معفى" : "مستحق"}</span>`}
    </article>`).join("") || `<p class="workspace-empty">لا توجد فواتير مسجلة.</p>`;
  const staffCards = staff.map(person =>
    `<article class="workspace-item"><h4>${escapeHtml(person.display_name)}</h4><p>${roleTitle(person.role)}</p></article>`
  ).join("") || `<p class="workspace-empty">لم ينضم مدرسون بعد. شارك كود السنتر.</p>`;
  const notes = authProfile.role === "student"
    ? `<article class="workspace-item"><h4>هدفك الأسبوعي</h4><p>${escapeHtml(state.studentGoal || "لم تحدد هدفًا بعد")}</p><p>${escapeHtml(state.studentNotes || "استخدم مساحة الملاحظات لتدوين ما تريد مراجعته.")}</p></article>`
    : "";
  return `
    <section class="workspace-section"><h3>${authProfile.role === "student" ? "صفوفي وجدولي" : "الفصول والطلاب"}</h3><div class="workspace-list">${classCards}</div></section>
    <section class="workspace-section"><h3>${authProfile.role === "student" ? "واجباتي ودرجاتي" : "الواجبات والتصحيح"}</h3><div class="workspace-list">${assignmentCards || `<p class="workspace-empty">لا توجد واجبات منشورة.</p>`}</div></section>
    <section class="workspace-section"><h3>الإعلانات والمصادر</h3><div class="workspace-list">${newsCards}</div></section>
    ${authProfile.role === "center" || authProfile.role === "student" ? `<section class="workspace-section"><h3>${authProfile.role === "center" ? "الرسوم والمتابعة المالية" : "رسومي الدراسية"}</h3><div class="workspace-list">${invoiceCards}</div></section>` : ""}
    ${authProfile.role === "center" ? `<section class="workspace-section">
      <h3>فريق التدريس · ${escapeHtml(organization?.name || "سنترك")}</h3>
      <div class="workspace-item-row"><p>كود انضمام المدرسين: <strong class="join-code">${escapeHtml(organization?.staff_code || "—")}</strong></p><button type="button" data-copy-code="${escapeHtml(organization?.staff_code || "")}">نسخ الكود</button></div>
      <div class="workspace-list">${staffCards}</div>
    </section>` : ""}
    ${notes ? `<section class="workspace-section">${notes}</section>` : ""}`;
}

function updateMemberOptions(select) {
  const form = select.closest("form");
  const memberSelect = form.querySelector("select[name='student_id']");
  if (!memberSelect) return;
  const members = workspaceData.members.filter(member => member.class_id === select.value);
  memberSelect.innerHTML = `<option value="">اختر الطالب</option>` + members.map(member => {
    const profile = workspaceData.profiles.find(item => item.user_id === member.user_id);
    return `<option value="${member.user_id}">${escapeHtml(profile?.display_name || "طالب")}</option>`;
  }).join("");
}

async function createAccount() {
  const config = saveCloudConfig();
  const role = accountRoleSelect.value;
  const displayName = document.querySelector("#accountName").value.trim();
  const email = document.querySelector("#accountEmail").value.trim();
  const password = document.querySelector("#accountPassword").value;
  const organizationName = document.querySelector("#organizationName").value.trim();
  if (!displayName || !email || password.length < 8) {
    throw new Error("أدخل الاسم والبريد وكلمة مرور من 8 أحرف على الأقل");
  }
  if (role !== "student" && !organizationName) throw new Error("أدخل اسم السنتر أو المؤسسة");
  const result = await authRequest("signup", {
    email,
    password,
    data: {
      display_name: displayName,
      saboura_role: role,
      organization_name: organizationName
    }
  });
  if (!result.access_token) {
    showToast("تم إنشاء الحساب. أكّد بريدك الإلكتروني ثم سجّل الدخول.");
    return;
  }
  storeSession(result);
  await restoreWorkspace();
  await uploadToCloud();
  document.querySelector("#dataDialog").close();
  showToast("تم إنشاء الحساب");
}

async function loginAccount() {
  saveCloudConfig();
  const email = document.querySelector("#accountEmail").value.trim();
  const password = document.querySelector("#accountPassword").value;
  if (!email || !password) throw new Error("أدخل البريد الإلكتروني وكلمة المرور");
  const result = await authRequest("token?grant_type=password", { email, password });
  storeSession(result);
  await restoreWorkspace();
  document.querySelector("#dataDialog").close();
  showToast(`مرحبًا ${authProfile.display_name}`);
}

document.querySelector("#createAccount").addEventListener("click", () =>
  createAccount().catch(error => showToast(error.message))
);
document.querySelector("#loginAccount").addEventListener("click", () =>
  loginAccount().catch(error => showToast(error.message))
);
accountRoleSelect.addEventListener("change", () => {
  organizationNameField.hidden = accountRoleSelect.value === "student";
});
document.querySelector("#workspaceNav").addEventListener("click", () => {
  if (authProfile) {
    showWorkspace();
    return;
  }
  document.querySelector("#dataDialog").showModal();
  showToast("سجّل الدخول أو أنشئ حسابًا لفتح مساحتك");
});
document.querySelector("#workspaceBack").addEventListener("click", showClassroomDashboard);
document.querySelector('.nav-item[href="#dashboard"]').addEventListener("click", showClassroomDashboard);
document.querySelector("#workspaceExport").addEventListener("click", () => {
  const rows = [["النوع", "الاسم", "التفاصيل", "التاريخ", "القيمة"]];
  workspaceData.classes.forEach(item =>
    rows.push(["فصل", item.name, `${item.subject || ""} ${item.grade_level || ""} ${item.schedule || ""}`, item.created_at, ""])
  );
  workspaceData.members.forEach(member => {
    const profile = workspaceData.profiles.find(item => item.user_id === member.user_id);
    const record = workspaceData.attendance.find(item => item.class_id === member.class_id && item.student_id === member.user_id);
    rows.push(["طالب", profile?.display_name || "", classNameForReport(member.class_id), record?.attendance_date || "", record?.status || ""]);
  });
  workspaceData.assignments.forEach(item =>
    rows.push(["مهمة", item.title, item.description, item.due_at || "", `${item.points} درجة`])
  );
  workspaceData.submissions.forEach(item =>
    rows.push(["تسليم", item.student_id, item.answer, item.submitted_at, item.score ?? "بانتظار التصحيح"])
  );
  workspaceData.invoices.forEach(item =>
    rows.push(["رسوم", item.description, classNameForReport(item.class_id), item.due_date || "", `${item.amount} ج.م · ${item.status}`])
  );
  const csv = "\uFEFF" + rows.map(row =>
    row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")
  ).join("\n");
  downloadFile(`تقرير-سبورة-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv;charset=utf-8");
  showToast("تم تصدير تقرير مساحتك");
});
document.querySelector("#workspaceSignOut").addEventListener("click", async () => {
  let cloudLogoutFailed = false;
  if (authSession?.access_token) {
    try {
      const config = currentCloudConfig();
      await fetch(`${config.url}/auth/v1/logout`, {
        method: "POST",
        headers: {
          "apikey": config.key,
          "Authorization": `Bearer ${authSession.access_token}`
        }
      });
    } catch {
      cloudLogoutFailed = true;
    }
  }
  clearSession();
  document.querySelector("#workspaceNav").classList.remove("active");
  showClassroomDashboard();
  setCloudStatus("تم تسجيل الخروج");
  showToast(cloudLogoutFailed ? "تم الخروج محليًا، تعذر إغلاق جلسة السحابة" : "تم تسجيل الخروج من الحساب");
});
document.querySelector("#joinClassAccount").addEventListener("click", async () => {
  try {
    if (!authProfile || authProfile.role !== "student") throw new Error("سجّل الدخول بحساب طالب للانضمام");
    const joinCode = document.querySelector("#accountJoinCode").value.trim().toUpperCase();
    if (!joinCode) throw new Error("أدخل كود الصف");
    await cloudRequest("rpc/saboura_join_class_by_code", {
      method: "POST",
      body: { p_join_code: joinCode }
    });
    document.querySelector("#accountJoinCode").value = "";
    await loadWorkspace();
    showWorkspace();
    showToast("تم الانضمام إلى الصف");
  } catch (error) {
    showToast(error.message || "تعذر الانضمام إلى الصف");
  }
});

workspaceActions.addEventListener("submit", async event => {
  const form = event.target.closest("form[data-action]");
  if (!form) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  const action = form.dataset.action;
  try {
    if (action === "save-study-plan") {
      state.studentGoal = String(data.goal || "").trim();
      state.studentNotes = String(data.notes || "").trim();
      save();
    } else if (action === "create-class") {
      if (!authProfile.organization_id) throw new Error("تعذر العثور على المؤسسة التابعة لهذا الحساب");
      await cloudRequest("saboura_classes", {
        method: "POST",
        prefer: "return=representation",
        body: {
          organization_id: authProfile.organization_id,
          owner_id: authSession.user.id,
          name: String(data.name).trim(),
          subject: String(data.subject || "").trim(),
          grade_level: String(data.grade_level || "").trim(),
          schedule: String(data.schedule || "").trim()
        }
      });
    } else if (action === "create-assignment") {
      await cloudRequest("saboura_assignments", {
        method: "POST",
        prefer: "return=minimal",
        body: {
          class_id: data.class_id,
          created_by: authSession.user.id,
          title: String(data.title).trim(),
          description: String(data.description || "").trim(),
          due_at: data.due_at ? new Date(data.due_at).toISOString() : null,
          points: Number(data.points)
        }
      });
    } else if (action === "create-announcement") {
      await cloudRequest("saboura_announcements", {
        method: "POST",
        prefer: "return=minimal",
        body: {
          class_id: data.class_id,
          author_id: authSession.user.id,
          title: String(data.title).trim(),
          message: String(data.message).trim()
        }
      });
    } else if (action === "create-resource") {
      const safeUrl = new URL(data.url);
      if (!["http:", "https:"].includes(safeUrl.protocol)) throw new Error("الرابط غير صالح");
      await cloudRequest("saboura_resources", {
        method: "POST",
        prefer: "return=minimal",
        body: {
          class_id: data.class_id,
          created_by: authSession.user.id,
          title: String(data.title).trim(),
          url: safeUrl.href
        }
      });
    } else if (action === "create-invoice") {
      await cloudRequest("saboura_invoices", {
        method: "POST",
        prefer: "return=minimal",
        body: {
          class_id: data.class_id,
          student_id: data.student_id,
          description: String(data.description).trim(),
          amount: Number(data.amount),
          due_date: data.due_date || null
        }
      });
    } else if (action === "join-center") {
      await cloudRequest("rpc/saboura_join_organization_by_code", {
        method: "POST",
        body: { p_staff_code: String(data.staff_code).trim().toUpperCase() }
      });
      authProfile = {
        ...authProfile,
        organization_id: (
          await cloudRequest(`saboura_profiles?user_id=eq.${authSession.user.id}&select=organization_id`)
        )[0]?.organization_id
      };
    }
    if (action !== "save-study-plan") {
      form.reset();
      await loadWorkspace();
    } else {
      renderWorkspace();
    }
    showToast("تم الحفظ بنجاح");
  } catch (error) {
    showToast(error.message || "تعذر حفظ البيانات");
  }
});

workspaceContent.addEventListener("submit", async event => {
  const form = event.target.closest("form[data-action]");
  if (!form) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    if (form.dataset.action === "submit-assignment") {
      await cloudRequest("rpc/saboura_submit_assignment", {
        method: "POST",
        body: { p_assignment_id: data.assignment_id, p_answer: String(data.answer).trim() }
      });
    } else if (form.dataset.action === "grade-submission") {
      await cloudRequest("rpc/saboura_grade_submission", {
        method: "POST",
        body: {
          p_submission_id: data.submission_id,
          p_score: Number(data.score),
          p_feedback: String(data.feedback || "").trim()
        }
      });
    }
    await loadWorkspace();
    showToast("تم حفظ التحديث");
  } catch (error) {
    showToast(error.message || "تعذر حفظ التحديث");
  }
});

workspaceContent.addEventListener("click", async event => {
  const codeButton = event.target.closest("[data-copy-code]");
  if (codeButton) {
    try {
      await navigator.clipboard.writeText(codeButton.dataset.copyCode);
      showToast("تم نسخ كود الصف");
    } catch {
      showToast(`كود الصف: ${codeButton.dataset.copyCode}`);
    }
    return;
  }
  const attendanceButton = event.target.closest("[data-attendance]");
  const invoiceButton = event.target.closest("[data-invoice-status]");
  if (invoiceButton) {
    try {
      await cloudRequest(`saboura_invoices?id=eq.${invoiceButton.dataset.invoice}`, {
        method: "PATCH",
        prefer: "return=minimal",
        body: { status: invoiceButton.dataset.invoiceStatus }
      });
      await loadWorkspace();
      showToast("تم تحديث حالة الفاتورة");
    } catch (error) {
      showToast(error.message || "تعذر تحديث الفاتورة");
    }
    return;
  }
  if (!attendanceButton || authProfile?.role === "student") return;
  try {
    await cloudRequest("saboura_attendance?on_conflict=class_id,student_id,attendance_date", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: {
        class_id: attendanceButton.dataset.class,
        student_id: attendanceButton.dataset.student,
        attendance_date: new Date().toISOString().slice(0, 10),
        status: attendanceButton.dataset.attendance
      }
    });
    await loadWorkspace();
  } catch (error) {
    showToast(error.message || "تعذر تحديث الحضور");
  }
});

async function restoreSession() {
  if (!authSession?.access_token) return;
  try {
    await restoreWorkspace();
  } catch (error) {
    clearSession();
    setCloudStatus("سجّل الدخول مجددًا");
    showToast(error.message || "انتهت الجلسة؛ سجّل الدخول مجددًا");
  }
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
accountRoleSelect.dispatchEvent(new Event("change"));

render();
updateTimer();
restoreSession();
