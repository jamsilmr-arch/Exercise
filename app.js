// JHP 공통 기반
// 저장 정책: localStorage에 먼저 저장하고, 로그인 상태에서는 Firestore에도 백업합니다.
(function () {
  const PREFIX = 'jhp:v1';
  let currentUid = localStorage.getItem('jhp:lastUid') || 'guest';
  let authReadyResolve;
  const authReady = new Promise((resolve) => { authReadyResolve = resolve; });
  let authSettled = false;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const escapeHtml = (value) => String(value ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#039;');

  const todayKey = (date = new Date()) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };
  const keyFor = (name, uid = currentUid) => `${PREFIX}:${uid}:${name}`;

  function readJson(name, fallback, uid) {
    try {
      const raw = localStorage.getItem(keyFor(name, uid));
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      console.warn('저장 데이터를 읽지 못했습니다.', error);
      return fallback;
    }
  }
  function writeJson(name, value, uid) {
    localStorage.setItem(keyFor(name, uid), JSON.stringify(value));
    return value;
  }
  function removeKey(name, uid) { localStorage.removeItem(keyFor(name, uid)); }

  function migrateLegacyGuestData() {
    if (currentUid !== 'guest') return;
    const legacyRoutineId = localStorage.getItem('active_routine_id');
    if (legacyRoutineId && !readJson('activeRoutine', null)) {
      let chips = [];
      try { chips = JSON.parse(localStorage.getItem('active_routine_chips') || '[]'); } catch (_) {}
      writeJson('activeRoutine', {
        id: legacyRoutineId,
        title: localStorage.getItem('active_routine_title') || '',
        chips,
        frequency: Number(localStorage.getItem('active_routine_freq')) || null
      });
    }
  }

  function normalizeRoutine(routine) {
    if (!routine) return null;
    const timeline = (routine.timeline || []).map((item) => {
      if (item.type !== 'workout') return { ...item };
      const exercises = (item.exercises || []).map((exercise) => ({ ...exercise }));
      return {
        ...item,
        exercises,
        count: exercises.length,
        texts: exercises.map((exercise) => exercise.name)
      };
    });
    return {
      ...routine,
      chips: Array.isArray(routine.chips) ? routine.chips : [],
      timeline,
      frequency: timeline.filter((item) => item.type === 'workout').length
    };
  }

  function getCustomRoutines() {
    const routines = readJson('customRoutines', []);
    return Array.isArray(routines) ? routines.map(normalizeRoutine).filter(Boolean) : [];
  }
  function saveCustomRoutines(routines) {
    const normalized = routines.map(normalizeRoutine);
    writeJson('customRoutines', normalized);
    backupUserPatch({ customRoutines: normalized });
    return normalized;
  }
  function getAllRoutines() {
    const all = {};
    Object.values(window.routineDB || {}).forEach((routine) => { all[routine.id] = normalizeRoutine(routine); });
    getCustomRoutines().forEach((routine) => { all[routine.id] = routine; });
    return all;
  }
  function getRoutine(routineId) { return getAllRoutines()[routineId] || null; }
  function saveCustomRoutine(routine) {
    const normalized = normalizeRoutine({
      ...routine,
      id: routine.id || `custom-${Date.now()}`,
      custom: true,
      updatedAt: new Date().toISOString()
    });
    const routines = getCustomRoutines();
    const index = routines.findIndex((item) => item.id === normalized.id);
    if (index >= 0) routines[index] = normalized; else routines.unshift(normalized);
    saveCustomRoutines(routines);
    saveToMyRoutines(normalized.id);
    return normalized;
  }
  function deleteCustomRoutine(routineId) {
    saveCustomRoutines(getCustomRoutines().filter((routine) => routine.id !== routineId));
    removeFromMyRoutines(routineId);
  }
  function duplicateRoutine(routineId) {
    const source = getRoutine(routineId);
    if (!source) return null;
    return saveCustomRoutine({
      ...JSON.parse(JSON.stringify(source)),
      id: `custom-${Date.now()}`,
      title: `${source.title} 복사본`,
      chips: [...new Set([...(source.chips || []), '커스텀'])],
      custom: true
    });
  }
  function getMyRoutineIds() {
    const ids = readJson('myRoutineIds', []);
    const activeId = readJson('activeRoutine', null)?.id;
    return [...new Set([...(Array.isArray(ids) ? ids : []), ...(activeId ? [activeId] : [])])]
      .filter((id) => getRoutine(id));
  }
  function saveMyRoutineIds(ids) {
    const unique = [...new Set(ids)].filter((id) => getRoutine(id));
    writeJson('myRoutineIds', unique);
    backupUserPatch({ myRoutineIds: unique });
    return unique;
  }
  function saveToMyRoutines(routineId) {
    if (!getRoutine(routineId)) return getMyRoutineIds();
    return saveMyRoutineIds([routineId, ...getMyRoutineIds()]);
  }
  function removeFromMyRoutines(routineId) {
    return saveMyRoutineIds(getMyRoutineIds().filter((id) => id !== routineId));
  }
  function getExerciseCatalog() {
    const map = new Map();
    Object.values(getAllRoutines()).forEach((routine) => {
      routine.timeline.forEach((item) => {
        (item.exercises || []).forEach((exercise) => {
          if (!map.has(exercise.name)) map.set(exercise.name, { ...exercise });
        });
      });
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }

  function getActiveRoutine() {
    migrateLegacyGuestData();
    const saved = readJson('activeRoutine', null);
    const routine = saved?.id ? getRoutine(saved.id) : null;
    if (!routine) return null;
    return { ...routine, saved };
  }

  function getProgress(routineId) {
    const progress = readJson('progress', null);
    if (!progress || progress.routineId !== routineId) {
      return { routineId, completedSessions: 0, completedSlots: [], startedAt: null };
    }
    return {
      routineId,
      completedSessions: Number(progress.completedSessions) || 0,
      completedSlots: Array.isArray(progress.completedSlots) ? progress.completedSlots : [],
      startedAt: progress.startedAt || null,
      blockNumber: Number(progress.blockNumber) || 1
    };
  }
  function saveProgress(progress) { return writeJson('progress', progress); }

  function getPlanState(routine) {
    const workoutDays = routine.timeline.filter((item) => item.type === 'workout');
    const frequency = Math.max(1, workoutDays.length);
    const progress = getProgress(routine.id);
    const totalPlanned = frequency * 5;
    const completed = Math.min(progress.completedSessions, totalPlanned);
    const isDeload = progress.completedSessions >= totalPlanned;
    const isBlockComplete = progress.completedSessions >= totalPlanned + frequency;
    const week = isDeload ? 6 : Math.floor(completed / frequency) + 1;
    const dayIndex = completed % frequency;
    const today = workoutDays[dayIndex] || workoutDays[0];
    const percent = totalPlanned ? Math.round((completed / totalPlanned) * 100) : 0;
    return { workoutDays, frequency, progress, totalPlanned, completed, isDeload, isBlockComplete, week, dayIndex, today, percent };
  }

  function getCoachingAdjustments(routineId) {
    const saved = readJson('coachingAdjustments', null);
    if (!saved || saved.routineId !== routineId || !Array.isArray(saved.adjustments)) return [];
    return saved.adjustments;
  }
  function saveCoachingAdjustments(routineId, adjustments) {
    const value = { routineId, adjustments: adjustments || [], updatedAt: new Date().toISOString() };
    writeJson('coachingAdjustments', value);
    backupUserPatch({ coachingAdjustments: value });
    return value;
  }

  function plannedExercisesForDay(day, isDeload = false, routineId = null) {
    const settings = getSettings();
    const adjustments = routineId ? getCoachingAdjustments(routineId) : [];
    return (day?.exercises || []).map((exercise) => {
      const adjustment = adjustments.find((item) => item.muscle === exercise.muscle);
      const baseSets = isDeload ? Math.max(1, exercise.sets - 1) : exercise.sets;
      return {
        ...exercise,
        sets: Math.max(1, baseSets + Number(adjustment?.setDelta || 0)),
        targetRir: Math.max(0, Number(exercise.targetRir || 0) + Number(adjustment?.rirDelta || 0)),
        warmupSets: settings.warmupEnabled === false
          ? 0
          : (settings.warmupSetsDefault === null || settings.warmupSetsDefault === undefined
            ? exercise.warmupSets
            : Number(settings.warmupSetsDefault)),
        coachingAdjusted: Boolean(adjustment)
      };
    });
  }

  async function backupUserPatch(patch) {
    const user = window.auth?.currentUser;
    if (!user || !window.db) return false;
    try {
      await window.db.collection('users').doc(user.uid).set({
        ...patch,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      return true;
    } catch (error) {
      console.warn('Firestore 백업에 실패했습니다. 로컬 저장은 유지됩니다.', error);
      return false;
    }
  }

  function setActiveRoutine(routineId, options = {}) {
    const routine = getRoutine(routineId);
    if (!routine) throw new Error(`알 수 없는 루틴입니다: ${routineId}`);
    const previous = readJson('activeRoutine', null);
    writeJson('activeRoutine', {
      id: routine.id, title: routine.title, chips: routine.chips,
      frequency: routine.frequency, selectedAt: new Date().toISOString()
    });
    localStorage.setItem('active_routine_id', routine.id);
    localStorage.setItem('active_routine_title', routine.title);
    localStorage.setItem('active_routine_chips', JSON.stringify(routine.chips));
    localStorage.setItem('active_routine_freq', String(routine.frequency));
    if (options.resetProgress || previous?.id !== routine.id) {
      saveProgress({ routineId: routine.id, completedSessions: 0, completedSlots: [], startedAt: new Date().toISOString() });
      removeKey('workoutDraft');
    }
    saveToMyRoutines(routine.id);
    backupUserPatch({ activeRoutineId: routine.id });
    return routine;
  }

  function startNextBlock(routineId) {
    const previous = getProgress(routineId);
    const next = {
      routineId,
      completedSessions: 0,
      completedSlots: [],
      startedAt: new Date().toISOString(),
      blockNumber: (previous.blockNumber || 1) + 1
    };
    saveProgress(next);
    removeKey('workoutDraft');
    saveCoachingAdjustments(routineId, []);
    return next;
  }

  function getDeletedExercises() {
    const items = readJson('deletedExercises', []);
    return Array.isArray(items) ? items : [];
  }
  function saveDeletedExercises(items) {
    writeJson('deletedExercises', items);
    backupUserPatch({ deletedExercises: items });
    return items;
  }
  function addDeletedExercise(exercise) {
    const items = getDeletedExercises().filter((item) => item.name !== exercise.name);
    return saveDeletedExercises([{ ...exercise, deletedAt: new Date().toISOString() }, ...items]);
  }
  function removeDeletedExercise(name) {
    return saveDeletedExercises(getDeletedExercises().filter((item) => item.name !== name));
  }

  function exportData() {
    return {
      app: 'JHP',
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: getProfile(),
      settings: getSettings(),
      activeRoutine: readJson('activeRoutine', null),
      progress: readJson('progress', null),
      sessions: getSessions(),
      customRoutines: getCustomRoutines(),
      myRoutineIds: getMyRoutineIds(),
      coachingAdjustments: readJson('coachingAdjustments', null),
      deletedExercises: getDeletedExercises(),
      bodyMetrics: getBodyMetrics()
    };
  }
  function importData(data) {
    if (!data || data.app !== 'JHP') throw new Error('JHP 백업 파일이 아닙니다.');
    if (data.profile) writeJson('profile', data.profile);
    if (data.settings) writeJson('settings', data.settings);
    if (Array.isArray(data.customRoutines)) writeJson('customRoutines', data.customRoutines);
    if (Array.isArray(data.myRoutineIds)) writeJson('myRoutineIds', data.myRoutineIds);
    if (data.activeRoutine) writeJson('activeRoutine', data.activeRoutine);
    if (data.progress) writeJson('progress', data.progress);
    if (Array.isArray(data.sessions)) saveSessions(data.sessions);
    if (data.coachingAdjustments) writeJson('coachingAdjustments', data.coachingAdjustments);
    if (Array.isArray(data.deletedExercises)) writeJson('deletedExercises', data.deletedExercises);
    if (Array.isArray(data.bodyMetrics)) writeJson('bodyMetrics', data.bodyMetrics);
    document.dispatchEvent(new CustomEvent('jhp:data-synced'));
    return true;
  }
  function resetLocalData() {
    ['profile','settings','activeRoutine','progress','sessions','customRoutines','myRoutineIds','coachingAdjustments','deletedExercises','workoutDraft','bodyMetrics']
      .forEach((name) => removeKey(name));
    localStorage.removeItem('onboardingCompleted');
  }

  function getProfile() { return readJson('profile', {}); }
  function saveProfile(profile) {
    const next = { ...getProfile(), ...profile, updatedAt: new Date().toISOString() };
    writeJson('profile', next);
    backupUserPatch({ profile: next });
    return next;
  }

  function getSettings() {
    return {
      restNotification: true, restSeconds: 90,
      cardioEnabled: false, cardioMinutes: 20, cardioDismissed: false,
      weightUnit: 'kg', warmupEnabled: true, warmupSetsDefault: null, coachingEnabled: true,
      theme: 'dark', weeklySessionGoal: 3, reminderEnabled: false, reminderTime: '18:00',
      ...readJson('settings', {})
    };
  }
  function saveSettings(settings) {
    const next = { ...getSettings(), ...settings };
    writeJson('settings', next);
    backupUserPatch({ settings: next });
    applyTheme(next.theme);
    return next;
  }
  function applyTheme(theme = getSettings().theme) {
    document.body?.classList.toggle('light-theme', theme === 'light');
  }

  function getBodyMetrics() {
    const items = readJson('bodyMetrics', []);
    return Array.isArray(items) ? items.sort((a, b) => a.dateKey.localeCompare(b.dateKey)) : [];
  }
  function saveBodyMetric(metric) {
    const items = getBodyMetrics().filter((item) => item.dateKey !== metric.dateKey);
    items.push(metric);
    items.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    writeJson('bodyMetrics', items);
    backupUserPatch({ bodyMetrics: items });
    if (metric.weight) saveProfile({ weight: metric.weight, bodyFat: metric.bodyFat ?? getProfile().bodyFat });
    return items;
  }
  function deleteSession(sessionId) {
    const sessions = getSessions().filter((session) => session.id !== sessionId);
    saveSessions(sessions);
    const user = window.auth?.currentUser;
    if (user && window.db) {
      window.db.collection('users').doc(user.uid).collection('sessions').doc(sessionId).delete().catch(() => {});
    }
    return sessions;
  }
  function updateSession(sessionId, patch) {
    const sessions = getSessions().map((session) => session.id === sessionId ? { ...session, ...patch } : session);
    saveSessions(sessions);
    const updated = sessions.find((session) => session.id === sessionId);
    const user = window.auth?.currentUser;
    if (updated && user && window.db) {
      window.db.collection('users').doc(user.uid).collection('sessions').doc(sessionId).set(updated, { merge: true }).catch(() => {});
    }
    return updated;
  }

  function getSessions() {
    const sessions = readJson('sessions', []);
    return Array.isArray(sessions) ? sessions : [];
  }
  function saveSessions(sessions) {
    const sorted = [...sessions].sort((a, b) => String(b.completedAt || b.dateKey).localeCompare(String(a.completedAt || a.dateKey)));
    writeJson('sessions', sorted);
    return sorted;
  }
  async function saveSession(session) {
    const sessions = getSessions();
    if (!sessions.some((item) => item.id === session.id)) saveSessions([session, ...sessions]);
    const user = window.auth?.currentUser;
    if (user && window.db) {
      try {
        await window.db.collection('users').doc(user.uid).collection('sessions').doc(session.id).set(session, { merge: true });
      } catch (error) {
        console.warn('운동 기록 Firestore 백업에 실패했습니다. 로컬 기록은 유지됩니다.', error);
      }
    }
    return session;
  }

  async function syncFromCloud() {
    const user = window.auth?.currentUser;
    if (!user || !window.db) return;
    try {
      const userDoc = await window.db.collection('users').doc(user.uid).get();
      if (userDoc.exists) {
        const data = userDoc.data() || {};
        if (data.profile && !Object.keys(getProfile()).length) writeJson('profile', data.profile);
        if (data.settings) writeJson('settings', { ...getSettings(), ...data.settings });
        if (Array.isArray(data.customRoutines) && !getCustomRoutines().length) writeJson('customRoutines', data.customRoutines);
        if (Array.isArray(data.myRoutineIds) && !readJson('myRoutineIds', []).length) writeJson('myRoutineIds', data.myRoutineIds);
        if (data.coachingAdjustments && !readJson('coachingAdjustments', null)) writeJson('coachingAdjustments', data.coachingAdjustments);
        if (Array.isArray(data.deletedExercises) && !getDeletedExercises().length) writeJson('deletedExercises', data.deletedExercises);
        if (Array.isArray(data.bodyMetrics) && !getBodyMetrics().length) writeJson('bodyMetrics', data.bodyMetrics);
        if (data.activeRoutineId && getRoutine(data.activeRoutineId) && !readJson('activeRoutine', null)) {
          setActiveRoutine(data.activeRoutineId);
        }
        if (data.onboardingCompleted) localStorage.setItem('onboardingCompleted', 'true');
      }
      const snapshot = await window.db.collection('users').doc(user.uid).collection('sessions').get();
      if (!snapshot.empty) {
        const merged = new Map(getSessions().map((session) => [session.id, session]));
        snapshot.forEach((doc) => merged.set(doc.id, doc.data()));
        saveSessions(Array.from(merged.values()));
      }
      document.dispatchEvent(new CustomEvent('jhp:data-synced'));
    } catch (error) {
      console.warn('클라우드 기록을 불러오지 못했습니다. 로컬 기록으로 계속합니다.', error);
    }
  }

  const KG_PER_LB = 0.45359237;
  function weightToDisplay(kg, unit = getSettings().weightUnit) {
    if (kg === '' || kg === null || kg === undefined) return '';
    const value = Number(kg);
    if (!Number.isFinite(value)) return '';
    return unit === 'lbs' ? Math.round((value / KG_PER_LB) * 10) / 10 : value;
  }
  function weightFromDisplay(value, unit = getSettings().weightUnit) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '';
    return unit === 'lbs' ? Math.round(number * KG_PER_LB * 100) / 100 : number;
  }

  function toast(message) {
    let element = $('#jhp-toast');
    if (!element) {
      element = document.createElement('div');
      element.id = 'jhp-toast';
      element.className = 'jhp-toast';
      element.setAttribute('role', 'status');
      document.body.appendChild(element);
    }
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => element.classList.remove('show'), 2600);
  }

  function switchView(viewId) {
    $$('.view-container').forEach((view) => {
      view.classList.remove('active');
      view.style.display = 'none';
    });
    const target = document.getElementById(viewId);
    if (!target) { console.error('View not found:', viewId); return; }
    target.classList.add('active');
    target.style.display = target.classList.contains('flex-center') ? 'flex' : 'block';
    window.scrollTo(0, 0);
    const nav = $('#main-nav');
    if (nav) {
      const hideNavViews = ['view-condition', 'view-workout', 'view-exercise', 'view-summary', 'view-coaching'];
      nav.style.display = hideNavViews.includes(viewId) ? 'none' : 'flex';
    }
  }

  function openBottomSheet(sheetId) {
    const sheet = document.getElementById(sheetId);
    if (!sheet) return;
    sheet.classList.add('active');
    sheet.style.display = 'flex';
    document.body.classList.add('sheet-open');
  }
  function closeBottomSheet(sheetId) {
    const sheet = document.getElementById(sheetId);
    if (!sheet) return;
    sheet.classList.remove('active');
    sheet.style.display = 'none';
    if (!$('.bottom-sheet.active')) document.body.classList.remove('sheet-open');
  }

  function injectBottomNav() {
    const activeTab = document.body.dataset.nav;
    if (!activeTab || $('#main-nav')) return;
    const items = [
      ['home', '홈', '⌂', 'home.html'],
      ['routine', '루틴', '▦', 'routine.html'],
      ['analysis', '분석', '▥', 'analysis.html'],
      ['settings', '설정', '⚙', 'settings.html']
    ];
    const nav = document.createElement('nav');
    nav.id = 'main-nav';
    nav.className = 'bottom-nav';
    nav.setAttribute('aria-label', '주요 메뉴');
    nav.innerHTML = items.map(([id, label, icon, href]) => `
      <a class="nav-item ${id === activeTab ? 'active' : ''}" href="${href}" ${id === activeTab ? 'aria-current="page"' : ''}>
        <span class="nav-icon" aria-hidden="true">${icon}</span><span>${label}</span>
      </a>`).join('');
    document.body.appendChild(nav);
  }

  function bindCommonUi() {
    applyTheme();
    injectBottomNav();
    const updateOnlineBanner = () => {
      let banner = $('#offline-banner');
      if (!navigator.onLine && !banner) {
        banner = document.createElement('div');
        banner.id = 'offline-banner';
        banner.className = 'offline-banner';
        banner.textContent = '오프라인 상태예요. 기록은 이 기기에 저장됩니다.';
        document.body.appendChild(banner);
      }
      if (navigator.onLine) banner?.remove();
    };
    window.addEventListener('online', updateOnlineBanner);
    window.addEventListener('offline', updateOnlineBanner);
    updateOnlineBanner();
    document.addEventListener('click', (event) => {
      const closeButton = event.target.closest('[data-close-sheet]');
      if (closeButton) closeBottomSheet(closeButton.dataset.closeSheet);
      if (event.target.classList?.contains('bottom-sheet')) closeBottomSheet(event.target.id);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') $$('.bottom-sheet.active').forEach((sheet) => closeBottomSheet(sheet.id));
    });
  }

  function settleAuth(user) {
    currentUid = user?.uid || 'guest';
    localStorage.setItem('jhp:lastUid', currentUid);
    migrateLegacyGuestData();
    if (!authSettled) {
      authSettled = true;
      authReadyResolve(user || null);
    }
    document.dispatchEvent(new CustomEvent('jhp:auth-changed', { detail: { user: user || null, uid: currentUid } }));
    if (user) syncFromCloud();
  }

  if (window.auth) window.auth.onAuthStateChanged(settleAuth);
  else settleAuth(null);

  window.JHP = {
    $, $$, escapeHtml, todayKey, authReady,
    get uid() { return currentUid; },
    readJson, writeJson, removeKey,
    getActiveRoutine, setActiveRoutine, getRoutine, getAllRoutines,
    getCustomRoutines, saveCustomRoutine, deleteCustomRoutine, duplicateRoutine,
    getMyRoutineIds, saveToMyRoutines, removeFromMyRoutines, getExerciseCatalog,
    getCoachingAdjustments, saveCoachingAdjustments, weightToDisplay, weightFromDisplay,
    startNextBlock, getDeletedExercises, addDeletedExercise, removeDeletedExercise,
    exportData, importData, resetLocalData, applyTheme,
    getBodyMetrics, saveBodyMetric, deleteSession, updateSession,
    getProgress, saveProgress, getPlanState, plannedExercisesForDay,
    getProfile, saveProfile, getSettings, saveSettings,
    getSessions, saveSessions, saveSession, syncFromCloud, backupUserPatch,
    toast, switchView, openBottomSheet, closeBottomSheet
  };
  window.switchView = switchView;
  window.openBottomSheet = openBottomSheet;
  window.closeBottomSheet = closeBottomSheet;
  window.selectCondition = function (score) { localStorage.setItem('today_condition', String(score)); };

  document.addEventListener('DOMContentLoaded', bindCommonUi);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('service-worker.js').catch(() => {}));
  }
})();
