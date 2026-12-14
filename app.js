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
    attachEulReul,
    builtinGenerateDraft
  } = global.ChangcheData;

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
    customCompetencyBySub: {}, // { [subId]: string }
    adminClassNum: 1,
    adminSubSearch: "",
    detailModalSubId: null,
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

  function getCurrentStudent() {
    if (!ui.currentStudentAccountId) return null;
    const found = state.students.find((s) => s.id === ui.currentStudentAccountId) || null;
    if (!found) {
      ui.currentStudentAccountId = null;
      persistSessionStudentId(null);
    }
    return found;
  }

  // 학생 + 활동 하나당 기록 1건 (활동별 임시저장의 기준)
  function findMyRecordForActivity(studentId, activityId) {
    if (!studentId || !activityId) return null;
    const matches = state.submissions.filter(
      (s) => s.studentId === studentId && s.activityId === activityId
    );
    if (matches.length === 0) return null;
    matches.sort((a, b) =>
      String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""))
    );
    return matches[0];
  }

  function readStudentFormFields() {
    const v = (id) => document.getElementById(id).value.trim();
    return {
      period: v("activityPeriodInput"),
      role: v("activityRoleInput"),
      motivation: v("activityMotivationInput"),
      content: v("activityContentInput"),
      reflection: v("activityReflectionInput")
    };
  }

  function writeStudentFormFields(rec) {
    const r = rec || {};
    document.getElementById("activityPeriodInput").value = r.period || "";
    document.getElementById("activityRoleInput").value = r.role || "";
    document.getElementById("activityMotivationInput").value = r.motivation || "";
    document.getElementById("activityContentInput").value = r.content || "";
    document.getElementById("activityReflectionInput").value = r.reflection || "";
  }

  // 현재 폼 내용이 저장된 기록(또는 빈 폼)과 달라졌는지
  function isStudentFormDirty() {
    const cur = readStudentFormFields();
    const base = ui.editingStudentSubId
      ? state.submissions.find((s) => s.id === ui.editingStudentSubId) || {}
      : {};
    return ["period", "role", "motivation", "content", "reflection"].some(
      (k) => (cur[k] || "") !== String(base[k] || "").trim()
    );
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

  // 구글 시트에서 행 삭제. 실패하면 새로고침 때 다시 살아나므로 반드시 알려준다.
  async function deleteInSheet(action, payload) {
    try {
      const res = await postToGas(action, payload);
      if (res && res.ok === false) {
        throw new Error(res.error || "Apps Script가 삭제 요청을 처리하지 못했습니다.");
      }
      showToast("구글 시트에서도 삭제되었습니다.", "success");
    } catch (err) {
      showToast(
        `구글 시트 삭제 실패: ${err.message} (Apps Script에 ${action} 처리가 추가·재배포되었는지 확인해 주세요)`,
        "warning"
      );
    }
  }

  async function syncFromGas(options = {}) {
    const silent = Boolean(options && options.silent);
    const url = (state.settings.gasUrl || "").trim();
    if (!url) {
      if (!silent) showToast("먼저 Apps Script 웹앱 URL을 입력해 주세요.", "warning");
      return;
    }
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`시트 불러오기 오류 (${res.status})`);
      const data = await res.json();
      if (Array.isArray(data.activities)) {
        state.activities = data.activities;
      }
      if (Array.isArray(data.submissions)) {
        state.submissions = data.submissions;
      }
      if (Array.isArray(data.drafts)) {
        state.drafts = data.drafts;
      }
      if (Array.isArray(data.teachers)) {
        state.teachers = data.teachers;
      }
      if (Array.isArray(data.students)) {
        state.students = data.students;
      }
      if (data.guide && data.guide.text) {
        state.guide = data.guide;
      }
      saveState();
      updateAiStatusUI();
      switchMode(ui.mode);
      if (!silent) showToast("구글 시트 데이터를 불러왔습니다.", "success");
    } catch (err) {
      if (!silent) showToast(err.message || "구글 시트 연동 중 오류가 발생했습니다.", "warning");
    }
  }

  // ==================== Mode Navigation & Teacher Auth ====================
  function switchMode(mode) {
    const normalized = mode === "teacher" ? "activities" : mode;
    ui.mode = normalized;
    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.mode === normalized);
    });

    const teacher = getCurrentTeacher();
    const needsAuth = normalized === "activities" && !teacher;

    document.getElementById("studentView").classList.toggle("is-visible", normalized === "student");
    document.getElementById("teacherAuthView").classList.toggle("is-visible", needsAuth);
    document.getElementById("activitiesView").classList.toggle("is-visible", normalized === "activities" && Boolean(teacher));

    if (normalized === "student") {
      renderStudentView();
    } else if (!needsAuth && normalized === "activities") {
      renderAdminCatalog();
    }
  }

  function updateAiStatusUI() {
    const pill = document.getElementById("aiStatusPill");
    const text = document.getElementById("aiStatusText");
    const logoutBtn = document.getElementById("logoutTeacherBtn");
    const teacher = getCurrentTeacher();

    if (!teacher) {
      pill.classList.remove("is-live");
      text.textContent = "교사 로그인 필요";
      logoutBtn.classList.add("is-hidden");
      return;
    }

    logoutBtn.classList.remove("is-hidden");
    pill.classList.add("is-live");
    text.textContent = `${teacher.name} 로그인 중`;
  }

  // ==================== 1. Student View ====================
  function getDetectedStudentClass() {
    const studentId = document.getElementById("studentIdInput").value;
    return parseClassFromStudentId(studentId);
  }

  function renderStudentAreaActivities() {
    const grid = document.getElementById("studentActivityGrid");
    const detectedClass = getDetectedStudentClass();
    const loggedStudent = getCurrentStudent();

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
          const myRec = loggedStudent ? findMyRecordForActivity(loggedStudent.studentId, act.id) : null;
          const recBadge = myRec
            ? myRec.status === "draft"
              ? `<span class="status-badge-draft">임시저장</span>`
              : `<span class="status-badge-submitted">제출완료</span>`
            : "";

          return `
            <button type="button" class="activity-option-card is-my-class ${
              isSelected ? "is-selected" : ""
            }" data-act-id="${escapeHtml(act.id)}">
              <div class="activity-option-top">
                <span class="activity-option-title">${escapeHtml(act.title)}</span>
                <div style="display:flex;gap:4px;flex-shrink:0;">
                  ${recBadge}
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
      tab.classList.toggle("is-active", tab.dataset.area === "autonomy");
    });
    ui.studentArea = "autonomy";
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
    ui.studentArea = "autonomy";
    ui.selectedStudentActivityId = sub.activityId || null;
    writeStudentFormFields(sub);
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

    // 같은 활동의 기록만 덮어쓴다. 다른 활동이면 별도 기록으로 저장(활동별 임시저장)
    let existing = ui.editingStudentSubId
      ? state.submissions.find((s) => s.id === ui.editingStudentSubId && s.studentId === studentId)
      : null;
    if (existing && existing.activityId !== chosenActivity.id) existing = null;
    if (!existing) existing = findMyRecordForActivity(studentId, chosenActivity.id);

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

  // ==================== 3. Admin Activity Catalog View (Class-based) ====================
  function renderAdminCatalog() {
    document.querySelectorAll("#adminClassTabs .class-tab").forEach((tab) => {
      tab.classList.toggle("is-active", Number(tab.dataset.classNum) === ui.adminClassNum);
    });
    document.getElementById("adminAddBtnClassLabel").textContent = `${ui.adminClassNum}반`;

    const classActivities = state.activities.filter((a) => a.classNum === ui.adminClassNum);
    const autonomyList = classActivities.filter((a) => a.area === "autonomy");

    document.getElementById("autonomyCatalogCount").textContent = `${autonomyList.length}개`;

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
    renderAdminSubmissions();
    renderTeacherSettingsSection();
  }

  function formatSubmissionForGemCopy(sub) {
    return [
      `[학생] ${sub.studentId} ${sub.studentName}`,
      `[활동명] ${sub.activityTitle}`,
      `[시기/시간] ${sub.period || "미기재"}`,
      `[역할] ${sub.role || "미기재"}`,
      `[활동 동기 및 목표] ${sub.motivation || ""}`,
      `[구체적 활동 내용] ${sub.content || ""}`,
      `[배우고 느낀 점] ${sub.reflection || ""}`
    ].join("\n");
  }

  function renderAdminSubmissions() {
    const classLabelEl = document.getElementById("adminSubClassLabel");
    const countEl = document.getElementById("adminSubCountBadge");
    const listEl = document.getElementById("adminSubmissionsList");
    if (!classLabelEl || !countEl || !listEl) return;

    classLabelEl.textContent = `${ui.adminClassNum}반`;
    const query = (ui.adminSubSearch || "").toLowerCase();

    const filtered = state.submissions
      .filter((s) => s.status !== "draft")
      .filter((s) => {
        const cls = parseClassFromStudentId(s.studentId) || s.classNum || null;
        if (cls !== ui.adminClassNum) return false;
        if (!query) return true;
        return (
          (s.studentId || "").toLowerCase().includes(query) ||
          (s.studentName || "").toLowerCase().includes(query) ||
          (s.activityTitle || "").toLowerCase().includes(query)
        );
      })
      .sort((a, b) => (a.studentId || "").localeCompare(b.studentId || "", "ko"));

    countEl.textContent = `${filtered.length}건`;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="muted-text">${ui.adminClassNum}반에 제출된 활동 기록이 없습니다.</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((sub) => {
        const summary = [sub.role ? `[역할: ${sub.role}]` : "", sub.content || sub.motivation]
          .filter(Boolean)
          .join(" ");
        return `
          <div class="admin-sub-item">
            <div class="admin-sub-top">
              <div>
                <strong>${escapeHtml(sub.studentId)} ${escapeHtml(sub.studentName)}</strong>
                <span class="muted-text" style="margin-left:8px;">${escapeHtml(sub.activityTitle)}${
                  sub.period ? ` (${escapeHtml(sub.period)})` : ""
                }</span>
              </div>
              <div class="admin-sub-actions">
                <button type="button" class="btn btn-outline btn-xs" data-detail-sub="${escapeHtml(sub.id)}">
                  자세히 보기
                </button>
                <button type="button" class="btn btn-primary btn-xs" data-copy-sub="${escapeHtml(sub.id)}">
                  내용 복사
                </button>
              </div>
            </div>
            <p class="my-record-preview">${escapeHtml(summary)}</p>
          </div>
        `;
      })
      .join("");
  }

  async function handleAdminAddActivity(e) {
    e.preventDefault();
    const area = "autonomy";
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

  // ==================== 4. Settings & Backup Section ====================
  function renderTeacherSettingsSection() {
    const teacher = getCurrentTeacher();
    const isSheetAdmin = teacher?.username === "tony3120";
    const syncCard = document.getElementById("adminSyncBackupCard");
    if (syncCard) {
      syncCard.classList.toggle("is-hidden", !isSheetAdmin);
    }
    const gasInput = document.getElementById("gasUrlInput");
    const saveGasBtn = document.getElementById("saveSecuritySyncBtn");
    const gasHint = document.getElementById("gasUrlAdminHint");
    if (!gasInput || !saveGasBtn || !gasHint) return;

    gasInput.value = state.settings.gasUrl || "";
    gasInput.readOnly = !isSheetAdmin;
    gasInput.disabled = !isSheetAdmin;
    saveGasBtn.classList.toggle("is-hidden", !isSheetAdmin);
    gasHint.textContent = isSheetAdmin
      ? "관리자(tony3120) 계정으로 로그인되어 시트 URL·JSON 백업을 사용할 수 있습니다."
      : "공용 구글 시트 URL이 연결되어 있습니다. (URL 수정 및 JSON 백업은 관리자 tony3120만 가능)";

    document.getElementById("exportJsonBtn").classList.toggle("is-hidden", !isSheetAdmin);
    document.getElementById("importJsonLabel").classList.toggle("is-hidden", !isSheetAdmin);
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
        showToast("백업 데이터를 성공적으로 불러왔습니다.", "success");
      } catch (err) {
        showToast(err.message || "파일을 읽는 중 오류가 발생했습니다.", "warning");
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file, "utf-8");
  }

  // ==================== 5. Detail Modal ====================
  function openSubmissionDetailModal(subId) {
    const sub = state.submissions.find((s) => s.id === subId);
    if (!sub) return;

    ui.detailModalSubId = sub.id;
    document.getElementById("detailModalTitle").textContent = sub.activityTitle;
    document.getElementById("detailModalMeta").textContent = `${sub.studentId} ${sub.studentName} · ${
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

    document.getElementById("submissionDetailModal").classList.remove("is-hidden");
  }

  function closeSubmissionDetailModal() {
    ui.detailModalSubId = null;
    document.getElementById("submissionDetailModal").classList.add("is-hidden");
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
      const nextId = card.dataset.actId;
      if (nextId === ui.selectedStudentActivityId) return;
      const student = getCurrentStudent();

      if (ui.selectedStudentActivityId && isStudentFormDirty()) {
        if (!confirm("저장하지 않은 내용이 있습니다. 다른 활동으로 바꾸면 사라집니다.\n(현재 활동은 [임시저장]을 먼저 눌러 주세요) 계속할까요?")) return;
      }

      ui.selectedStudentActivityId = nextId;
      const rec = student ? findMyRecordForActivity(student.studentId, nextId) : null;
      if (rec) {
        ui.editingStudentSubId = rec.id;
        writeStudentFormFields(rec);
        showToast(
          rec.status === "draft" ? "이 활동의 임시저장 내용을 불러왔습니다." : "이 활동의 제출 기록을 불러왔습니다."
        );
      } else {
        ui.editingStudentSubId = null;
        writeStudentFormFields(null);
      }
      renderStudentView();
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
        if (state.settings.gasUrl) {
          deleteInSheet("deleteSubmission", { id: sub.id, studentId: sub.studentId, activityId: sub.activityId });
        }
      }
    });

    // Teacher Auth (Login / Logout)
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
      switchMode("activities");
      showToast(`${teacher.name}으로 로그인했습니다.`, "success");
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

    document.getElementById("adminClassTabs").addEventListener("click", (e) => {
      const tab = e.target.closest("[data-class-num]");
      if (!tab) return;
      ui.adminClassNum = Number(tab.dataset.classNum);
      renderAdminCatalog();
    });

    document.getElementById("adminSubmissionSearch").addEventListener("input", (e) => {
      ui.adminSubSearch = e.target.value.trim();
      renderAdminSubmissions();
    });

    document.getElementById("adminAddActivityForm").addEventListener("submit", handleAdminAddActivity);

    document.getElementById("activitiesView").addEventListener("click", async (e) => {
      const detailBtn = e.target.closest("[data-detail-sub]");
      if (detailBtn) {
        openSubmissionDetailModal(detailBtn.dataset.detailSub);
        return;
      }

      const copySubBtn = e.target.closest("[data-copy-sub]");
      if (copySubBtn) {
        const sub = state.submissions.find((s) => s.id === copySubBtn.dataset.copySub);
        if (sub) {
          const ok = await copyToClipboard(formatSubmissionForGemCopy(sub));
          showToast(
            ok ? `${sub.studentName} 학생의 활동 내용을 복사했습니다. Gemini 젬에 붙여넣으세요.` : "복사에 실패했습니다.",
            ok ? "success" : "warning"
          );
        }
        return;
      }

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
        const delId = delBtn.dataset.deleteAct;
        state.activities = state.activities.filter((a) => a.id !== delId);
        saveState();
        renderAdminCatalog();
        showToast("활동 목록에서 삭제했습니다.");
        if (state.settings.gasUrl) {
          await deleteInSheet("deleteActivity", {
            id: delId,
            title: targetAct?.title || "",
            classNum: targetAct?.classNum ?? null,
            area: targetAct?.area || ""
          });
        }
      }
    });

    // Status Pill -> open Teacher Page
    document.getElementById("aiStatusPill").addEventListener("click", () => {
      switchMode("activities");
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
    document.getElementById("detailModalCopySubBtn").addEventListener("click", async () => {
      if (!ui.detailModalSubId) return;
      const sub = state.submissions.find((s) => s.id === ui.detailModalSubId);
      if (!sub) return;
      const ok = await copyToClipboard(formatSubmissionForGemCopy(sub));
      showToast(
        ok ? `${sub.studentName} 학생의 활동 내용을 복사했습니다. Gemini 젬에 붙여넣으세요.` : "복사에 실패했습니다.",
        ok ? "success" : "warning"
      );
    });
  }

  // ==================== Init ====================
  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    updateAiStatusUI();
    switchMode("student");
    if (state.settings.gasUrl) {
      syncFromGas({ silent: true });
    }
  });
})(window);
