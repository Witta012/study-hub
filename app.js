(() => {
  "use strict";

  const STORAGE_KEY = "engineering_study_dashboard_v1";
  const THEME_KEY = "engineering_study_theme_v1";
  const IMG_FALLBACK_KEY = "engineering_study_images_fallback_v1";
  const IDB_NAME = "engineering_study_notes_db";
  const IDB_STORE = "images";
  const IDB_VERSION = 1;

  // In-memory cache of imageId -> dataUrl for instant rendering
  const imageCache = new Map();

  // Application State
  const state = {
    courses: [],
    selectedCourse: "ALL",
    examTab: "midterm", // 'midterm' | 'final' | 'all'
    periodFilter: "ALL",
    statusFilter: "ALL",
    sortBy: "DEFAULT",
    searchQuery: "",
    showCompletedTasks: true,
    activeNote: null, // { courseCode, itemIndex }
    lightbox: null // { images: [{ id, caption }], index: 0 }
  };

  let noteSaveTimer = null;

  const TASK_TYPE_LABELS = {
    Homework: "การบ้าน",
    Lab: "Lab",
    Quiz: "Quiz",
    Project: "โปรเจกต์"
  };

  // DOM References
  const els = {
    todayLabel: document.getElementById("todayLabel"),
    kpiGrid: document.getElementById("kpiGrid"),
    examGrid: document.getElementById("examGrid"),
    examClusterAlert: document.getElementById("examClusterAlert"),
    deadlinesTabBtn: document.getElementById("deadlinesTabBtn"),
    courseNav: document.getElementById("courseNav"),
    totalItemsBadge: document.getElementById("totalItemsBadge"),
    courseHero: document.getElementById("courseHero"),
    tasksPanel: document.getElementById("tasksPanel"),
    topicsList: document.getElementById("topicsList"),
    searchInput: document.getElementById("searchInput"),
    periodPills: document.getElementById("periodPills"),
    statusFilter: document.getElementById("statusFilter"),
    sortSelect: document.getElementById("sortSelect"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    openAddModalBtn: document.getElementById("openAddModalBtn"),
    openJsonModalBtn: document.getElementById("openJsonModalBtn"),
    topicModal: document.getElementById("topicModal"),
    topicModalTitle: document.getElementById("topicModalTitle"),
    topicForm: document.getElementById("topicForm"),
    editOriginalCourse: document.getElementById("editOriginalCourse"),
    editItemIndex: document.getElementById("editItemIndex"),
    topicCourse: document.getElementById("topicCourse"),
    topicTitle: document.getElementById("topicTitle"),
    topicPeriod: document.getElementById("topicPeriod"),
    topicPagesRead: document.getElementById("topicPagesRead"),
    topicTotalPages: document.getElementById("topicTotalPages"),
    topicProgressValue: document.getElementById("topicProgressValue"),
    topicFileName: document.getElementById("topicFileName"),
    topicDriveUrl: document.getElementById("topicDriveUrl"),
    jsonModal: document.getElementById("jsonModal"),
    jsonTextarea: document.getElementById("jsonTextarea"),
    jsonError: document.getElementById("jsonError"),
    copyJsonBtn: document.getElementById("copyJsonBtn"),
    downloadJsonBtn: document.getElementById("downloadJsonBtn"),
    downloadFullBackupBtn: document.getElementById("downloadFullBackupBtn"),
    uploadJsonInput: document.getElementById("uploadJsonInput"),
    resetDataBtn: document.getElementById("resetDataBtn"),
    applyJsonBtn: document.getElementById("applyJsonBtn"),
    noteModal: document.getElementById("noteModal"),
    noteModalBadges: document.getElementById("noteModalBadges"),
    noteModalTitle: document.getElementById("noteModalTitle"),
    noteSaveStatus: document.getElementById("noteSaveStatus"),
    noteTextarea: document.getElementById("noteTextarea"),
    noteImageCount: document.getElementById("noteImageCount"),
    noteImageInput: document.getElementById("noteImageInput"),
    imageDropzone: document.getElementById("imageDropzone"),
    noteGallery: document.getElementById("noteGallery"),
    clearNoteBtn: document.getElementById("clearNoteBtn"),
    taskModal: document.getElementById("taskModal"),
    taskForm: document.getElementById("taskForm"),
    editTaskOrigCourse: document.getElementById("editTaskOrigCourse"),
    editTaskId: document.getElementById("editTaskId"),
    taskEditCourse: document.getElementById("taskEditCourse"),
    taskEditTitle: document.getElementById("taskEditTitle"),
    taskEditType: document.getElementById("taskEditType"),
    taskEditDate: document.getElementById("taskEditDate"),
    taskEditTime: document.getElementById("taskEditTime"),
    taskEditStatus: document.getElementById("taskEditStatus"),
    taskEditNote: document.getElementById("taskEditNote"),
    imageLightbox: document.getElementById("imageLightbox"),
    lightboxCaption: document.getElementById("lightboxCaption"),
    lightboxImg: document.getElementById("lightboxImg"),
    lightboxDownloadBtn: document.getElementById("lightboxDownloadBtn"),
    closeLightboxBtn: document.getElementById("closeLightboxBtn"),
    lightboxPrevBtn: document.getElementById("lightboxPrevBtn"),
    lightboxNextBtn: document.getElementById("lightboxNextBtn"),
    openCloudModalBtn: document.getElementById("openCloudModalBtn"),
    cloudStatusDot: document.getElementById("cloudStatusDot"),
    cloudStatusLabel: document.getElementById("cloudStatusLabel"),
    cloudModal: document.getElementById("cloudModal"),
    cloudUnconfiguredView: document.getElementById("cloudUnconfiguredView"),
    cloudSetupHint: document.getElementById("cloudSetupHint"),
    cloudQuickConfigGroup: document.getElementById("cloudQuickConfigGroup"),
    cloudConfigInput: document.getElementById("cloudConfigInput"),
    saveCloudConfigBtn: document.getElementById("saveCloudConfigBtn"),
    cloudAuthView: document.getElementById("cloudAuthView"),
    cloudAuthForm: document.getElementById("cloudAuthForm"),
    cloudEmail: document.getElementById("cloudEmail"),
    cloudPassword: document.getElementById("cloudPassword"),
    cloudSignInBtn: document.getElementById("cloudSignInBtn"),
    cloudSignUpBtn: document.getElementById("cloudSignUpBtn"),
    cloudGoogleBtn: document.getElementById("cloudGoogleBtn"),
    cloudSignedInView: document.getElementById("cloudSignedInView"),
    cloudUserEmail: document.getElementById("cloudUserEmail"),
    cloudDetailStatus: document.getElementById("cloudDetailStatus"),
    cloudForceSyncBtn: document.getElementById("cloudForceSyncBtn"),
    cloudSignOutBtn: document.getElementById("cloudSignOutBtn"),
    cloudError: document.getElementById("cloudError"),
    metaThemeColor: document.getElementById("metaThemeColor"),
    toastContainer: document.getElementById("toastContainer")
  };

  // =========================================================================
  // IndexedDB Image Store (supports large photo/screenshot storage safely)
  // =========================================================================
  const ImageStore = {
    dbPromise: null,

    open() {
      if (this.dbPromise) return this.dbPromise;
      this.dbPromise = new Promise((resolve) => {
        if (!window.indexedDB) {
          resolve(null);
          return;
        }
        try {
          const req = indexedDB.open(IDB_NAME, IDB_VERSION);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(IDB_STORE)) {
              db.createObjectStore(IDB_STORE, { keyPath: "id" });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      return this.dbPromise;
    },

    async loadAllToCache() {
      // Load any localStorage fallback images first
      try {
        const raw = localStorage.getItem(IMG_FALLBACK_KEY);
        if (raw) {
          const obj = JSON.parse(raw);
          Object.entries(obj).forEach(([id, dataUrl]) => {
            if (typeof dataUrl === "string") imageCache.set(id, dataUrl);
          });
        }
      } catch {
        // ignore
      }

      const db = await this.open();
      if (!db) return;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, "readonly");
          const store = tx.objectStore(IDB_STORE);
          const req = store.getAll();
          req.onsuccess = () => {
            (req.result || []).forEach((rec) => {
              if (rec && rec.id && rec.dataUrl) {
                imageCache.set(rec.id, rec.dataUrl);
              }
            });
            resolve();
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    },

    _saveFallback(id, dataUrl) {
      try {
        const obj = JSON.parse(localStorage.getItem(IMG_FALLBACK_KEY) || "{}");
        if (dataUrl === null) delete obj[id];
        else obj[id] = dataUrl;
        localStorage.setItem(IMG_FALLBACK_KEY, JSON.stringify(obj));
        return true;
      } catch {
        return false;
      }
    },

    async put(id, dataUrl, { skipCloud = false } = {}) {
      imageCache.set(id, dataUrl);
      const db = await this.open();
      let savedLocal = false;
      if (!db) {
        savedLocal = this._saveFallback(id, dataUrl);
      } else {
        savedLocal = await new Promise((resolve) => {
          try {
            const tx = db.transaction(IDB_STORE, "readwrite");
            tx.objectStore(IDB_STORE).put({ id, dataUrl, updatedAt: Date.now() });
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(this._saveFallback(id, dataUrl));
          } catch {
            resolve(this._saveFallback(id, dataUrl));
          }
        });
      }
      if (!skipCloud && window.CloudSync) {
        window.CloudSync.pushImage(id, dataUrl);
      }
      return savedLocal;
    },

    async remove(id, { skipCloud = false } = {}) {
      imageCache.delete(id);
      this._saveFallback(id, null);
      if (!skipCloud && window.CloudSync) {
        window.CloudSync.deleteImage(id);
      }
      const db = await this.open();
      if (!db) return;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    },

    async clearAll() {
      imageCache.clear();
      try {
        localStorage.removeItem(IMG_FALLBACK_KEY);
      } catch {
        // ignore
      }
      const db = await this.open();
      if (!db) return;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  };

  function generateImageId() {
    return `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function generateTaskId() {
    return `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  // Compress & resize images so formulas/diagrams stay sharp and fit safely inside Firestore (< 680 KB)
  function compressImageFile(file, maxDim = 1500, maxBase64Chars = 680000) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
      reader.onload = () => {
        const rawDataUrl = String(reader.result || "");
        const img = new Image();
        img.onerror = () => resolve(rawDataUrl);
        img.onload = () => {
          if (img.width <= maxDim && img.height <= maxDim && rawDataUrl.length <= 320000) {
            resolve(rawDataUrl);
            return;
          }

          let targetMax = maxDim;
          let quality = 0.84;
          let result = rawDataUrl;

          for (let attempt = 0; attempt < 5; attempt++) {
            let width = img.width;
            let height = img.height;
            if (width > targetMax || height > targetMax) {
              if (width >= height) {
                height = Math.round((height * targetMax) / width);
                width = targetMax;
              } else {
                width = Math.round((width * targetMax) / height);
                height = targetMax;
              }
            }
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            try {
              const candidate = canvas.toDataURL("image/jpeg", quality);
              result = candidate;
              if (candidate.length <= maxBase64Chars) {
                break;
              }
            } catch {
              break;
            }
            quality = Math.max(0.5, quality - 0.1);
            targetMax = Math.round(targetMax * 0.85);
          }

          resolve(result.length < rawDataUrl.length || rawDataUrl.length > maxBase64Chars ? result : rawDataUrl);
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  // =========================================================================
  // Helpers
  // =========================================================================
  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function escapeHtml(str) {
    if (str == null) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    if (!url || typeof url !== "string") return null;
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return null;
  }

  function getCourseTheme(code) {
    return (window.COURSE_THEMES && window.COURSE_THEMES[code]) || {
      color: "#2563eb",
      soft: "rgba(37, 99, 235, 0.12)",
      short: code
    };
  }

  function parseLocalDate(isoDateStr) {
    const [y, m, d] = isoDateStr.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function getDaysUntil(isoDateStr) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const target = parseLocalDate(isoDateStr);
    const msPerDay = 1000 * 60 * 60 * 24;
    return Math.round((target - today) / msPerDay);
  }

  function formatDaysBadge(days) {
    if (days < 0) return { text: `ผ่านแล้ว ${Math.abs(days)} วัน`, cls: "past" };
    if (days === 0) return { text: "สอบวันนี้!", cls: "urgent" };
    if (days <= 7) return { text: `อีก ${days} วัน`, cls: "urgent" };
    if (days <= 21) return { text: `อีก ${days} วัน`, cls: "soon" };
    return { text: `อีก ${days} วัน`, cls: "upcoming" };
  }

  function formatThaiDateShort(isoDateStr) {
    if (!isoDateStr) return "";
    try {
      const d = parseLocalDate(isoDateStr);
      return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
        day: "numeric",
        month: "short",
        year: "2-digit"
      }).format(d);
    } catch {
      return isoDateStr;
    }
  }

  function formatDeadlineBadge(dueDate, done) {
    if (done) return { text: "ส่งแล้ว ✓", cls: "done", days: Infinity, overdue: false };
    if (!dueDate) return { text: "ไม่ระบุเดดไลน์", cls: "past", days: Infinity, overdue: false };
    const days = getDaysUntil(dueDate);
    if (days < 0) return { text: `เลยกำหนด ${Math.abs(days)} วัน`, cls: "urgent", days, overdue: true };
    if (days === 0) return { text: "ส่งวันนี้!", cls: "urgent", days, overdue: false };
    if (days === 1) return { text: "พรุ่งนี้!", cls: "urgent", days, overdue: false };
    if (days <= 3) return { text: `อีก ${days} วัน`, cls: "soon", days, overdue: false };
    return { text: `อีก ${days} วัน`, cls: "upcoming", days, overdue: false };
  }

  function formatThaiToday() {
    const now = new Date();
    try {
      return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
      }).format(now);
    } catch {
      return now.toLocaleDateString("th-TH");
    }
  }

  function progressColor(pct) {
    if (pct >= 100) return "var(--success)";
    if (pct >= 50) return "var(--info)";
    if (pct > 0) return "var(--warning)";
    return "var(--border-strong)";
  }

  function calcAvgProgress(items) {
    if (!items || items.length === 0) return 0;
    const sum = items.reduce((acc, it) => acc + clampProgress(it.progress), 0);
    return Math.round(sum / items.length);
  }

  function clampProgress(val) {
    const n = Number(val);
    if (Number.isNaN(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function parsePageInt(val, allowNull = false) {
    if (val === "" || val === null || val === undefined) {
      return allowNull ? null : 0;
    }
    const n = parseInt(String(val), 10);
    if (Number.isNaN(n) || n < 0) return allowNull ? null : 0;
    if (allowNull && n === 0) return null;
    return n;
  }

  function calcProgressFromPages(pagesRead, totalPages, fallbackProgress = 0) {
    if (totalPages && totalPages > 0) {
      const safeRead = Math.max(0, pagesRead || 0);
      return Math.min(100, Math.round((safeRead / totalPages) * 100));
    }
    return clampProgress(fallbackProgress);
  }

  function formatRemainText(item) {
    if (item.totalPages && item.totalPages > 0) {
      const read = Math.min(item.totalPages, Math.max(0, item.pagesRead || 0));
      const left = item.totalPages - read;
      return left <= 0 ? { text: "ครบแล้ว ✓", done: true } : { text: `เหลือ ${left} หน้า`, done: false };
    }
    if (item.progress >= 100) return { text: "เสร็จแล้ว ✓", done: true };
    return { text: "ใส่หน้าทั้งหมด", done: false };
  }

  function itemHasNoteContent(item) {
    return Boolean((item.note && item.note.trim().length > 0) || (item.images && item.images.length > 0));
  }

  function showToast(message) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.2s ease";
      setTimeout(() => toast.remove(), 220);
    }, 2400);
  }

  // =========================================================================
  // Storage
  // =========================================================================
  function sanitizeCourses(arr) {
    return arr.map((c) => ({
      code: String(c.code || ""),
      name: String(c.name || ""),
      folderUrl: c.folderUrl ? String(c.folderUrl) : null,
      midterm: c.midterm
        ? {
            date: String(c.midterm.date || ""),
            label: String(c.midterm.label || ""),
            weight: String(c.midterm.weight || "")
          }
        : null,
      final: c.final
        ? {
            date: String(c.final.date || ""),
            label: String(c.final.label || ""),
            weight: String(c.final.weight || "")
          }
        : null,
      items: Array.isArray(c.items)
        ? c.items.map((it) => {
            const totalPages = parsePageInt(it.totalPages, true);
            const rawRead = parsePageInt(it.pagesRead, false);
            const pagesRead = totalPages ? Math.min(totalPages, rawRead) : rawRead;
            const progress = calcProgressFromPages(pagesRead, totalPages, it.progress);
            return {
              title: String(it.title || ""),
              period: String(it.period || "Midterm"),
              fileName: it.fileName ? String(it.fileName) : null,
              driveUrl: it.driveUrl ? String(it.driveUrl) : null,
              pagesRead,
              totalPages,
              progress,
              note: typeof it.note === "string" ? it.note : "",
              images: Array.isArray(it.images)
                ? it.images
                    .filter((img) => img && typeof img.id === "string")
                    .map((img) => ({
                      id: String(img.id),
                      caption: typeof img.caption === "string" ? img.caption : ""
                    }))
                : []
            };
          })
        : [],
      tasks: Array.isArray(c.tasks)
        ? c.tasks
            .filter((t) => t && typeof t === "object" && t.title)
            .map((t) => ({
              id: typeof t.id === "string" && t.id ? t.id : generateTaskId(),
              title: String(t.title || ""),
              type: TASK_TYPE_LABELS[t.type] ? t.type : "Homework",
              dueDate: t.dueDate ? String(t.dueDate) : null,
              dueTime: t.dueTime ? String(t.dueTime) : null,
              note: typeof t.note === "string" ? t.note : "",
              done: Boolean(t.done)
            }))
        : []
    }));
  }

  // Produce clean JSON for standard export (preserves original schema + optional note/tasks)
  function serializeCoursesForJson(includeEmptyNoteFields = false) {
    return state.courses.map((c) => {
      const courseOut = {
        code: c.code,
        name: c.name,
        folderUrl: c.folderUrl,
        midterm: c.midterm,
        final: c.final,
        items: c.items.map((it) => {
          const out = {
            title: it.title,
            period: it.period,
            fileName: it.fileName,
            driveUrl: it.driveUrl,
            progress: it.progress
          };
          if (it.totalPages || it.pagesRead) {
            out.pagesRead = it.pagesRead || 0;
            out.totalPages = it.totalPages || null;
          }
          if (includeEmptyNoteFields || (it.note && it.note.trim())) {
            out.note = it.note || "";
          }
          if (includeEmptyNoteFields || (it.images && it.images.length > 0)) {
            out.images = it.images || [];
          }
          return out;
        })
      };
      if (c.tasks && c.tasks.length > 0) {
        courseOut.tasks = c.tasks.map((t) => ({
          id: t.id,
          title: t.title,
          type: t.type,
          dueDate: t.dueDate,
          dueTime: t.dueTime,
          note: t.note || "",
          done: Boolean(t.done)
        }));
      }
      return courseOut;
    });
  }

  function loadCourses() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return sanitizeCourses(parsed);
        }
      }
    } catch (err) {
      console.warn("Failed to read localStorage, falling back to default:", err);
    }
    return sanitizeCourses(deepClone(window.DEFAULT_COURSES || []));
  }

  function saveCourses({ skipCloud = false } = {}) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.courses));
    } catch (err) {
      console.warn("Failed to save to localStorage:", err);
      showToast("พื้นที่จัดเก็บ localStorage เต็ม กรุณาสำรองไฟล์ JSON");
    }
    if (!skipCloud && window.CloudSync) {
      window.CloudSync.schedulePushCourses(state.courses);
    }
  }

  // =========================================================================
  // Theme
  // =========================================================================
  function syncThemeColorMeta() {
    if (!els.metaThemeColor) return;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    els.metaThemeColor.setAttribute("content", isDark ? "#0b1120" : "#2563eb");
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") {
      document.documentElement.setAttribute("data-theme", saved);
    } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      document.documentElement.setAttribute("data-theme", "dark");
    }
    syncThemeColorMeta();
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem(THEME_KEY, next);
    syncThemeColorMeta();
  }

  // =========================================================================
  // Computed Stats
  // =========================================================================
  function getAllExams() {
    const exams = [];
    state.courses.forEach((course) => {
      if (course.midterm && course.midterm.date) {
        const items = course.items.filter((i) => i.period === "Midterm");
        exams.push({
          type: "Midterm",
          typeTh: "กลางภาค",
          courseCode: course.code,
          courseName: course.name,
          date: course.midterm.date,
          label: course.midterm.label,
          weight: course.midterm.weight,
          days: getDaysUntil(course.midterm.date),
          readiness: calcAvgProgress(items),
          itemCount: items.length,
          doneCount: items.filter((i) => i.progress >= 100).length
        });
      }
      if (course.final && course.final.date) {
        const items = course.items.filter((i) => i.period === "Final");
        exams.push({
          type: "Final",
          typeTh: "ปลายภาค",
          courseCode: course.code,
          courseName: course.name,
          date: course.final.date,
          label: course.final.label,
          weight: course.final.weight,
          days: getDaysUntil(course.final.date),
          readiness: calcAvgProgress(items),
          itemCount: items.length,
          doneCount: items.filter((i) => i.progress >= 100).length
        });
      }
    });
    exams.sort((a, b) => a.date.localeCompare(b.date));
    return exams;
  }

  // =========================================================================
  // Render Functions
  // =========================================================================
  function renderKPIs() {
    const allItems = state.courses.flatMap((c) => c.items);
    const totalCount = allItems.length;
    const doneCount = allItems.filter((i) => i.progress >= 100).length;
    const overallPct = calcAvgProgress(allItems);

    const midtermItems = allItems.filter((i) => i.period === "Midterm");
    const midtermPct = calcAvgProgress(midtermItems);
    const midtermDone = midtermItems.filter((i) => i.progress >= 100).length;

    const finalItems = allItems.filter((i) => i.period === "Final");
    const finalPct = calcAvgProgress(finalItems);
    const finalDone = finalItems.filter((i) => i.progress >= 100).length;

    const exams = getAllExams();
    const nextExam = exams.find((e) => e.days >= 0) || exams[exams.length - 1];

    const filesReady = allItems.filter((i) => Boolean(i.driveUrl)).length;
    const notedCount = allItems.filter(itemHasNoteContent).length;

    const nextExamHtml = nextExam
      ? `
        <div class="kpi-top">
          <span class="kpi-label">สอบถัดไปใกล้ที่สุด</span>
          <span class="kpi-pill" style="background: var(--danger-soft); color: var(--danger);">${escapeHtml(nextExam.type)} ${escapeHtml(nextExam.weight)}</span>
        </div>
        <div class="kpi-value">${nextExam.days >= 0 ? `อีก ${nextExam.days} วัน` : "จบการสอบแล้ว"}</div>
        <div class="kpi-sub" title="${escapeHtml(nextExam.courseCode + " " + nextExam.courseName)}">
          ${escapeHtml(nextExam.courseCode)} · ${escapeHtml(nextExam.label)}
        </div>
        <div class="kpi-sub" style="color: var(--text-muted); font-size: 0.75rem;">
          ไฟล์พร้อม ${filesReady}/${totalCount} · จดโน้ตแล้ว ${notedCount} บท
        </div>
      `
      : `
        <div class="kpi-top"><span class="kpi-label">ตารางสอบ</span></div>
        <div class="kpi-value">—</div>
        <div class="kpi-sub">ยังไม่มีกำหนดวันสอบ</div>
      `;

    els.kpiGrid.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">ความคืบหน้าภาพรวม</span>
          <span class="kpi-pill" style="background: var(--accent-soft); color: var(--accent);">${doneCount}/${totalCount} บท</span>
        </div>
        <div class="kpi-value">${overallPct}%</div>
        <div class="progress-track">
          <div class="progress-fill" style="width: ${overallPct}%; background: var(--accent);"></div>
        </div>
        <div class="kpi-sub">เฉลี่ยจากทุกวิชา (${state.courses.length} วิชา)</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">ความพร้อมกลางภาค</span>
          <span class="kpi-pill" style="background: rgba(249, 115, 22, 0.14); color: #ea580c;">${midtermDone}/${midtermItems.length} บท</span>
        </div>
        <div class="kpi-value">${midtermPct}%</div>
        <div class="progress-track">
          <div class="progress-fill" style="width: ${midtermPct}%; background: #f97316;"></div>
        </div>
        <div class="kpi-sub">Midterm · สอบ 19–23 ม.ค. 2570</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">ความพร้อมปลายภาค</span>
          <span class="kpi-pill" style="background: rgba(139, 92, 246, 0.14); color: #7c3aed;">${finalDone}/${finalItems.length} บท</span>
        </div>
        <div class="kpi-value">${finalPct}%</div>
        <div class="progress-track">
          <div class="progress-fill" style="width: ${finalPct}%; background: #8b5cf6;"></div>
        </div>
        <div class="kpi-sub">Final · สอบ 20–27 มี.ค. 2570</div>
      </div>

      <div class="kpi-card">
        ${nextExamHtml}
      </div>
    `;
  }

  function getAllPendingTasksSorted() {
    const list = [];
    state.courses.forEach((course) => {
      (course.tasks || []).forEach((task) => {
        if (!task.done) {
          list.push({ course, task });
        }
      });
    });
    return sortTaskEntries(list);
  }

  function sortTaskEntries(entries) {
    return [...entries].sort((a, b) => {
      if (a.task.done !== b.task.done) return a.task.done ? 1 : -1;
      const da = a.task.dueDate || "9999-12-31";
      const db = b.task.dueDate || "9999-12-31";
      if (da !== db) return da.localeCompare(db);
      const ta = a.task.dueTime || "23:59";
      const tb = b.task.dueTime || "23:59";
      return ta.localeCompare(tb);
    });
  }

  function renderCountdowns() {
    const pendingTasks = getAllPendingTasksSorted();
    if (els.deadlinesTabBtn) {
      els.deadlinesTabBtn.textContent =
        pendingTasks.length > 0 ? `งาน/เดดไลน์ (${pendingTasks.length})` : "งาน/เดดไลน์";
    }

    if (state.examTab === "deadlines") {
      const urgentCount = pendingTasks.filter(({ task }) => {
        if (!task.dueDate) return false;
        return getDaysUntil(task.dueDate) <= 3;
      }).length;

      if (urgentCount > 0) {
        els.examClusterAlert.hidden = false;
        els.examClusterAlert.innerHTML = `
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0; color: var(--warning);"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <span><strong>ใกล้ครบกำหนดส่ง:</strong> มีงาน/ควิซที่ต้องส่งภายใน 3 วัน (หรือเลยกำหนดแล้ว) จำนวน <strong>${urgentCount} รายการ</strong></span>
        `;
      } else {
        els.examClusterAlert.hidden = true;
      }

      if (pendingTasks.length === 0) {
        els.examGrid.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1; padding: 24px;">
            <h3 style="margin:0;">ยังไม่มีงานหรือเดดไลน์ค้างส่ง</h3>
            <p style="margin:0;">เลือกวิชาด้านล่างแล้วเพิ่มงาน การบ้าน Lab หรือ Quiz พร้อมวันกำหนดส่งได้เลยครับ</p>
          </div>
        `;
        return;
      }

      els.examGrid.innerHTML = pendingTasks
        .slice(0, 8)
        .map(({ course, task }) => {
          const theme = getCourseTheme(course.code);
          const badge = formatDeadlineBadge(task.dueDate, task.done);
          const dateLabel = task.dueDate
            ? `${formatThaiDateShort(task.dueDate)}${task.dueTime ? ` · ${task.dueTime}` : ""}`
            : "ยังไม่ระบุวันส่ง";
          return `
            <button
              type="button"
              class="exam-card"
              style="--course-color: ${theme.color}; --course-soft: ${theme.soft};"
              data-jump-task-course="${escapeHtml(course.code)}"
            >
              <div class="exam-card-head">
                <div class="exam-badges">
                  <span class="code-chip">${escapeHtml(course.code)}</span>
                  <span class="task-type-badge task-type-${escapeHtml(task.type)}">${escapeHtml(TASK_TYPE_LABELS[task.type] || task.type)}</span>
                </div>
                <span class="days-badge ${badge.cls}">${escapeHtml(badge.text)}</span>
              </div>
              <h3 class="exam-name">${escapeHtml(task.title)}</h3>
              <div class="exam-date">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                <span>${escapeHtml(dateLabel)}</span>
              </div>
            </button>
          `;
        })
        .join("");
      return;
    }

    const allExams = getAllExams();
    const filtered = allExams.filter((ex) => {
      if (state.examTab === "midterm") return ex.type === "Midterm";
      if (state.examTab === "final") return ex.type === "Final";
      return true;
    });

    const backToBack = [];
    for (let i = 1; i < filtered.length; i++) {
      const gap = filtered[i].days - filtered[i - 1].days;
      if (gap >= 0 && gap <= 1) {
        backToBack.push(`${filtered[i - 1].courseCode} → ${filtered[i].courseCode}`);
      }
    }

    if (backToBack.length > 0) {
      els.examClusterAlert.hidden = false;
      els.examClusterAlert.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0; color: var(--warning);"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        <span><strong>แจ้งเตือนตารางสอบติดกัน:</strong> มีวิชาที่สอบวันติดกัน (${escapeHtml(backToBack.join(", "))}) ควรทยอยเก็บเนื้อหาล่วงหน้าก่อนสัปดาห์สอบครับ</span>
      `;
    } else {
      els.examClusterAlert.hidden = true;
    }

    els.examGrid.innerHTML = filtered
      .map((ex) => {
        const theme = getCourseTheme(ex.courseCode);
        const badge = formatDaysBadge(ex.days);
        const barColor = progressColor(ex.readiness);
        return `
          <button
            type="button"
            class="exam-card"
            style="--course-color: ${theme.color}; --course-soft: ${theme.soft};"
            data-jump-course="${escapeHtml(ex.courseCode)}"
            data-jump-period="${escapeHtml(ex.type)}"
          >
            <div class="exam-card-head">
              <div class="exam-badges">
                <span class="code-chip">${escapeHtml(ex.courseCode)}</span>
                <span class="period-badge period-${escapeHtml(ex.type)}">${escapeHtml(ex.type)}</span>
                <span class="weight-chip">${escapeHtml(ex.weight)}</span>
              </div>
              <span class="days-badge ${badge.cls}">${escapeHtml(badge.text)}</span>
            </div>
            <h3 class="exam-name">${escapeHtml(ex.courseName)}</h3>
            <div class="exam-date">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <span>${escapeHtml(ex.label)}</span>
            </div>
            <div class="exam-readiness">
              <div class="exam-readiness-row">
                <span>ความพร้อม (${ex.doneCount}/${ex.itemCount} บท)</span>
                <span style="font-family: var(--font-mono);">${ex.readiness}%</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width: ${ex.readiness}%; background: ${barColor};"></div>
              </div>
            </div>
          </button>
        `;
      })
      .join("");
  }

  function renderSidebar() {
    const allItems = state.courses.flatMap((c) => c.items);
    const totalPct = calcAvgProgress(allItems);
    const allPendingTasks = getAllPendingTasksSorted();
    els.totalItemsBadge.textContent = `${allItems.length} หัวข้อ`;

    let allTaskPillHtml = "";
    if (allPendingTasks.length > 0) {
      const minDays = allPendingTasks.reduce((min, { task }) => {
        if (!task.dueDate) return min;
        return Math.min(min, getDaysUntil(task.dueDate));
      }, Infinity);
      const pillCls = minDays <= 1 ? "urgent" : minDays <= 3 ? "soon" : "";
      allTaskPillHtml = `<span class="sidebar-task-pill ${pillCls}">${allPendingTasks.length} งาน</span>`;
    }

    const allBtn = `
      <button type="button" class="course-nav-item ${state.selectedCourse === "ALL" ? "active" : ""}" data-select-course="ALL">
        <div class="course-nav-top">
          <div class="course-nav-left">
            <span class="color-dot" style="background: var(--accent);"></span>
            <span class="course-nav-code">ALL</span>
            ${allTaskPillHtml}
          </div>
          <span class="course-nav-pct">${totalPct}%</span>
        </div>
        <div class="course-nav-name">ภาพรวมทุกรายวิชา</div>
        <div class="course-nav-meta">
          <div class="progress-track">
            <div class="progress-fill" style="width: ${totalPct}%; background: var(--accent);"></div>
          </div>
          <span class="course-nav-count">${allItems.length} รายการ</span>
        </div>
      </button>
    `;

    const courseBtns = state.courses
      .map((course) => {
        const theme = getCourseTheme(course.code);
        const pct = calcAvgProgress(course.items);
        const isActive = state.selectedCourse === course.code;
        const pendingTasks = (course.tasks || []).filter((t) => !t.done);
        let taskPillHtml = "";
        if (pendingTasks.length > 0) {
          const minDays = pendingTasks.reduce((min, t) => {
            if (!t.dueDate) return min;
            return Math.min(min, getDaysUntil(t.dueDate));
          }, Infinity);
          const pillCls = minDays <= 1 ? "urgent" : minDays <= 3 ? "soon" : "";
          taskPillHtml = `<span class="sidebar-task-pill ${pillCls}">${pendingTasks.length} งาน</span>`;
        }
        return `
          <button type="button" class="course-nav-item ${isActive ? "active" : ""}" data-select-course="${escapeHtml(course.code)}">
            <div class="course-nav-top">
              <div class="course-nav-left">
                <span class="color-dot" style="background: ${theme.color};"></span>
                <span class="course-nav-code">${escapeHtml(course.code)}</span>
                ${taskPillHtml}
              </div>
              <span class="course-nav-pct">${course.items.length ? pct + "%" : "—"}</span>
            </div>
            <div class="course-nav-name" title="${escapeHtml(course.name)}">${escapeHtml(course.name)}</div>
            <div class="course-nav-meta">
              <div class="progress-track">
                <div class="progress-fill" style="width: ${pct}%; background: ${theme.color};"></div>
              </div>
              <span class="course-nav-count">${course.items.length} บท</span>
            </div>
          </button>
        `;
      })
      .join("");

    els.courseNav.innerHTML = allBtn + courseBtns;
  }

  function renderCourseHero() {
    if (state.selectedCourse === "ALL") {
      const allItems = state.courses.flatMap((c) => c.items);
      const pct = calcAvgProgress(allItems);
      const done = allItems.filter((i) => i.progress >= 100).length;
      const withFiles = allItems.filter((i) => Boolean(i.driveUrl)).length;
      const noted = allItems.filter(itemHasNoteContent).length;
      const sumTotalPages = allItems.reduce((acc, i) => acc + (i.totalPages || 0), 0);
      const sumReadPages = allItems.reduce((acc, i) => acc + (i.totalPages ? Math.min(i.totalPages, i.pagesRead || 0) : 0), 0);
      const allPendingCount = getAllPendingTasksSorted().length;

      els.courseHero.innerHTML = `
        <div class="hero-top">
          <div class="hero-title-group">
            <div class="hero-badges">
              <span class="code-chip">ALL COURSES</span>
              <span class="weight-chip">${state.courses.length} รายวิชา</span>
              <span class="weight-chip">มีไฟล์ ${withFiles}/${allItems.length}</span>
            </div>
            <h2 class="hero-title">รายการบทเรียนและเอกสารทั้งหมด</h2>
          </div>
          <div class="hero-actions">
            <button type="button" class="btn btn-primary btn-sm" id="heroAddBtn">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
              เพิ่มหัวข้อใหม่
            </button>
          </div>
        </div>
        <div class="hero-progress-wrap">
          <div class="progress-track">
            <div class="progress-fill" style="width: ${pct}%; background: var(--accent);"></div>
          </div>
          <span class="hero-progress-pct">${pct}%</span>
        </div>
        <div class="hero-exams-row">
          <span class="exam-pill-info">อ่านจบแล้ว <strong>${done}</strong> จาก <strong>${allItems.length}</strong> หัวข้อ</span>
          ${allPendingCount > 0 ? `<span class="exam-pill-info">งานค้างส่ง <strong>${allPendingCount}</strong> รายการ</span>` : ""}
          ${sumTotalPages > 0 ? `<span class="exam-pill-info">อ่านไปแล้ว <strong>${sumReadPages.toLocaleString()}</strong> / <strong>${sumTotalPages.toLocaleString()}</strong> หน้า</span>` : ""}
          <span class="exam-pill-info">จดโน้ตแล้ว <strong>${noted}</strong> บท</span>
          <span class="exam-pill-info">รออัปโหลดไฟล์ <strong>${allItems.length - withFiles}</strong> หัวข้อ</span>
        </div>
      `;
    } else {
      const course = state.courses.find((c) => c.code === state.selectedCourse);
      if (!course) return;
      const theme = getCourseTheme(course.code);
      const pct = calcAvgProgress(course.items);
      const done = course.items.filter((i) => i.progress >= 100).length;
      const noted = course.items.filter(itemHasNoteContent).length;
      const sumTotalPages = course.items.reduce((acc, i) => acc + (i.totalPages || 0), 0);
      const sumReadPages = course.items.reduce((acc, i) => acc + (i.totalPages ? Math.min(i.totalPages, i.pagesRead || 0) : 0), 0);
      const folderHref = safeUrl(course.folderUrl);

      let examPills = "";
      if (course.midterm) {
        const d = getDaysUntil(course.midterm.date);
        examPills += `<span class="exam-pill-info"><span class="period-badge period-Midterm">Midterm ${escapeHtml(course.midterm.weight)}</span> <strong>${escapeHtml(course.midterm.label)}</strong> (${d >= 0 ? `อีก ${d} วัน` : "ผ่านแล้ว"})</span>`;
      }
      if (course.final) {
        const d = getDaysUntil(course.final.date);
        examPills += `<span class="exam-pill-info"><span class="period-badge period-Final">Final ${escapeHtml(course.final.weight)}</span> <strong>${escapeHtml(course.final.label)}</strong> (${d >= 0 ? `อีก ${d} วัน` : "ผ่านแล้ว"})</span>`;
      }
      if (!course.midterm && !course.final) {
        examPills = `<span class="exam-pill-info"><span class="period-badge period-Lab">Lab / Project</span> ไม่มีตารางสอบกลางภาคและปลายภาค</span>`;
      }
      if (sumTotalPages > 0) {
        examPills += `<span class="exam-pill-info">อ่านแล้ว <strong>${sumReadPages.toLocaleString()} / ${sumTotalPages.toLocaleString()}</strong> หน้า</span>`;
      }
      const pendingTaskCount = (course.tasks || []).filter((t) => !t.done).length;
      if (pendingTaskCount > 0) {
        examPills += `<span class="exam-pill-info">งานค้างส่ง <strong>${pendingTaskCount}</strong> รายการ</span>`;
      }

      els.courseHero.innerHTML = `
        <div class="hero-top">
          <div class="hero-title-group">
            <div class="hero-badges">
              <span class="code-chip" style="background: ${theme.soft}; color: ${theme.color};">${escapeHtml(course.code)}</span>
              <span class="weight-chip">${done}/${course.items.length} บทเสร็จแล้ว</span>
              ${noted > 0 ? `<span class="weight-chip">มีโน้ต ${noted} บท</span>` : ""}
            </div>
            <h2 class="hero-title">${escapeHtml(course.name)}</h2>
          </div>
          <div class="hero-actions">
            ${
              folderHref
                ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(folderHref)}" target="_blank" rel="noopener noreferrer">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
                    เปิดโฟลเดอร์ Drive
                  </a>`
                : ""
            }
            <button type="button" class="btn btn-primary btn-sm" id="heroAddBtn">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
              เพิ่มหัวข้อในวิชานี้
            </button>
          </div>
        </div>
        <div class="hero-exams-row">${examPills}</div>
        <div class="hero-progress-wrap">
          <div class="progress-track">
            <div class="progress-fill" style="width: ${pct}%; background: ${theme.color};"></div>
          </div>
          <span class="hero-progress-pct" style="color: ${theme.color};">${pct}%</span>
        </div>
      `;
    }

    const heroAddBtn = document.getElementById("heroAddBtn");
    if (heroAddBtn) {
      heroAddBtn.addEventListener("click", () => {
        openTopicModal({
          courseCode: state.selectedCourse === "ALL" ? state.courses[0]?.code : state.selectedCourse
        });
      });
    }
  }

  function matchesFilters(item, course) {
    if (state.periodFilter !== "ALL" && item.period !== state.periodFilter) {
      return false;
    }
    if (state.statusFilter === "NOT_STARTED" && item.progress > 0) return false;
    if (state.statusFilter === "IN_PROGRESS" && (item.progress <= 0 || item.progress >= 100)) return false;
    if (state.statusFilter === "DONE" && item.progress < 100) return false;
    if (state.statusFilter === "HAS_NOTE" && !itemHasNoteContent(item)) return false;
    if (state.statusFilter === "HAS_FILE" && !item.driveUrl) return false;
    if (state.statusFilter === "NO_FILE" && item.driveUrl) return false;

    if (state.searchQuery) {
      const q = state.searchQuery.toLowerCase();
      const captions = (item.images || []).map((i) => i.caption || "").join(" ");
      const hay = `${item.title} ${item.fileName || ""} ${item.period} ${item.note || ""} ${captions} ${course.code} ${course.name}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function sortItems(entries) {
    const arr = [...entries];
    if (state.sortBy === "PROGRESS_ASC") {
      arr.sort((a, b) => a.item.progress - b.item.progress);
    } else if (state.sortBy === "PROGRESS_DESC") {
      arr.sort((a, b) => b.item.progress - a.item.progress);
    }
    return arr;
  }

  function renderTopicCard(course, item, index) {
    const isDone = item.progress >= 100;
    const driveHref = safeUrl(item.driveUrl);
    const pctColor = progressColor(item.progress);
    const hasNote = itemHasNoteContent(item);
    const imgCount = (item.images || []).length;
    const remain = formatRemainText(item);

    const noteBtnLabel = hasNote
      ? imgCount > 0
        ? `โน้ต (${imgCount} รูป)`
        : "ดูโน้ต"
      : "จดโน้ต";

    const fileHtml = driveHref
      ? `<a class="file-link" href="${escapeHtml(driveHref)}" target="_blank" rel="noopener noreferrer" title="เปิดไฟล์ ${escapeHtml(item.fileName || "Google Drive")}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          <span>${escapeHtml(item.fileName || "เปิดไฟล์ Google Drive")}</span>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </a>`
      : `<button type="button" class="file-missing-btn" data-attach-course="${escapeHtml(course.code)}" data-attach-index="${index}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
          รอไฟล์ · คลิกแนบลิงก์
        </button>`;

    const noteBtnHtml = `
      <button type="button" class="note-btn ${hasNote ? "has-note" : ""}" data-note-course="${escapeHtml(course.code)}" data-note-index="${index}">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        <span>${noteBtnLabel}</span>
      </button>
    `;

    // Inline compact preview of note text + up to 3 image thumbnails
    let notePreviewHtml = "";
    if (hasNote) {
      const previewImgs = (item.images || []).slice(0, 3);
      const extraCount = (item.images || []).length - previewImgs.length;
      const thumbsHtml =
        previewImgs.length > 0
          ? `<div class="topic-note-thumbs">
              ${previewImgs
                .map((img) => {
                  const src = imageCache.get(img.id);
                  return src
                    ? `<img class="topic-note-thumb" src="${src}" alt="${escapeHtml(img.caption || "รูปโน้ต")}" />`
                    : `<span class="topic-note-more">รูป</span>`;
                })
                .join("")}
              ${extraCount > 0 ? `<span class="topic-note-more">+${extraCount}</span>` : ""}
            </div>`
          : "";

      const textPreview = item.note && item.note.trim()
        ? escapeHtml(item.note.trim())
        : `แนบรูปภาพประกอบ ${imgCount} รูป (คลิกเพื่อดูหรือเพิ่มโน้ต)`;

      notePreviewHtml = `
        <div class="topic-note-preview" data-note-course="${escapeHtml(course.code)}" data-note-index="${index}" title="คลิกเพื่อเปิดแก้ไขโน้ตและดูรูปภาพ">
          <p class="topic-note-text">${textPreview}</p>
          ${thumbsHtml}
        </div>
      `;
    }

    return `
      <article class="topic-card ${isDone ? "is-done" : ""}" data-card-course="${escapeHtml(course.code)}" data-card-index="${index}">
        <div class="topic-row-top">
          <div class="topic-main">
            <button
              type="button"
              class="check-toggle ${isDone ? "checked" : ""}"
              data-toggle-course="${escapeHtml(course.code)}"
              data-toggle-index="${index}"
              title="${isDone ? "ทำเครื่องหมายว่ายังไม่เสร็จ" : "ทำเครื่องหมายว่าอ่านจบ 100%"}"
              aria-label="สลับสถานะเสร็จสิ้น"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </button>
            <div class="topic-info">
              <h4 class="topic-title">${escapeHtml(item.title)}</h4>
              <div class="topic-meta">
                <span class="period-badge period-${escapeHtml(item.period)}">${escapeHtml(item.period)}</span>
                ${fileHtml}
                ${noteBtnHtml}
              </div>
            </div>
          </div>

          <div class="topic-actions">
            <button type="button" class="icon-action" data-edit-course="${escapeHtml(course.code)}" data-edit-index="${index}" title="แก้ไขหัวข้อ" aria-label="แก้ไขหัวข้อ">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button type="button" class="icon-action delete" data-delete-course="${escapeHtml(course.code)}" data-delete-index="${index}" title="ลบหัวข้อ" aria-label="ลบหัวข้อ">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </div>

        ${notePreviewHtml}

        <div class="page-tracker-row">
          <div class="page-input-group">
            <span class="page-input-label">อ่านแล้ว</span>
            <input
              type="number"
              min="0"
              step="1"
              class="page-field"
              data-page-field="read"
              data-page-course="${escapeHtml(course.code)}"
              data-page-index="${index}"
              value="${item.pagesRead || 0}"
              aria-label="หน้าที่อ่านแล้วของ ${escapeHtml(item.title)}"
            />
            <span class="page-sep">/</span>
            <input
              type="number"
              min="0"
              step="1"
              class="page-field"
              data-page-field="total"
              data-page-course="${escapeHtml(course.code)}"
              data-page-index="${index}"
              value="${item.totalPages ? item.totalPages : ""}"
              placeholder="ทั้งหมด"
              aria-label="จำนวนหน้าทั้งหมดของ ${escapeHtml(item.title)}"
            />
            <span class="page-unit">หน้า</span>
          </div>

          <div class="page-nudges">
            <button type="button" class="nudge-btn" data-nudge-course="${escapeHtml(course.code)}" data-nudge-index="${index}" data-nudge-delta="-1" title="ลด 1 หน้า">-1</button>
            <button type="button" class="nudge-btn" data-nudge-course="${escapeHtml(course.code)}" data-nudge-index="${index}" data-nudge-delta="1" title="เพิ่ม 1 หน้า">+1</button>
            <button type="button" class="nudge-btn" data-nudge-course="${escapeHtml(course.code)}" data-nudge-index="${index}" data-nudge-delta="5" title="เพิ่ม 5 หน้า">+5</button>
          </div>

          <div class="page-bar-wrap">
            <div class="progress-track">
              <div class="progress-fill topic-progress-fill" style="width: ${item.progress}%; background: ${pctColor};"></div>
            </div>
            <span class="progress-pct-label" style="color: ${pctColor};">${item.progress}%</span>
            <span class="page-remain ${remain.done ? "done" : ""}">${escapeHtml(remain.text)}</span>
          </div>
        </div>
      </article>
    `;
  }

  function renderTopics() {
    const targetCourses =
      state.selectedCourse === "ALL"
        ? state.courses
        : state.courses.filter((c) => c.code === state.selectedCourse);

    if (state.selectedCourse !== "ALL" && targetCourses.length === 1 && targetCourses[0].items.length === 0) {
      const course = targetCourses[0];
      const folderHref = safeUrl(course.folderUrl);
      els.topicsList.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
          </div>
          <h3>ยังไม่มีรายการหัวข้อในวิชา ${escapeHtml(course.code)}</h3>
          <p>คุณสามารถเปิดโฟลเดอร์ Google Drive เพื่อเช็กสไลด์หรือเอกสารล่าสุด แล้วกดเพิ่มหัวข้อเข้าตารางติดตามได้ทันที</p>
          <div class="empty-actions">
            ${
              folderHref
                ? `<a class="btn btn-secondary" href="${escapeHtml(folderHref)}" target="_blank" rel="noopener noreferrer">เปิดโฟลเดอร์ Google Drive</a>`
                : ""
            }
            <button type="button" class="btn btn-primary" data-empty-add="${escapeHtml(course.code)}">+ เพิ่มหัวข้อแรก</button>
          </div>
        </div>
      `;
      return;
    }

    const groupsHtml = [];
    let totalMatched = 0;

    targetCourses.forEach((course) => {
      const indexed = course.items
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => matchesFilters(item, course));

      if (indexed.length === 0) return;

      const sorted = sortItems(indexed);
      totalMatched += sorted.length;
      const theme = getCourseTheme(course.code);
      const groupPct = calcAvgProgress(sorted.map((s) => s.item));
      const folderHref = safeUrl(course.folderUrl);

      const headerHtml =
        state.selectedCourse === "ALL"
          ? `
            <div class="topic-group-header">
              <div class="topic-group-title">
                <span class="color-dot" style="background: ${theme.color};"></span>
                <span class="code-chip" style="background: ${theme.soft}; color: ${theme.color};">${escapeHtml(course.code)}</span>
                <span>${escapeHtml(course.name)}</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="badge-muted">${groupPct}%</span>
                ${
                  folderHref
                    ? `<a href="${escapeHtml(folderHref)}" target="_blank" rel="noopener noreferrer" class="badge-muted" title="เปิดโฟลเดอร์ Drive">Drive ↗</a>`
                    : ""
                }
              </div>
            </div>
          `
          : "";

      groupsHtml.push(`
        <div class="topic-group">
          ${headerHtml}
          ${sorted.map(({ item, idx }) => renderTopicCard(course, item, idx)).join("")}
        </div>
      `);
    });

    if (totalMatched === 0) {
      els.topicsList.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </div>
          <h3>ไม่พบหัวข้อที่ตรงกับเงื่อนไข</h3>
          <p>ลองล้างคำค้นหาหรือเปลี่ยนตัวกรองช่วงเวลา / สถานะดูครับ</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-secondary" id="clearFiltersBtn">ล้างตัวกรองทั้งหมด</button>
          </div>
        </div>
      `;
      const clearBtn = document.getElementById("clearFiltersBtn");
      if (clearBtn) {
        clearBtn.addEventListener("click", () => {
          state.periodFilter = "ALL";
          state.statusFilter = "ALL";
          state.searchQuery = "";
          els.searchInput.value = "";
          els.statusFilter.value = "ALL";
          syncPeriodPillsUI();
          renderTopics();
        });
      }
      return;
    }

    els.topicsList.innerHTML = groupsHtml.join("");
  }

  function syncPeriodPillsUI() {
    els.periodPills.querySelectorAll(".pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.period === state.periodFilter);
    });
  }

  function renderTasksPanel() {
    const isAll = state.selectedCourse === "ALL";
    const targetCourses = isAll
      ? state.courses
      : state.courses.filter((c) => c.code === state.selectedCourse);

    const allEntries = [];
    targetCourses.forEach((course) => {
      (course.tasks || []).forEach((task) => {
        allEntries.push({ course, task });
      });
    });

    const sorted = sortTaskEntries(allEntries);
    const pendingCount = sorted.filter((e) => !e.task.done).length;
    const doneCount = sorted.length - pendingCount;
    const visible = state.showCompletedTasks ? sorted : sorted.filter((e) => !e.task.done);

    const currentCourseObj = !isAll ? targetCourses[0] : null;
    const defaultType = currentCourseObj && !currentCourseObj.midterm && !currentCourseObj.final ? "Lab" : "Homework";

    const courseSelectHtml = isAll
      ? `<select id="quickTaskCourse" class="form-input" aria-label="เลือกรายวิชา">
          ${state.courses
            .map((c) => `<option value="${escapeHtml(c.code)}">${escapeHtml(c.code)} · ${escapeHtml(getCourseTheme(c.code).short)}</option>`)
            .join("")}
        </select>`
      : "";

    const tasksHtml =
      visible.length > 0
        ? `<div class="tasks-list">
            ${visible
              .map(({ course, task }) => {
                const theme = getCourseTheme(course.code);
                const badge = formatDeadlineBadge(task.dueDate, task.done);
                const dateText = task.dueDate
                  ? `กำหนดส่ง ${formatThaiDateShort(task.dueDate)}${task.dueTime ? ` เวลา ${task.dueTime}` : ""}`
                  : "ยังไม่ระบุวันกำหนดส่ง";
                const noteHref = safeUrl(task.note);
                const noteHtml = task.note
                  ? noteHref
                    ? `<a class="task-note-link" href="${escapeHtml(noteHref)}" target="_blank" rel="noopener noreferrer">ลิงก์ส่งงาน ↗</a>`
                    : `<span>· ${escapeHtml(task.note)}</span>`
                  : "";

                return `
                  <div class="task-item ${task.done ? "is-done" : ""} ${badge.overdue ? "is-overdue" : ""}">
                    <div class="task-left">
                      <button
                        type="button"
                        class="check-toggle ${task.done ? "checked" : ""}"
                        data-task-toggle-course="${escapeHtml(course.code)}"
                        data-task-toggle-id="${escapeHtml(task.id)}"
                        title="${task.done ? "เปลี่ยนเป็นยังไม่ส่ง" : "ทำเครื่องหมายว่าส่งแล้ว"}"
                        aria-label="สลับสถานะส่งงาน"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      </button>
                      <div class="task-body">
                        <div class="task-title-line">
                          ${
                            isAll
                              ? `<span class="code-chip" style="background: ${theme.soft}; color: ${theme.color};">${escapeHtml(course.code)}</span>`
                              : ""
                          }
                          <span class="task-type-badge task-type-${escapeHtml(task.type)}">${escapeHtml(TASK_TYPE_LABELS[task.type] || task.type)}</span>
                          <span class="task-name">${escapeHtml(task.title)}</span>
                        </div>
                        <div class="task-sub-line">
                          <span>${escapeHtml(dateText)}</span>
                          ${noteHtml}
                        </div>
                      </div>
                    </div>

                    <div class="task-right">
                      <span class="days-badge ${badge.cls}">${escapeHtml(badge.text)}</span>
                      <button type="button" class="icon-action" data-task-edit-course="${escapeHtml(course.code)}" data-task-edit-id="${escapeHtml(task.id)}" title="แก้ไขงาน" aria-label="แก้ไขงาน">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button type="button" class="icon-action delete" data-task-del-course="${escapeHtml(course.code)}" data-task-del-id="${escapeHtml(task.id)}" title="ลบงาน" aria-label="ลบงาน">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                      </button>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>`
        : `<div class="tasks-empty-hint">${
            doneCount > 0 && !state.showCompletedTasks
              ? `ส่งงานครบหมดแล้ว (${doneCount} รายการที่ส่งแล้วถูกซ่อนอยู่)`
              : "ยังไม่มีงานหรือเดดไลน์ในหน้านี้ — พิมพ์ชื่องานและเลือกวันส่งในช่องด้านบนเพื่อเริ่มติดตามได้เลยครับ"
          }</div>`;

    els.tasksPanel.innerHTML = `
      <div class="tasks-header">
        <div class="tasks-header-left">
          <h3 class="tasks-title">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--accent);"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            <span>งาน / แล็บ / ควิซ &amp; เดดไลน์</span>
          </h3>
          <span class="badge-muted">${pendingCount > 0 ? `ค้างส่ง ${pendingCount} งาน` : "ไม่มีงานค้าง ✓"}</span>
        </div>
        <div class="tasks-header-right">
          ${
            doneCount > 0
              ? `<button type="button" class="btn btn-secondary btn-sm" id="toggleDoneTasksBtn">${
                  state.showCompletedTasks ? `ซ่อนที่ส่งแล้ว (${doneCount})` : `แสดงที่ส่งแล้ว (${doneCount})`
                }</button>`
              : ""
          }
        </div>
      </div>

      <form class="task-quick-form ${isAll ? "with-course" : ""}" id="quickTaskForm">
        ${courseSelectHtml}
        <input
          type="text"
          id="quickTaskTitle"
          class="form-input task-input-title"
          placeholder="เพิ่มงาน เช่น ส่งรายงาน Lab 1, สอบ Quiz 1, โปรเจกต์..."
          required
        />
        <select id="quickTaskType" class="form-input" aria-label="ประเภทงาน">
          <option value="Homework" ${defaultType === "Homework" ? "selected" : ""}>การบ้าน</option>
          <option value="Lab" ${defaultType === "Lab" ? "selected" : ""}>Lab</option>
          <option value="Quiz" ${defaultType === "Quiz" ? "selected" : ""}>Quiz</option>
          <option value="Project" ${defaultType === "Project" ? "selected" : ""}>โปรเจกต์</option>
        </select>
        <input type="date" id="quickTaskDate" class="form-input" aria-label="วันกำหนดส่ง" title="วันกำหนดส่ง (เดดไลน์)" />
        <input type="time" id="quickTaskTime" class="form-input" aria-label="เวลาส่ง" title="เวลาส่ง (ไม่บังคับ)" />
        <button type="submit" class="btn btn-primary btn-sm task-submit-btn">+ เพิ่มงาน</button>
      </form>

      ${tasksHtml}
    `;
  }

  function openTaskModal(courseCode, taskId) {
    const course = state.courses.find((c) => c.code === courseCode);
    const task = course && (course.tasks || []).find((t) => t.id === taskId);
    if (!task) return;

    els.taskEditCourse.innerHTML = state.courses
      .map(
        (c) =>
          `<option value="${escapeHtml(c.code)}" ${c.code === courseCode ? "selected" : ""}>${escapeHtml(c.code)} — ${escapeHtml(c.name)}</option>`
      )
      .join("");

    els.editTaskOrigCourse.value = courseCode;
    els.editTaskId.value = task.id;
    els.taskEditTitle.value = task.title;
    els.taskEditType.value = TASK_TYPE_LABELS[task.type] ? task.type : "Homework";
    els.taskEditDate.value = task.dueDate || "";
    els.taskEditTime.value = task.dueTime || "";
    els.taskEditStatus.value = task.done ? "done" : "pending";
    els.taskEditNote.value = task.note || "";

    els.taskModal.hidden = false;
    setTimeout(() => els.taskEditTitle.focus(), 30);
  }

  function renderAll() {
    renderKPIs();
    renderCountdowns();
    renderSidebar();
    renderCourseHero();
    renderTasksPanel();
    renderTopics();
  }

  // =========================================================================
  // Page-Based Progress Mutation (updates card in place while typing)
  // =========================================================================
  function updateCardProgressInPlace(courseCode, index, item) {
    const card = els.topicsList.querySelector(
      `[data-card-course="${CSS.escape(courseCode)}"][data-card-index="${index}"]`
    );
    if (!card) return;
    const isDone = item.progress >= 100;
    const pctColor = progressColor(item.progress);
    const remain = formatRemainText(item);

    card.classList.toggle("is-done", isDone);
    const toggle = card.querySelector(".check-toggle");
    if (toggle) toggle.classList.toggle("checked", isDone);

    const fill = card.querySelector(".topic-progress-fill");
    if (fill) {
      fill.style.width = `${item.progress}%`;
      fill.style.background = pctColor;
    }

    const label = card.querySelector(".progress-pct-label");
    if (label) {
      label.textContent = `${item.progress}%`;
      label.style.color = pctColor;
    }

    const remainEl = card.querySelector(".page-remain");
    if (remainEl) {
      remainEl.textContent = remain.text;
      remainEl.classList.toggle("done", remain.done);
    }
  }

  function setItemPages(courseCode, index, { pagesRead, totalPages }, { rerenderTopics = false, clampRead = false } = {}) {
    const course = state.courses.find((c) => c.code === courseCode);
    if (!course || !course.items[index]) return;
    const item = course.items[index];

    const nextTotal = totalPages !== undefined ? totalPages : item.totalPages;
    let nextRead = pagesRead !== undefined ? Math.max(0, pagesRead) : item.pagesRead || 0;
    if (clampRead && nextTotal && nextTotal > 0 && nextRead > nextTotal) {
      nextRead = nextTotal;
    }

    item.totalPages = nextTotal && nextTotal > 0 ? nextTotal : null;
    item.pagesRead = nextRead;
    item.progress = item.totalPages ? calcProgressFromPages(item.pagesRead, item.totalPages) : 0;

    saveCourses();
    renderKPIs();
    renderCountdowns();
    renderSidebar();
    renderCourseHero();

    if (rerenderTopics) {
      renderTopics();
    } else {
      updateCardProgressInPlace(courseCode, index, item);
    }
  }

  function toggleItemDone(courseCode, index) {
    const course = state.courses.find((c) => c.code === courseCode);
    if (!course || !course.items[index]) return;
    const item = course.items[index];

    if (item.progress >= 100) {
      item.pagesRead = 0;
      item.progress = 0;
      showToast("รีเซ็ตความคืบหน้าเป็น 0%");
    } else {
      if (item.totalPages && item.totalPages > 0) {
        item.pagesRead = item.totalPages;
      }
      item.progress = 100;
      showToast("ทำเครื่องหมายเสร็จสิ้น 100%");
    }

    saveCourses();
    renderAll();
  }

  // =========================================================================
  // Chapter Note Modal & Image Gallery
  // =========================================================================
  function getActiveNoteItem() {
    if (!state.activeNote) return null;
    const course = state.courses.find((c) => c.code === state.activeNote.courseCode);
    if (!course) return null;
    const item = course.items[state.activeNote.itemIndex];
    return item ? { course, item } : null;
  }

  function openNoteModal(courseCode, itemIndex) {
    const course = state.courses.find((c) => c.code === courseCode);
    const item = course && course.items[itemIndex];
    if (!item) return;

    state.activeNote = { courseCode, itemIndex };
    const theme = getCourseTheme(course.code);

    const pageBadgeText = item.totalPages
      ? `${item.pagesRead || 0}/${item.totalPages} หน้า (${item.progress}%)`
      : `${item.progress}%`;

    els.noteModalBadges.innerHTML = `
      <span class="code-chip" style="background: ${theme.soft}; color: ${theme.color};">${escapeHtml(course.code)}</span>
      <span class="period-badge period-${escapeHtml(item.period)}">${escapeHtml(item.period)}</span>
      <span class="weight-chip">${pageBadgeText}</span>
    `;
    els.noteModalTitle.textContent = item.title;
    els.noteTextarea.value = item.note || "";
    els.noteSaveStatus.textContent = "บันทึกอัตโนมัติ";
    renderNoteGallery();

    els.noteModal.hidden = false;
    setTimeout(() => els.noteTextarea.focus(), 30);
  }

  function renderNoteGallery() {
    const active = getActiveNoteItem();
    if (!active) return;
    const imgs = active.item.images || [];
    els.noteImageCount.textContent = String(imgs.length);

    if (imgs.length === 0) {
      els.noteGallery.innerHTML = "";
      return;
    }

    els.noteGallery.innerHTML = imgs
      .map((img, idx) => {
        const src = imageCache.get(img.id) || "";
        return `
          <div class="gallery-card" data-gallery-idx="${idx}">
            <div class="gallery-thumb-wrap" data-open-lightbox="${idx}">
              ${
                src
                  ? `<img src="${src}" alt="${escapeHtml(img.caption || `รูปภาพ ${idx + 1}`)}" loading="lazy" />`
                  : `<div style="display:grid;place-items:center;height:100%;font-size:0.78rem;color:var(--text-muted);">ไม่พบไฟล์รูป</div>`
              }
              <button type="button" class="gallery-delete-btn" data-remove-img="${idx}" title="ลบรูปนี้" aria-label="ลบรูปนี้">&times;</button>
            </div>
            <input
              type="text"
              class="gallery-caption-input"
              data-caption-idx="${idx}"
              value="${escapeHtml(img.caption || "")}"
              placeholder="คำอธิบายภาพ (ไม่บังคับ)..."
            />
          </div>
        `;
      })
      .join("");
  }

  function flushNoteTextSave(shouldRerender = true) {
    if (noteSaveTimer) {
      clearTimeout(noteSaveTimer);
      noteSaveTimer = null;
    }
    const active = getActiveNoteItem();
    if (!active) return;
    active.item.note = els.noteTextarea.value;
    saveCourses();
    els.noteSaveStatus.textContent = "บันทึกแล้ว ✓";
    if (shouldRerender) {
      renderKPIs();
      renderCourseHero();
      renderTopics();
    }
  }

  async function addImageFilesToActiveNote(fileList) {
    const active = getActiveNoteItem();
    if (!active || !fileList || fileList.length === 0) return;

    const imageFiles = Array.from(fileList).filter((f) => f && f.type && f.type.startsWith("image/"));
    if (imageFiles.length === 0) {
      showToast("กรุณาเลือกเฉพาะไฟล์รูปภาพ (PNG, JPG, WebP ฯลฯ)");
      return;
    }

    els.noteSaveStatus.textContent = "กำลังบันทึกรูป...";
    let added = 0;

    for (const file of imageFiles) {
      try {
        const dataUrl = await compressImageFile(file);
        const id = generateImageId();
        await ImageStore.put(id, dataUrl);
        if (!Array.isArray(active.item.images)) active.item.images = [];
        const defaultCaption = file.name && file.name !== "image.png" ? file.name.replace(/\.[^.]+$/, "") : "";
        active.item.images.push({ id, caption: defaultCaption });
        added++;
      } catch (err) {
        console.error(err);
      }
    }

    if (added > 0) {
      saveCourses();
      renderNoteGallery();
      renderKPIs();
      renderCourseHero();
      renderTopics();
      els.noteSaveStatus.textContent = "บันทึกแล้ว ✓";
      showToast(`เพิ่มรูปภาพแล้ว ${added} รูป`);
    }
  }

  // Lightbox
  function openLightbox(images, startIndex) {
    if (!images || images.length === 0) return;
    state.lightbox = { images, index: startIndex };
    renderLightbox();
    els.imageLightbox.hidden = false;
  }

  function renderLightbox() {
    if (!state.lightbox) return;
    const { images, index } = state.lightbox;
    const current = images[index];
    if (!current) return;
    const src = imageCache.get(current.id) || "";
    els.lightboxImg.src = src;
    const label = current.caption ? `${current.caption} (${index + 1}/${images.length})` : `รูปภาพ ${index + 1} / ${images.length}`;
    els.lightboxCaption.textContent = label;
    els.lightboxDownloadBtn.href = src;
    els.lightboxDownloadBtn.download = `${(current.caption || "study-note").replace(/[^\w\u0E00-\u0E7F-]+/g, "_")}.jpg`;
    els.lightboxPrevBtn.hidden = images.length <= 1;
    els.lightboxNextBtn.hidden = images.length <= 1;
  }

  function closeLightbox() {
    els.imageLightbox.hidden = true;
    state.lightbox = null;
  }

  function stepLightbox(delta) {
    if (!state.lightbox) return;
    const len = state.lightbox.images.length;
    state.lightbox.index = (state.lightbox.index + delta + len) % len;
    renderLightbox();
  }

  // =========================================================================
  // Modals: Add / Edit Topic
  // =========================================================================
  function populateCourseDropdown(selectedCode) {
    els.topicCourse.innerHTML = state.courses
      .map(
        (c) =>
          `<option value="${escapeHtml(c.code)}" ${c.code === selectedCode ? "selected" : ""}>${escapeHtml(c.code)} — ${escapeHtml(c.name)}</option>`
      )
      .join("");
  }

  function openTopicModal({ courseCode, itemIndex = null, focusField = null } = {}) {
    const targetCode = courseCode || state.courses[0]?.code || "";
    populateCourseDropdown(targetCode);

    if (itemIndex !== null) {
      const course = state.courses.find((c) => c.code === targetCode);
      const item = course && course.items[itemIndex];
      if (!item) return;

      els.topicModalTitle.textContent = "แก้ไขหัวข้อ / แนบลิงก์ไฟล์";
      els.editOriginalCourse.value = targetCode;
      els.editItemIndex.value = String(itemIndex);
      els.topicTitle.value = item.title;
      els.topicPeriod.value = ["Midterm", "Final", "Lab"].includes(item.period) ? item.period : "Midterm";
      els.topicPagesRead.value = item.pagesRead ? String(item.pagesRead) : "";
      els.topicTotalPages.value = item.totalPages ? String(item.totalPages) : "";
      els.topicProgressValue.textContent = `${item.progress}%`;
      els.topicFileName.value = item.fileName || "";
      els.topicDriveUrl.value = item.driveUrl || "";
    } else {
      const course = state.courses.find((c) => c.code === targetCode);
      const defaultPeriod = course && !course.midterm && !course.final ? "Lab" : "Midterm";

      els.topicModalTitle.textContent = "เพิ่มหัวข้อใหม่";
      els.editOriginalCourse.value = "";
      els.editItemIndex.value = "";
      els.topicTitle.value = "";
      els.topicPeriod.value = defaultPeriod;
      els.topicPagesRead.value = "";
      els.topicTotalPages.value = "";
      els.topicProgressValue.textContent = "0%";
      els.topicFileName.value = "";
      els.topicDriveUrl.value = "";
    }

    els.topicModal.hidden = false;
    setTimeout(() => {
      if (focusField === "driveUrl") {
        els.topicDriveUrl.focus();
      } else {
        els.topicTitle.focus();
      }
    }, 30);
  }

  function closeModal(modalEl) {
    if (modalEl === els.noteModal && !modalEl.hidden) {
      flushNoteTextSave(true);
      state.activeNote = null;
    }
    modalEl.hidden = true;
  }

  // =========================================================================
  // Modals: JSON Sync (supports plain JSON array AND full backup with images)
  // =========================================================================
  function openJsonModal() {
    els.jsonTextarea.value = JSON.stringify(serializeCoursesForJson(false), null, 2);
    els.jsonError.hidden = true;
    els.jsonModal.hidden = false;
  }

  async function applyJsonText(rawText) {
    try {
      const parsed = JSON.parse(rawText);
      let coursesInput = null;
      let imagesMap = null;

      if (Array.isArray(parsed)) {
        coursesInput = parsed;
      } else if (parsed && typeof parsed === "object" && Array.isArray(parsed.courses)) {
        coursesInput = parsed.courses;
        if (parsed.images && typeof parsed.images === "object") {
          imagesMap = parsed.images;
        }
      } else {
        throw new Error("ข้อมูล JSON ต้องเป็น Array ของรายวิชา [...] หรือไฟล์สำรองข้อมูลจากแอปนี้");
      }

      coursesInput.forEach((c, idx) => {
        if (!c || typeof c !== "object" || !c.code || !c.name) {
          throw new Error(`รายวิชาลำดับที่ ${idx + 1} ต้องมีฟิลด์ code และ name`);
        }
        if (c.items && !Array.isArray(c.items)) {
          throw new Error(`ฟิลด์ items ของวิชา ${c.code} ต้องเป็น Array`);
        }
      });

      if (imagesMap) {
        const entries = Object.entries(imagesMap);
        for (const [id, dataUrl] of entries) {
          if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/")) {
            await ImageStore.put(id, dataUrl);
          }
        }
      }

      state.courses = sanitizeCourses(coursesInput);
      saveCourses();
      if (state.selectedCourse !== "ALL" && !state.courses.some((c) => c.code === state.selectedCourse)) {
        state.selectedCourse = "ALL";
      }
      renderAll();
      closeModal(els.jsonModal);
      showToast(imagesMap ? "นำเข้าข้อมูลและรูปภาพทั้งหมดเรียบร้อยแล้ว" : "นำเข้าข้อมูล JSON เรียบร้อยแล้ว");
    } catch (err) {
      els.jsonError.textContent = `รูปแบบ JSON ไม่ถูกต้อง: ${err.message}`;
      els.jsonError.hidden = false;
    }
  }

  function downloadFile(filename, textContent) {
    const blob = new Blob([textContent], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  // =========================================================================
  // Event Listeners
  // =========================================================================
  function bindEvents() {
    els.themeToggleBtn.addEventListener("click", toggleTheme);

    document.querySelectorAll("[data-exam-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.examTab = btn.dataset.examTab;
        document.querySelectorAll("[data-exam-tab]").forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        renderCountdowns();
      });
    });

    els.examGrid.addEventListener("click", (e) => {
      const taskCard = e.target.closest("[data-jump-task-course]");
      if (taskCard) {
        state.selectedCourse = taskCard.dataset.jumpTaskCourse;
        renderSidebar();
        renderCourseHero();
        renderTasksPanel();
        renderTopics();
        els.tasksPanel.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }

      const card = e.target.closest("[data-jump-course]");
      if (!card) return;
      state.selectedCourse = card.dataset.jumpCourse;
      state.periodFilter = card.dataset.jumpPeriod;
      syncPeriodPillsUI();
      renderSidebar();
      renderCourseHero();
      renderTasksPanel();
      renderTopics();
      els.courseHero.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    els.courseNav.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-select-course]");
      if (!btn) return;
      state.selectedCourse = btn.dataset.selectCourse;
      renderSidebar();
      renderCourseHero();
      renderTasksPanel();
      renderTopics();
    });

    els.searchInput.addEventListener("input", (e) => {
      state.searchQuery = e.target.value.trim();
      renderTopics();
    });

    els.periodPills.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-period]");
      if (!btn) return;
      state.periodFilter = btn.dataset.period;
      syncPeriodPillsUI();
      renderTopics();
    });

    els.statusFilter.addEventListener("change", (e) => {
      state.statusFilter = e.target.value;
      renderTopics();
    });

    els.sortSelect.addEventListener("change", (e) => {
      state.sortBy = e.target.value;
      renderTopics();
    });

    // Global keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (!els.imageLightbox.hidden) {
        if (e.key === "Escape") closeLightbox();
        else if (e.key === "ArrowLeft") stepLightbox(-1);
        else if (e.key === "ArrowRight") stepLightbox(1);
        return;
      }

      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
        e.preventDefault();
        els.searchInput.focus();
      } else if (e.key === "Escape") {
        closeModal(els.noteModal);
        closeModal(els.topicModal);
        closeModal(els.jsonModal);
        closeModal(els.taskModal);
        closeModal(els.cloudModal);
      }
    });

    // Paste image directly with Ctrl+V while Note Modal is open
    document.addEventListener("paste", (e) => {
      if (els.noteModal.hidden) return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const pastedImages = [];
      for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) pastedImages.push(f);
        }
      }
      if (pastedImages.length > 0) {
        e.preventDefault();
        addImageFilesToActiveNote(pastedImages);
      }
    });

    // Topic list interactions
    els.topicsList.addEventListener("click", async (e) => {
      const toggleBtn = e.target.closest("[data-toggle-course]");
      if (toggleBtn) {
        toggleItemDone(toggleBtn.dataset.toggleCourse, Number(toggleBtn.dataset.toggleIndex));
        return;
      }

      const nudgeBtn = e.target.closest("[data-nudge-course]");
      if (nudgeBtn) {
        const code = nudgeBtn.dataset.nudgeCourse;
        const idx = Number(nudgeBtn.dataset.nudgeIndex);
        const delta = Number(nudgeBtn.dataset.nudgeDelta);
        const course = state.courses.find((c) => c.code === code);
        const item = course && course.items[idx];
        if (!item) return;

        const nextRead = Math.max(0, (item.pagesRead || 0) + delta);
        setItemPages(code, idx, { pagesRead: nextRead }, { rerenderTopics: true, clampRead: true });

        if (!item.totalPages && delta > 0) {
          showToast("กรอกช่อง 'ทั้งหมด' เพื่อคำนวณ % อัตโนมัติ");
          const totalInput = els.topicsList.querySelector(
            `[data-page-field="total"][data-page-course="${CSS.escape(code)}"][data-page-index="${idx}"]`
          );
          if (totalInput) totalInput.focus();
        }
        return;
      }

      const noteTrigger = e.target.closest("[data-note-course]");
      if (noteTrigger) {
        openNoteModal(noteTrigger.dataset.noteCourse, Number(noteTrigger.dataset.noteIndex));
        return;
      }

      const attachBtn = e.target.closest("[data-attach-course]");
      if (attachBtn) {
        openTopicModal({
          courseCode: attachBtn.dataset.attachCourse,
          itemIndex: Number(attachBtn.dataset.attachIndex),
          focusField: "driveUrl"
        });
        return;
      }

      const editBtn = e.target.closest("[data-edit-course]");
      if (editBtn) {
        openTopicModal({
          courseCode: editBtn.dataset.editCourse,
          itemIndex: Number(editBtn.dataset.editIndex)
        });
        return;
      }

      const deleteBtn = e.target.closest("[data-delete-course]");
      if (deleteBtn) {
        const code = deleteBtn.dataset.deleteCourse;
        const idx = Number(deleteBtn.dataset.deleteIndex);
        const course = state.courses.find((c) => c.code === code);
        if (!course || !course.items[idx]) return;
        const target = course.items[idx];
        if (confirm(`ต้องการลบหัวข้อ "${target.title}" ใช่หรือไม่?`)) {
          for (const img of target.images || []) {
            await ImageStore.remove(img.id);
          }
          course.items.splice(idx, 1);
          saveCourses();
          renderAll();
          showToast("ลบหัวข้อเรียบร้อยแล้ว");
        }
        return;
      }

      const emptyAddBtn = e.target.closest("[data-empty-add]");
      if (emptyAddBtn) {
        openTopicModal({ courseCode: emptyAddBtn.dataset.emptyAdd });
      }
    });

    // Select number on focus for quick typing without pressing Backspace
    els.topicsList.addEventListener("focusin", (e) => {
      if (e.target.classList.contains("page-field")) {
        e.target.select();
      }
    });

    // Real-time page count inputs (no focus loss while typing)
    els.topicsList.addEventListener("input", (e) => {
      if (!e.target.classList.contains("page-field")) return;
      const code = e.target.dataset.pageCourse;
      const idx = Number(e.target.dataset.pageIndex);
      const field = e.target.dataset.pageField;

      if (field === "read") {
        const val = parsePageInt(e.target.value, false);
        setItemPages(code, idx, { pagesRead: val }, { rerenderTopics: false, clampRead: false });
      } else if (field === "total") {
        const val = parsePageInt(e.target.value, true);
        setItemPages(code, idx, { totalPages: val }, { rerenderTopics: false, clampRead: false });
      }
    });

    // Clamp & re-apply filters/sorting when user finishes editing page numbers
    els.topicsList.addEventListener("change", (e) => {
      if (!e.target.classList.contains("page-field")) return;
      const code = e.target.dataset.pageCourse;
      const idx = Number(e.target.dataset.pageIndex);
      const course = state.courses.find((c) => c.code === code);
      const item = course && course.items[idx];
      if (!item) return;

      if (item.totalPages && item.pagesRead > item.totalPages) {
        setItemPages(code, idx, { pagesRead: item.totalPages }, { rerenderTopics: true, clampRead: true });
      } else if (state.statusFilter !== "ALL" || state.sortBy !== "DEFAULT") {
        renderTopics();
      } else {
        // Normalize empty read input to 0 on blur
        const readInput = els.topicsList.querySelector(
          `[data-page-field="read"][data-page-course="${CSS.escape(code)}"][data-page-index="${idx}"]`
        );
        if (readInput && readInput.value === "") {
          readInput.value = String(item.pagesRead || 0);
        }
      }
    });

    // Open Topbar Modals
    els.openAddModalBtn.addEventListener("click", () => {
      openTopicModal({
        courseCode: state.selectedCourse === "ALL" ? state.courses[0]?.code : state.selectedCourse
      });
    });

    els.openJsonModalBtn.addEventListener("click", openJsonModal);
    els.openCloudModalBtn.addEventListener("click", openCloudModal);

    // Close modals via buttons or backdrop
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.closeModal);
        if (target) closeModal(target);
      });
    });

    [els.topicModal, els.jsonModal, els.noteModal, els.taskModal, els.cloudModal].forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });

    // Tasks Panel: Quick-add form submit
    els.tasksPanel.addEventListener("submit", (e) => {
      if (e.target.id !== "quickTaskForm") return;
      e.preventDefault();
      const titleInput = document.getElementById("quickTaskTitle");
      const typeSelect = document.getElementById("quickTaskType");
      const dateInput = document.getElementById("quickTaskDate");
      const timeInput = document.getElementById("quickTaskTime");
      const courseSelect = document.getElementById("quickTaskCourse");

      const title = titleInput ? titleInput.value.trim() : "";
      if (!title) return;

      const targetCode =
        state.selectedCourse === "ALL"
          ? (courseSelect && courseSelect.value) || state.courses[0]?.code
          : state.selectedCourse;
      const course = state.courses.find((c) => c.code === targetCode);
      if (!course) return;

      if (!Array.isArray(course.tasks)) course.tasks = [];
      course.tasks.push({
        id: generateTaskId(),
        title,
        type: (typeSelect && typeSelect.value) || "Homework",
        dueDate: dateInput && dateInput.value ? dateInput.value : null,
        dueTime: timeInput && timeInput.value ? timeInput.value : null,
        note: "",
        done: false
      });

      saveCourses();
      renderCountdowns();
      renderSidebar();
      renderCourseHero();
      renderTasksPanel();
      showToast(`เพิ่มงาน "${title}" เรียบร้อยแล้ว`);
    });

    // Tasks Panel: Click actions (toggle done, edit, delete, show/hide completed)
    els.tasksPanel.addEventListener("click", (e) => {
      if (e.target.closest("#toggleDoneTasksBtn")) {
        state.showCompletedTasks = !state.showCompletedTasks;
        renderTasksPanel();
        return;
      }

      const toggleBtn = e.target.closest("[data-task-toggle-id]");
      if (toggleBtn) {
        const code = toggleBtn.dataset.taskToggleCourse;
        const id = toggleBtn.dataset.taskToggleId;
        const course = state.courses.find((c) => c.code === code);
        const task = course && (course.tasks || []).find((t) => t.id === id);
        if (!task) return;
        task.done = !task.done;
        saveCourses();
        renderCountdowns();
        renderSidebar();
        renderCourseHero();
        renderTasksPanel();
        showToast(task.done ? "ทำเครื่องหมายว่าส่งงานแล้ว ✓" : "เปลี่ยนสถานะกลับเป็นค้างส่ง");
        return;
      }

      const editBtn = e.target.closest("[data-task-edit-id]");
      if (editBtn) {
        openTaskModal(editBtn.dataset.taskEditCourse, editBtn.dataset.taskEditId);
        return;
      }

      const delBtn = e.target.closest("[data-task-del-id]");
      if (delBtn) {
        const code = delBtn.dataset.taskDelCourse;
        const id = delBtn.dataset.taskDelId;
        const course = state.courses.find((c) => c.code === code);
        if (!course || !Array.isArray(course.tasks)) return;
        const idx = course.tasks.findIndex((t) => t.id === id);
        if (idx === -1) return;
        const title = course.tasks[idx].title;
        if (confirm(`ต้องการลบงาน "${title}" ใช่หรือไม่?`)) {
          course.tasks.splice(idx, 1);
          saveCourses();
          renderCountdowns();
          renderSidebar();
          renderCourseHero();
          renderTasksPanel();
          showToast("ลบงานเรียบร้อยแล้ว");
        }
      }
    });

    // Edit Task Modal submit
    els.taskForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const origCode = els.editTaskOrigCourse.value;
      const destCode = els.taskEditCourse.value;
      const id = els.editTaskId.value;
      const title = els.taskEditTitle.value.trim();
      if (!title) return;

      const origCourse = state.courses.find((c) => c.code === origCode);
      const destCourse = state.courses.find((c) => c.code === destCode);
      if (!origCourse || !destCourse) return;

      const idx = (origCourse.tasks || []).findIndex((t) => t.id === id);
      if (idx === -1) return;

      const updated = {
        id,
        title,
        type: els.taskEditType.value,
        dueDate: els.taskEditDate.value || null,
        dueTime: els.taskEditTime.value || null,
        note: els.taskEditNote.value.trim(),
        done: els.taskEditStatus.value === "done"
      };

      if (origCode === destCode) {
        origCourse.tasks[idx] = updated;
      } else {
        origCourse.tasks.splice(idx, 1);
        if (!Array.isArray(destCourse.tasks)) destCourse.tasks = [];
        destCourse.tasks.push(updated);
      }

      saveCourses();
      closeModal(els.taskModal);
      renderCountdowns();
      renderSidebar();
      renderCourseHero();
      renderTasksPanel();
      showToast("บันทึกการแก้ไขงานเรียบร้อยแล้ว");
    });

    // Note Modal: Auto-save textarea
    els.noteTextarea.addEventListener("input", () => {
      els.noteSaveStatus.textContent = "กำลังบันทึก...";
      if (noteSaveTimer) clearTimeout(noteSaveTimer);
      noteSaveTimer = setTimeout(() => flushNoteTextSave(false), 300);
    });

    // Note Modal: Quick-insert templates
    const templates = {
      plan: "📌 แผนการอ่าน:\n- สิ่งที่ต้องโฟกัส: \n- เป้าหมายเสร็จภายใน: \n",
      formula: "📐 สูตรสำคัญ:\n- \n",
      exam: "⚠️ จุดที่ต้องระวัง / แนวข้อสอบ:\n- \n",
      checklist: "✅ Checklist:\n[ ] อ่านสไลด์/สรุปเนื้อหา\n[ ] ทำโจทย์ตัวอย่าง\n[ ] ทบทวนสูตร\n"
    };

    document.querySelectorAll("[data-insert-template]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tpl = templates[btn.dataset.insertTemplate];
        if (!tpl) return;
        const current = els.noteTextarea.value;
        const prefix = current && !current.endsWith("\n") ? "\n\n" : current ? "\n" : "";
        els.noteTextarea.value = current + prefix + tpl;
        els.noteTextarea.focus();
        els.noteTextarea.selectionStart = els.noteTextarea.selectionEnd = els.noteTextarea.value.length;
        flushNoteTextSave(false);
      });
    });

    // Note Modal: Image upload & Drag-and-Drop
    els.noteImageInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files.length > 0) {
        addImageFilesToActiveNote(e.target.files);
      }
      e.target.value = "";
    });

    els.imageDropzone.addEventListener("click", () => {
      els.noteImageInput.click();
    });

    els.imageDropzone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        els.noteImageInput.click();
      }
    });

    ["dragenter", "dragover"].forEach((evt) => {
      els.imageDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        els.imageDropzone.classList.add("is-dragover");
      });
    });

    ["dragleave", "drop"].forEach((evt) => {
      els.imageDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        els.imageDropzone.classList.remove("is-dragover");
      });
    });

    els.imageDropzone.addEventListener("drop", (e) => {
      if (e.dataTransfer && e.dataTransfer.files) {
        addImageFilesToActiveNote(e.dataTransfer.files);
      }
    });

    // Note Modal: Gallery actions (open lightbox, delete image, edit caption)
    els.noteGallery.addEventListener("click", async (e) => {
      const delBtn = e.target.closest("[data-remove-img]");
      if (delBtn) {
        e.stopPropagation();
        const active = getActiveNoteItem();
        if (!active) return;
        const idx = Number(delBtn.dataset.removeImg);
        const removed = active.item.images[idx];
        if (!removed) return;
        if (confirm("ต้องการลบรูปภาพนี้ใช่หรือไม่?")) {
          active.item.images.splice(idx, 1);
          await ImageStore.remove(removed.id);
          saveCourses();
          renderNoteGallery();
          renderKPIs();
          renderCourseHero();
          renderTopics();
          showToast("ลบรูปภาพแล้ว");
        }
        return;
      }

      const openLb = e.target.closest("[data-open-lightbox]");
      if (openLb) {
        const active = getActiveNoteItem();
        if (!active) return;
        openLightbox(active.item.images || [], Number(openLb.dataset.openLightbox));
      }
    });

    els.noteGallery.addEventListener("input", (e) => {
      if (!e.target.classList.contains("gallery-caption-input")) return;
      const active = getActiveNoteItem();
      if (!active) return;
      const idx = Number(e.target.dataset.captionIdx);
      if (active.item.images[idx]) {
        active.item.images[idx].caption = e.target.value;
        saveCourses();
        els.noteSaveStatus.textContent = "บันทึกแล้ว ✓";
      }
    });

    // Clear Note button
    els.clearNoteBtn.addEventListener("click", async () => {
      const active = getActiveNoteItem();
      if (!active) return;
      if (!itemHasNoteContent(active.item) && !els.noteTextarea.value.trim()) return;
      if (confirm("ต้องการล้างข้อความโน้ตและรูปภาพทั้งหมดของบทนี้ใช่หรือไม่?")) {
        for (const img of active.item.images || []) {
          await ImageStore.remove(img.id);
        }
        active.item.note = "";
        active.item.images = [];
        els.noteTextarea.value = "";
        saveCourses();
        renderNoteGallery();
        renderAll();
        showToast("ล้างโน้ตบทนี้เรียบร้อยแล้ว");
      }
    });

    // Lightbox controls
    els.closeLightboxBtn.addEventListener("click", closeLightbox);
    els.lightboxPrevBtn.addEventListener("click", () => stepLightbox(-1));
    els.lightboxNextBtn.addEventListener("click", () => stepLightbox(1));
    els.imageLightbox.addEventListener("click", (e) => {
      if (e.target === els.imageLightbox || e.target.classList.contains("lightbox-stage")) {
        closeLightbox();
      }
    });

    // Topic form live % calculation from page inputs
    function updateModalPagePreview() {
      const read = parsePageInt(els.topicPagesRead.value, false);
      const total = parsePageInt(els.topicTotalPages.value, true);
      const pct = total ? calcProgressFromPages(read, total) : 0;
      els.topicProgressValue.textContent = `${pct}%`;
    }
    els.topicPagesRead.addEventListener("input", updateModalPagePreview);
    els.topicTotalPages.addEventListener("input", updateModalPagePreview);

    // Submit Add / Edit Topic Form (preserves existing note & images!)
    els.topicForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const targetCourseCode = els.topicCourse.value;
      const originalCourseCode = els.editOriginalCourse.value;
      const editIdxRaw = els.editItemIndex.value;

      const totalPages = parsePageInt(els.topicTotalPages.value, true);
      const rawRead = parsePageInt(els.topicPagesRead.value, false);
      const pagesRead = totalPages ? Math.min(totalPages, rawRead) : rawRead;

      const baseItem = {
        title: els.topicTitle.value.trim(),
        period: els.topicPeriod.value,
        fileName: els.topicFileName.value.trim() || null,
        driveUrl: els.topicDriveUrl.value.trim() || null,
        pagesRead,
        totalPages,
        progress: calcProgressFromPages(pagesRead, totalPages, 0),
        note: "",
        images: []
      };

      if (!baseItem.title) return;

      if (editIdxRaw !== "") {
        const idx = Number(editIdxRaw);
        const origCourse = state.courses.find((c) => c.code === originalCourseCode);
        const destCourse = state.courses.find((c) => c.code === targetCourseCode);
        if (origCourse && destCourse && origCourse.items[idx]) {
          const existing = origCourse.items[idx];
          baseItem.note = existing.note || "";
          baseItem.images = existing.images || [];
          if (!totalPages && !pagesRead && existing.progress === 100) {
            baseItem.progress = 100;
          }
          if (originalCourseCode === targetCourseCode) {
            origCourse.items[idx] = baseItem;
          } else {
            origCourse.items.splice(idx, 1);
            destCourse.items.push(baseItem);
          }
          showToast("อัปเดตหัวข้อเรียบร้อยแล้ว");
        }
      } else {
        const destCourse = state.courses.find((c) => c.code === targetCourseCode);
        if (destCourse) {
          destCourse.items.push(baseItem);
          showToast("เพิ่มหัวข้อใหม่เรียบร้อยแล้ว");
        }
      }

      saveCourses();
      closeModal(els.topicModal);
      renderAll();
    });

    // JSON Modal buttons
    els.copyJsonBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(els.jsonTextarea.value);
        showToast("คัดลอก JSON ลงคลิปบอร์ดแล้ว");
      } catch {
        els.jsonTextarea.select();
        document.execCommand("copy");
        showToast("คัดลอก JSON แล้ว");
      }
    });

    els.downloadJsonBtn.addEventListener("click", () => {
      const today = new Date().toISOString().slice(0, 10);
      downloadFile(`study-progress-${today}.json`, JSON.stringify(serializeCoursesForJson(false), null, 2));
      showToast("ดาวน์โหลดไฟล์ JSON แล้ว");
    });

    els.downloadFullBackupBtn.addEventListener("click", () => {
      const today = new Date().toISOString().slice(0, 10);
      const imagesObj = {};
      state.courses.forEach((c) => {
        c.items.forEach((it) => {
          (it.images || []).forEach((img) => {
            const dataUrl = imageCache.get(img.id);
            if (dataUrl) imagesObj[img.id] = dataUrl;
          });
        });
      });
      const bundle = {
        version: 2,
        exportedAt: new Date().toISOString(),
        courses: serializeCoursesForJson(false),
        images: imagesObj
      };
      downloadFile(`study-full-backup-${today}.json`, JSON.stringify(bundle));
      showToast(`สำรองข้อมูลพร้อมรูปภาพ ${Object.keys(imagesObj).length} รูปแล้ว`);
    });

    els.uploadJsonInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || "");
        // If it's a large full backup with images, import directly to avoid freezing textarea
        if (text.length > 250000) {
          applyJsonText(text);
        } else {
          els.jsonTextarea.value = text;
          els.jsonError.hidden = true;
          showToast(`โหลดไฟล์ ${file.name} แล้ว กด "นำเข้าข้อมูล" เพื่อยืนยัน`);
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    els.applyJsonBtn.addEventListener("click", () => {
      applyJsonText(els.jsonTextarea.value);
    });

    els.resetDataBtn.addEventListener("click", async () => {
      if (confirm("ต้องการรีเซ็ตข้อมูล โน้ต และรูปภาพทั้งหมดกลับเป็นค่าเริ่มต้นใช่หรือไม่?")) {
        await ImageStore.clearAll();
        state.courses = sanitizeCourses(deepClone(window.DEFAULT_COURSES || []));
        saveCourses();
        els.jsonTextarea.value = JSON.stringify(serializeCoursesForJson(false), null, 2);
        els.jsonError.hidden = true;
        renderAll();
        showToast("รีเซ็ตข้อมูลกลับเป็นค่าเริ่มต้นแล้ว");
      }
    });

    // Cloud Sync Modal events
    els.saveCloudConfigBtn.addEventListener("click", async () => {
      els.cloudError.hidden = true;
      try {
        const parsed = parseFirebaseConfigInput(els.cloudConfigInput.value);
        if (!window.CloudSync) {
          throw new Error("กรุณาเปิดเว็บผ่าน HTTPS (GitHub Pages) หรือ Local Server เพื่อใช้งาน Cloud Sync");
        }
        await window.CloudSync.saveCustomConfig(parsed);
        showToast("บันทึก Firebase Config และเชื่อมต่อแล้ว");
        refreshCloudModalViews();
      } catch (err) {
        els.cloudError.textContent = err.message || "Config ไม่ถูกต้อง";
        els.cloudError.hidden = false;
      }
    });

    els.cloudAuthForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      await runCloudAuthAction("signin");
    });

    els.cloudSignUpBtn.addEventListener("click", async () => {
      await runCloudAuthAction("signup");
    });

    els.cloudGoogleBtn.addEventListener("click", async () => {
      els.cloudError.hidden = true;
      if (!window.CloudSync) return;
      els.cloudGoogleBtn.disabled = true;
      try {
        await window.CloudSync.signInWithGoogle();
        showToast("เข้าสู่ระบบด้วย Google แล้ว");
        refreshCloudModalViews();
      } catch (err) {
        els.cloudError.textContent = err.message;
        els.cloudError.hidden = false;
      } finally {
        els.cloudGoogleBtn.disabled = false;
      }
    });

    els.cloudForceSyncBtn.addEventListener("click", async () => {
      if (!window.CloudSync) return;
      els.cloudForceSyncBtn.disabled = true;
      try {
        await window.CloudSync.forceSyncNow();
        showToast("ซิงก์ข้อมูลล่าสุดกับ Cloud แล้ว");
      } catch (err) {
        els.cloudError.textContent = err.message;
        els.cloudError.hidden = false;
      } finally {
        els.cloudForceSyncBtn.disabled = false;
      }
    });

    els.cloudSignOutBtn.addEventListener("click", async () => {
      if (!window.CloudSync) return;
      await window.CloudSync.signOut();
      refreshCloudModalViews();
      showToast("ออกจากระบบ Cloud Sync แล้ว");
    });
  }

  // =========================================================================
  // Cloud Sync UI & Bridge Integration
  // =========================================================================
  let lastCloudState = {
    status: "unconfigured",
    detail: "",
    user: null,
    configured: false
  };

  function parseFirebaseConfigInput(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) throw new Error("กรุณาวาง Firebase Config ก่อนครับ");
    // Try strict JSON first
    try {
      return JSON.parse(trimmed);
    } catch {
      // Allow copying JS snippet straight from Firebase Console: const firebaseConfig = { apiKey: "...", ... };
      const match = trimmed.match(/\{[\s\S]*\}/);
      if (!match) throw new Error("ไม่พบโครงสร้างออบเจกต์ { ... } ในข้อความที่วาง");
      const jsonLike = match[0]
        .replace(/\/\/[^\n]*/g, "")
        .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
        .replace(/'/g, '"')
        .replace(/,\s*}/g, "}");
      return JSON.parse(jsonLike);
    }
  }

  async function runCloudAuthAction(mode) {
    els.cloudError.hidden = true;
    const email = els.cloudEmail.value.trim();
    const password = els.cloudPassword.value;
    if (!email || !password) {
      els.cloudError.textContent = "กรุณากรอกอีเมลและรหัสผ่านให้ครบถ้วน";
      els.cloudError.hidden = false;
      return;
    }
    if (password.length < 6) {
      els.cloudError.textContent = "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร";
      els.cloudError.hidden = false;
      return;
    }
    if (!window.CloudSync) return;

    els.cloudSignInBtn.disabled = true;
    els.cloudSignUpBtn.disabled = true;
    try {
      if (mode === "signup") {
        await window.CloudSync.signUpWithEmail(email, password);
        showToast("สมัครบัญชีและเริ่มซิงก์เรียบร้อยแล้ว");
      } else {
        await window.CloudSync.signInWithEmail(email, password);
        showToast("เข้าสู่ระบบและกำลังซิงก์ข้อมูล...");
      }
      els.cloudPassword.value = "";
      refreshCloudModalViews();
    } catch (err) {
      els.cloudError.textContent = err.message;
      els.cloudError.hidden = false;
    } finally {
      els.cloudSignInBtn.disabled = false;
      els.cloudSignUpBtn.disabled = false;
    }
  }

  function updateCloudStatusPill(info) {
    lastCloudState = info;
    const dot = els.cloudStatusDot;
    const label = els.cloudStatusLabel;
    if (!dot || !label) return;

    dot.className = "cloud-dot";
    switch (info.status) {
      case "synced":
        dot.classList.add("synced");
        label.textContent = "ซิงก์แล้ว";
        break;
      case "syncing":
      case "connecting":
        dot.classList.add("syncing");
        label.textContent = "กำลังซิงก์...";
        break;
      case "offline":
        dot.classList.add("offline");
        label.textContent = "ออฟไลน์";
        break;
      case "error":
        dot.classList.add("error");
        label.textContent = "ซิงก์ขัดข้อง";
        break;
      case "signed_out":
        label.textContent = "เข้าสู่ระบบ";
        break;
      default:
        label.textContent = "Cloud Sync";
        break;
    }

    if (els.cloudDetailStatus) {
      els.cloudDetailStatus.textContent = info.detail || "ซิงก์แล้ว ✓";
      els.cloudDetailStatus.style.color =
        info.status === "error"
          ? "var(--danger)"
          : info.status === "synced"
          ? "var(--success)"
          : "var(--text-secondary)";
    }

    if (!els.cloudModal.hidden) {
      refreshCloudModalViews();
    }
  }

  function refreshCloudModalViews() {
    els.cloudError.hidden = true;
    const isFileProtocol = window.location.protocol === "file:";

    els.cloudUnconfiguredView.hidden = true;
    els.cloudAuthView.hidden = true;
    els.cloudSignedInView.hidden = true;

    if (isFileProtocol && !window.CloudSync) {
      els.cloudUnconfiguredView.hidden = false;
      els.cloudQuickConfigGroup.hidden = true;
      els.cloudSetupHint.innerHTML = `
        <strong>กำลังเปิดแบบไฟล์ในเครื่อง (file://)</strong>
        <p>ฟีเจอร์ Cloud Sync และแอป iPhone (PWA) จะทำงานอัตโนมัติเมื่ออัปโหลดขึ้น <strong>GitHub Pages (HTTPS)</strong> แล้วเปิดผ่านลิงก์เว็บครับ ดูวิธีทำง่าย ๆ ทีละขั้นในไฟล์ <code>DEPLOY_IPHONE.md</code></p>
      `;
      return;
    }

    els.cloudQuickConfigGroup.hidden = false;

    if (!window.CloudSync || !window.CloudSync.isConfigured()) {
      els.cloudUnconfiguredView.hidden = false;
      return;
    }

    const user = window.CloudSync.getCurrentUser();
    if (!user) {
      els.cloudAuthView.hidden = false;
    } else {
      els.cloudSignedInView.hidden = false;
      els.cloudUserEmail.textContent = user.email || user.displayName || user.uid;
      els.cloudDetailStatus.textContent = lastCloudState.detail || "ซิงก์แล้ว ✓";
    }
  }

  function openCloudModal() {
    refreshCloudModalViews();
    els.cloudModal.hidden = false;
  }

  let cloudBridgeInitialized = false;
  function initCloudSyncBridge() {
    if (cloudBridgeInitialized || !window.CloudSync) return;
    cloudBridgeInitialized = true;

    window.CloudSync.init({
      onStatusChange: (info) => {
        updateCloudStatusPill(info);
      },
      onAuthChange: () => {
        if (!els.cloudModal.hidden) {
          refreshCloudModalViews();
        }
      },
      getLocalCourses: () => state.courses,
      getLocalImage: (id) => imageCache.get(id) || null,
      getAllLocalImageIds: () => Array.from(imageCache.keys()),
      saveRemoteImageLocal: async (id, dataUrl) => {
        await ImageStore.put(id, dataUrl, { skipCloud: true });
      },
      onRemoteCourses: (remoteCourses, meta = {}) => {
        if (meta.imagesUpdated && !remoteCourses) {
          renderTopics();
          if (!els.noteModal.hidden) renderNoteGallery();
          return;
        }
        if (!Array.isArray(remoteCourses)) return;

        // Avoid interrupting active typing inside Note Modal textarea
        const isEditingNoteText = !els.noteModal.hidden && document.activeElement === els.noteTextarea;
        const activeNoteBackup = isEditingNoteText ? els.noteTextarea.value : null;

        state.courses = sanitizeCourses(remoteCourses);
        saveCourses({ skipCloud: true });

        if (state.selectedCourse !== "ALL" && !state.courses.some((c) => c.code === state.selectedCourse)) {
          state.selectedCourse = "ALL";
        }

        renderAll();

        if (!els.noteModal.hidden && state.activeNote) {
          const active = getActiveNoteItem();
          if (active) {
            if (isEditingNoteText && activeNoteBackup !== null) {
              els.noteTextarea.value = activeNoteBackup;
            } else {
              els.noteTextarea.value = active.item.note || "";
            }
            renderNoteGallery();
          }
        }
      }
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    const isSecureOrigin =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecureOrigin) return;

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((err) => {
        console.warn("Service Worker registration skipped:", err);
      });
    });
  }

  // =========================================================================
  // Init
  // =========================================================================
  async function init() {
    initTheme();
    registerServiceWorker();
    els.todayLabel.textContent = formatThaiToday();
    state.courses = loadCourses();
    bindEvents();
    renderAll();

    // Load stored images from IndexedDB first, then start Cloud Sync bridge
    await ImageStore.loadAllToCache();
    renderTopics();

    if (window.CloudSync) {
      initCloudSyncBridge();
    } else {
      window.addEventListener("cloudsync:ready", initCloudSyncBridge, { once: true });
    }
  }

  init();
})();
