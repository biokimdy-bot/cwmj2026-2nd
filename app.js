(function (global) {
  "use strict";

  const STORAGE_KEY = "changche_saengibu_studio_v3";
  const SESSION_TEACHER_KEY = "changche_logged_in_teacher_id";
  const SESSION_STUDENT_KEY = "changche_logged_in_student_id";
  const DEFAULT_GAS_URL =
    "https://script.google.com/macros/s/AKfycbyI8yFuJxowTAWqo6ko9KVDb5Vy_EkTSX1F8WOehMErZRf1pVksSdfQFyMl4TZaapg/exec";
  const {
    AREA_META,
    DEFAULT_ACTIVITIES,
    DEFAULT_SUBMISSIONS,
    DEFAULT_GUIDE,
    parseClassFromStudentId,
    calculateNeisStats,
    checkSaengibuGuardrails,
    attachEulReul
  } = global.ChangcheData;
  const { analyzeCompetenciesPerActivity, generateSaengibuDraft, buildExternalPrompt } =
    global.ChangcheAI;

  // ==================== State ====================
  function createInitialState() {
    return {
      activities: JSON.parse(JSON.stringify(DEFAULT_ACTIVITIES)),
      submissions: JSON.parse(JSON.stringify(DEFAULT_SUBMISSIONS)),
      drafts: [],
      teachers: [],
      students: [],
      guide: JSON.parse(JSON.stringify(DEFAULT_GUIDE)),
      settings: {
        gasUrl: DEFAULT_GAS_URL
      }
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("changche_saengibu_studio_v2");
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      const isSampleAct = (id) => /^act-c[1-7]-(auto|career|other)-/.test(String(id || ""));
      const isSampleSub = (id) => /^sub-[1-8]$/.test(String(id || ""));
      return {
        activities: Array.isArray(parsed.activities)
          ? parsed.activities.filter((a) => !isSampleAct(a.id))
          : [],
        submissions: Array.isArray(parsed.submissions)
          ? parsed.submissions.filter((s) => !isSampleSub(s.id))
          : [],
        drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
        teachers: Array.isArray(parsed.teachers) ? parsed.teachers : [],
        students: Array.isArray(parsed.students) ? parsed.students : [],
        guide: parsed.guide
          ? {
              title: parsed.guide.title || DEFAULT_GUIDE.title,
              text: parsed.guide.text || DEFAULT_GUIDE.text,
              forbiddenWords: parsed.guide.forbiddenWords ?? DEFAULT_GUIDE.forbiddenWords
            }
          : JSON.parse(JSON.stringify(DEFAULT_GUIDE)),
        settings: {
          gasUrl: parsed.settings?.gasUrl || DEFAULT_GAS_URL
        }
      };
    } catch (_) {
      return createInitialState();
    }
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      showToast("브라우저 저장 공간에 저장하지 못했습니다.", "warning");
    }
  }

  function restoreSessionTeacherId() {
    try {
      return sessionStorage.getItem(SESSION_TEACHER_KEY) || null;
    } catch (_) {
      return null;
    }
  }

  function persistSessionTeacherId(id) {
    try {
      if (id) sessionStorage.setItem(SESSION_TEACHER_KEY, id);
      else sessionStorage.removeItem(SESSION_TEACHER_KEY);
    } catch (_) {}
  }

  function restoreSessionStudentId() {
    try {
      return sessionStorage.getItem(SESSION_STUDENT_KEY) || null;
    } catch (_) {
      return null;
    }
  }

  function persistSessionStudentId(id) {
    try {
      if (id) sessionStorage.setItem(SESSION_STUDENT_KEY, id);
      else sessionStorage.removeItem(SESSION_STUDENT_KEY);
    } catch (_) {}
  }

  // UI Session State (not persisted in localStorage)
  const ui = {
    mode: "student", // student | teacher | activities
    authTab: "login", // login | register
    studentAuthTab: "login", // login | register
    currentTeacherId: restoreSessionTeacherId(),
    currentStudentAccountId: restoreSessionStudentId(),
    editingStudentSubId: null,
    studentArea: "autonomy",
    selectedStudentActivityId: null,
    teacherClassFilter: "all",
    teacherAreaFilter: "all",
    teacherSearchQuery: "",
    selectedStudentKey: null,
    selectedSubmissionIds: new Set(),
    competencyOptionsBySub: {}, // { [subId]: [{ id, name, reason, clauseAngle }] }
    selectedCompetencyBySub: {}, // { [subId]: optionId }
    customCompetencyBySub: {}, // { [subId]: string }
    competencySource: null,
    adminClassNum: 1,
    detailModalSubId: null,
    analyzingSubIds: new Set(),
    isGenerating: false
  };

  // ==================== Helpers ====================
  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function showToast(message, type = "default") {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast ${type === "success" ? "is-success" : type === "warning" ? "is-warning" : ""}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3400);
  }

  async function copyToClipboard(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      // Fallback below
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function hashPassword(pw) {
    // Deterministic pure-JS hash (works identically on file:// and https://)
    const str = `changche_salt_2026:${String(pw || "")}`;
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }

  function getCurrentTeacher() {
    if (!ui.currentTeacherId) return null;
    const found = state.teachers.find((t) => t.id === ui.currentTeacherId) || null;
    if (!found) {
      ui.currentTeacherId = null;
      persistSessionTeacherId(null);
    }
    return found;
  }

  function getActiveApiKey() {
    return getCurrentTeacher()?.apiKey?.trim() || "";
  }

  function normalizeGeminiModel(model) {
    if (!model || model === "gemini-2.5-flash" || model === "gemini-2.0-flash") {
      return "gemini-3.8-flash";
    }
    if (model === "gemini-2.5-pro") {
      return "gemini-4-neon";
    }
    return model;
  }

  function getActiveModel() {
    return normalizeGeminiModel(getCurrentTeacher()?.model);
  }

  function getCurrentStudent() {
    if (!ui.currentStudentAccountId) return null;
    const found = state.students.find((s) => s.id === ui.currentStudentAccountId) || null;
    if (!found) {
      ui.currentStudentAccountId = null;
      persistSessionStudentId(null);
    }
    return found;
  }

  function getStudentKey(sub) {
    return `${(sub.studentId || "").trim()}__${(sub.studentName || "").trim()}`;
  }

  function getGroupedStudents() {
    const map = new Map();
    state.submissions
      .filter((sub) => sub.status !== "draft")
      .forEach((sub) => {
        const key = getStudentKey(sub);
        if (!map.has(key)) {
          map.set(key, {
            key,
            studentId: sub.studentId,
            studentName: sub.studentName,
            submissions: []
          });
        }
        map.get(key).submissions.push(sub);
      });

    const list = Array.from(map.values());
    list.sort((a, b) => a.studentId.localeCompare(b.studentId, "ko"));
    return list;
  }

  // ==================== Google Apps Script Sync (Optional) ====================
  async function postToGas(action, payload) {
    const url = (state.settings.gasUrl || "").trim();
    if (!url) return null;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, payload })
    });
    if (!res.ok) throw new Error(`시트 저장 오류 (${res.status})`);
    return res.json().catch(() => ({ ok: true }));
  }

  async function syncFromGas(options = {}) {
    const silent = Boolean(options && options.silent);
    const url = (state.settings.gasUrl || "").trim();
    if (!url) {
      if (!silent) showToast("먼저 Apps Script 웹앱 URL을 입력해 주세요.", "warning");
      return;
    }
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`시트 불러오기 오류 (${res.status})`);
      const data = await res.json();
      if (Array.isArray(data.activities) && data.activities.length > 0) {
        state.activities = data.activities;
      }
      if (Array.isArray(data.submissions) && data.submissions.length > 0) {
        state.submissions = data.submissions;
      }
      if (Array.isArray(data.drafts) && data.drafts.length > 0) {
        state.drafts = data.drafts;
      }
      if (Array.isArray(data.teachers) && data.teachers.length > 0) {
        state.teachers = data.teachers;
      }
      if (Array.isArray(data.students) && data.students.length > 0) {
        state.students = data.students;
      }
      if (data.guide && data.guide.text) {
        state.guide = data.guide;
      }
      saveState();
      updateGuideBadgeUI();
      updateAiStatusUI();
      switchMode(ui.mode);
      if (!silent) showToast("구글 시트 데이터를 불러왔습니다.", "success");
    } catch (err) {
      if (!silent) showToast(err.message || "구글 시트 연동 중 오류가 발생했습니다.", "warning");
    }
  }

  // ==================== Mode Navigation & Teacher Auth ====================
  function switchAuthTab(tab) {
    ui.authTab = tab;
    document.querySelectorAll(".auth-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.authTab === tab);
    });
    document.getElementById("teacherLoginForm").classList.toggle("is-hidden", tab !== "login");
    document.getElementById("teacherRegisterForm").classList.toggle("is-hidden", tab !== "register");
  }

  function switchMode(mode) {
    ui.mode = mode;
    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.mode === mode);
    });

    const teacher = getCurrentTeacher();
    const needsAuth = (mode === "teacher" || mode === "activities") && !teacher;

    document.getElementById("studentView").classList.toggle("is-visible", mode === "student");
    document.getElementById("teacherAuthView").classList.toggle("is-visible", needsAuth);
    document.getElementById("teacherView").classList.toggle("is-visible", mode === "teacher" && Boolean(teacher));
    document.getElementById("activitiesView").classList.toggle("is-visible", mode === "activities" && Boolean(teacher));

    if (mode === "student") {
      renderStudentView();
    } else if (needsAuth) {
      switchAuthTab(ui.authTab);
    } else if (mode === "teacher") {
      renderTeacherView();
    } else if (mode === "activities") {
      renderAdminCatalog();
    }
  }

  function updateAiStatusUI() {
    const pill = document.getElementById("aiStatusPill");
    const text = document.getElementById("aiStatusText");
    const logoutBtn = document.getElementById("logoutTeacherBtn");
    const settingsBtn = document.getElementById("openSettingsBtn");
    const teacher = getCurrentTeacher();

    if (!teacher) {
      pill.classList.remove("is-live");
      text.textContent = "교사 로그인 필요";
      logoutBtn.classList.add("is-hidden");
      settingsBtn.classList.add("is-hidden");
      return;
    }

    logoutBtn.classList.remove("is-hidden");
    settingsBtn.classList.remove("is-hidden");
    const hasKey = Boolean(teacher.apiKey && teacher.apiKey.trim());
    pill.classList.toggle("is-live", hasKey);
    text.textContent = hasKey
      ? `${teacher.name} · Gemini (${normalizeGeminiModel(teacher.model)})`
      : `${teacher.name} · 내장 체험 모드`;
  }

  function updateGuideBadgeUI() {
    const badgeEl = document.getElementById("guideStatusBadgeText");
    if (!badgeEl) return;
    const title = (state.guide?.title || "").trim();
    if (!state.guide?.text?.trim()) {
      badgeEl.textContent = "미등록";
    } else if (title.length > 14) {
      badgeEl.textContent = `${title.slice(0, 14)}…`;
    } else {
      badgeEl.textContent = title || "가이드 적용 중";
    }
  }

  // ==================== 1. Student View ====================
  function getDetectedStudentClass() {
    const studentId = document.getElementById("studentIdInput").value;
    return parseClassFromStudentId(studentId);
  }

  function renderStudentAreaActivities() {
    const grid = document.getElementById("studentActivityGrid");
    const detectedClass = getDetectedStudentClass();

    const detectedBadge = document.getElementById("detectedClassBadge");
    const sortHint = document.getElementById("studentActivitySortHint");
    const customClassLabel = document.getElementById("customClassLabel");

    if (detectedClass) {
      detectedBadge.textContent = `감지된 학급: ${detectedClass}반`;
      detectedBadge.classList.remove("is-hidden");
      sortHint.textContent = `(${detectedClass}반 활동만 표시됩니다)`;
      customClassLabel.textContent = `${detectedClass}반`;
    } else {
      detectedBadge.classList.add("is-hidden");
      sortHint.textContent = "(학번을 먼저 입력하면 해당 반의 활동이 표시됩니다)";
      customClassLabel.textContent = "공통";
    }

    // 해당하는 반의 활동만 표시 (학번 미입력 시 안내 문구 표시)
    const filtered = detectedClass
      ? state.activities.filter(
          (a) => a.area === ui.studentArea && (a.classNum === detectedClass || a.classNum === null)
        )
      : [];

    if (ui.selectedStudentActivityId && !filtered.some((a) => a.id === ui.selectedStudentActivityId)) {
      ui.selectedStudentActivityId = null;
    }

    if (!detectedClass) {
      grid.innerHTML = `<div class="student-empty-prompt">위 <strong>학번</strong>을 입력하면(예: <code>20305</code> → 3반) 해당 반의 활동 목록만 표시됩니다.</div>`;
    } else if (filtered.length === 0) {
      grid.innerHTML = `<div class="student-empty-prompt">${detectedClass}반에 등록된 ${
        AREA_META[ui.studentArea].label
      } 활동이 없습니다. 오른쪽 위 <strong>[+ 목록에 없는 활동 직접 추가하기]</strong>로 추가할 수 있습니다.</div>`;
    } else {
      grid.innerHTML = filtered
        .map((act) => {
          const isSelected = ui.selectedStudentActivityId === act.id;
          const originLabel = act.origin === "student" ? "학생 추가" : "교사 지정";
          const originClass = act.origin === "student" ? "student" : "teacher";
          const classLabel = act.classNum ? `${act.classNum}반` : "공통";

          return `
            <button type="button" class="activity-option-card is-my-class ${
              isSelected ? "is-selected" : ""
            }" data-act-id="${escapeHtml(act.id)}">
              <div class="activity-option-top">
                <span class="activity-option-title">${escapeHtml(act.title)}</span>
                <div style="display:flex;gap:4px;flex-shrink:0;">
                  <span class="class-badge-mini">${escapeHtml(classLabel)}</span>
                  <span class="origin-tag ${originClass}">${originLabel}</span>
                </div>
              </div>
              <span class="activity-option-meta">${escapeHtml(act.period || "시기 자유")}${
                act.description ? " · " + escapeHtml(act.description) : ""
              }</span>
            </button>
          `;
        })
        .join("");
    }

    const chosen = filtered.find((a) => a.id === ui.selectedStudentActivityId);
    const banner = document.getElementById("selectedActivityBanner");
    if (chosen) {
      const clsTxt = chosen.classNum ? `${chosen.classNum}반` : "공통";
      banner.className = "selected-activity-banner is-chosen";
      banner.innerHTML = `선택된 활동: <strong>[${escapeHtml(clsTxt)} · ${
        AREA_META[chosen.area].label
      }] ${escapeHtml(chosen.title)}</strong> (${
        chosen.origin === "student" ? "학생 직접 추가" : "교사 지정"
      })`;
    } else {
      banner.className = "selected-activity-banner";
      banner.textContent = "선택된 활동이 없습니다. 위에서 활동을 고르거나 직접 추가해 주세요.";
    }

    document.getElementById("customAreaLabel").textContent = AREA_META[ui.studentArea].label;
  }

  function switchStudentAuthTab(tab) {
    ui.studentAuthTab = tab;
    document.querySelectorAll(".student-auth-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.studentAuthTab === tab);
    });
    document.getElementById("studentLoginForm").classList.toggle("is-hidden", tab !== "login");
    document.getElementById("studentRegisterForm").classList.toggle("is-hidden", tab !== "register");
  }

  function renderMyStudentRecords(student) {
    const listEl = document.getElementById("myStudentRecordsList");
    const badgeEl = document.getElementById("myRecordsCountBadge");
    if (!student) {
      listEl.innerHTML = "";
      badgeEl.textContent = "0건";
      return;
    }

    const myRecords = state.submissions.filter((s) => s.studentId === student.studentId);
    badgeEl.textContent = `${myRecords.length}건`;

    if (myRecords.length === 0) {
      listEl.innerHTML = `<div class="muted-text">아직 작성한 활동 기록이 없습니다. 위에서 활동을 선택해 작성하거나 임시저장해 보세요.</div>`;
      return;
    }

    listEl.innerHTML = myRecords
      .map((sub) => {
        const areaInfo = AREA_META[sub.area] || AREA_META.other;
        const isDraft = sub.status === "draft";
        const statusBadge = isDraft
          ? `<span class="status-badge-draft">임시저장</span>`
          : `<span class="status-badge-submitted">제출완료</span>`;
        const dateStr = new Date(sub.updatedAt || sub.createdAt).toLocaleString("ko-KR", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        });
        const preview = sub.content || sub.motivation || sub.reflection || "(내용 작성 전)";

        return `
          <div class="my-record-item">
            <div class="my-record-top">
              <div class="my-record-badges">
                <span class="area-badge ${areaInfo.badgeClass}">${areaInfo.label}</span>
                ${statusBadge}
                <span class="my-record-title">${escapeHtml(sub.activityTitle)}</span>
              </div>
              <span class="muted-text">${escapeHtml(dateStr)}</span>
            </div>
            <p class="my-record-preview">${escapeHtml(preview)}</p>
            <div class="my-record-actions">
              <button type="button" class="btn btn-outline btn-xs" data-edit-my-sub="${escapeHtml(sub.id)}">
                ${isDraft ? "이어쓰기" : "불러와서 수정"}
              </button>
              <button type="button" class="btn btn-danger-outline btn-xs" data-delete-my-sub="${escapeHtml(sub.id)}">
                삭제
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderStudentView() {
    const student = getCurrentStudent();
    const authBox = document.getElementById("studentAuthBox");
    const workspaceBox = document.getElementById("studentWorkspaceBox");

    if (!student) {
      authBox.classList.remove("is-hidden");
      workspaceBox.classList.add("is-hidden");
      switchStudentAuthTab(ui.studentAuthTab);
      return;
    }

    authBox.classList.add("is-hidden");
    workspaceBox.classList.remove("is-hidden");

    const classNum = parseClassFromStudentId(student.studentId);
    document.getElementById("loggedInStudentInfo").textContent = `${student.studentId} ${student.name}${
      classNum ? ` (${classNum}반)` : ""
    }`;
    document.getElementById("studentIdInput").value = student.studentId;
    document.getElementById("studentNameInput").value = student.name;

    const editingBanner = document.getElementById("editingSubBanner");
    const submitBtn = document.getElementById("submitStudentFormBtn");
    if (ui.editingStudentSubId) {
      const target = state.submissions.find((s) => s.id === ui.editingStudentSubId);
      editingBanner.classList.remove("is-hidden");
      document.getElementById("editingSubBannerText").textContent = target
        ? `'${target.activityTitle}' 기록을 이어서 수정 중입니다.`
        : "저장된 기록을 수정 중입니다.";
      submitBtn.textContent = "수정 내용 제출하기";
    } else {
      editingBanner.classList.add("is-hidden");
      submitBtn.textContent = "활동 기록 제출하기";
    }

    document.querySelectorAll(".area-tab").forEach((tab) => {
      tab.classList.toggle("is-active", tab.dataset.area === ui.studentArea);
    });
    renderStudentAreaActivities();
    renderMyStudentRecords(student);
  }

  async function handleAddCustomActivity() {
    const titleInput = document.getElementById("customActivityTitleInput");
    const dateInput = document.getElementById("customActivityDateInput");
    const studentName = document.getElementById("studentNameInput").value.trim() || "학생";
    const detectedClass = getDetectedStudentClass();
    const title = titleInput.value.trim();

    if (!title) {
      showToast("추가할 활동명을 입력해 주세요.", "warning");
      titleInput.focus();
      return;
    }

    const newAct = {
      id: uid("act-stu"),
      classNum: detectedClass || null,
      area: ui.studentArea,
      title,
      period: dateInput.value.trim() || "학생 추가 활동",
      description: `${studentName} 학생이 직접 등록한 활동`,
      origin: "student",
      createdBy: studentName
    };

    state.activities.push(newAct);
    saveState();

    ui.selectedStudentActivityId = newAct.id;
    titleInput.value = "";
    dateInput.value = "";
    document.getElementById("customActivityBox").classList.add("is-hidden");

    const periodField = document.getElementById("activityPeriodInput");
    if (!periodField.value.trim() && newAct.period !== "학생 추가 활동") {
      periodField.value = newAct.period;
    }

    renderStudentAreaActivities();
    showToast(`'${newAct.title}' 활동이 추가되어 선택되었습니다.`, "success");

    if (state.settings.gasUrl) {
      postToGas("addActivity", newAct).catch(() => {});
    }
  }

  function clearStudentActivityInputs() {
    document.getElementById("activityPeriodInput").value = "";
    document.getElementById("activityRoleInput").value = "";
    document.getElementById("activityMotivationInput").value = "";
    document.getElementById("activityContentInput").value = "";
    document.getElementById("activityReflectionInput").value = "";
    ui.selectedStudentActivityId = null;
    ui.editingStudentSubId = null;
  }

  function loadSubmissionIntoStudentForm(sub) {
    ui.editingStudentSubId = sub.id;
    ui.studentArea = sub.area || "autonomy";
    ui.selectedStudentActivityId = sub.activityId || null;
    document.getElementById("activityPeriodInput").value = sub.period || "";
    document.getElementById("activityRoleInput").value = sub.role || "";
    document.getElementById("activityMotivationInput").value = sub.motivation || "";
    document.getElementById("activityContentInput").value = sub.content || "";
    document.getElementById("activityReflectionInput").value = sub.reflection || "";
    renderStudentView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveStudentSubmission(status) {
    const student = getCurrentStudent();
    if (!student) {
      showToast("먼저 학생 로그인을 해주세요.", "warning");
      return;
    }

    const studentId = student.studentId;
    const studentName = student.name;
    const period = document.getElementById("activityPeriodInput").value.trim();
    const role = document.getElementById("activityRoleInput").value.trim();
    const motivation = document.getElementById("activityMotivationInput").value.trim();
    const content = document.getElementById("activityContentInput").value.trim();
    const reflection = document.getElementById("activityReflectionInput").value.trim();

    const chosenActivity = state.activities.find(
      (a) => a.id === ui.selectedStudentActivityId && a.area === ui.studentArea
    );
    if (!chosenActivity) {
      showToast("참여한 활동을 선택하거나 직접 추가해 주세요.", "warning");
      return;
    }

    if (status === "submitted" && (!motivation || !content || !reflection)) {
      showToast("제출하려면 활동 동기, 구체적인 내용, 배우고 느낀 점을 모두 작성해 주세요. (미완성이면 [임시저장]을 눌러주세요)", "warning");
      return;
    }

    const existing = ui.editingStudentSubId
      ? state.submissions.find((s) => s.id === ui.editingStudentSubId && s.studentId === studentId)
      : null;

    const nowIso = new Date().toISOString();
    const submission = {
      id: existing ? existing.id : uid("sub"),
      studentId,
      studentName,
      classNum: parseClassFromStudentId(studentId) || chosenActivity.classNum || null,
      area: ui.studentArea,
      activityId: chosenActivity.id,
      activityTitle: chosenActivity.title,
      activityOrigin: chosenActivity.origin,
      period,
      role,
      motivation,
      content,
      reflection,
      status,
      createdAt: existing ? existing.createdAt : nowIso,
      updatedAt: nowIso
    };

    if (existing) {
      const idx = state.submissions.findIndex((s) => s.id === existing.id);
      if (idx !== -1) state.submissions[idx] = submission;
    } else {
      state.submissions.unshift(submission);
    }
    saveState();

    if (status === "draft") {
      ui.editingStudentSubId = submission.id;
      renderStudentView();
      showToast(`'${chosenActivity.title}' 기록이 임시저장되었습니다. 다음 차시에 이어서 작성할 수 있습니다.`, "success");
    } else {
      clearStudentActivityInputs();
      renderStudentView();
      showToast(`${studentName} 학생의 '${chosenActivity.title}' 기록이 제출되었습니다.`, "success");
    }

    if (state.settings.gasUrl) {
      try {
        await postToGas("upsertSubmission", submission);
        showToast("구글 시트에도 기록이 저장되었습니다.", "success");
      } catch (err) {
        showToast(`구글 시트 전송 실패: ${err.message}`, "warning");
      }
    }
  }

  async function handleStudentFormSubmit(e) {
    e.preventDefault();
    await saveStudentSubmission("submitted");
  }

  function fillStudentSample() {
    if (!document.getElementById("studentIdInput").value.trim()) {
      document.getElementById("studentIdInput").value = "20308";
    }
    if (!document.getElementById("studentNameInput").value.trim()) {
      document.getElementById("studentNameInput").value = "최수아";
    }

    renderStudentAreaActivities();

    const detectedClass = getDetectedStudentClass();
    const areaActivities = state.activities.filter((a) => a.area === ui.studentArea);
    const preferred =
      areaActivities.find((a) => detectedClass && a.classNum === detectedClass) || areaActivities[0];
    if (preferred) {
      ui.selectedStudentActivityId = preferred.id;
    }

    if (ui.studentArea === "autonomy") {
      document.getElementById("activityPeriodInput").value = "2026.05 ~ 2026.09";
      document.getElementById("activityRoleInput").value = "학급 소통 게시판 기획 및 진행 도우미";
      document.getElementById("activityMotivationInput").value =
        "학급 회의 시간이 짧아 평소 말을 아끼는 친구들의 의견이 잘 반영되지 않는 점이 아쉬워, 누구나 부담 없이 의견을 낼 수 있는 창구를 만들고 싶었습니다.";
      document.getElementById("activityContentInput").value =
        "온라인 익명 의견함과 교실 화이트보드 질문 코너를 함께 운영하며 매주 나온 건의사항을 주제별로 분류해 회의 안건으로 정리했습니다. 반대 의견이 첨예한 주제는 찬반 근거를 2가지씩 정리해 사전 안내했습니다.";
      document.getElementById("activityReflectionInput").value =
        "의견이 다른 친구들과도 감정이 아니라 근거를 중심으로 이야기하면 접점을 찾을 수 있음을 배웠습니다. 이후 모둠 활동에서도 소수 의견을 먼저 확인하는 습관이 생겼습니다.";
    } else if (ui.studentArea === "career") {
      document.getElementById("activityPeriodInput").value = "2026.08 ~ 2026.10";
      document.getElementById("activityRoleInput").value = "주제 탐구 및 모형 프로토타입 제작";
      document.getElementById("activityMotivationInput").value =
        "고령화 사회에서 어르신들이 키오스크 사용에 어려움을 겪는 모습을 자주 보며, 사용자 친화적 인터페이스 설계(UX) 진로와 연결해 대안을 탐구하고 싶었습니다.";
      document.getElementById("activityContentInput").value =
        "지역 복지관 어르신 15명과 학생들을 대상으로 메뉴 탐색 오류 지점을 관찰·비교하고, 글자 크기 확대·음성 안내·단계 축소를 적용한 개선 화면 시안을 직접 제작해 사용성 테스트를 진행했습니다.";
      document.getElementById("activityReflectionInput").value =
        "기술이 아무리 발전해도 사용자에 대한 공감과 관찰이 빠지면 소외가 발생한다는 점을 깊이 느꼈습니다. 앞으로 정보 교과와 연계해 접근성(Accessibility) 설계를 더 공부하고 싶습니다.";
    } else {
      document.getElementById("activityPeriodInput").value = "2026.09";
      document.getElementById("activityRoleInput").value = "토론 질문지 작성 및 사회 진행";
      document.getElementById("activityMotivationInput").value =
        "기후 변화와 AI 기술이 일상과 직업에 미치는 영향을 책과 토론을 통해 깊이 이해하고 싶었습니다.";
      document.getElementById("activityContentInput").value =
        "지정 도서를 읽고 핵심 쟁점 3가지를 질문 카드로 제작하여 모둠 친구들과 비경쟁 독서 토론을 진행하고, 서평을 모아 학급 게시판에 공유했습니다.";
      document.getElementById("activityReflectionInput").value =
        "서로 다른 시각을 경청하면서 내 주장의 근거를 더욱 논리적으로 다듬는 태도를 길렀습니다.";
    }

    renderStudentAreaActivities();
    showToast("작성 예시를 채웠습니다. 바로 수정하거나 제출해 보세요.");
  }

  // ==================== 2. Teacher View ====================
  function renderTeacherStudentList() {
    const students = getGroupedStudents();
    const listEl = document.getElementById("teacherStudentList");
    const countBadge = document.getElementById("studentCountBadge");

    const filtered = students.filter((st) => {
      const studentClass = parseClassFromStudentId(st.studentId) || st.submissions[0]?.classNum || null;
      const matchesClass =
        ui.teacherClassFilter === "all" || String(studentClass) === String(ui.teacherClassFilter);
      const matchesSearch =
        !ui.teacherSearchQuery ||
        st.studentId.includes(ui.teacherSearchQuery) ||
        st.studentName.includes(ui.teacherSearchQuery);
      const matchesArea =
        ui.teacherAreaFilter === "all" ||
        st.submissions.some((s) => s.area === ui.teacherAreaFilter);
      return matchesClass && matchesSearch && matchesArea;
    });

    countBadge.textContent = `${filtered.length}명`;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="muted-text">조건에 맞는 학생이 없습니다.</div>`;
      ui.selectedStudentKey = null;
      return;
    }

    if (!ui.selectedStudentKey || !filtered.some((s) => s.key === ui.selectedStudentKey)) {
      ui.selectedStudentKey = filtered[0].key;
      ui.selectedSubmissionIds.clear();
    }

    listEl.innerHTML = filtered
      .map((st) => {
        const autoCount = st.submissions.filter((s) => s.area === "autonomy").length;
        const careerCount = st.submissions.filter((s) => s.area === "career").length;
        const otherCount = st.submissions.filter((s) => s.area === "other").length;
        const draftCount = state.drafts.filter((d) => d.studentKey === st.key).length;
        const isActive = st.key === ui.selectedStudentKey;

        return `
          <button type="button" class="student-item-btn ${isActive ? "is-active" : ""}" data-student-key="${escapeHtml(
            st.key
          )}">
            <div class="student-item-row">
              <span class="student-item-name">${escapeHtml(st.studentName)}</span>
              <span class="student-item-id">${escapeHtml(st.studentId)}</span>
            </div>
            <div class="student-item-badges">
              <span class="mini-stat">자율 ${autoCount}</span>
              <span class="mini-stat">진로 ${careerCount}</span>
              ${otherCount > 0 ? `<span class="mini-stat">기타 ${otherCount}</span>` : ""}
              ${draftCount > 0 ? `<span class="mini-stat has-draft">초안 ${draftCount}</span>` : ""}
            </div>
          </button>
        `;
      })
      .join("");
  }

  function getSelectedStudentObj() {
    const students = getGroupedStudents();
    return students.find((s) => s.key === ui.selectedStudentKey) || null;
  }

  function getSelectedSubmissions(student) {
    if (!student) return [];
    return student.submissions.filter((s) => ui.selectedSubmissionIds.has(s.id));
  }

  function renderPerActivityCompetencyBox(sub) {
    const options = ui.competencyOptionsBySub[sub.id] || [];
    const selectedOptId = ui.selectedCompetencyBySub[sub.id];
    const customVal = ui.customCompetencyBySub[sub.id] || "";
    const isBusy = ui.analyzingSubIds.has(sub.id);
    const anyBusy = ui.analyzingSubIds.size > 0;
    const isLockedByOther = anyBusy && !isBusy;

    const btnLabel = isBusy
      ? "AI 분석 중..."
      : isLockedByOther
      ? "다른 활동 분석 중..."
      : options.length === 0
      ? "✨ AI 역량 옵션 보기"
      : "다시 추천";

    return `
      <div class="per-act-comp-box">
        <div class="per-act-comp-header">
          <span class="per-act-comp-title">이 활동에서 강조할 역량</span>
          <button type="button" class="btn ${options.length === 0 ? "btn-outline" : "btn-ghost"} btn-xs" data-analyze-single="${escapeHtml(sub.id)}" ${
            anyBusy ? "disabled" : ""
          }>
            ${btnLabel}
          </button>
        </div>
        <div class="per-act-direct-row">
          <input
            type="text"
            class="input per-act-direct-input"
            data-direct-comp-sub="${escapeHtml(sub.id)}"
            value="${escapeHtml(customVal)}"
            placeholder="강조할 역량을 직접 입력하세요 (예: 공동체 소통 역량, 데이터 분석력)"
            maxlength="40"
          />
        </div>
        ${
          isLockedByOther
            ? `<span class="muted-text">다른 활동의 AI 역량을 분석 중입니다. 완료될 때까지 잠시만 기다려 주세요.</span>`
            : options.length === 0
            ? `<span class="muted-text">직접 입력하거나, 역량이 떠오르지 않을 때 [AI 역량 옵션 보기]를 눌러 보세요.</span>`
            : `
              <div class="per-act-comp-options">
                ${options
                  .map((opt) => {
                    const isChosen = !customVal.trim() && selectedOptId === opt.id;
                    return `
                      <button type="button" class="per-act-comp-option ${
                        isChosen ? "is-selected" : ""
                      }" data-pick-comp-sub="${escapeHtml(sub.id)}" data-pick-comp-id="${escapeHtml(opt.id)}">
                        <span class="per-act-comp-option-name">${isChosen ? "✓ " : ""}${escapeHtml(opt.name)}</span>
                        <span class="per-act-comp-option-reason">${escapeHtml(opt.reason)}</span>
                      </button>
                    `;
                  })
                  .join("")}
              </div>
            `
        }
      </div>
    `;
  }

  function renderTeacherWorkspace() {
    const student = getSelectedStudentObj();
    const heroEl = document.getElementById("teacherStudentHeader");
    const activitiesEl = document.getElementById("teacherActivitiesContainer");

    if (!student) {
      heroEl.innerHTML = `<div><h3 class="hero-student-title">선택된 학생이 없습니다</h3><p class="hero-student-meta">학생 작성 화면에서 기록을 제출하거나 검색 조건을 변경해 주세요.</p></div>`;
      activitiesEl.innerHTML = "";
      document.getElementById("selectedActivityCount").textContent = "0개";
      document.getElementById("savedDraftsSection").classList.add("is-hidden");
      renderSelectedPairsSummary();
      return;
    }

    const autoSubs = student.submissions.filter((s) => s.area === "autonomy");
    const careerSubs = student.submissions.filter((s) => s.area === "career");
    const otherSubs = student.submissions.filter((s) => s.area === "other");
    const studentAddedCount = student.submissions.filter((s) => s.activityOrigin === "student").length;
    const savedDrafts = state.drafts.filter((d) => d.studentKey === student.key);

    heroEl.innerHTML = `
      <div>
        <h3 class="hero-student-title">${escapeHtml(student.studentId)} ${escapeHtml(student.studentName)}</h3>
        <p class="hero-student-meta">활동 카드를 체크한 뒤, 각 활동별로 강조할 역량을 선택하세요.</p>
      </div>
      <div class="hero-stats">
        <div class="hero-stat-box">
          <span class="hero-stat-num">${autoSubs.length}</span>
          <span class="hero-stat-label">자율·자치</span>
        </div>
        <div class="hero-stat-box">
          <span class="hero-stat-num">${careerSubs.length}</span>
          <span class="hero-stat-label">진로</span>
        </div>
        <div class="hero-stat-box">
          <span class="hero-stat-num">${otherSubs.length}</span>
          <span class="hero-stat-label">기타</span>
        </div>
        <div class="hero-stat-box">
          <span class="hero-stat-num">${studentAddedCount}</span>
          <span class="hero-stat-label">학생 추가</span>
        </div>
        <div class="hero-stat-box">
          <span class="hero-stat-num">${savedDrafts.length}</span>
          <span class="hero-stat-label">저장 초안</span>
        </div>
      </div>
    `;

    const visibleSubs = student.submissions.filter(
      (s) => ui.teacherAreaFilter === "all" || s.area === ui.teacherAreaFilter
    );

    if (visibleSubs.length === 0) {
      activitiesEl.innerHTML = `<div class="muted-text">해당 영역에 제출된 활동이 없습니다.</div>`;
    } else {
      activitiesEl.innerHTML = visibleSubs
        .map((sub) => {
          const isChecked = ui.selectedSubmissionIds.has(sub.id);
          const areaLabel = AREA_META[sub.area]?.label || sub.area;
          const originBadge =
            sub.activityOrigin === "student"
              ? `<span class="origin-tag student">학생 추가</span>`
              : `<span class="origin-tag teacher">교사 지정</span>`;

          const summarySnippet = [sub.role ? `[역할: ${sub.role}]` : "", sub.content || sub.motivation]
            .filter(Boolean)
            .join(" ");

          return `
            <div class="submission-select-card ${isChecked ? "is-checked" : ""}" data-sub-card="${escapeHtml(sub.id)}">
              <div class="submission-card-top">
                <label class="submission-check-row" onclick="event.stopPropagation()">
                  <input type="checkbox" class="submission-checkbox" data-sub-checkbox="${escapeHtml(sub.id)}" ${
                    isChecked ? "checked" : ""
                  } />
                  <span class="area-badge ${sub.area}">${areaLabel}</span>
                  ${originBadge}
                </label>
                <span class="submission-meta">${escapeHtml(sub.period || "")}</span>
              </div>
              <div class="submission-title">${escapeHtml(sub.activityTitle)}</div>
              <div class="submission-summary-row">
                <p class="submission-summary-clamp">${escapeHtml(summarySnippet)}</p>
                <button type="button" class="btn btn-outline btn-xs" data-detail-sub="${escapeHtml(sub.id)}">
                  자세히 보기
                </button>
              </div>
              ${renderPerActivityCompetencyBox(sub)}
            </div>
          `;
        })
        .join("");
    }

    updateTeacherSelectionSummary();
    renderSelectedPairsSummary();
    renderSavedDrafts(savedDrafts);
  }

  function updateTeacherSelectionSummary() {
    const student = getSelectedStudentObj();
    const selected = getSelectedSubmissions(student);
    const countEl = document.getElementById("selectedActivityCount");
    const hintEl = document.getElementById("selectedAreaHint");

    countEl.textContent = `${selected.length}개`;

    if (selected.length === 0) {
      hintEl.textContent = "";
      return;
    }

    const areas = new Set(selected.map((s) => s.area));
    if (areas.size === 1) {
      const onlyArea = Array.from(areas)[0];
      hintEl.textContent = `(${AREA_META[onlyArea].fullLabel} 초안 작성 권장)`;
      document.getElementById("draftTargetAreaSelect").value = onlyArea;
    } else {
      hintEl.textContent = "(여러 영역 혼합 선택됨 — 2단계에서 기재 영역을 선택하세요)";
    }
  }

  function getSelectedPairs() {
    const student = getSelectedStudentObj();
    const selected = getSelectedSubmissions(student);
    return selected.map((sub) => {
      const customName = (ui.customCompetencyBySub[sub.id] || "").trim();
      if (customName) {
        return {
          submission: sub,
          competency: {
            id: "custom",
            name: customName,
            reason: "교사 직접 입력 역량",
            clauseAngle: `${attachEulReul(customName)} 중심으로 발휘함.`
          }
        };
      }
      const options = ui.competencyOptionsBySub[sub.id] || [];
      const chosenId = ui.selectedCompetencyBySub[sub.id];
      const competency = options.find((o) => o.id === chosenId) || null;
      return { submission: sub, competency };
    });
  }

  function renderSelectedPairsSummary() {
    const box = document.getElementById("selectedPairSummary");
    const badge = document.getElementById("competencyModeBadge");
    const genBtn = document.getElementById("generateDraftBtn");
    const pairs = getSelectedPairs();

    if (ui.competencySource === "gemini") {
      badge.className = "mode-indicator-tag is-gemini";
      badge.textContent = "Gemini AI 분석 결과";
    } else if (ui.competencySource === "builtin") {
      badge.className = "mode-indicator-tag is-builtin";
      badge.textContent = "내장 AI 체험 분석";
    } else {
      badge.className = "mode-indicator-tag";
      badge.textContent = "대기 중";
    }

    if (pairs.length === 0) {
      box.innerHTML = "1단계에서 활동을 선택하고 각 활동마다 강조할 역량을 골라주세요.";
      genBtn.disabled = true;
      return;
    }

    const allReady = pairs.every((p) => p.competency !== null);
    box.innerHTML = pairs
      .map(({ submission, competency }) => {
        return `
          <div class="pair-summary-item">
            <span><strong>[${AREA_META[submission.area]?.label}]</strong> ${escapeHtml(submission.activityTitle)}</span>
            ${
              competency
                ? `<span class="pair-summary-comp">강조 역량: ${escapeHtml(competency.name)}</span>`
                : `<span class="pair-summary-comp is-missing">역량 미선택 (위 카드에서 선택)</span>`
            }
          </div>
        `;
      })
      .join("");

    genBtn.disabled = !allReady || ui.isGenerating;
  }

  async function runSingleActivityAnalysis(sub) {
    if (!sub) return;
    if (ui.analyzingSubIds.size > 0) {
      showToast("다른 활동의 AI 역량을 분석 중입니다. 잠시만 기다려 주세요.", "warning");
      return;
    }

    ui.analyzingSubIds.add(sub.id);
    renderTeacherWorkspace();

    const apiKey = getActiveApiKey();
    const model = getActiveModel();

    try {
      const result = await analyzeCompetenciesPerActivity({
        submissions: [sub],
        apiKey,
        model
      });
      Object.entries(result.bySubmissionId).forEach(([subId, opts]) => {
        ui.competencyOptionsBySub[subId] = opts;
        if (!ui.selectedCompetencyBySub[subId] && opts.length > 0) {
          ui.selectedCompetencyBySub[subId] = opts[0].id;
        }
      });
      ui.competencySource = result.source;
      showToast(
        result.source === "gemini"
          ? `'${sub.activityTitle}' 역량 옵션을 Gemini AI로 분석했습니다.`
          : `'${sub.activityTitle}' 역량 옵션을 내장 AI로 분석했습니다.`,
        "success"
      );
    } catch (err) {
      const fallback = await analyzeCompetenciesPerActivity({
        submissions: [sub],
        apiKey: "",
        model
      });
      Object.entries(fallback.bySubmissionId).forEach(([subId, opts]) => {
        ui.competencyOptionsBySub[subId] = opts;
        if (!ui.selectedCompetencyBySub[subId] && opts.length > 0) {
          ui.selectedCompetencyBySub[subId] = opts[0].id;
        }
      });
      ui.competencySource = "builtin";
      showToast(`${err.message} — 내장 AI 모드로 대신 추천했습니다.`, "warning");
    } finally {
      ui.analyzingSubIds.delete(sub.id);
      renderTeacherWorkspace();
    }
  }

  function updateDraftStatsAndGuardrails() {
    const text = document.getElementById("draftOutputTextarea").value;
    const targetArea = document.getElementById("draftTargetAreaSelect").value;
    const limitBytes = AREA_META[targetArea]?.neisLimitBytes || 1500;

    const stats = calculateNeisStats(text);
    const meter = document.getElementById("byteMeter");
    document.getElementById("charCountText").textContent = `${stats.charCount}자 (공백제외 ${stats.charCountNoSpace}자)`;
    document.getElementById("byteCountText").textContent = `${stats.bytes} / ${limitBytes} Byte`;
    meter.classList.toggle("is-warning", stats.bytes > limitBytes);

    const hasContent = Boolean(text.trim());
    document.getElementById("copyDraftBtn").disabled = !hasContent;
    document.getElementById("saveDraftBtn").disabled = !hasContent;

    const warnings = checkSaengibuGuardrails(text, state.guide);
    const guardrailBox = document.getElementById("draftGuardrailNotice");
    if (warnings.length > 0) {
      guardrailBox.classList.remove("is-hidden");
      guardrailBox.innerHTML = `<strong>기재 유의사항 점검:</strong> ${warnings.map(escapeHtml).join(" / ")}`;
    } else {
      guardrailBox.classList.add("is-hidden");
      guardrailBox.textContent = "";
    }
  }

  async function handleGenerateDraft() {
    const student = getSelectedStudentObj();
    const pairs = getSelectedPairs();
    if (!student || pairs.length === 0 || pairs.some((p) => !p.competency)) {
      showToast("선택한 모든 활동의 강조 역량을 먼저 지정해 주세요.", "warning");
      return;
    }

    const targetArea = document.getElementById("draftTargetAreaSelect").value;
    const lengthMode = document.getElementById("draftLengthSelect").value;
    const teacherMemo = document.getElementById("teacherMemoInput").value.trim();

    const genBtn = document.getElementById("generateDraftBtn");
    const regenBtn = document.getElementById("regenerateDraftBtn");
    ui.isGenerating = true;
    genBtn.disabled = true;
    regenBtn.disabled = true;
    genBtn.innerHTML = `<span class="spinner"></span> 생기부 초안 작성 중...`;

    const noticeBar = document.getElementById("draftNoticeBar");
    const pairSummaryLabel = pairs
      .map((p) => `${p.submission.activityTitle}(${p.competency.name})`)
      .join(" · ");

    try {
      const result = await generateSaengibuDraft({
        pairs,
        targetArea,
        lengthMode,
        teacherMemo,
        guide: state.guide,
        apiKey: getActiveApiKey(),
        model: getActiveModel()
      });

      document.getElementById("draftOutputTextarea").value = result.text;
      noticeBar.classList.remove("is-hidden");
      if (result.source === "gemini") {
        noticeBar.textContent = `반영 내역: ${pairSummaryLabel} (Gemini AI 생성)`;
        updateDraftStatsAndGuardrails();
        showToast("활동별 역량을 반영한 생기부 초안이 작성되었습니다.", "success");
      } else {
        noticeBar.textContent = `반영 내역: ${pairSummaryLabel} · 내장 보조 모드로 임시 초안이 작성되었습니다. [초안 복사] 또는 [AI 프롬프트 복사]를 눌러 외부 AI(ChatGPT·Gemini 등)에서 다듬어 보시는 것을 권장합니다.`;
        updateDraftStatsAndGuardrails();
        showToast("내장 모드로 임시 초안을 작성했습니다. 외부 AI에서 다듬어 보세요!", "warning");
      }
    } catch (err) {
      const fallback = await generateSaengibuDraft({
        pairs,
        targetArea,
        lengthMode,
        teacherMemo,
        guide: state.guide,
        apiKey: "",
        model: getActiveModel()
      });
      document.getElementById("draftOutputTextarea").value = fallback.text;
      noticeBar.classList.remove("is-hidden");
      noticeBar.textContent = `반영 내역: ${pairSummaryLabel} · Gemini 오류로 내장 보조 초안이 작성되었습니다. [초안 복사] 또는 [AI 프롬프트 복사]를 눌러 외부 AI(ChatGPT·Gemini 등)를 사용해 보세요.`;
      updateDraftStatsAndGuardrails();
      showToast(`${err.message} — 내장 초안을 복사해 다른 AI에서 다듬어 보세요.`, "warning");
    } finally {
      ui.isGenerating = false;
      genBtn.disabled = false;
      regenBtn.disabled = false;
      genBtn.textContent = "활동별 선택 역량으로 생기부 초안 작성하기";
    }
  }

  function handleSaveDraft() {
    const student = getSelectedStudentObj();
    const text = document.getElementById("draftOutputTextarea").value.trim();
    if (!student || !text) return;

    const targetArea = document.getElementById("draftTargetAreaSelect").value;
    const pairs = getSelectedPairs();
    const compSummary =
      pairs.length > 0
        ? pairs.map((p) => p.competency?.name).filter(Boolean).join(" / ")
        : "교사 직접 작성";

    const draftItem = {
      id: uid("draft"),
      studentKey: student.key,
      studentId: student.studentId,
      studentName: student.studentName,
      area: targetArea,
      competencyName: compSummary,
      activityTitles: pairs.map((p) => p.submission.activityTitle),
      text,
      updatedAt: new Date().toISOString()
    };

    state.drafts.unshift(draftItem);
    saveState();
    renderTeacherView();
    showToast(`${student.studentName} 학생의 ${AREA_META[targetArea].label} 초안이 저장되었습니다.`, "success");

    if (state.settings.gasUrl) {
      postToGas("saveDraft", draftItem).catch(() => {});
    }
  }

  function renderSavedDrafts(savedDrafts) {
    const section = document.getElementById("savedDraftsSection");
    const listEl = document.getElementById("savedDraftsList");

    if (!savedDrafts || savedDrafts.length === 0) {
      section.classList.add("is-hidden");
      listEl.innerHTML = "";
      return;
    }

    section.classList.remove("is-hidden");
    listEl.innerHTML = savedDrafts
      .map((d) => {
        const stats = calculateNeisStats(d.text);
        const dateStr = d.updatedAt ? d.updatedAt.slice(0, 10) : "";
        return `
          <div class="saved-draft-card">
            <div class="saved-draft-top">
              <div class="saved-draft-meta">
                <span class="area-badge ${d.area}">${AREA_META[d.area]?.label || d.area}</span>
                <strong>${escapeHtml(d.competencyName)}</strong>
                <span>· ${stats.charCount}자 / ${stats.bytes} Byte · ${dateStr}</span>
              </div>
              <div class="catalog-item-actions">
                <button type="button" class="btn btn-outline btn-xs" data-load-draft="${escapeHtml(d.id)}">편집창에 불러오기</button>
                <button type="button" class="btn btn-outline btn-xs" data-copy-draft="${escapeHtml(d.id)}">복사</button>
                <button type="button" class="btn btn-danger-outline btn-xs" data-delete-draft="${escapeHtml(d.id)}">삭제</button>
              </div>
            </div>
            <p class="saved-draft-text">${escapeHtml(d.text)}</p>
          </div>
        `;
      })
      .join("");
  }

  function renderTeacherView() {
    renderTeacherStudentList();
    renderTeacherWorkspace();
    updateDraftStatsAndGuardrails();
  }

  // ==================== 3. Admin Activity Catalog View (Class-based) ====================
  function renderAdminCatalog() {
    document.querySelectorAll("#adminClassTabs .class-tab").forEach((tab) => {
      tab.classList.toggle("is-active", Number(tab.dataset.classNum) === ui.adminClassNum);
    });
    document.getElementById("adminAddBtnClassLabel").textContent = `${ui.adminClassNum}반`;

    const classActivities = state.activities.filter((a) => a.classNum === ui.adminClassNum);
    const autonomyList = classActivities.filter((a) => a.area === "autonomy");
    const careerList = classActivities.filter((a) => a.area === "career");
    const otherList = classActivities.filter((a) => a.area === "other");

    document.getElementById("autonomyCatalogCount").textContent = `${autonomyList.length}개`;
    document.getElementById("careerCatalogCount").textContent = `${careerList.length}개`;
    document.getElementById("otherCatalogCount").textContent = `${otherList.length}개`;

    const renderList = (items) => {
      if (items.length === 0) {
        return `<div class="muted-text">이 반에 등록된 활동이 없습니다.</div>`;
      }
      return items
        .map((act) => {
          const isStudent = act.origin === "student";
          return `
            <div class="catalog-item">
              <div>
                <div class="catalog-item-title">
                  <span>${escapeHtml(act.title)}</span>
                  <span class="origin-tag ${isStudent ? "student" : "teacher"}">${
                    isStudent ? `학생 추가(${escapeHtml(act.createdBy || "학생")})` : "교사 지정"
                  }</span>
                </div>
                <div class="catalog-item-desc">${escapeHtml(act.period || "시기 미지정")}${
                  act.description ? " · " + escapeHtml(act.description) : ""
                }</div>
              </div>
              <div class="catalog-item-actions">
                ${
                  isStudent
                    ? `<button type="button" class="btn btn-outline btn-xs" data-promote-act="${escapeHtml(
                        act.id
                      )}">지정 승격</button>`
                    : ""
                }
                <button type="button" class="btn btn-danger-outline btn-xs" data-delete-act="${escapeHtml(
                  act.id
                )}">삭제</button>
              </div>
            </div>
          `;
        })
        .join("");
    };

    document.getElementById("autonomyCatalogList").innerHTML = renderList(autonomyList);
    document.getElementById("careerCatalogList").innerHTML = renderList(careerList);
    document.getElementById("otherCatalogList").innerHTML = renderList(otherList);
  }

  async function handleAdminAddActivity(e) {
    e.preventDefault();
    const area = document.getElementById("adminActivityArea").value;
    const title = document.getElementById("adminActivityTitle").value.trim();
    const period = document.getElementById("adminActivityPeriod").value.trim();
    const description = document.getElementById("adminActivityDesc").value.trim();

    if (!title) return;

    const newAct = {
      id: uid("act-t"),
      classNum: ui.adminClassNum,
      area,
      title,
      period: period || "수시",
      description,
      origin: "teacher",
      createdBy: "교사"
    };

    state.activities.push(newAct);
    saveState();

    document.getElementById("adminActivityTitle").value = "";
    document.getElementById("adminActivityPeriod").value = "";
    document.getElementById("adminActivityDesc").value = "";

    renderAdminCatalog();
    showToast(`${ui.adminClassNum}반 ${AREA_META[area].label} 목록에 '${title}' 활동이 추가되었습니다.`, "success");

    if (state.settings.gasUrl) {
      postToGas("addActivity", newAct).catch(() => {});
    }
  }

  // ==================== 4. Settings & Backup Modal ====================
  function openSettingsModal() {
    const teacher = getCurrentTeacher();
    const infoEl = document.getElementById("settingsTeacherInfo");
    const apiInput = document.getElementById("geminiApiKeyInput");
    const modelSel = document.getElementById("geminiModelSelect");
    const saveAiBtn = document.getElementById("saveAiSettingsBtn");
    const clearAiBtn = document.getElementById("clearAiKeyBtn");

    if (teacher) {
      infoEl.textContent = `현재 로그인: ${teacher.name} (${teacher.username}) — 저장 시 내 계정의 API 키가 갱신됩니다.`;
      apiInput.value = teacher.apiKey || "";
      apiInput.disabled = false;
      modelSel.value = normalizeGeminiModel(teacher.model);
      modelSel.disabled = false;
      saveAiBtn.disabled = false;
      clearAiBtn.disabled = false;
    } else {
      infoEl.textContent = "교사 로그인 후 본인의 Gemini API 키를 수정할 수 있습니다.";
      apiInput.value = "";
      apiInput.disabled = true;
      modelSel.disabled = true;
      saveAiBtn.disabled = true;
      clearAiBtn.disabled = true;
    }

    const isSheetAdmin = teacher?.username === "tony3120";
    const gasInput = document.getElementById("gasUrlInput");
    const saveGasBtn = document.getElementById("saveSecuritySyncBtn");
    const gasHint = document.getElementById("gasUrlAdminHint");

    gasInput.value = state.settings.gasUrl || "";
    gasInput.readOnly = !isSheetAdmin;
    gasInput.disabled = !isSheetAdmin;
    saveGasBtn.classList.toggle("is-hidden", !isSheetAdmin);
    gasHint.textContent = isSheetAdmin
      ? "관리자(tony3120) 계정으로 로그인되어 시트 URL·JSON 백업을 사용할 수 있습니다."
      : "공용 구글 시트 URL이 연결되어 있습니다. (URL 수정 및 JSON 백업은 관리자 tony3120만 가능)";

    document.getElementById("exportJsonBtn").classList.toggle("is-hidden", !isSheetAdmin);
    document.getElementById("importJsonLabel").classList.toggle("is-hidden", !isSheetAdmin);

    document.getElementById("settingsModal").classList.remove("is-hidden");
  }

  function closeSettingsModal() {
    document.getElementById("settingsModal").classList.add("is-hidden");
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    const csvEscape = (val) => `"${String(val || "").replace(/"/g, '""')}"`;
    const rows = [
      ["구분", "학번", "이름", "반", "영역", "활동명/강조역량", "시기", "역할", "내용/생기부초안", "작성일"]
    ];

    state.submissions.forEach((s) => {
      rows.push([
        "학생활동",
        s.studentId,
        s.studentName,
        s.classNum ? `${s.classNum}반` : "",
        AREA_META[s.area]?.label || s.area,
        s.activityTitle,
        s.period,
        s.role,
        `[동기] ${s.motivation} / [내용] ${s.content} / [성찰] ${s.reflection}`,
        (s.createdAt || "").slice(0, 10)
      ]);
    });

    state.drafts.forEach((d) => {
      rows.push([
        "생기부초안",
        d.studentId,
        d.studentName,
        "",
        AREA_META[d.area]?.label || d.area,
        d.competencyName,
        "",
        (d.activityTitles || []).join(", "),
        d.text,
        (d.updatedAt || "").slice(0, 10)
      ]);
    });

    const csvBody = "\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
    downloadFile(
      `changche-records-${new Date().toISOString().slice(0, 10)}.csv`,
      csvBody,
      "text/csv;charset=utf-8;"
    );
    showToast("CSV 파일이 다운로드되었습니다.", "success");
  }

  function exportJson() {
    if (getCurrentTeacher()?.username !== "tony3120") {
      showToast("JSON 백업은 관리자(tony3120) 계정만 사용할 수 있습니다.", "warning");
      return;
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      activities: state.activities,
      submissions: state.submissions,
      drafts: state.drafts
    };
    downloadFile(
      `changche-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      "application/json"
    );
    showToast("JSON 백업 파일이 저장되었습니다.", "success");
  }

  function handleImportJson(e) {
    if (getCurrentTeacher()?.username !== "tony3120") {
      showToast("JSON 백업 불러오기는 관리자(tony3120) 계정만 사용할 수 있습니다.", "warning");
      e.target.value = "";
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        if (!Array.isArray(parsed.activities) || !Array.isArray(parsed.submissions)) {
          throw new Error("올바른 백업 파일 형식이 아닙니다.");
        }
        state.activities = parsed.activities;
        state.submissions = parsed.submissions;
        state.drafts = Array.isArray(parsed.drafts) ? parsed.drafts : [];
        saveState();
        ui.selectedSubmissionIds.clear();
        ui.competencyOptionsBySub = {};
        ui.selectedCompetencyBySub = {};
        switchMode(ui.mode);
        closeSettingsModal();
        showToast("백업 데이터를 성공적으로 불러왔습니다.", "success");
      } catch (err) {
        showToast(err.message || "파일을 읽는 중 오류가 발생했습니다.", "warning");
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file, "utf-8");
  }

  // ==================== 5. Detail Modal & Saengibu Guide Modal ====================
  function openSubmissionDetailModal(subId) {
    const st = getSelectedStudentObj();
    const sub = st?.submissions.find((s) => s.id === subId);
    if (!sub) return;

    ui.detailModalSubId = sub.id;
    document.getElementById("detailModalTitle").textContent = sub.activityTitle;
    document.getElementById("detailModalMeta").textContent = `${st.studentId} ${st.studentName} · ${
      AREA_META[sub.area]?.label || sub.area
    } · ${sub.period || "시기 미기재"}`;

    document.getElementById("detailModalBody").innerHTML = `
      <div class="detail-section">
        <div class="detail-section-label">내가 맡은 역할</div>
        <p class="detail-section-text">${escapeHtml(sub.role || "미기재")}</p>
      </div>
      <div class="detail-section">
        <div class="detail-section-label">활동 동기 및 목표</div>
        <p class="detail-section-text">${escapeHtml(sub.motivation)}</p>
      </div>
      <div class="detail-section">
        <div class="detail-section-label">구체적인 활동 내용 및 나의 노력</div>
        <p class="detail-section-text">${escapeHtml(sub.content)}</p>
      </div>
      <div class="detail-section">
        <div class="detail-section-label">배우고 느낀 점 및 이후 변화·후속 계획</div>
        <p class="detail-section-text">${escapeHtml(sub.reflection)}</p>
      </div>
    `;

    const isSelected = ui.selectedSubmissionIds.has(sub.id);
    document.getElementById("detailModalToggleSelectBtn").textContent = isSelected
      ? "이 활동 선택 해제"
      : "이 활동 선택하기";
    document.getElementById("submissionDetailModal").classList.remove("is-hidden");
  }

  function closeSubmissionDetailModal() {
    ui.detailModalSubId = null;
    document.getElementById("submissionDetailModal").classList.add("is-hidden");
  }

  function openGuideModal() {
    document.getElementById("guideTitleInput").value = state.guide?.title || "";
    document.getElementById("guideTextInput").value = state.guide?.text || "";
    document.getElementById("guideForbiddenInput").value = state.guide?.forbiddenWords || "";
    document.getElementById("guideModal").classList.remove("is-hidden");
  }

  function closeGuideModal() {
    document.getElementById("guideModal").classList.add("is-hidden");
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) {
        resolve();
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error("PDF 분석 라이브러리를 불러오지 못했습니다."));
      document.head.appendChild(s);
    });
  }

  async function extractTextFromPdf(arrayBuffer) {
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
    if (!global.pdfjsLib) throw new Error("PDF 분석 도구를 사용할 수 없습니다.");
    global.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const pdf = await global.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((it) => it.str).join(" "));
    }
    return pages.join("\n\n").trim();
  }

  async function handleGuideFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop().toLowerCase();
    try {
      if (["txt", "md", "csv"].includes(ext)) {
        const text = await file.text();
        document.getElementById("guideTitleInput").value = file.name.replace(/\.[^.]+$/, "");
        document.getElementById("guideTextInput").value = text.trim();
        showToast("가이드 텍스트 파일을 불러왔습니다. [가이드 저장 및 적용]을 눌러주세요.", "success");
      } else if (ext === "pdf") {
        showToast("PDF 파일에서 텍스트를 추출하는 중입니다...");
        const buf = await file.arrayBuffer();
        const extracted = await extractTextFromPdf(buf);
        if (!extracted) {
          throw new Error("스캔된 이미지 PDF이거나 텍스트를 추출할 수 없습니다. 본문을 복사해 붙여넣어 주세요.");
        }
        document.getElementById("guideTitleInput").value = file.name.replace(/\.[^.]+$/, "");
        document.getElementById("guideTextInput").value = extracted;
        showToast("PDF 가이드 내용을 추출했습니다. 내용을 확인한 뒤 [가이드 저장 및 적용]을 눌러주세요.", "success");
      } else {
        showToast(
          "HWP/DOCX 문서는 브라우저에서 직접 읽을 수 없습니다. 문서를 열어 전체 복사(Ctrl+A, Ctrl+C) 후 아래 입력창에 붙여넣어 주세요.",
          "warning"
        );
      }
    } catch (err) {
      showToast(err.message || "파일을 처리하는 중 오류가 발생했습니다.", "warning");
    } finally {
      e.target.value = "";
    }
  }

  // ==================== Event Wiring ====================
  function bindEvents() {
    // Top mode switch
    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchMode(btn.dataset.mode));
    });

    // Student Auth (Login / Register / Logout)
    document.querySelectorAll(".student-auth-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchStudentAuthTab(tab.dataset.studentAuthTab));
    });

    document.getElementById("studentLoginForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const studentId = document.getElementById("stuLoginIdInput").value.trim();
      const pw = document.getElementById("stuLoginPwInput").value;
      const stu = state.students.find(
        (s) => s.studentId === studentId && s.passwordHash === hashPassword(pw)
      );
      if (!stu) {
        showToast("학번 또는 비밀번호가 일치하지 않습니다.", "warning");
        return;
      }
      ui.currentStudentAccountId = stu.id;
      persistSessionStudentId(stu.id);
      document.getElementById("stuLoginPwInput").value = "";
      clearStudentActivityInputs();
      renderStudentView();
      showToast(`${stu.studentId} ${stu.name} 학생으로 로그인했습니다.`, "success");
    });

    document.getElementById("studentRegisterForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const studentId = document.getElementById("stuRegIdInput").value.trim();
      const name = document.getElementById("stuRegNameInput").value.trim();
      const pw = document.getElementById("stuRegPwInput").value;
      const pwConfirm = document.getElementById("stuRegPwConfirmInput").value;

      if (!studentId || !name) {
        showToast("학번과 이름을 모두 입력해 주세요.", "warning");
        return;
      }
      if (pw.length < 4) {
        showToast("비밀번호는 4자 이상으로 설정해 주세요.", "warning");
        return;
      }
      if (pw !== pwConfirm) {
        showToast("비밀번호 확인이 일치하지 않습니다.", "warning");
        return;
      }
      if (state.students.some((s) => s.studentId === studentId)) {
        showToast("이미 가입된 학번입니다. 로그인 탭에서 로그인해 주세요.", "warning");
        return;
      }

      const newStudent = {
        id: uid("stu"),
        studentId,
        name,
        classNum: parseClassFromStudentId(studentId) || null,
        passwordHash: hashPassword(pw),
        createdAt: new Date().toISOString()
      };
      state.students.push(newStudent);
      saveState();

      ui.currentStudentAccountId = newStudent.id;
      persistSessionStudentId(newStudent.id);
      document.getElementById("studentRegisterForm").reset();
      clearStudentActivityInputs();
      renderStudentView();
      showToast(`${studentId} ${name} 학생 가입 및 로그인이 완료되었습니다.`, "success");

      if (state.settings.gasUrl) {
        postToGas("registerStudent", newStudent).catch(() => {});
      }
    });

    document.getElementById("logoutStudentBtn").addEventListener("click", () => {
      ui.currentStudentAccountId = null;
      persistSessionStudentId(null);
      clearStudentActivityInputs();
      renderStudentView();
      showToast("학생 계정에서 로그아웃했습니다.");
    });

    // Student area tabs
    document.querySelectorAll(".area-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        ui.studentArea = tab.dataset.area;
        ui.selectedStudentActivityId = null;
        document.getElementById("customActivityBox").classList.add("is-hidden");
        renderStudentView();
      });
    });

    // Student ID change -> re-sort activities by detected class
    document.getElementById("studentIdInput").addEventListener("input", renderStudentAreaActivities);

    // Student activity selection
    document.getElementById("studentActivityGrid").addEventListener("click", (e) => {
      const card = e.target.closest("[data-act-id]");
      if (!card) return;
      ui.selectedStudentActivityId = card.dataset.actId;
      renderStudentAreaActivities();
    });

    // Student custom activity toggle & add
    document.getElementById("toggleCustomActivityBtn").addEventListener("click", () => {
      const box = document.getElementById("customActivityBox");
      box.classList.toggle("is-hidden");
      if (!box.classList.contains("is-hidden")) {
        document.getElementById("customActivityTitleInput").focus();
      }
    });
    document.getElementById("cancelCustomActivityBtn").addEventListener("click", () => {
      document.getElementById("customActivityBox").classList.add("is-hidden");
    });
    document.getElementById("addCustomActivityBtn").addEventListener("click", handleAddCustomActivity);

    document.getElementById("studentForm").addEventListener("submit", handleStudentFormSubmit);
    document.getElementById("saveStudentDraftBtn").addEventListener("click", () => saveStudentSubmission("draft"));
    document.getElementById("cancelEditSubBtn").addEventListener("click", () => {
      clearStudentActivityInputs();
      renderStudentView();
      showToast("새 활동 작성 모드로 전환했습니다.");
    });
    document.getElementById("resetStudentFormBtn").addEventListener("click", (e) => {
      e.preventDefault();
      clearStudentActivityInputs();
      renderStudentView();
    });
    document.getElementById("fillStudentSampleBtn").addEventListener("click", fillStudentSample);

    document.getElementById("myStudentRecordsList").addEventListener("click", (e) => {
      const student = getCurrentStudent();
      if (!student) return;

      const editBtn = e.target.closest("[data-edit-my-sub]");
      if (editBtn) {
        const sub = state.submissions.find(
          (s) => s.id === editBtn.dataset.editMySub && s.studentId === student.studentId
        );
        if (sub) {
          loadSubmissionIntoStudentForm(sub);
          showToast(`'${sub.activityTitle}' 기록을 불러왔습니다.`);
        }
        return;
      }

      const delBtn = e.target.closest("[data-delete-my-sub]");
      if (delBtn) {
        const sub = state.submissions.find(
          (s) => s.id === delBtn.dataset.deleteMySub && s.studentId === student.studentId
        );
        if (!sub) return;
        if (!confirm(`'${sub.activityTitle}' 기록을 정말 삭제할까요?`)) return;
        state.submissions = state.submissions.filter((s) => s.id !== sub.id);
        if (ui.editingStudentSubId === sub.id) {
          clearStudentActivityInputs();
        }
        saveState();
        renderStudentView();
        showToast("작성한 활동 기록을 삭제했습니다.");
      }
    });

    // Teacher class filter, search & area filter
    document.getElementById("teacherClassFilter").addEventListener("change", (e) => {
      ui.teacherClassFilter = e.target.value;
      renderTeacherView();
    });

    document.getElementById("teacherStudentSearch").addEventListener("input", (e) => {
      ui.teacherSearchQuery = e.target.value.trim();
      renderTeacherView();
    });

    document.querySelectorAll("[data-area-filter]").forEach((chip) => {
      chip.addEventListener("click", () => {
        ui.teacherAreaFilter = chip.dataset.areaFilter;
        document.querySelectorAll("[data-area-filter]").forEach((c) => {
          c.classList.toggle("is-active", c.dataset.areaFilter === ui.teacherAreaFilter);
        });
        renderTeacherView();
      });
    });

    // Teacher student selection
    document.getElementById("teacherStudentList").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-student-key]");
      if (!btn) return;
      ui.selectedStudentKey = btn.dataset.studentKey;
      ui.selectedSubmissionIds.clear();
      document.getElementById("draftOutputTextarea").value = "";
      document.getElementById("draftNoticeBar").classList.add("is-hidden");
      renderTeacherView();
    });

    // Teacher STEP 1: card selection, detail modal, single activity AI analyze, per-activity competency picking
    document.getElementById("teacherActivitiesContainer").addEventListener("click", (e) => {
      const detailBtn = e.target.closest("[data-detail-sub]");
      if (detailBtn) {
        openSubmissionDetailModal(detailBtn.dataset.detailSub);
        return;
      }

      const singleAnalyzeBtn = e.target.closest("[data-analyze-single]");
      if (singleAnalyzeBtn) {
        const subId = singleAnalyzeBtn.dataset.analyzeSingle;
        const st = getSelectedStudentObj();
        const sub = st?.submissions.find((s) => s.id === subId);
        if (sub) {
          ui.selectedSubmissionIds.add(sub.id);
          runSingleActivityAnalysis(sub);
        }
        return;
      }

      const pickCompBtn = e.target.closest("[data-pick-comp-sub]");
      if (pickCompBtn) {
        const subId = pickCompBtn.dataset.pickCompSub;
        const optId = pickCompBtn.dataset.pickCompId;
        ui.selectedSubmissionIds.add(subId);
        delete ui.customCompetencyBySub[subId];
        ui.selectedCompetencyBySub[subId] = optId;
        renderTeacherWorkspace();
        return;
      }

      // 요약 영역이나 역량 선택 영역 빈 곳 클릭 시 카드 체크박스 토글 방지
      if (e.target.closest(".per-act-comp-box") || e.target.closest(".submission-summary-row")) {
        return;
      }

      const card = e.target.closest("[data-sub-card]");
      if (!card) return;
      const subId = card.dataset.subCard;
      if (ui.selectedSubmissionIds.has(subId)) {
        ui.selectedSubmissionIds.delete(subId);
      } else {
        ui.selectedSubmissionIds.add(subId);
      }
      renderTeacherWorkspace();
    });

    document.getElementById("teacherActivitiesContainer").addEventListener("input", (e) => {
      const directInput = e.target.closest("[data-direct-comp-sub]");
      if (!directInput) return;
      const subId = directInput.dataset.directCompSub;
      const val = directInput.value;
      ui.customCompetencyBySub[subId] = val;
      if (val.trim()) {
        delete ui.selectedCompetencyBySub[subId];
        ui.selectedSubmissionIds.add(subId);
        const card = directInput.closest("[data-sub-card]");
        if (card) {
          card.classList.add("is-checked");
          const cb = card.querySelector("[data-sub-checkbox]");
          if (cb) cb.checked = true;
          card.querySelectorAll(".per-act-comp-option.is-selected").forEach((b) => b.classList.remove("is-selected"));
        }
      }
      updateTeacherSelectionSummary();
      renderSelectedPairsSummary();
    });

    document.getElementById("teacherActivitiesContainer").addEventListener("change", (e) => {
      const cb = e.target.closest("[data-sub-checkbox]");
      if (!cb) return;
      const subId = cb.dataset.subCheckbox;
      if (cb.checked) {
        ui.selectedSubmissionIds.add(subId);
      } else {
        ui.selectedSubmissionIds.delete(subId);
      }
      renderTeacherWorkspace();
    });

    document.getElementById("selectAutonomyOnlyBtn").addEventListener("click", () => {
      const st = getSelectedStudentObj();
      if (!st) return;
      ui.selectedSubmissionIds.clear();
      st.submissions.filter((s) => s.area === "autonomy").forEach((s) => ui.selectedSubmissionIds.add(s.id));
      renderTeacherWorkspace();
    });

    document.getElementById("selectCareerOnlyBtn").addEventListener("click", () => {
      const st = getSelectedStudentObj();
      if (!st) return;
      ui.selectedSubmissionIds.clear();
      st.submissions.filter((s) => s.area === "career").forEach((s) => ui.selectedSubmissionIds.add(s.id));
      renderTeacherWorkspace();
    });

    document.getElementById("selectOtherOnlyBtn").addEventListener("click", () => {
      const st = getSelectedStudentObj();
      if (!st) return;
      ui.selectedSubmissionIds.clear();
      st.submissions.filter((s) => s.area === "other").forEach((s) => ui.selectedSubmissionIds.add(s.id));
      renderTeacherWorkspace();
    });

    document.getElementById("clearSelectedActivitiesBtn").addEventListener("click", () => {
      ui.selectedSubmissionIds.clear();
      renderTeacherWorkspace();
    });

    // Teacher Auth (Login / Register / Logout)
    document.querySelectorAll(".auth-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchAuthTab(tab.dataset.authTab));
    });

    document.getElementById("teacherLoginForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const username = document.getElementById("loginUsernameInput").value.trim();
      const password = document.getElementById("loginPasswordInput").value;
      const teacher = state.teachers.find(
        (t) => t.username === username && t.passwordHash === hashPassword(password)
      );

      if (!teacher) {
        showToast("아이디 또는 비밀번호가 일치하지 않습니다.", "warning");
        return;
      }

      ui.currentTeacherId = teacher.id;
      persistSessionTeacherId(teacher.id);
      document.getElementById("loginPasswordInput").value = "";
      updateAiStatusUI();
      switchMode(ui.mode === "student" ? "teacher" : ui.mode);
      showToast(`${teacher.name}으로 로그인했습니다.`, "success");
    });

    document.getElementById("teacherRegisterForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("regNameInput").value.trim();
      const username = document.getElementById("regUsernameInput").value.trim();
      const pw = document.getElementById("regPasswordInput").value;
      const pwConfirm = document.getElementById("regPasswordConfirmInput").value;
      const apiKey = document.getElementById("regApiKeyInput").value.trim();
      const model = document.getElementById("regModelSelect").value;

      if (!name || !username) {
        showToast("성함과 아이디를 모두 입력해 주세요.", "warning");
        return;
      }
      if (pw.length < 4) {
        showToast("비밀번호는 4자 이상으로 설정해 주세요.", "warning");
        return;
      }
      if (pw !== pwConfirm) {
        showToast("비밀번호 확인이 일치하지 않습니다.", "warning");
        return;
      }
      if (state.teachers.some((t) => t.username === username)) {
        showToast("이미 사용 중인 아이디입니다. 다른 아이디를 입력해 주세요.", "warning");
        return;
      }

      const newTeacher = {
        id: uid("tch"),
        name,
        username,
        passwordHash: hashPassword(pw),
        apiKey,
        model,
        createdAt: new Date().toISOString()
      };

      state.teachers.push(newTeacher);
      saveState();

      ui.currentTeacherId = newTeacher.id;
      persistSessionTeacherId(newTeacher.id);
      document.getElementById("teacherRegisterForm").reset();
      updateAiStatusUI();
      switchMode(ui.mode === "student" ? "teacher" : ui.mode);
      showToast(`${name} 계정 가입 및 로그인이 완료되었습니다.`, "success");

      if (state.settings.gasUrl) {
        postToGas("registerTeacher", newTeacher).catch(() => {});
      }
    });

    document.getElementById("logoutTeacherBtn").addEventListener("click", () => {
      ui.currentTeacherId = null;
      persistSessionTeacherId(null);
      updateAiStatusUI();
      if (ui.mode !== "student") {
        switchMode(ui.mode);
      }
      showToast("로그아웃되었습니다.");
    });

    // Teacher STEP 2 & 3: generate, edit, copy, save draft
    document.getElementById("generateDraftBtn").addEventListener("click", handleGenerateDraft);
    document.getElementById("regenerateDraftBtn").addEventListener("click", handleGenerateDraft);
    document.getElementById("draftOutputTextarea").addEventListener("input", updateDraftStatsAndGuardrails);
    document.getElementById("draftTargetAreaSelect").addEventListener("change", updateDraftStatsAndGuardrails);

    document.getElementById("copyDraftBtn").addEventListener("click", async () => {
      const text = document.getElementById("draftOutputTextarea").value.trim();
      const ok = await copyToClipboard(text);
      showToast(ok ? "생기부 초안을 클립보드에 복사했습니다." : "복사에 실패했습니다.", ok ? "success" : "warning");
    });

    document.getElementById("copyPromptBtn").addEventListener("click", async () => {
      const pairs = getSelectedPairs();
      if (pairs.length === 0) {
        showToast("먼저 1단계에서 활동을 선택해 주세요.", "warning");
        return;
      }
      const fallbackPairs = pairs.map((p) => ({
        submission: p.submission,
        competency: p.competency || {
          name: "학생 활동의 핵심 역량",
          reason: "활동 기록을 바탕으로 강점 부각"
        }
      }));
      const prompt = buildExternalPrompt({
        pairs: fallbackPairs,
        targetArea: document.getElementById("draftTargetAreaSelect").value,
        lengthMode: document.getElementById("draftLengthSelect").value,
        teacherMemo: document.getElementById("teacherMemoInput").value.trim(),
        guide: state.guide
      });
      const ok = await copyToClipboard(prompt);
      showToast(ok ? "외부 AI용 프롬프트를 복사했습니다." : "프롬프트 복사에 실패했습니다.", ok ? "success" : "warning");
    });

    document.getElementById("saveDraftBtn").addEventListener("click", handleSaveDraft);

    document.getElementById("savedDraftsList").addEventListener("click", async (e) => {
      const loadBtn = e.target.closest("[data-load-draft]");
      if (loadBtn) {
        const draft = state.drafts.find((d) => d.id === loadBtn.dataset.loadDraft);
        if (draft) {
          document.getElementById("draftTargetAreaSelect").value = draft.area;
          document.getElementById("draftOutputTextarea").value = draft.text;
          const notice = document.getElementById("draftNoticeBar");
          notice.classList.remove("is-hidden");
          notice.textContent = `저장된 초안 불러옴 · 강조 역량: [${draft.competencyName}]`;
          updateDraftStatsAndGuardrails();
          showToast("저장된 초안을 편집창에 불러왔습니다.");
        }
        return;
      }

      const copyBtn = e.target.closest("[data-copy-draft]");
      if (copyBtn) {
        const draft = state.drafts.find((d) => d.id === copyBtn.dataset.copyDraft);
        if (draft && (await copyToClipboard(draft.text))) {
          showToast("저장된 초안을 복사했습니다.", "success");
        }
        return;
      }

      const delBtn = e.target.closest("[data-delete-draft]");
      if (delBtn) {
        state.drafts = state.drafts.filter((d) => d.id !== delBtn.dataset.deleteDraft);
        saveState();
        renderTeacherView();
        showToast("저장된 초안을 삭제했습니다.");
      }
    });

    document.getElementById("adminClassTabs").addEventListener("click", (e) => {
      const tab = e.target.closest("[data-class-num]");
      if (!tab) return;
      ui.adminClassNum = Number(tab.dataset.classNum);
      renderAdminCatalog();
    });

    document.getElementById("adminAddActivityForm").addEventListener("submit", handleAdminAddActivity);

    document.getElementById("activitiesView").addEventListener("click", (e) => {
      const promoteBtn = e.target.closest("[data-promote-act]");
      if (promoteBtn) {
        const act = state.activities.find((a) => a.id === promoteBtn.dataset.promoteAct);
        if (act) {
          act.origin = "teacher";
          act.createdBy = "교사";
          saveState();
          renderAdminCatalog();
          showToast(`'${act.title}' 활동을 교사 지정 목록으로 승격했습니다.`, "success");
        }
        return;
      }

      const delBtn = e.target.closest("[data-delete-act]");
      if (delBtn) {
        const targetAct = state.activities.find((a) => a.id === delBtn.dataset.deleteAct);
        const titleLabel = targetAct ? `'${targetAct.title}'` : "이";
        if (!confirm(`${titleLabel} 활동을 정말 삭제할까요? 삭제 후에는 되돌릴 수 없습니다.`)) return;
        state.activities = state.activities.filter((a) => a.id !== delBtn.dataset.deleteAct);
        saveState();
        renderAdminCatalog();
        showToast("활동 목록에서 삭제했습니다.");
      }
    });

    // Settings Modal
    document.getElementById("openSettingsBtn").addEventListener("click", openSettingsModal);
    document.getElementById("aiStatusPill").addEventListener("click", () => {
      if (!getCurrentTeacher()) {
        switchMode("teacher");
      } else {
        openSettingsModal();
      }
    });
    document.getElementById("closeSettingsModalBtn").addEventListener("click", closeSettingsModal);
    document.getElementById("settingsModal").addEventListener("click", (e) => {
      if (e.target.id === "settingsModal") closeSettingsModal();
    });

    document.getElementById("saveAiSettingsBtn").addEventListener("click", () => {
      const teacher = getCurrentTeacher();
      if (!teacher) {
        showToast("먼저 교사 로그인을 해주세요.", "warning");
        return;
      }
      teacher.apiKey = document.getElementById("geminiApiKeyInput").value.trim();
      teacher.model = document.getElementById("geminiModelSelect").value;
      saveState();
      updateAiStatusUI();
      showToast(
        teacher.apiKey ? `${teacher.name}의 Gemini API 설정이 저장되었습니다.` : "내장 AI 체험 모드로 설정되었습니다.",
        "success"
      );
      if (state.settings.gasUrl) {
        postToGas("updateTeacher", teacher).catch(() => {});
      }
    });

    document.getElementById("clearAiKeyBtn").addEventListener("click", () => {
      const teacher = getCurrentTeacher();
      if (!teacher) return;
      document.getElementById("geminiApiKeyInput").value = "";
      teacher.apiKey = "";
      saveState();
      updateAiStatusUI();
      showToast("API 키를 제거했습니다. 내장 AI 체험 모드로 동작합니다.");
      if (state.settings.gasUrl) {
        postToGas("updateTeacher", teacher).catch(() => {});
      }
    });

    document.getElementById("saveSecuritySyncBtn").addEventListener("click", () => {
      if (getCurrentTeacher()?.username !== "tony3120") {
        showToast("구글 시트 URL 수정은 관리자(tony3120) 계정만 가능합니다.", "warning");
        return;
      }
      state.settings.gasUrl = document.getElementById("gasUrlInput").value.trim();
      saveState();
      showToast("구글 시트 URL 설정을 저장했습니다.", "success");
    });

    document.getElementById("syncFromSheetBtn").addEventListener("click", syncFromGas);
    document.getElementById("exportCsvBtn").addEventListener("click", exportCsv);
    document.getElementById("exportJsonBtn").addEventListener("click", exportJson);
    document.getElementById("importJsonInput").addEventListener("change", handleImportJson);

    // Detail Modal events
    document.getElementById("closeDetailModalBtn").addEventListener("click", closeSubmissionDetailModal);
    document.getElementById("closeDetailModalFooterBtn").addEventListener("click", closeSubmissionDetailModal);
    document.getElementById("submissionDetailModal").addEventListener("click", (e) => {
      if (e.target.id === "submissionDetailModal") closeSubmissionDetailModal();
    });
    document.getElementById("detailModalToggleSelectBtn").addEventListener("click", () => {
      if (!ui.detailModalSubId) return;
      if (ui.selectedSubmissionIds.has(ui.detailModalSubId)) {
        ui.selectedSubmissionIds.delete(ui.detailModalSubId);
      } else {
        ui.selectedSubmissionIds.add(ui.detailModalSubId);
      }
      renderTeacherWorkspace();
      closeSubmissionDetailModal();
    });

    // Guide Modal events
    document.getElementById("openGuideModalBtn").addEventListener("click", openGuideModal);
    document.getElementById("closeGuideModalBtn").addEventListener("click", closeGuideModal);
    document.getElementById("guideModal").addEventListener("click", (e) => {
      if (e.target.id === "guideModal") closeGuideModal();
    });
    document.getElementById("guideFileInput").addEventListener("change", handleGuideFileUpload);
    document.getElementById("resetDefaultGuideBtn").addEventListener("click", () => {
      document.getElementById("guideTitleInput").value = DEFAULT_GUIDE.title;
      document.getElementById("guideTextInput").value = DEFAULT_GUIDE.text;
      document.getElementById("guideForbiddenInput").value = DEFAULT_GUIDE.forbiddenWords;
      showToast("기본 교육부 가이드를 불러왔습니다. [가이드 저장 및 적용]을 눌러 확정하세요.");
    });
    document.getElementById("saveGuideBtn").addEventListener("click", () => {
      state.guide = {
        title: document.getElementById("guideTitleInput").value.trim() || "교사 지정 생기부 가이드",
        text: document.getElementById("guideTextInput").value.trim(),
        forbiddenWords: document.getElementById("guideForbiddenInput").value.trim()
      };
      saveState();
      updateGuideBadgeUI();
      updateDraftStatsAndGuardrails();
      closeGuideModal();
      showToast("생기부 작성 가이드가 저장되어 초안 작성·점검에 적용됩니다.", "success");
      if (state.settings.gasUrl) {
        postToGas("saveGuide", state.guide).catch(() => {});
      }
    });
  }

  // ==================== Init ====================
  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    updateAiStatusUI();
    updateGuideBadgeUI();
    switchMode("student");
    if (state.settings.gasUrl) {
      syncFromGas({ silent: true });
    }
  });
})(window);
