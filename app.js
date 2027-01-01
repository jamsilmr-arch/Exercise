// JHP 공통 기반
// 저장 정책: 로그인 시 계정의 Firestore에, 미로그인(게스트) 시 이 기기에 저장합니다.
(function () {
  let currentUid = null;
  let accountState = {};
  let cloudSaveTimer = null;
  let pendingCloudPatch = {};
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
  const ACCOUNT_FIELDS = ['profile','settings','activeRoutine','progress','customRoutines','myRoutineIds','coachingAdjustments','workoutDraft','bodyMetrics','meals','favoriteFoods','dietGoals','dietMode','dietPlan','mealprepDays','mealprepIngredients','onboardingCompleted','routineSettings','exerciseReplacements'];
  function cloneValue(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }
  function readState(name, fallback) {
    return Object.prototype.hasOwnProperty.call(accountState, name) && accountState[name] !== undefined
      ? cloneValue(accountState[name]) : fallback;
  }
  const GUEST_STATE_KEY = 'jhp-guest-state';
  const GUEST_MODE_KEY = 'jhp-guest-mode';
  const ACCOUNT_CACHE_KEY = 'jhp-account-cache';
  let cachedUid = null;
  let hasCachedData = false;
  let syncInProgress = false;
  const dirtyFieldsDuringSync = new Set();
  function persistAccountCache() {
    if (!currentUid) return;
    try { localStorage.setItem(ACCOUNT_CACHE_KEY, JSON.stringify({ uid: currentUid, state: accountState })); } catch { /* 저장 공간 부족 시 무시 */ }
  }
  function clearAccountCache() {
    cachedUid = null;
    hasCachedData = false;
    try { localStorage.removeItem(ACCOUNT_CACHE_KEY); } catch { /* 무시 */ }
  }
  // 캐시 우선 표시: 지난번 계정 데이터를 먼저 렌더링하고 최신 데이터는 뒤에서 갱신한다.
  (function loadCachedState() {
    if (isGuestMode()) {
      loadGuestState();
      hasCachedData = true;
      return;
    }
    try {
      const cached = JSON.parse(localStorage.getItem(ACCOUNT_CACHE_KEY) || 'null');
      if (cached?.uid && cached.state && typeof cached.state === 'object' && Object.keys(cached.state).length) {
        cachedUid = cached.uid;
        accountState = cached.state;
        hasCachedData = true;
      }
    } catch { /* 캐시가 깨졌으면 로딩 표시로 진행 */ }
  })();
  function isGuestMode() { try { return localStorage.getItem(GUEST_MODE_KEY) === '1'; } catch { return false; } }
  function persistGuestState() {
    if (currentUid) return;
    try { localStorage.setItem(GUEST_STATE_KEY, JSON.stringify(accountState)); } catch { /* 저장 공간 부족 시 무시 */ }
  }
  function loadGuestState() {
    try { accountState = JSON.parse(localStorage.getItem(GUEST_STATE_KEY) || '{}') || {}; }
    catch { accountState = {}; }
  }
  function writeState(name, value) {
    accountState[name] = cloneValue(value);
    if (syncInProgress || (hasCachedData && !authSettled)) dirtyFieldsDuringSync.add(name);
    if (ACCOUNT_FIELDS.includes(name)) scheduleCloudSave({ [name]: cloneValue(value) });
    persistGuestState();
    persistAccountCache();
    return value;
  }
  function removeState(name) {
    delete accountState[name];
    if (syncInProgress || (hasCachedData && !authSettled)) dirtyFieldsDuringSync.add(name);
    if (ACCOUNT_FIELDS.includes(name)) scheduleCloudSave({ [name]: null });
    persistGuestState();
    persistAccountCache();
  }
  function scheduleCloudSave(patch) {
    pendingCloudPatch = { ...pendingCloudPatch, ...patch };
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(flushCloudSave, 250);
  }
  async function flushCloudSave() {
    const user = window.auth?.currentUser;
    if (!user || !window.db || !Object.keys(pendingCloudPatch).length) return false;
    const patch = pendingCloudPatch;
    pendingCloudPatch = {};
    try {
      await window.db.collection('users').doc(user.uid).set({
        ...patch,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      return true;
    } catch (error) {
      console.warn('계정 데이터 저장에 실패했습니다.', error);
      pendingCloudPatch = { ...patch, ...pendingCloudPatch };
      toast('계정에 저장하지 못했어요. 연결을 확인해주세요.');
      return false;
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
    const routines = readState('customRoutines', []);
    return Array.isArray(routines) ? routines.map(normalizeRoutine).filter(Boolean) : [];
  }
  function saveCustomRoutines(routines) {
    const normalized = routines.map(normalizeRoutine);
    writeState('customRoutines', normalized);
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
    const ids = readState('myRoutineIds', []);
    const activeId = readState('activeRoutine', null)?.id;
    return [...new Set([...(Array.isArray(ids) ? ids : []), ...(activeId ? [activeId] : [])])]
      .filter((id) => getRoutine(id));
  }
  function saveMyRoutineIds(ids) {
    const unique = [...new Set(ids)].filter((id) => getRoutine(id));
    writeState('myRoutineIds', unique);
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
    const saved = readState('activeRoutine', null);
    const routine = saved?.id ? getRoutine(saved.id) : null;
    if (!routine) return null;
    return { ...routine, saved };
  }

  function getProgress(routineId) {
    const progress = readState('progress', null);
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
  function saveProgress(progress) { return writeState('progress', progress); }

  function getRoutineSettings() {
    const { weightPref: _legacyWeightPref, ...stored } = readState('routineSettings', {}) || {};
    return { emphasis: [], maintain: [], intensity: 'moderate', purpose: 50, cycleWeeks: 5, dayEnabled: null, title: null, ...stored };
  }
  function saveRoutineSettings(patch) {
    const next = { ...getRoutineSettings(), ...patch };
    writeState('routineSettings', next);
    backupUserPatch({ routineSettings: next });
    return next;
  }
  function clearActiveRoutine() {
    removeState('activeRoutine');
    removeState('workoutDraft');
    backupUserPatch({ activeRoutine: null, activeRoutineId: null });
  }
  function effectiveWorkoutDays(routine) {
    const slots = [];
    routine.timeline.forEach((item) => {
      if (item.type === 'workout') slots.push(item);
      else for (let i = 0; i < (item.days || 1); i += 1) slots.push(null);
    });
    const enabled = getRoutineSettings().dayEnabled;
    if (!Array.isArray(enabled)) return slots.filter(Boolean);
    const days = [];
    let last = null;
    slots.slice(0, 7).forEach((slot, index) => {
      if (slot) last = slot;
      if (!enabled[index]) return;
      if (slot) days.push(slot);
      else if (last) days.push({ ...last, label: `Day ${index + 1}` });
    });
    return days.length ? days : slots.filter(Boolean);
  }

  function getPlanState(routine) {
    const workoutDays = effectiveWorkoutDays(routine);
    const frequency = Math.max(1, workoutDays.length);
    const progress = getProgress(routine.id);
    const cycleWeeks = getRoutineSettings().cycleWeeks;
    const totalPlanned = cycleWeeks ? frequency * cycleWeeks : Number.MAX_SAFE_INTEGER;
    const completed = Math.min(progress.completedSessions, totalPlanned);
    const isDeload = Boolean(cycleWeeks) && progress.completedSessions >= totalPlanned;
    const isBlockComplete = Boolean(cycleWeeks) && progress.completedSessions >= totalPlanned + frequency;
    const week = isDeload ? cycleWeeks + 1 : Math.floor(completed / frequency) + 1;
    const dayIndex = completed % frequency;
    const today = workoutDays[dayIndex] || workoutDays[0];
    const percent = totalPlanned ? Math.round((completed / totalPlanned) * 100) : 0;
    return { workoutDays, frequency, progress, totalPlanned, completed, isDeload, isBlockComplete, week, dayIndex, today, percent };
  }

  function getCoachingAdjustments(routineId) {
    const saved = readState('coachingAdjustments', null);
    if (!saved || saved.routineId !== routineId || !Array.isArray(saved.adjustments)) return [];
    return saved.adjustments;
  }
  function saveCoachingAdjustments(routineId, adjustments) {
    const value = { routineId, adjustments: adjustments || [], updatedAt: new Date().toISOString() };
    writeState('coachingAdjustments', value);
    backupUserPatch({ coachingAdjustments: value });
    return value;
  }


  const BODYWEIGHT_SUBS = { '랫풀다운': '풀업 오버 그립', '레그 프레스': '스쿼트', '머신 핵 스쿼트': '스쿼트', '펙덱 플라이': '푸시업', '체스트 프레스 머신': '푸시업', '머신 숄더 프레스': '파이크 푸시업', '케이블 레터럴 레이즈': '덤벨 레터럴 레이즈', '케이블 크런치': '크런치', '트라이셉 푸시다운': '딥스', '레그 익스텐션': '런지', '시티드 햄스트링 컬': '루마니안 데드리프트', '레그 컬': '루마니안 데드리프트', '페이스 풀': '덤벨 레터럴 레이즈', '힙 쓰러스트': '글루트 브릿지', '체스트 서포티드 티바 로우': '풀업 오버 그립' };
  const FREEWEIGHT_SUBS = { '체스트 프레스 머신': '덤벨 프레스', '머신 숄더 프레스': '덤벨 숄더 프레스', '케이블 레터럴 레이즈': '덤벨 레터럴 레이즈', '랫풀다운': '풀업 오버 그립', '레그 프레스': '스쿼트', '머신 핵 스쿼트': '스쿼트', '펙덱 플라이': '덤벨 플라이', '케이블 크런치': '크런치', '트라이셉 푸시다운': '오버헤드 트라이셉 익스텐션', '레그 익스텐션': '런지', '시티드 햄스트링 컬': '루마니안 데드리프트', '페이스 풀': '덤벨 레터럴 레이즈', '체스트 서포티드 티바 로우': '바벨 로우' };
  const UNILATERAL_SUBS = { '바벨 로우': '원암 덤벨 로우', '벤치 프레스': '덤벨 프레스', '바벨 프리처 컬': '덤벨 컬', '스쿼트': '런지' };
  function applyProfileRules(exercise) {
    const profile = getProfile();
    let name = exercise.name;
    const equipment = profile.equipment || '';
    if (equipment.includes('맨몸')) name = BODYWEIGHT_SUBS[name] || name;
    else if (equipment.includes('프리웨이트만')) name = FREEWEIGHT_SUBS[name] || name;
    if (profile.imbalance === '예, 있어요') name = UNILATERAL_SUBS[name] || name;
    return name === exercise.name ? exercise : { ...exercise, name };
  }

  function plannedExercisesForDay(day, isDeload = false, routineId = null) {
    const settings = getSettings();
    const adjustments = routineId ? getCoachingAdjustments(routineId) : [];
    const replacements = readState('exerciseReplacements', {});
    return (day?.exercises || []).map((plannedExercise) => {
      const saved = routineId ? replacements[`${routineId}|${day?.label}|${plannedExercise.name}`] : null;
      const exercise = applyProfileRules(saved ? { ...plannedExercise, name: saved.name, muscle: saved.muscle } : plannedExercise);
      const adjustment = adjustments.find((item) => item.muscle === exercise.muscle);
      const baseSets = isDeload ? Math.max(1, exercise.sets - 1) : exercise.sets;
      const routineSettings = getRoutineSettings();
      const purpose = Number(routineSettings.purpose ?? getProfile().strengthRatio ?? 50);
      const repShift = purpose >= 100 ? -4 : purpose >= 75 ? -2 : purpose <= 0 ? 4 : purpose <= 25 ? 2 : 0;
      const shiftedRepRange = String(exercise.repRange || '').replace(/\d+/g, (n) => Math.max(3, Number(n) + repShift));
      const experience = getProfile().experience || '';
      const experienceDelta = experience === '초보자' ? -1 : experience === '상급자' ? 1 : 0;
      const WEAK_MUSCLES = ['어깨(후면)', '종아리', '복근'];
      const emphasisDelta = routineSettings.emphasis.includes(exercise.muscle)
        ? (routineSettings.intensity === 'strong' || WEAK_MUSCLES.includes(exercise.muscle) ? 2 : 1)
        : (routineSettings.maintain.includes(exercise.muscle) ? -1 : 0);
      return {
        ...exercise,
        repRange: shiftedRepRange,
        sets: Math.min(6, Math.max(experience === '초보자' ? 2 : 1, baseSets + Number(adjustment?.setDelta || 0) + emphasisDelta + experienceDelta)),
        targetRir: Math.max(0, Number(exercise.targetRir || 0) + Number(adjustment?.rirDelta || 0)),
        warmupSets: /레터럴|컬|익스텐션|플라이|펙덱|카프|크런치|페이스 풀|푸시다운|킥백|어브덕션|어덕션/.test(exercise.name) ? 0 : exercise.warmupSets,
        coachingAdjusted: Boolean(adjustment)
      };
    });
  }

  async function backupUserPatch(patch) {
    Object.entries(patch || {}).forEach(([name, value]) => {
      if (ACCOUNT_FIELDS.includes(name)) accountState[name] = cloneValue(value);
    });
    scheduleCloudSave(patch || {});
    return flushCloudSave();
  }

  function setActiveRoutine(routineId, options = {}) {
    const routine = getRoutine(routineId);
    if (!routine) throw new Error(`알 수 없는 루틴입니다: ${routineId}`);
    const previous = readState('activeRoutine', null);
    writeState('activeRoutine', {
      id: routine.id, title: routine.title, chips: routine.chips,
      frequency: routine.frequency, selectedAt: new Date().toISOString()
    });
    if (options.resetProgress || previous?.id !== routine.id) {
      saveProgress({ routineId: routine.id, completedSessions: 0, completedSlots: [], startedAt: new Date().toISOString() });
      removeState('workoutDraft');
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
    removeState('workoutDraft');
    saveCoachingAdjustments(routineId, []);
    return next;
  }

  async function resetAccountData() {
    const user = window.auth?.currentUser;
    if (!user || !window.db) throw new Error('로그인 후 이용할 수 있어요.');
    const sessions = await window.db.collection('users').doc(user.uid).collection('sessions').get();
    const batch = window.db.batch();
    sessions.forEach((doc) => batch.delete(doc.ref));
    const cleared = {};
    ACCOUNT_FIELDS.forEach((name) => { cleared[name] = name === 'onboardingCompleted' ? false : null; });
    batch.set(window.db.collection('users').doc(user.uid), {
      ...cleared, activeRoutineId: null,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    await batch.commit();
    accountState = { onboardingCompleted: false, sessions: [] };
    pendingCloudPatch = {};
    clearAccountCache();
    persistAccountCache();
    document.dispatchEvent(new CustomEvent('jhp:data-synced'));
    return true;
  }

  function getProfile() { return readState('profile', {}); }
  function saveProfile(profile) {
    const next = { ...getProfile(), ...profile, updatedAt: new Date().toISOString() };
    writeState('profile', next);
    backupUserPatch({ profile: next });
    return next;
  }

  function getSettings() {
    const {
      restSeconds: _restSeconds, cardioEnabled: _cardioEnabled, cardioMinutes: _cardioMinutes,
      cardioDismissed: _cardioDismissed, weightUnit: _weightUnit, warmupEnabled: _warmupEnabled,
      warmupSetsDefault: _warmupSetsDefault, reminderEnabled: _reminderEnabled, reminderTime: _reminderTime,
      ...stored
    } = readState('settings', {}) || {};
    return {
      restNotification: true, coachingEnabled: true, theme: 'dark', weeklySessionGoal: 3,
      ...stored,
      coachingEnabled: true, theme: 'dark',
      weeklySessionGoal: Number(getProfile().frequency) || 3
    };
  }
  function saveSettings(settings) {
    const next = { ...getSettings(), ...settings };
    writeState('settings', next);
    backupUserPatch({ settings: next });
    return next;
  }

  function getBodyMetrics() {
    const items = readState('bodyMetrics', []);
    return Array.isArray(items) ? items.sort((a, b) => a.dateKey.localeCompare(b.dateKey)) : [];
  }
  function saveBodyMetric(metric) {
    const items = getBodyMetrics().filter((item) => item.dateKey !== metric.dateKey);
    items.push(metric);
    items.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    writeState('bodyMetrics', items);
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
    const sessions = readState('sessions', []);
    return Array.isArray(sessions) ? sessions : [];
  }
  function saveSessions(sessions) {
    const sorted = [...sessions].sort((a, b) => String(b.completedAt || b.dateKey).localeCompare(String(a.completedAt || a.dateKey)));
    writeState('sessions', sorted);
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
        console.warn('운동 기록 계정 저장에 실패했습니다.', error);
        toast('운동 기록을 계정에 저장하지 못했어요.');
      }
    }
    return session;
  }

  async function syncFromCloud() {
    const user = window.auth?.currentUser;
    if (!user || !window.db) return false;
    syncInProgress = true;
    try {
      const userRef = window.db.collection('users').doc(user.uid);
      const userDoc = await userRef.get();
      const data = userDoc.exists ? (userDoc.data() || {}) : {};
      const accountPatch = {
        accountEmail: user.email || null,
        accountDisplayName: user.displayName || null,
        accountPhotoURL: user.photoURL || null,
        authProvider: user.providerData?.[0]?.providerId || 'google.com',
        lastLoginAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      if (!userDoc.exists) {
        accountPatch.createdAt = firebase.firestore.FieldValue.serverTimestamp();
        accountPatch.onboardingCompleted = false;
      }
      await userRef.set(accountPatch, { merge: true });
      const nextState = {};
      ACCOUNT_FIELDS.forEach((name) => {
        if (data[name] !== undefined && data[name] !== null) nextState[name] = data[name];
      });
      if (!data.onboardingCompleted && isGuestMode()) {
        let guest = {};
        try { guest = JSON.parse(localStorage.getItem(GUEST_STATE_KEY) || '{}') || {}; } catch { guest = {}; }
        const guestPatch = {};
        ACCOUNT_FIELDS.forEach((name) => {
          if (guest[name] !== undefined && nextState[name] === undefined) {
            nextState[name] = guest[name];
            guestPatch[name] = guest[name];
          }
        });
        if (Object.keys(guestPatch).length) await userRef.set(guestPatch, { merge: true });
        for (const session of (guest.sessions || [])) {
          if (session?.id) await userRef.collection('sessions').doc(session.id).set(session, { merge: true }).catch(() => {});
        }
        try { localStorage.removeItem(GUEST_MODE_KEY); localStorage.removeItem(GUEST_STATE_KEY); } catch { /* 무시 */ }
      }
      if (!nextState.activeRoutine && data.activeRoutineId) {
        const routine = getRoutine(data.activeRoutineId);
        if (routine) nextState.activeRoutine = { id: routine.id, title: routine.title, chips: routine.chips, frequency: routine.frequency };
      }
      const snapshot = await window.db.collection('users').doc(user.uid).collection('sessions').get();
      const sessions = [];
      snapshot.forEach((doc) => sessions.push(doc.data()));
      nextState.sessions = sessions.sort((a, b) => String(b.completedAt || b.dateKey).localeCompare(String(a.completedAt || a.dateKey)));
      // 캐시로 먼저 보여준 화면에서 동기화 중 바꾼 값은 최신 로컬 값을 유지한다.
      dirtyFieldsDuringSync.forEach((name) => {
        if (Object.prototype.hasOwnProperty.call(accountState, name)) nextState[name] = accountState[name];
        else delete nextState[name];
      });
      accountState = nextState;
      cachedUid = user.uid;
      hasCachedData = true;
      persistAccountCache();
      document.dispatchEvent(new CustomEvent('jhp:data-synced'));
      return true;
    } catch (error) {
      console.warn('계정 기록을 불러오지 못했습니다.', error);
      toast('계정 기록을 불러오지 못했어요. 연결을 확인해주세요.');
      return false;
    } finally {
      syncInProgress = false;
      dirtyFieldsDuringSync.clear();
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

  // 승인 샘플 카드형 팝업: 모든 확인/경고/입력 팝업이 이 디자인을 쓴다.
  let activeDialogClose = null;
  let suppressNextPopState = false;
  function suppressPopStateOnce() {
    suppressNextPopState = true;
    setTimeout(() => { suppressNextPopState = false; }, 350);
  }
  function showDialog({ title, message = '', confirmText = '확인', cancelText = null, inputValue = null, inputPlaceholder = '' }) {
    return new Promise((resolve) => {
      document.querySelector('.jhp-dialog-overlay')?.remove();
      const overlay = document.createElement('div');
      overlay.className = 'jhp-dialog-overlay';
      overlay.setAttribute('role', 'alertdialog');
      overlay.setAttribute('aria-modal', 'true');
      const card = document.createElement('div');
      card.className = 'jhp-dialog-card';
      const heading = document.createElement('div');
      heading.className = 'jhp-dialog-title';
      heading.textContent = title;
      card.appendChild(heading);
      if (message) {
        const body = document.createElement('div');
        body.className = 'jhp-dialog-message';
        body.textContent = message;
        card.appendChild(body);
      }
      let input = null;
      if (inputValue !== null) {
        input = document.createElement('input');
        input.className = 'jhp-dialog-input';
        input.type = 'text';
        input.value = inputValue;
        input.placeholder = inputPlaceholder;
        card.appendChild(input);
      }
      const actions = document.createElement('div');
      actions.className = 'jhp-dialog-actions';
      let settled = false;
      const close = (value, fromHistory = false) => {
        if (settled) return;
        settled = true;
        overlay.remove();
        if (activeDialogClose === close) activeDialogClose = null;
        if (!fromHistory && history.state?.jhpDialog) {
          suppressPopStateOnce();
          history.back();
        }
        resolve(value);
      };
      activeDialogClose = close;
      try { history.pushState({ ...(history.state || {}), jhpDialog: true, jhpDepth: (history.state?.jhpDepth || 0) + 1 }, '', location.href); } catch { /* 히스토리 사용 불가 시 무시 */ }
      if (cancelText) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'jhp-dialog-cancel';
        cancel.textContent = cancelText;
        cancel.addEventListener('click', () => close(input ? null : false));
        actions.appendChild(cancel);
      }
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.className = 'jhp-dialog-confirm';
      confirm.textContent = confirmText;
      confirm.addEventListener('click', () => close(input ? input.value : true));
      actions.appendChild(confirm);
      card.appendChild(actions);
      overlay.appendChild(card);
      overlay.addEventListener('click', (event) => {
        if (event.target === overlay) close(input ? null : false);
      });
      document.body.appendChild(overlay);
      (input || confirm).focus();
      if (input) input.select();
    });
  }
  function confirmDialog(title, message, confirmText = '확인', cancelText = '취소') {
    return showDialog({ title, message, confirmText, cancelText });
  }
  function alertDialog(title, message = '') {
    return showDialog({ title, message, confirmText: '확인' });
  }
  function promptDialog(title, value = '') {
    return showDialog({ title, confirmText: '저장', cancelText: '취소', inputValue: value });
  }

  let historyDepth = 0;
  let viewStack = [];
  function currentViewId() {
    return $('.view-container.active')?.id || history.state?.jhpView || null;
  }

  function switchView(viewId, options = {}) {
    const previousViewId = currentViewId();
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
      const hideNavViews = ['view-condition', 'view-workout', 'view-exercise', 'view-summary', 'view-cardio', 'view-feedback'];
      nav.style.display = hideNavViews.includes(viewId) ? 'none' : 'flex';
    }
    if (options.replace) {
      try { history.replaceState({ jhpView: viewId, jhpDepth: historyDepth }, '', location.href); } catch { /* 무시 */ }
      if (viewStack.length) viewStack[viewStack.length - 1] = { viewId, depth: historyDepth };
      else viewStack.push({ viewId, depth: historyDepth });
    } else if (options.push !== false && previousViewId && previousViewId !== viewId) {
      historyDepth += 1;
      try { history.pushState({ jhpView: viewId, jhpDepth: historyDepth }, '', location.href); } catch { /* 히스토리 사용 불가 시 무시 */ }
      viewStack.push({ viewId, depth: historyDepth });
    }
  }

  function goBack(targetViewId) {
    const target = [...viewStack].reverse().find((entry) => entry.viewId === targetViewId && entry.depth < historyDepth);
    if (target) {
      history.go(target.depth - historyDepth);
      return;
    }
    if (history.state?.jhpView && history.length > 1 && !targetViewId) {
      history.back();
      return;
    }
    if (targetViewId) switchView(targetViewId, { replace: true });
  }

  function closeSheetNow(sheetId) {
    const sheet = document.getElementById(sheetId);
    if (!sheet) return;
    sheet.classList.remove('active');
    sheet.style.display = 'none';
    if (!$('.bottom-sheet.active')) document.body.classList.remove('sheet-open');
  }

  // 키보드가 올라오면 visualViewport 높이가 줄어든다. 시트 높이를 그 값에 맞춰
  // 검색창과 결과가 키보드에 가려지지 않게 한다.
  function syncVisualViewportHeight() {
    const height = window.visualViewport?.height || window.innerHeight;
    if (height) document.documentElement.style.setProperty('--vvh', `${Math.round(height)}px`);
  }
  syncVisualViewportHeight();
  window.visualViewport?.addEventListener('resize', syncVisualViewportHeight);
  window.visualViewport?.addEventListener('scroll', syncVisualViewportHeight);
  window.addEventListener('resize', syncVisualViewportHeight);

  function openBottomSheet(sheetId) {
    const sheet = document.getElementById(sheetId);
    if (!sheet || sheet.classList.contains('active')) return;
    sheet.classList.add('active');
    sheet.style.display = 'flex';
    document.body.classList.add('sheet-open');
    try {
      history.pushState({ ...(history.state || {}), jhpView: currentViewId(), jhpSheet: sheetId, jhpDepth: (history.state?.jhpDepth || 0) + 1 }, '', location.href);
    } catch { /* 히스토리 사용 불가 시 무시 */ }
  }
  function closeBottomSheet(sheetId) {
    const sheet = document.getElementById(sheetId);
    if (!sheet || !sheet.classList.contains('active')) return;
    closeSheetNow(sheetId);
    if (history.state?.jhpSheet === sheetId) {
      suppressPopStateOnce();
      history.back();
    }
  }

  // 홈 탭 최상위에서 뒤로가기하면 앱 종료 확인 팝업을 띄운다.
  let homeExitGuardActive = false;
  function pushHomeExitGuard() {
    try {
      history.pushState({ jhpView: 'view-home', jhpDepth: 0, jhpHomeExitGuard: true }, '', location.href);
      homeExitGuardActive = true;
    } catch { /* 히스토리 사용 불가 시 무시 */ }
  }
  function showHomeExitConfirm() {
    homeExitGuardActive = false;
    confirmDialog('앱을 종료할까요?', '', '종료').then((confirmed) => {
      // 팝업 닫힘에 따른 히스토리 이동이 끝난 뒤 처리한다.
      setTimeout(() => {
        if (confirmed) history.back();
        else pushHomeExitGuard();
      }, 80);
    });
  }

  // 안드로이드 백키·iOS 스와이프 뒤로가기: 팝업 → 바텀시트 → 이전 화면 순으로 닫는다.
  window.addEventListener('popstate', (event) => {
    if (suppressNextPopState) {
      suppressNextPopState = false;
      event.stopImmediatePropagation();
      return;
    }
    if (homeExitGuardActive && !event.state?.jhpHomeExitGuard
      && !activeDialogClose && !$('.bottom-sheet.active')
      && document.getElementById('view-home')?.classList.contains('active')) {
      event.stopImmediatePropagation();
      showHomeExitConfirm();
      return;
    }
    if (activeDialogClose && $('.jhp-dialog-overlay')) {
      const close = activeDialogClose;
      event.stopImmediatePropagation();
      close(false, true);
      return;
    }
    const activeSheets = $$('.bottom-sheet.active');
    if (activeSheets.length) {
      event.stopImmediatePropagation();
      closeSheetNow(activeSheets[activeSheets.length - 1].id);
      return;
    }
    const previousDepth = historyDepth;
    historyDepth = Number.isFinite(event.state?.jhpDepth) ? event.state.jhpDepth : Math.max(0, historyDepth - 1);
    viewStack = viewStack.filter((entry) => entry.depth <= historyDepth);
    if ((event.state?.jhpDialog && !$('.jhp-dialog-overlay'))
      || (event.state?.jhpSheet && !document.getElementById(event.state.jhpSheet)?.classList.contains('active'))) {
      event.stopImmediatePropagation();
      history.back();
      return;
    }
    const viewId = event.state?.jhpView;
    if (viewId && document.getElementById(viewId)) {
      event.stopImmediatePropagation();
      if (viewId === currentViewId() && historyDepth < previousDepth) {
        history.back();
        return;
      }
      switchView(viewId, { push: false });
      document.dispatchEvent(new CustomEvent('jhp:view-pop', { detail: { viewId } }));
    }
  });

  /* 강제 자동 업데이트: 새 버전 감지 시 저장 상태를 확인하고 자동으로 캐시 갱신 후 새로고침한다.
     APP_VERSION은 service-worker.js의 CACHE_NAME, 자산 쿼리(?v=NN)와 항상 같아야 하며 테스트가 검증한다. */
  const APP_VERSION = 137;
  const UPDATE_ATTEMPT_KEY = 'jhp-update-attempt';
  let pendingUpdateVersion = null;
  let updateRetryTimer = null;
  let updateApplying = false;

  async function fetchLatestVersion() {
    const response = await fetch(`service-worker.js?check=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('version fetch failed');
    const text = await response.text();
    const latest = Number((text.match(/jhp-v(\d+)/) || [])[1]) || null;
    if (!latest) throw new Error('version not found');
    return latest;
  }

  // 입력 중 데이터가 날아가지 않는 시점인지 확인한다.
  function isUpdateSafe() {
    if (document.visibilityState !== 'visible') return false;
    const active = document.activeElement;
    if (active && (active.matches?.('input, textarea, select') || active.isContentEditable)) return false;
    if ($('.bottom-sheet.active') || $('.jhp-dialog-overlay')) return false;
    // 운동 진행·온보딩·루틴 편집 화면에서는 적용을 미룬다.
    const unsafeViews = ['view-condition', 'view-workout', 'view-exercise', 'view-summary', 'view-cardio', 'view-feedback', 'view-editor'];
    if (unsafeViews.some((id) => document.getElementById(id)?.classList.contains('active'))) return false;
    const page = location.pathname.split('/').pop() || 'index.html';
    if (page === 'index.html' && ['view-settings', 'view-result-explain', 'view-recommended-routine']
      .some((id) => document.getElementById(id)?.classList.contains('active'))) return false;
    return true;
  }

  // 게스트 기록은 기기에, 로그인 기록은 계정에 저장 완료됐는지 확인한다.
  async function ensureSavedBeforeUpdate() {
    persistGuestState();
    if (!Object.keys(pendingCloudPatch).length) return true;
    clearTimeout(cloudSaveTimer);
    await flushCloudSave();
    return !Object.keys(pendingCloudPatch).length;
  }

  function readUpdateAttempt() {
    try { return JSON.parse(localStorage.getItem(UPDATE_ATTEMPT_KEY) || 'null'); } catch { return null; }
  }
  function recordUpdateAttempt(version) {
    try { localStorage.setItem(UPDATE_ATTEMPT_KEY, JSON.stringify({ version, at: Date.now() })); } catch { /* 무시 */ }
  }

  async function applyAppUpdate(latest) {
    if (updateApplying || !latest || latest <= APP_VERSION) return false;
    if (!(await ensureSavedBeforeUpdate())) return false;
    updateApplying = true;
    recordUpdateAttempt(latest);
    toast('새 버전으로 업데이트하고 있어요…');
    try {
      // 중간 버전을 거치지 않고 가장 최근 버전으로 바로 이동합니다.
      const registrations = await navigator.serviceWorker?.getRegistrations() || [];
      await Promise.all(registrations.map((registration) => registration.unregister()));
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      // 브라우저 HTTP 캐시에 남은 옛 파일까지 최신으로 교체합니다.
      // 쿼리 없는 주소와 ?v=NN 주소 모두 갱신해야 옛 JS가 남지 않습니다.
      const coreFiles = ['index.html','home.html','routine.html','analysis.html','diet.html','settings.html','style.css','app.js','data.js','coaching.js','onboarding.js','home.js','routine.js','analysis.js','diet.js','settings.js','inbody.js','firebase-init.js','manifest.webmanifest','icon.svg'];
      await Promise.all(coreFiles.flatMap((file) => [
        fetch(file, { cache: 'reload' }).catch(() => null),
        fetch(`${file}?v=${latest}`, { cache: 'reload' }).catch(() => null)
      ]));
    } catch { /* reload anyway */ }
    const url = new URL(location.href);
    url.searchParams.set('v', latest);
    location.replace(url.toString());
    return true;
  }

  function scheduleUpdateRetry() {
    if (updateRetryTimer) return;
    updateRetryTimer = setInterval(async () => {
      if (!pendingUpdateVersion || pendingUpdateVersion <= APP_VERSION) {
        clearInterval(updateRetryTimer); updateRetryTimer = null; pendingUpdateVersion = null; return;
      }
      if (!isUpdateSafe()) return;
      const latest = pendingUpdateVersion;
      if (await applyAppUpdate(latest)) {
        clearInterval(updateRetryTimer); updateRetryTimer = null; pendingUpdateVersion = null;
      }
    }, 15000);
  }

  async function autoCheckForUpdate() {
    if (!location.protocol.startsWith('http') || updateApplying) return;
    let latest;
    try { latest = await fetchLatestVersion(); } catch { return; }
    if (latest <= APP_VERSION) {
      // 업데이트가 반영된 상태면 시도 기록을 지운다.
      const attempt = readUpdateAttempt();
      if (attempt && attempt.version <= APP_VERSION) {
        try { localStorage.removeItem(UPDATE_ATTEMPT_KEY); } catch { /* 무시 */ }
      }
      return;
    }
    // 같은 버전 적용에 실패한 뒤 30분 안에는 자동 재시도하지 않아 무한 새로고침을 막는다.
    const attempt = readUpdateAttempt();
    if (attempt?.version === latest && Date.now() - attempt.at < 30 * 60 * 1000) return;
    pendingUpdateVersion = latest;
    if (isUpdateSafe()) {
      if (!(await applyAppUpdate(latest))) scheduleUpdateRetry();
    } else {
      scheduleUpdateRetry();
    }
  }

  function injectBottomNav() {
    const activeTab = document.body.dataset.nav;
    if (!activeTab || $('#main-nav')) return;
    const items = [
      ['home', '홈', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 11l8-7 8 7v9h-6v-6h-4v6H4z"/></svg>', 'home.html'],
      ['routine', '루틴', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>', 'routine.html'],
      ['analysis', '분석', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>', 'analysis.html'],
      ['diet', '식단', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 3v7M4.5 3v4a2.5 2.5 0 0 0 5 0V3M7 10v11M17 3c-1.8 0-3 2.2-3 5 0 2.4 1.2 4 3 4v9M17 3v18"/></svg>', 'diet.html'],
      ['settings', '설정', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/></svg>', 'settings.html'],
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
    if (!history.state?.jhpView) {
      try { history.replaceState({ ...(history.state || {}), jhpView: currentViewId(), jhpDepth: 0 }, '', location.href); } catch { /* 무시 */ }
      historyDepth = 0;
      viewStack = [{ viewId: currentViewId(), depth: 0 }];
    }
    if (document.body.dataset.nav === 'home') {
      if (history.state?.jhpHomeExitGuard) homeExitGuardActive = true;
      else pushHomeExitGuard();
    }
    const updateOnlineBanner = () => {
      let banner = $('#offline-banner');
      if (!navigator.onLine && !banner) {
        banner = document.createElement('div');
        banner.id = 'offline-banner';
        banner.className = 'offline-banner';
        banner.textContent = '오프라인 상태예요. 계정 저장이 지연될 수 있습니다.';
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

  async function settleAuth(user) {
    currentUid = user?.uid || null;
    if (user) {
      if (cachedUid && cachedUid !== user.uid) {
        // 다른 계정의 캐시는 보여주지 않는다.
        clearAccountCache();
        accountState = {};
        document.dispatchEvent(new CustomEvent('jhp:data-synced', { detail: { reset: true } }));
      } else if (hasCachedData) {
        document.dispatchEvent(new CustomEvent('jhp:data-synced', { detail: { cached: true } }));
      }
      await syncFromCloud();
    } else if (isGuestMode()) {
      loadGuestState();
      document.dispatchEvent(new CustomEvent('jhp:data-synced'));
    } else {
      accountState = {};
      clearAccountCache();
      const page = location.pathname.split('/').pop() || 'index.html';
      if (page !== 'index.html') {
        location.replace('index.html');
        return;
      }
    }
    if (!authSettled) {
      authSettled = true;
      authReadyResolve(user || null);
    }
    document.dispatchEvent(new CustomEvent('jhp:auth-changed', { detail: { user: user || null, uid: currentUid } }));
  }

  if (window.auth) window.auth.onAuthStateChanged(settleAuth);
  else settleAuth(null);

  window.JHP = {
    $, $$, escapeHtml, todayKey, authReady,
    get uid() { return currentUid; }, get hasCachedData() { return hasCachedData; }, isGuestMode,
    readState, writeState, removeState, flushCloudSave,
    getActiveRoutine, setActiveRoutine, clearActiveRoutine, getRoutineSettings, saveRoutineSettings, effectiveWorkoutDays, getRoutine, getAllRoutines,
    getCustomRoutines, saveCustomRoutine, deleteCustomRoutine, duplicateRoutine,
    getMyRoutineIds, saveToMyRoutines, removeFromMyRoutines, getExerciseCatalog,
    getCoachingAdjustments, saveCoachingAdjustments,
    startNextBlock,
    resetAccountData,
    getBodyMetrics, saveBodyMetric, deleteSession, updateSession,
    getProgress, saveProgress, getPlanState, plannedExercisesForDay,
    getProfile, saveProfile, getSettings, saveSettings,
    getSessions, saveSessions, saveSession, syncFromCloud, backupUserPatch,
    toast, switchView, goBack, openBottomSheet, closeBottomSheet, confirmDialog, alertDialog, promptDialog,
    APP_VERSION, fetchLatestVersion, applyAppUpdate, isUpdateSafe, autoCheckForUpdate
  };
  window.switchView = switchView;
  window.openBottomSheet = openBottomSheet;
  window.closeBottomSheet = closeBottomSheet;
  window.selectCondition = function (score) { writeState('todayCondition', Number(score)); };

  document.addEventListener('DOMContentLoaded', bindCommonUi);
  // 앱 시작 시와 5분마다, 화면으로 돌아올 때 새 버전을 감지해 자동으로 적용한다.
  document.addEventListener('DOMContentLoaded', () => {
    Promise.race([authReady, new Promise((resolve) => setTimeout(resolve, 5000))])
      .then(() => autoCheckForUpdate());
    setInterval(autoCheckForUpdate, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') autoCheckForUpdate();
    });
  });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' }).catch(() => {}));
  }
})();
