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

  function getActiveRoutine() {
    migrateLegacyGuestData();
    const saved = readJson('activeRoutine', null);
    if (!saved?.id || !window.routineDB?.[saved.id]) return null;
    return { ...window.routineDB[saved.id], saved };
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
      startedAt: progress.startedAt || null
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
    const week = isDeload ? 6 : Math.floor(completed / frequency) + 1;
    const dayIndex = completed % frequency;
    const today = workoutDays[dayIndex] || workoutDays[0];
    const percent = totalPlanned ? Math.round((completed / totalPlanned) * 100) : 0;
    return { workoutDays, frequency, progress, totalPlanned, completed, isDeload, week, dayIndex, today, percent };
  }

  function plannedExercisesForDay(day, isDeload = false) {
    return (day?.exercises || []).map((exercise) => ({
      ...exercise,
      sets: isDeload ? Math.max(1, exercise.sets - 1) : exercise.sets
    }));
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
    const routine = window.routineDB?.[routineId];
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
    backupUserPatch({ activeRoutineId: routine.id });
    return routine;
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
      ...readJson('settings', {})
    };
  }
  function saveSettings(settings) {
    const next = { ...getSettings(), ...settings };
    writeJson('settings', next);
    backupUserPatch({ settings: next });
    return next;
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
        if (data.activeRoutineId && window.routineDB?.[data.activeRoutineId] && !readJson('activeRoutine', null)) {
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
      const hideNavViews = ['view-condition', 'view-workout', 'view-exercise', 'view-summary'];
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
    injectBottomNav();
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
    getActiveRoutine, setActiveRoutine,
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
})();
