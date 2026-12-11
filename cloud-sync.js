// ============================================================================
// Cloud Sync Bridge — Firebase Auth + Cloud Firestore (Real-Time + Images)
// Works on Free Spark Plan (no credit card / no Firebase Storage needed)
// ============================================================================

const FIREBASE_VERSION = "10.14.1";
const CUSTOM_CONFIG_KEY = "engineering_study_firebase_cfg_v1";

const clientId = `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

let firebaseSdk = null;
let appInstance = null;
let authInstance = null;
let dbInstance = null;
let currentUser = null;
let unsubscribeState = null;
let pushTimer = null;
let pendingCoursesSnapshot = null;
let hasCompletedInitialSync = false;
let isApplyingRemote = false;

const handlers = {
  onStatusChange: () => {},
  onAuthChange: () => {},
  onRemoteCourses: () => {},
  getLocalCourses: () => [],
  getLocalImage: () => null,
  getAllLocalImageIds: () => [],
  saveRemoteImageLocal: async () => {}
};

function getEffectiveConfig() {
  const fileCfg = window.FIREBASE_CONFIG;
  if (fileCfg && fileCfg.apiKey && fileCfg.projectId) {
    return fileCfg;
  }
  try {
    const saved = localStorage.getItem(CUSTOM_CONFIG_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.apiKey && parsed.projectId) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function isConfigured() {
  return Boolean(getEffectiveConfig());
}

function emitStatus(status, detail = "") {
  handlers.onStatusChange({
    status, // 'unconfigured' | 'signed_out' | 'connecting' | 'syncing' | 'synced' | 'offline' | 'error'
    detail,
    user: currentUser
      ? { uid: currentUser.uid, email: currentUser.email || "", displayName: currentUser.displayName || "" }
      : null,
    configured: isConfigured()
  });
}

function translateFirebaseError(err) {
  const code = (err && err.code) || "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
    case "auth/email-already-in-use":
      return "อีเมลนี้ถูกสมัครใช้งานไว้แล้ว กรุณากดเข้าสู่ระบบแทน";
    case "auth/weak-password":
      return "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร";
    case "auth/invalid-email":
      return "รูปแบบอีเมลไม่ถูกต้อง";
    case "auth/too-many-requests":
      return "ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่";
    case "auth/popup-blocked":
      return "เบราว์เซอร์บล็อกหน้าต่าง Popup กรุณาใช้วิธีล็อกอินด้วยอีเมลและรหัสผ่านแทน";
    case "auth/popup-closed-by-user":
      return "ยกเลิกการเข้าสู่ระบบด้วย Google";
    case "auth/unauthorized-domain":
      return "โดเมนนี้ยังไม่ได้เพิ่มใน Authorized Domains ของ Firebase Auth (ดูคู่มือ DEPLOY_IPHONE.md)";
    case "auth/operation-not-allowed":
      return "ยังไม่ได้เปิดใช้งานวิธีล็อกอินนี้ใน Firebase Console → Authentication → Sign-in method";
    case "auth/network-request-failed":
      return "ไม่สามารถเชื่อมต่ออินเทอร์เน็ตได้ กรุณาตรวจสอบสัญญาณ";
    case "permission-denied":
      return "ไม่มีสิทธิ์เข้าถึง Firestore กรุณาตรวจสอบ Firestore Security Rules ตามคู่มือ";
    default:
      return (err && err.message) || "เกิดข้อผิดพลาดในการเชื่อมต่อ Cloud";
  }
}

async function ensureFirebaseInitialized() {
  const cfg = getEffectiveConfig();
  if (!cfg) {
    emitStatus("unconfigured", "ยังไม่ได้ตั้งค่า Firebase Config");
    return false;
  }

  if (appInstance && authInstance && dbInstance) {
    return true;
  }

  if (!navigator.onLine) {
    emitStatus("offline", "กำลังใช้งานแบบออฟไลน์");
    return false;
  }

  emitStatus("connecting", "กำลังเชื่อมต่อ Cloud...");

  try {
    if (!firebaseSdk) {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
      ]);
      firebaseSdk = { appMod, authMod, fsMod };
    }

    const { appMod, authMod, fsMod } = firebaseSdk;
    const existing = appMod.getApps();
    appInstance = existing.length > 0 ? existing[0] : appMod.initializeApp(cfg);
    authInstance = authMod.getAuth(appInstance);
    dbInstance = fsMod.getFirestore(appInstance);

    authMod.onAuthStateChanged(authInstance, (user) => {
      handleAuthStateChanged(user);
    });

    return true;
  } catch (err) {
    console.error("Firebase init failed:", err);
    emitStatus("error", translateFirebaseError(err));
    return false;
  }
}

function stopStateListener() {
  if (unsubscribeState) {
    unsubscribeState();
    unsubscribeState = null;
  }
  hasCompletedInitialSync = false;
}

async function handleAuthStateChanged(user) {
  stopStateListener();
  currentUser = user || null;
  handlers.onAuthChange(
    currentUser
      ? { uid: currentUser.uid, email: currentUser.email || "", displayName: currentUser.displayName || "" }
      : null
  );

  if (!currentUser) {
    emitStatus("signed_out", "ยังไม่ได้เข้าสู่ระบบซิงก์");
    return;
  }

  startStateListener(currentUser.uid);
}

function collectImageIdsFromCourses(courses) {
  const ids = new Set();
  (courses || []).forEach((c) => {
    (c.items || []).forEach((it) => {
      (it.images || []).forEach((img) => {
        if (img && img.id) ids.add(img.id);
      });
    });
  });
  return Array.from(ids);
}

async function pullMissingImagesFromCloud(uid, courses) {
  if (!dbInstance || !firebaseSdk) return;
  const { fsMod } = firebaseSdk;
  const neededIds = collectImageIdsFromCourses(courses);
  const missingIds = neededIds.filter((id) => !handlers.getLocalImage(id));
  if (missingIds.length === 0) return;

  let pulled = 0;
  for (const id of missingIds) {
    try {
      const snap = await fsMod.getDoc(fsMod.doc(dbInstance, "users", uid, "images", id));
      if (snap.exists()) {
        const data = snap.data();
        if (data && typeof data.dataUrl === "string" && data.dataUrl.startsWith("data:image/")) {
          await handlers.saveRemoteImageLocal(id, data.dataUrl);
          pulled++;
        }
      }
    } catch (err) {
      console.warn(`Failed to pull image ${id}:`, err);
    }
  }
  if (pulled > 0) {
    handlers.onRemoteCourses(null, { imagesUpdated: true });
  }
}

async function pushAllLocalImagesToCloud(uid, courses) {
  if (!dbInstance || !firebaseSdk) return;
  const { fsMod } = firebaseSdk;
  const neededIds = collectImageIdsFromCourses(courses);
  for (const id of neededIds) {
    const dataUrl = handlers.getLocalImage(id);
    if (!dataUrl) continue;
    try {
      await fsMod.setDoc(fsMod.doc(dbInstance, "users", uid, "images", id), {
        id,
        dataUrl,
        updatedAt: Date.now()
      });
    } catch (err) {
      console.warn(`Failed to push image ${id}:`, err);
    }
  }
}

function startStateListener(uid) {
  if (!dbInstance || !firebaseSdk) return;
  const { fsMod } = firebaseSdk;
  const stateRef = fsMod.doc(dbInstance, "users", uid, "state", "courses");

  emitStatus("syncing", "กำลังซิงก์ข้อมูล...");

  unsubscribeState = fsMod.onSnapshot(
    stateRef,
    async (snap) => {
      if (!snap.exists()) {
        // First time ever on Cloud: migrate local data & images up so nothing is lost
        hasCompletedInitialSync = true;
        const localCourses = handlers.getLocalCourses();
        try {
          emitStatus("syncing", "กำลังอัปโหลดข้อมูลเดิมขึ้น Cloud...");
          await fsMod.setDoc(stateRef, {
            courses: localCourses,
            updatedAt: Date.now(),
            clientId
          });
          await pushAllLocalImagesToCloud(uid, localCourses);
          emitStatus("synced", "ซิงก์แล้ว ✓");
        } catch (err) {
          console.error("Initial cloud migration failed:", err);
          emitStatus("error", translateFirebaseError(err));
        }
        return;
      }

      const data = snap.data();
      const isInitial = !hasCompletedInitialSync;
      hasCompletedInitialSync = true;

      // Ignore our own write echoes after initial load
      if (!isInitial && data && data.clientId === clientId) {
        emitStatus("synced", "ซิงก์แล้ว ✓");
        return;
      }

      if (data && Array.isArray(data.courses)) {
        isApplyingRemote = true;
        try {
          handlers.onRemoteCourses(data.courses, { isInitial });
        } finally {
          isApplyingRemote = false;
        }
        await pullMissingImagesFromCloud(uid, data.courses);
      }

      emitStatus("synced", "ซิงก์แล้ว ✓");
    },
    (err) => {
      console.error("Firestore snapshot error:", err);
      emitStatus("error", translateFirebaseError(err));
    }
  );
}

async function writeCoursesNow(courses) {
  if (!currentUser || !dbInstance || !firebaseSdk) return;
  if (!navigator.onLine) {
    pendingCoursesSnapshot = courses;
    emitStatus("offline", "รอเชื่อมต่อเพื่อซิงก์");
    return;
  }
  const { fsMod } = firebaseSdk;
  const stateRef = fsMod.doc(dbInstance, "users", currentUser.uid, "state", "courses");
  emitStatus("syncing", "กำลังซิงก์...");
  try {
    await fsMod.setDoc(stateRef, {
      courses,
      updatedAt: Date.now(),
      clientId
    });
    pendingCoursesSnapshot = null;
    emitStatus("synced", "ซิงก์แล้ว ✓");
  } catch (err) {
    console.error("Cloud write failed:", err);
    pendingCoursesSnapshot = courses;
    emitStatus("error", translateFirebaseError(err));
  }
}

// ============================================================================
// Public Bridge API exposed as window.CloudSync
// ============================================================================
const CloudSync = {
  init(callbacks = {}) {
    Object.assign(handlers, callbacks);

    window.addEventListener("online", async () => {
      if (!isConfigured()) return;
      if (!appInstance) {
        await ensureFirebaseInitialized();
      } else if (currentUser && pendingCoursesSnapshot) {
        await writeCoursesNow(pendingCoursesSnapshot);
      } else if (currentUser) {
        emitStatus("synced", "ซิงก์แล้ว ✓");
      }
    });

    window.addEventListener("offline", () => {
      if (isConfigured()) {
        emitStatus("offline", "ออฟไลน์ (บันทึกในเครื่องแล้ว)");
      }
    });

    if (isConfigured()) {
      ensureFirebaseInitialized();
    } else {
      emitStatus("unconfigured", "ยังไม่ได้ตั้งค่า Cloud");
    }
  },

  isConfigured,

  getCurrentUser() {
    return currentUser
      ? { uid: currentUser.uid, email: currentUser.email || "", displayName: currentUser.displayName || "" }
      : null;
  },

  async saveCustomConfig(rawConfig) {
    if (!rawConfig || !rawConfig.apiKey || !rawConfig.projectId) {
      throw new Error("Config ต้องมี apiKey และ projectId เป็นอย่างน้อย");
    }
    localStorage.setItem(CUSTOM_CONFIG_KEY, JSON.stringify(rawConfig));
    const ok = await ensureFirebaseInitialized();
    if (!ok) {
      throw new Error("ไม่สามารถเชื่อมต่อ Firebase ด้วย Config นี้ได้");
    }
  },

  clearCustomConfig() {
    localStorage.removeItem(CUSTOM_CONFIG_KEY);
  },

  async signInWithEmail(email, password) {
    const ok = await ensureFirebaseInitialized();
    if (!ok) throw new Error("ยังไม่ได้ตั้งค่า Firebase Config หรือไม่มีอินเทอร์เน็ต");
    try {
      await firebaseSdk.authMod.signInWithEmailAndPassword(authInstance, email.trim(), password);
    } catch (err) {
      throw new Error(translateFirebaseError(err));
    }
  },

  async signUpWithEmail(email, password) {
    const ok = await ensureFirebaseInitialized();
    if (!ok) throw new Error("ยังไม่ได้ตั้งค่า Firebase Config หรือไม่มีอินเทอร์เน็ต");
    try {
      await firebaseSdk.authMod.createUserWithEmailAndPassword(authInstance, email.trim(), password);
    } catch (err) {
      throw new Error(translateFirebaseError(err));
    }
  },

  async signInWithGoogle() {
    const ok = await ensureFirebaseInitialized();
    if (!ok) throw new Error("ยังไม่ได้ตั้งค่า Firebase Config หรือไม่มีอินเทอร์เน็ต");
    try {
      const provider = new firebaseSdk.authMod.GoogleAuthProvider();
      await firebaseSdk.authMod.signInWithPopup(authInstance, provider);
    } catch (err) {
      throw new Error(translateFirebaseError(err));
    }
  },

  async signOut() {
    stopStateListener();
    if (authInstance && firebaseSdk) {
      await firebaseSdk.authMod.signOut(authInstance);
    }
    currentUser = null;
    emitStatus("signed_out", "ออกจากระบบแล้ว");
  },

  schedulePushCourses(courses) {
    if (isApplyingRemote || !currentUser || !hasCompletedInitialSync) return;
    pendingCoursesSnapshot = courses;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      if (pendingCoursesSnapshot) {
        writeCoursesNow(pendingCoursesSnapshot);
      }
    }, 450);
  },

  async pushImage(id, dataUrl) {
    if (!currentUser || !dbInstance || !firebaseSdk || !navigator.onLine) return;
    const { fsMod } = firebaseSdk;
    emitStatus("syncing", "กำลังซิงก์รูปภาพ...");
    try {
      await fsMod.setDoc(fsMod.doc(dbInstance, "users", currentUser.uid, "images", id), {
        id,
        dataUrl,
        updatedAt: Date.now()
      });
      emitStatus("synced", "ซิงก์แล้ว ✓");
    } catch (err) {
      console.error("Push image failed:", err);
      emitStatus("error", translateFirebaseError(err));
    }
  },

  async deleteImage(id) {
    if (!currentUser || !dbInstance || !firebaseSdk || !navigator.onLine) return;
    const { fsMod } = firebaseSdk;
    try {
      await fsMod.deleteDoc(fsMod.doc(dbInstance, "users", currentUser.uid, "images", id));
    } catch (err) {
      console.warn("Delete cloud image failed:", err);
    }
  },

  async forceSyncNow() {
    if (!currentUser || !dbInstance || !firebaseSdk) return;
    const localCourses = handlers.getLocalCourses();
    await writeCoursesNow(localCourses);
    await pushAllLocalImagesToCloud(currentUser.uid, localCourses);
    await pullMissingImagesFromCloud(currentUser.uid, localCourses);
    emitStatus("synced", "ซิงก์ล่าสุดแล้ว ✓");
  }
};

window.CloudSync = CloudSync;
window.dispatchEvent(new CustomEvent("cloudsync:ready"));
