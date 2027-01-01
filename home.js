// JHP 홈과 운동 실행 흐름
(function () {
  const { $, $$, escapeHtml } = window.JHP;
  let routine = null;
  let plan = null;
  let draft = null;
  let currentExerciseIndex = 0;
  const CURRENT_EXERCISE_KEY = 'jhp-current-exercise';
  function rememberExerciseView() {
    try {
      const exercise = draft?.exercises?.[currentExerciseIndex];
      if (!draft || !exercise) return;
      localStorage.setItem(CURRENT_EXERCISE_KEY, JSON.stringify({ draftId: draft.id, view: 'exercise', index: currentExerciseIndex, name: exercise.name }));
    } catch { /* 저장 실패 시 무시 */ }
  }
  function rememberWorkoutView() {
    try {
      if (!draft) return;
      localStorage.setItem(CURRENT_EXERCISE_KEY, JSON.stringify({ draftId: draft.id, view: 'workout' }));
    } catch { /* 저장 실패 시 무시 */ }
  }
  function clearExerciseView() {
    try { localStorage.removeItem(CURRENT_EXERCISE_KEY); } catch { /* 무시 */ }
  }
  function restoreExerciseView() {
    try {
      const saved = JSON.parse(localStorage.getItem(CURRENT_EXERCISE_KEY) || 'null');
      if (!saved || !draft || saved.draftId !== draft.id) return false;
      if (saved.view === 'workout') {
        renderWorkoutList();
        window.JHP.switchView('view-workout');
        requestWakeLock();
        return true;
      }
      let index = Number(saved.index);
      if (!draft.exercises[index] || draft.exercises[index].name !== saved.name) {
        index = draft.exercises.findIndex((item) => item.name === saved.name);
      }
      if (index < 0 || !draft.exercises[index]) { clearExerciseView(); return false; }
      currentExerciseIndex = index;
      renderWorkoutList();
      window.JHP.switchView('view-workout');
      renderExerciseDetail();
      window.JHP.switchView('view-exercise');
      requestWakeLock();
      return true;
    } catch { return false; }
  }
  let selectedPain = [];
  let restInterval = null;
  let restEndsAt = null;
  let restPausedRemain = null;

  const formatTime = (seconds) => {
    const safe = Math.max(0, Math.floor(seconds || 0));
    return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
  };

  function elapsedSeconds() {
    if (!draft) return 0;
    const running = draft.runningSince ? Math.floor((Date.now() - draft.runningSince) / 1000) : 0;
    return (draft.elapsedBase || 0) + running;
  }

  function saveDraft() {
    if (draft) window.JHP.writeState('workoutDraft', draft);
  }

  let wakeLock = null;
  async function requestWakeLock() {
    try {
      if (!('wakeLock' in navigator) || wakeLock) return;
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch { wakeLock = null; }
  }
  function releaseWakeLock() {
    try { wakeLock?.release(); } catch { /* 무시 */ }
    wakeLock = null;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && draft) requestWakeLock();
  });

  function isBeginner() { return window.JHP.getProfile().experience === '초보자'; }
  function mainSetRir(name) {
    if (isBeginner()) return /스쿼트|데드리프트/.test(name) ? 3 : 2;
    if (/스쿼트|데드리프트/.test(name)) return 2;
    return 1;
  }
  function topSetRir() { return isBeginner() ? 2 : 0; }
  function hideWarmupRir(name) {
    return /레터럴|컬|익스텐션|플라이|펙덱|카프|슬라이스|크런치|싯업|페이스 풀|푸시다운|리스트|킥백|어브덕션|어덕션/.test(name);
  }
  function normalizeSets(exercise) {
    let topSeen = false; let warmupIndex = 0;
    (exercise.sets || []).forEach((set) => {
      if (set.type === 'warmup') { set.targetRir = Math.max(4, 6 - warmupIndex); warmupIndex += 1; }
      if (set.type === 'top' && set.subtype !== 'drop') {
        if (topSeen) set.type = 'main'; else { topSeen = true; set.targetRir = topSetRir(); }
      }
      if (set.type === 'main') set.targetRir = mainSetRir(exercise.name);
    });
    return exercise;
  }
  function loadDraft() {
    const saved = window.JHP.readState('workoutDraft', null);
    if (!saved || !routine || saved.routineId !== routine.id) return null;
    if (saved.dayLabel !== plan.today.label || saved.week !== plan.week) return null;
    (saved.exercises || []).forEach(normalizeSets);
    return saved;
  }

  function previousExerciseRecord(name) {
    for (const session of window.JHP.getSessions()) {
      const exercise = (session.exercises || []).find((item) => item.name === name);
      if (exercise) return { session, exercise };
    }
    return null;
  }

  function exerciseHistory(name) {
    return window.JHP.getSessions()
      .map((session) => (session.exercises || []).find((item) => item.name === name))
      .filter(Boolean);
  }

  function createDraft(conditionScore) {
    const exercises = window.JHP.plannedExercisesForDay(plan.today, plan.isDeload, routine.id).map((planned) => {
      const history = exerciseHistory(planned.name);
      const previous = history[0];
      const previousTop = previous?.sets?.filter((set) => set.type === 'top' && set.done).at(-1);
      const suggestion = window.JHPCoaching.suggestNextSet(previous, planned.repRange, history);
      const sets = [];
      for (let i = 0; i < (planned.warmupSets || 0); i += 1) {
        const ratio = planned.warmupSets > 1 && i === 0 ? 0.5 : 0.7;
        sets.push({
          type: 'warmup', targetRir: Math.max(4, 6 - i), repRange: '6',
          weight: suggestion?.weight ? Math.round(suggestion.weight * ratio * 2) / 2 : '',
          reps: '', done: false
        });
      }
      for (let i = 0; i < planned.sets; i += 1) {
        sets.push({
          type: i === 0 ? 'top' : 'main',
          targetRir: i === 0 ? topSetRir() : mainSetRir(planned.name),
          repRange: planned.repRange,
          weight: suggestion?.weight ?? previousTop?.weight ?? '',
          reps: '',
          suggestedReps: suggestion?.reps || null,
          done: false
        });
      }
      return {
        name: planned.name,
        muscle: planned.muscle,
        memo: '',
        supersetGroup: null,
        coachingAdjusted: Boolean(planned.coachingAdjusted),
        suggestionReason: suggestion?.reason || '',
        sets
      };
    });

    const readiness = window.JHPCoaching.readinessAdjustments(conditionScore, selectedPain, exercises);
    readiness.forEach((adjustment) => {
      exercises.filter((exercise) => exercise.muscle === adjustment.muscle).forEach((exercise) => {
        const topIndexes = exercise.sets.map((set, index) => ({ set, index })).filter(({ set }) => set.type === 'main' || set.type === 'top');
        if (topIndexes.length > 1) exercise.sets.splice(topIndexes.at(-1).index, 1);
        exercise.sets.forEach((set) => {
          if (set.type === 'main') set.targetRir = Math.min(5, Number(set.targetRir || 0) + adjustment.rirDelta);
        });
        exercise.readinessAdjusted = adjustment.reason;
      });
    });

    return {
      id: `draft-${Date.now()}`,
      routineId: routine.id,
      routineTitle: routine.title,
      dayLabel: plan.today.label,
      dayIndex: plan.dayIndex,
      week: plan.week,
      isDeload: plan.isDeload,
      dateKey: window.JHP.todayKey(),
      conditionScore,
      soreness: [...selectedPain],
      readinessAdjustments: readiness,
      deletedExercises: [],
      exercises,
      startedAt: new Date().toISOString(),
      elapsedBase: 0,
      runningSince: Date.now()
    };
  }

  let homeDataLoaded = window.JHP.hasCachedData;

  function renderHome() {
    routine = window.JHP.getActiveRoutine();
    const empty = $('#home-empty');
    const main = $('#home-main');

    if (!routine) {
      $('#home-routine-title').textContent = homeDataLoaded ? '' : '루틴을 불러오는 중';
      $('#home-ratio-wrap').hidden = true;
      // 계정 데이터가 도착하기 전에는 빈 화면을 보여주지 않는다.
      empty.hidden = !homeDataLoaded;
      empty.classList.toggle('show-empty', homeDataLoaded);
      main.hidden = true;
      return;
    }

    plan = window.JHP.getPlanState(routine);
    draft = loadDraft();
    empty.hidden = true;
    empty.classList.remove('show-empty');
    main.hidden = false;
    $('#home-ratio-wrap').hidden = false;
    $('#home-routine-title').textContent = routine.title;

    const profile = window.JHP.getProfile();
    const rawStrength = Number.isFinite(Number(profile.strengthRatio))
      ? Number(profile.strengthRatio)
      : Number(window.JHP.getRoutineSettings().purpose ?? routine.strengthRatio ?? 50);
    const strength = Math.min(100, Math.max(0, Math.round(rawStrength / 25) * 25));
    $('#home-ratio-text').textContent = `스트렝스 ${strength} · 근비대 ${100 - strength}`;
    const dietMode = window.JHP.readState('dietMode', 'lean');
    const recommendedStrength = (dietMode === 'lean' || dietMode === 'bulk') ? 25 : 50;
    $('#home-purpose-badge').textContent = `추천 ${recommendedStrength}:${100 - recommendedStrength}`;
    const purposeRange = $('#home-purpose-range');
    // 왼쪽이 스트렝스, 오른쪽이 근비대라 슬라이더 값은 근비대 비율(100 - 스트렝스)로 둔다.
    purposeRange.value = String(100 - strength);
    purposeRange.style.setProperty('--purpose-fill', `${100 - strength}%`);

    const exercises = window.JHP.plannedExercisesForDay(plan.today, plan.isDeload, routine.id);
    const totalSets = exercises.reduce((sum, item) => sum + item.sets, 0);
    $('#home-today-day').textContent = plan.today.label;
    $('#home-today-count').textContent = `${exercises.length}개 운동`;
    $('#home-today-sets').textContent = `${totalSets}세트`;
    $('#btn-go-condition').textContent = plan.isBlockComplete ? '새 블록 시작하기' : (draft ? '운동 이어하기' : '오늘 운동 시작');
    $('#home-today-badge').textContent = plan.isBlockComplete ? '블록 완료' : (plan.isDeload ? '디로딩' : '오늘 운동');
    $('#home-resume-note').hidden = !draft;



    $('#home-progress-fill').style.width = `${plan.percent}%`;
    $('#home-progress-text').textContent = `${plan.percent}%`;
    $('#home-week-title').textContent = plan.isDeload ? '디로딩 주' : `${plan.week}주차`;
    const weekSlots = [];
    let workoutOrder = 0;
    (routine?.timeline || []).forEach((item) => {
      if (item.type === 'workout') weekSlots.push({ workout: true, order: workoutOrder++ });
      else for (let i = 0; i < (item.days || 1); i += 1) weekSlots.push({ workout: false });
    });
    while (weekSlots.length < 7) weekSlots.push({ workout: false });
    const dayEnabled = window.JHP.getRoutineSettings().dayEnabled;
    if (Array.isArray(dayEnabled)) {
      let order = 0;
      weekSlots.forEach((slot, index) => {
        slot.workout = Boolean(dayEnabled[index]);
        if (slot.workout) slot.order = order++;
      });
    }
    $('#home-week-blocks').innerHTML = weekSlots.slice(0, 7).map((slot, index) => {
      const state = slot.workout && slot.order < plan.dayIndex ? 'done' : slot.workout && slot.order === plan.dayIndex ? 'active' : '';
      return slot.workout
        ? `<div class="wb-item ${state}"><span class="wb-label">Day</span><span class="wb-num">${index + 1}</span></div>`
        : `<div class="wb-item rest"><span class="wb-rest-only">휴식</span></div>`;
    }).join('');

    const cycleWeeks = window.JHP.getRoutineSettings().cycleWeeks;
    const cycleText = cycleWeeks ? `${cycleWeeks}주 운동 · 1주 디로딩` : '연속 운동 · 디로딩 없음';
    $('#home-cycle-sub').textContent = cycleText;
  }

  function renderPreview() {
    if (!routine || !plan) return;
    const exercises = window.JHP.plannedExercisesForDay(plan.today, plan.isDeload, routine.id);
    const totalSets = exercises.reduce((sum, item) => sum + item.sets, 0);
    $('#preview-title').textContent = plan.today.label;
    const muscleSets = {};
    exercises.forEach((item) => { muscleSets[item.muscle] = (muscleSets[item.muscle] || 0) + item.sets; });
    const over = Object.keys(muscleSets).filter((m) => muscleSets[m] > 11);
    const hasArmPair = exercises.some((i) => i.muscle === '이두근') && exercises.some((i) => i.muscle === '삼두근');
    $('#preview-summary').textContent = `${exercises.length}개 운동 · ${totalSets}세트`
      + (over.length ? ` · ⚠ ${over.join(', ')} ${over.map((m) => muscleSets[m]).join('/')}세트로 세션 상한 11세트 초과` : '')
      + (hasArmPair ? ' · 이두·삼두 슈퍼세트 추천' : '');
    $('#preview-list').innerHTML = exercises.map((item) => `
      <div class="preview-row">
        <span>${escapeHtml(item.name)}</span><strong>${item.sets}세트</strong>
      </div>`).join('');
    window.JHP.openBottomSheet('sheet-preview');
  }

  function renderPainGroups() {
    $('#pain-groups').innerHTML = window.JHP_MUSCLE_GROUPS.map((group) => `
      <section class="pain-group">
        <h3>${escapeHtml(group.title)}</h3>
        <div class="pain-chips-wrap">
          ${group.items.map((item) => `
            <button type="button" class="pain-chip ${selectedPain.includes(item) ? 'active' : ''}" data-pain="${escapeHtml(item)}">${escapeHtml(item)}</button>`).join('')}
        </div>
      </section>`).join('');
    $$('[data-pain]').forEach((button) => button.addEventListener('click', () => {
      const item = button.dataset.pain;
      selectedPain = selectedPain.includes(item)
        ? selectedPain.filter((value) => value !== item)
        : [...selectedPain, item];
      renderPainGroups();
      updatePainSummary();
    }));
  }

  function updatePainSummary() {
    const toggle = $('#btn-muscle-pain');
    const summary = $('#selected-pain');
    toggle.classList.toggle('active', selectedPain.length > 0);
    toggle.setAttribute('aria-expanded', selectedPain.length > 0 ? 'true' : 'false');
    summary.hidden = selectedPain.length === 0;
    summary.textContent = selectedPain.length ? `선택한 부위: ${selectedPain.join(', ')}` : '';
  }

  function updateCondition() {
    const score = Number($('#cond-slider').value);
    $('#cond-score').textContent = `${score}점`;
    $('#cond-text').textContent = window.JHP_CONDITION_TEXT[score];
    window.selectCondition(score);
  }

  async function openCondition() {
    if (!routine) return;
    if (plan?.isBlockComplete) {
      if (!await window.JHP.confirmDialog('새 블록을 시작할까요?', '디로딩까지 마쳤어요.', '시작')) return;
      window.JHP.startNextBlock(routine.id);
      renderHome();
      window.JHP.toast('새 블록을 시작했어요.');
      return;
    }
    if (draft?.conditionScore) {
      // 이미 컨디션을 입력한 운동은 이어하기에서 다시 묻지 않는다.
      selectedPain = [...(draft.soreness || [])];
      if (!draft.runningSince) { draft.runningSince = Date.now(); saveDraft(); }
      renderWorkoutList();
      rememberWorkoutView();
      window.JHP.switchView('view-workout');
      requestWakeLock();
      return;
    }
    updateCondition();
    renderPainGroups();
    updatePainSummary();
    window.JHP.switchView('view-condition');
  }

  function startWorkout() {
    const score = Number($('#cond-slider').value);
    if (!draft) draft = createDraft(score);
    draft.conditionScore = score;
    draft.soreness = [...selectedPain];
    draft.dateKey = window.JHP.todayKey();
    if (!draft.runningSince) draft.runningSince = Date.now();
    saveDraft();
    renderWorkoutList();
    rememberWorkoutView();
    window.JHP.switchView('view-workout');
    requestWakeLock();
  }

  function setCounts(exercise) {
    return {
      done: exercise.sets.filter((set) => set.done).length,
      total: exercise.sets.length
    };
  }

  function confirmDeleteExercise(name) {
    const label = name || '종목';
    const last = label.charCodeAt(label.length - 1);
    const particle = last >= 0xAC00 && last <= 0xD7A3 && (last - 0xAC00) % 28 ? '이' : '가';
    return window.JHP.confirmDialog('종목을 삭제할까요?', `${label}${particle} 오늘 운동에서 삭제됩니다.\n삭제한 종목은 복원할 수 있어요.`, '삭제');
  }

  function renderWorkoutList() {
    if (!draft) return;
    $('#workout-day-title').textContent = draft.dayLabel;
    const readinessNote = draft.readinessAdjustments?.length
      ? `<p class="readiness-note">오늘 컨디션을 반영해 ${draft.readinessAdjustments.map((item) => escapeHtml(item.muscle)).join(', ')} 부위 강도를 낮췄어요.</p>`
      : '';
    const cards = draft.exercises.map((exercise, index) => {
      const counts = setCounts(exercise);
      return `
        <div class="workout-exercise-card">
          <button class="exercise-main" type="button" data-exercise-index="${index}">
            <span class="exercise-card-text">
              <strong>${escapeHtml(exercise.name)}</strong>
              <small>${escapeHtml(exercise.muscle)} · ${counts.done}/${counts.total} 완료${exercise.supersetGroup ? ' · 슈퍼세트' : ''}${exercise.coachingAdjusted ? ' · 코칭 조정' : ''}${exercise.readinessAdjusted ? ' · 컨디션 조정' : ''}</small>
            </span>
            <span class="exercise-card-arrow">›</span>
          </button>
          <span class="exercise-order-actions">
            <button type="button" data-move-exercise="-1" data-index="${index}" aria-label="위로 이동">↑</button>
            <button type="button" data-move-exercise="1" data-index="${index}" aria-label="아래로 이동">↓</button>
            <button type="button" data-delete-exercise="${index}" aria-label="종목 삭제">×</button>
          </span>
        </div>`;
    }).join('');
    const deleted = (draft.deletedExercises || []).length ? `
      <section class="deleted-exercises">
        <h3>삭제한 종목</h3>
        ${draft.deletedExercises.map((exercise, index) => `
          <div><span>${escapeHtml(exercise.name)}<small style="display:block;color:#8A7D6B;font-weight:400;font-size:13px">삭제된 종목</small></span><button type="button" class="restore-exercise-btn" data-restore-exercise="${index}">↩ 복원</button></div>`).join('')}
      </section>` : '';
    $('#workout-render-area').innerHTML = readinessNote + cards + deleted;
    $$('[data-exercise-index]').forEach((button) => button.addEventListener('click', () => {
      currentExerciseIndex = Number(button.dataset.exerciseIndex);
      renderExerciseDetail();
      window.JHP.switchView('view-exercise');
    }));
    $$('[data-move-exercise]').forEach((button) => button.addEventListener('click', () => {
      const index = Number(button.dataset.index);
      const next = index + Number(button.dataset.moveExercise);
      if (next < 0 || next >= draft.exercises.length) return;
      [draft.exercises[index], draft.exercises[next]] = [draft.exercises[next], draft.exercises[index]];
      saveDraft(); renderWorkoutList();
    }));
    $$('[data-delete-exercise]').forEach((button) => button.addEventListener('click', async () => {
      const index = Number(button.dataset.deleteExercise);
      if (!await confirmDeleteExercise(draft.exercises[index]?.name)) return;
      const [removed] = draft.exercises.splice(index, 1);
      draft.deletedExercises = [...(draft.deletedExercises || []), removed];
      saveDraft(); renderWorkoutList();
    }));
    $$('[data-restore-exercise]').forEach((button) => button.addEventListener('click', () => {
      const [restored] = draft.deletedExercises.splice(Number(button.dataset.restoreExercise), 1);
      draft.exercises.push(restored);
      saveDraft(); renderWorkoutList();
    }));
  }

  // 지난 기록 표시 전용: 가장 최근 완료 세션의 완료 세트만 보여준다. 복사 기능은 없다.
  function previousRecordHtml(name) {
    const previous = previousExerciseRecord(name);
    if (!previous) return '';
    const doneSets = (previous.exercise.sets || []).filter((set) => set.done && Number(set.reps) > 0);
    if (!doneSets.length) return '';
    const [, month, day] = String(previous.session.dateKey || '').split('-');
    const dateText = month && day ? `${Number(month)}월 ${Number(day)}일` : '';
    const labelOf = (set) => set.subtype === 'drop' ? '드롭 세트'
      : set.type === 'warmup' ? '웜업'
      : set.type === 'top' ? '탑 세트' : '본 세트';
    return `
      <section class="previous-record">
        <h3>지난 기록${dateText ? ` · ${dateText}` : ''}</h3>
        <div class="previous-record-rows">
          ${doneSets.map((set) => `
            <div class="previous-record-row${set.type === 'top' && set.subtype !== 'drop' ? ' is-top' : ''}">
              <span>${labelOf(set)}</span>
              <strong>${escapeHtml(set.weight || 0)}kg × ${escapeHtml(set.reps)}회</strong>
            </div>`).join('')}
        </div>
      </section>`;
  }


  function exercisePattern(exercise) {
    const n = exercise.name;
    if (/스쿼트|레그 프레스|핵/.test(n)) return 'squat';
    if (/데드리프트|힙 쓰러스트|킥백|어브덕션|어덕션|런지/.test(n)) return 'hinge';
    if (/컬/.test(n) && !/레그|햄스트링/.test(n)) return 'curl';
    if (/레그 컬|햄스트링 컬|레그 익스텐션|이너 타이/.test(n)) return 'leg';
    if (/익스텐션|푸시다운/.test(n)) return 'extension';
    if (/레이즈|플라이|펙덱|페이스 풀/.test(n)) return 'raise';
    if (/풀업|풀다운|로우/.test(n)) return 'pull';
    if (/프레스|딥스|푸시업/.test(n)) return 'press';
    if (/카프/.test(n)) return 'calf';
    if (/슬라이스|크런치|싯업/.test(n)) return 'core';
    return 'press';
  }
  function exerciseEquipment(exercise) {
    const n = exercise.name;
    const found = ['스미스 머신','해머 스트렝스','체스트 서포티드','바벨','덤벨','케이블','머신','펙덱','풀업'].find((k) => n.includes(k));
    return found ? `${found} 사용` : '기구 확인';
  }
  function recommendedRestSeconds(exercise) {
    if (Number(exercise.restSeconds) > 0) return Number(exercise.restSeconds);
    const n = exercise.name;
    if (/스쿼트|데드리프트|레그 프레스|핵 스쿼트/.test(n)) return 180;
    if (/벤치 프레스|바벨 로우|풀업|숄더 프레스|인클라인 프레스|티바 로우/.test(n)) return 150;
    if (/레터럴 레이즈|컬|익스텐션|푸시다운|플라이|펙덱|페이스 풀|카프|슬라이스|크런치|싯업|리스트/.test(n)) return 60;
    return 90;
  }
  function isSupersetEligible(exercise) {
    // 고중량 복합관절과 한팔·한쪽씩 진행하는 편측 종목은 슈퍼세트에서 제외
    return !/스쿼트|데드리프트|벤치 프레스|바벨 로우|원암|한팔|싱글|편측|불가리안|런지|스텝업|킥백/.test(exercise.name);
  }
  function canSuperset(exercise) {
    return Boolean(exercise.supersetGroup) || isSupersetEligible(exercise);
  }
  function canDropSet(exercise) {
    // 핀/덤벨로 빠르게 무게를 줄일 수 있는 머신·케이블·덤벨 고립 종목만
    return /머신|케이블|덤벨|펙덱|레터럴|컬|익스텐션|푸시다운|플라이|레그 프레스|레그 컬|카프|페이스 풀|풀오버|크로스오버|킥백|어브덕션|어덕션/.test(exercise.name);
  }
  function renderExerciseDetail() {
    if (!draft) return;
    const exercise = normalizeSets(draft.exercises[currentExerciseIndex]);
    rememberExerciseView();
    $('#exercise-day-title').textContent = draft.dayLabel;
    const warmupSets = exercise.sets.map((set, index) => ({ set, index })).filter(({ set }) => set.type === 'warmup');
    const topSets = exercise.sets.map((set, index) => ({ set, index })).filter(({ set }) => set.type === 'top');
    const mainSets = exercise.sets.map((set, index) => ({ set, index })).filter(({ set }) => set.type === 'main');

    const setRow = ({ set, index }) => `
      <div class="set-row ${set.type === 'warmup' ? 'warmup-row' : 'top-row'} ${set.done ? 'done' : ''} ${set.subtype === 'drop' ? 'drop-set' : ''}" data-set-index="${index}">
        <span class="set-rir">${set.subtype === 'drop' ? '드롭' : (set.type === 'warmup' && hideWarmupRir(exercise.name)) ? '' : `${set.targetRir} RIR`}</span>
        <label><span>중량 (kg)</span><input type="number" inputmode="decimal" min="0" step="0.5" value="${escapeHtml(set.weight)}" placeholder="0" data-field="weight"></label>
        <label><span>횟수</span><input type="number" inputmode="numeric" min="0" step="1" value="${escapeHtml(set.reps)}" placeholder="${escapeHtml(set.suggestedReps || set.repRange)}" data-field="reps"></label>
        <button class="set-check" type="button" data-action="toggle" aria-label="세트 완료">${set.done ? '✓' : ''}</button>
        ${set.type === 'top' && set.subtype !== 'drop' ? '<span></span>' : '<button class="set-delete" type="button" data-action="delete" aria-label="세트 삭제">삭제</button>'}
      </div>`;

    $('#exercise-render-area').innerHTML = `
      <section class="exercise-detail-head">
        <div class="exercise-visual pattern-${exercisePattern(exercise)}">
          <strong class="exercise-visual-name">${escapeHtml(exercise.name)}</strong>
          <a class="exercise-video-link" href="https://www.youtube.com/results?search_query=${encodeURIComponent(exercise.name + ' 운동 자세')}" target="_blank" rel="noopener">▶ 유튜브에서 영상 보기</a>
        </div>
        <p>${escapeHtml(exercise.muscle)}${exercise.coachingAdjusted ? ' · 코칭 조정 적용' : ''}</p>
        ${exercise.suggestionReason ? `<p class="suggestion-note">${escapeHtml(exercise.suggestionReason)}</p>` : ''}
        <div class="exercise-actions">
          <button type="button" data-exercise-action="replace">종목 교체</button>
          ${canSuperset(exercise) ? `<button type="button" data-exercise-action="superset" class="${exercise.supersetGroup ? 'active' : ''}">${exercise.supersetGroup ? '슈퍼세트 해제' : '슈퍼세트'}</button>` : ''}
          ${canDropSet(exercise) ? '<button type="button" data-exercise-action="drop">드롭 세트</button>' : ''}
          <button type="button" data-exercise-action="delete">종목 삭제</button>
        </div>
      </section>
      ${previousRecordHtml(exercise.name)}
      <div class="rest-card" id="exercise-rest-banner">
        <div class="rest-card-head"><strong>${escapeHtml(exercise.name)}</strong></div>
        <small>권장 휴식 시간 ${formatTime(recommendedRestSeconds(exercise))}</small>
        <div class="rest-card-main"><strong id="exercise-rest-countdown">${restEndsAt ? '' : formatTime(recommendedRestSeconds(exercise))}</strong>
          <span><button type="button" id="btn-rest-pause" aria-label="휴식 일시정지">Ⅱ</button>
          <button type="button" id="btn-exercise-rest-skip" aria-label="휴식 건너뛰기">×</button></span></div>
      </div>
      <section class="set-section">
        <div class="set-section-head"><h3 class="set-pill warmup-pill">웜업 세트</h3><button type="button" data-add-set="warmup">+ 추가</button></div>
        ${warmupSets.length ? warmupSets.map(setRow).join('') : '<p class="set-empty">웜업 세트가 없습니다.</p>'}
      </section>
      <section class="set-section">
        <div class="set-section-head"><h3 class="set-pill">탑 세트</h3></div>
        ${topSets.length ? topSets.map(setRow).join('') : '<p class="set-empty">탑 세트가 없습니다.</p>'}
      </section>
      <section class="set-section">
        <div class="set-section-head"><h3 class="set-pill main-pill">본 세트</h3></div>
        ${mainSets.length ? mainSets.map(setRow).join('') : '<p class="set-empty">본 세트가 없습니다.</p>'}
        <button class="add-main-set" type="button" data-add-set="main">+ 세트 추가</button>
      </section>`;

    $$('#exercise-render-area .set-row').forEach((row) => {
      const index = Number(row.dataset.setIndex);
      row.querySelectorAll('input').forEach((input) => input.addEventListener('input', () => {
        draft.exercises[currentExerciseIndex].sets[index][input.dataset.field] = input.value;
        saveDraft();
      }));
      row.querySelector('[data-action="toggle"]').addEventListener('click', () => toggleSet(index));
      row.querySelector('[data-action="delete"]')?.addEventListener('click', () => {
        draft.exercises[currentExerciseIndex].sets.splice(index, 1);
        saveDraft();
        renderExerciseDetail();
      });
    });
    $$('#exercise-render-area [data-add-set]').forEach((button) => button.addEventListener('click', () => {
      const type = button.dataset.addSet;
      if (type === 'top') return;
      const lastTop = [...exercise.sets].reverse().find((set) => set.type === 'top');
      exercise.sets.push({
        type,
        targetRir: type === 'warmup' ? Math.max(4, 6 - exercise.sets.filter((item) => item.type === 'warmup').length) : mainSetRir(exercise.name),
        repRange: type === 'warmup' ? '6' : (lastTop?.repRange || '8-12'),
        weight: '', reps: '', done: false
      });
      saveDraft();
      renderExerciseDetail();
    }));
    $('#btn-rest-pause')?.addEventListener('click', () => {
      if (restEndsAt) { restPausedRemain = Math.max(0, restEndsAt - Date.now()); restEndsAt = null; clearInterval(restInterval); }
      else if (restPausedRemain) { restEndsAt = Date.now() + restPausedRemain; restPausedRemain = null; restInterval = setInterval(updateRestText, 500); updateRestText(); }
    });
    $('#btn-exercise-rest-skip')?.addEventListener('click', stopRestTimer);
    $$('#exercise-render-area [data-exercise-action]').forEach((button) => button.addEventListener('click', async () => {
      const action = button.dataset.exerciseAction;
      if (action === 'routine') location.href = 'routine.html#custom';
      if (action === 'replace') openReplaceSheet();
      if (action === 'superset') toggleSuperset();
      if (action === 'drop') addDropSet();
      if (action === 'delete') {
        if (!await confirmDeleteExercise(exercise.name)) return;
        const [removed] = draft.exercises.splice(currentExerciseIndex, 1);
        draft.deletedExercises = [...(draft.deletedExercises || []), removed];
          saveDraft(); renderWorkoutList(); rememberWorkoutView(); window.JHP.switchView('view-workout', { replace: true });
      }
    }));
    $('#btn-exercise-rest-skip')?.addEventListener('click', stopRestTimer);
    updateRestText();
  }

  function openReplaceSheet() {
    const exercise = draft.exercises[currentExerciseIndex];
    const originalName = exercise.name;
    const catalogAll = window.JHP.getExerciseCatalog().filter((item) => item.name !== exercise.name);
    const muscles = ['전체', ...new Set(catalogAll.map((item) => item.muscle))];
    let selectedMuscle = exercise.muscle;
    const todayBox = $('#replace-scope-today');
    const alwaysBox = $('#replace-scope-always');
    todayBox.checked = true; alwaysBox.checked = false;
    todayBox.onchange = () => { if (todayBox.checked) alwaysBox.checked = false; else if (!alwaysBox.checked) todayBox.checked = true; };
    alwaysBox.onchange = () => { if (alwaysBox.checked) todayBox.checked = false; else if (!todayBox.checked) alwaysBox.checked = true; };
    const render = (query = '') => {
      $('#replace-muscle-chips').innerHTML = muscles.map((muscle) =>
        `<button type="button" class="replace-chip ${muscle === selectedMuscle ? 'active' : ''}" data-replace-muscle="${escapeHtml(muscle)}">${escapeHtml(muscle)}</button>`).join('');
      $$('#replace-muscle-chips [data-replace-muscle]').forEach((button) => button.addEventListener('click', () => {
        selectedMuscle = button.dataset.replaceMuscle;
        render($('#replace-search').value.trim());
      }));
      const catalog = catalogAll
        .filter((item) => selectedMuscle === '전체' || item.muscle === selectedMuscle)
        .filter((item) => !query || item.name.includes(query));
      const keywords = ['프레스', '로우', '컬', '레이즈', '풀다운', '풀업', '스쿼트', '데드리프트', '익스텐션', '플라이', '푸시다운', '쓰러스트'];
      const STRETCH = ['오버헤드 트라이셉 익스텐션', '인클라인 덤벨 컬', '덤벨 플라이', '펙덱 플라이', '루마니안 데드리프트', '케이블 레터럴 레이즈', '시티드 햄스트링 컬', '레그 익스텐션', '인클라인 덤벨 프레스', '풀업 오버 그립'];
      const score = (item) => keywords.filter((word) => exercise.name.includes(word) && item.name.includes(word)).length * 2
        + (exercise.name.split(' ')[0] === item.name.split(' ')[0] ? 1 : 0)
        + (STRETCH.includes(item.name) ? 3 : 0);
      const recommended = catalogAll
        .filter((item) => item.muscle === exercise.muscle && (!query || item.name.includes(query)))
        .sort((a, b) => score(b) - score(a))
        .slice(0, 3);
      const row = (item, badge = '') => `
        <button type="button" class="replace-row" data-replace-name="${escapeHtml(item.name)}">
          <span>${escapeHtml(item.name)}${badge}</span><small>${escapeHtml(item.muscle)} · 같은 부위</small>
        </button>`;
      const showRecommended = recommended.length && (selectedMuscle === '전체' || selectedMuscle === exercise.muscle);
      const quick = recommended[0];
      $('#replace-list').innerHTML = (quick && !query
        ? `<button type="button" class="replace-quick" data-replace-name="${escapeHtml(quick.name)}">기구 사용 중이면 이걸로 · ${escapeHtml(quick.name)}<small>세트·반복 유지하고 한 번에 교체</small></button>`
        : '')
        + (showRecommended
        ? `<p class="replace-recommend-title">추천 종목 · ${escapeHtml(exercise.muscle)} 같은 부위</p>`
          + recommended.map((item) => row(item, ' <span class="replace-badge">추천</span>')).join('')
          + '<p class="replace-recommend-title">전체 종목</p>'
        : '')
        + (catalog.length ? catalog.map((item) => row(item)).join('') : '<p class="set-empty">해당 부위 종목이 없습니다.</p>');
      $$('#replace-list [data-replace-name]').forEach((button) => button.addEventListener('click', () => {
        const next = catalogAll.find((item) => item.name === button.dataset.replaceName);
        if (!next) return;
        exercise.name = next.name;
        exercise.muscle = next.muscle;
        exercise.sets = exercise.sets.map((set) => ({ ...set, weight: '', reps: '', done: false }));
        delete exercise.coachingAdjusted;
        if (alwaysBox.checked) {
          const replacements = window.JHP.readState('exerciseReplacements', {});
          replacements[`${draft.routineId}|${draft.dayLabel}|${originalName}`] = { name: next.name, muscle: next.muscle };
          window.JHP.writeState('exerciseReplacements', replacements);
        }
        saveDraft();
        window.JHP.closeBottomSheet('sheet-replace');
        renderExerciseDetail();
        window.JHP.toast(alwaysBox.checked ? `${next.name}(으)로 다음에도 이 종목으로 교체해요.` : `${next.name}(으)로 오늘만 적용했어요.`);
      }));
    };
    $('#replace-search').value = '';
    $('#replace-search').oninput = (event) => render(event.target.value.trim());
    render();
    window.JHP.openBottomSheet('sheet-replace');
  }

  function openSupersetSheet() {
    const exercise = draft.exercises[currentExerciseIndex];
    $('#superset-summary').textContent = `${exercise.name}와 묶을 종목을 선택하세요.`;
    $('#superset-list').innerHTML = draft.exercises.map((item, index) => {
      if (index === currentExerciseIndex) return '';
      const alreadyGrouped = Boolean(item.supersetGroup);
      const eligible = isSupersetEligible(item) && !alreadyGrouped;
      const reason = alreadyGrouped ? '이미 슈퍼세트' : eligible ? '선택 가능' : '슈퍼세트 불가';
      return `<button type="button" class="superset-row" data-superset-index="${index}" ${eligible ? '' : 'disabled aria-disabled="true"'}>
        <span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.muscle)}</small></span>
        <span class="superset-state">${reason}</span>
      </button>`;
    }).join('') || '<p class="set-empty">선택할 종목이 없습니다.</p>';
    $$('#superset-list [data-superset-index]').forEach((button) => button.addEventListener('click', () => {
      const partner = draft.exercises[Number(button.dataset.supersetIndex)];
      if (!partner || partner.supersetGroup || !isSupersetEligible(partner)) return;
      const group = `superset-${Date.now()}`;
      exercise.supersetGroup = group;
      partner.supersetGroup = group;
      saveDraft();
      window.JHP.closeBottomSheet('sheet-superset');
      renderExerciseDetail();
      window.JHP.toast(`${exercise.name}와 ${partner.name}를 슈퍼세트로 묶었어요.`);
    }));
    window.JHP.openBottomSheet('sheet-superset');
  }

  function toggleSuperset() {
    const exercise = draft.exercises[currentExerciseIndex];
    if (exercise.supersetGroup) {
      const group = exercise.supersetGroup;
      draft.exercises.forEach((item) => { if (item.supersetGroup === group) item.supersetGroup = null; });
      saveDraft();
      renderExerciseDetail();
      return;
    }
    openSupersetSheet();
  }

  function addDropSet() {
    const exercise = draft.exercises[currentExerciseIndex];
    const lastTop = [...exercise.sets].reverse().find((set) => set.type === 'top');
    const suggested = lastTop?.weight ? Math.round(Number(lastTop.weight) * 0.7 * 2) / 2 : '';
    exercise.sets.push({
      type: 'top', subtype: 'drop', targetRir: 0,
      repRange: lastTop?.repRange || '8-12', weight: suggested, reps: '', done: false
    });
    saveDraft();
    renderExerciseDetail();
  }

  function toggleSet(index) {
    const set = draft.exercises[currentExerciseIndex].sets[index];
    if (!set.done) {
      const weight = Number(set.weight);
      const reps = Number(set.reps);
      if (!Number.isFinite(weight) || weight < 0 || weight > 500) {
        window.JHP.toast('중량을 0~500kg 범위로 입력해주세요.');
        return;
      }
      if (!Number.isInteger(reps) || reps <= 0 || reps > 200) {
        window.JHP.toast('횟수를 1~200회 범위로 입력해주세요.');
        return;
      }
      set.weight = weight;
      set.reps = reps;
      set.done = true;
      set.completedAt = new Date().toISOString();
      saveDraft();
      renderExerciseDetail();
      startRestTimer();
      checkPersonalRecord(draft.exercises[currentExerciseIndex], set);
    } else {
      set.done = false;
      delete set.completedAt;
      saveDraft();
      renderExerciseDetail();
    }
  }

  function checkPersonalRecord(exercise, set) {
    if (set.type !== 'top' && set.type !== 'main') return;
    const estimate = window.JHPCoaching.estimateOneRepMax(set.weight, set.reps);
    if (!estimate) return;
    let best = 0;
    for (const record of exerciseHistory(exercise.name)) {
      for (const item of record.sets || []) {
        if ((item.type === 'top' || item.type === 'main') && item.done) {
          best = Math.max(best, window.JHPCoaching.estimateOneRepMax(item.weight, item.reps));
        }
      }
    }
    if (best > 0 && estimate > best) {
      window.JHP.toast(`🏆 ${exercise.name} 기록 경신! 추정 1RM ${Math.round(estimate * 10) / 10}kg`);
    }
  }

  function pauseTimer() {
    if (!draft?.runningSince) return;
    draft.elapsedBase = elapsedSeconds();
    draft.runningSince = null;
    saveDraft();
  }

  function updateRestText() {
    if (!restEndsAt) return;
    const remain = Math.max(0, Math.ceil((restEndsAt - Date.now()) / 1000));
    const text = formatTime(remain);
    const main = $('#rest-countdown');
    const detail = $('#exercise-rest-countdown');
    if (main) main.textContent = text;
    if (detail) detail.textContent = text;
    if (remain <= 0) finishRestTimer();
  }

  function startRestTimer() {
    const exercise = draft?.exercises?.[currentExerciseIndex];
    const seconds = exercise ? recommendedRestSeconds(exercise) : 90;
    restEndsAt = Date.now() + seconds * 1000;
    $('#rest-banner').hidden = false;
    const detailBanner = $('#exercise-rest-banner');
    if (detailBanner) detailBanner.hidden = false;
    clearInterval(restInterval);
    updateRestText();
    restInterval = setInterval(updateRestText, 500);
  }


  function stopRestTimer() {
    restEndsAt = null;
    clearInterval(restInterval);
    $('#rest-banner').hidden = true;
    const detail = $('#exercise-rest-countdown');
    const exercise = draft?.exercises?.[currentExerciseIndex];
    if (detail && exercise) detail.textContent = formatTime(recommendedRestSeconds(exercise));
  }

  function finishRestTimer() {
    const settings = window.JHP.getSettings();
    stopRestTimer();
    document.body.classList.add('rest-flash');
    setTimeout(() => document.body.classList.remove('rest-flash'), 900);
    if (!settings.restNotification) return;
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    window.JHP.toast('휴식이 끝났어요. 다음 세트를 시작하세요.');
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('JHP', { body: '휴식이 끝났어요. 다음 세트를 시작하세요.' });
    }
  }

  async function completeWorkout() {
    if (!draft) return;
    clearExerciseView();
    const allSets = draft.exercises.flatMap((exercise) => exercise.sets);
    const doneSets = allSets.filter((set) => set.done);
    if (!doneSets.length) {
      window.JHP.toast('완료한 세트가 없어 저장할 수 없어요.');
      return;
    }
    const incomplete = allSets.length - doneSets.length;
    if (incomplete > 0 && !await window.JHP.confirmDialog('운동을 완료할까요?', `아직 완료하지 않은 세트가 ${incomplete}개 있어요. 그래도 완료하면 기록이 저장됩니다.`, '완료')) return;

    const duplicate = window.JHP.getSessions().some((session) =>
      session.dateKey === draft.dateKey
      && session.routineId === draft.routineId
      && session.dayLabel === draft.dayLabel
      && session.week === draft.week);
    if (duplicate) {
      window.JHP.toast('오늘 같은 Day 기록이 이미 저장돼 있어요.');
      return;
    }

    pauseTimer();
    const totalVolume = draft.exercises.reduce((sum, exercise) => sum + exercise.sets
      .filter((set) => set.done && (set.type === 'top' || set.type === 'main'))
      .reduce((setSum, set) => setSum + Number(set.weight) * Number(set.reps), 0), 0);
    const session = {
      id: `${draft.dateKey}-${draft.routineId}-${draft.week}-${draft.dayIndex}-${Date.now()}`,
      routineId: draft.routineId,
      routineTitle: draft.routineTitle,
      dayLabel: draft.dayLabel,
      dayIndex: draft.dayIndex,
      week: draft.week,
      isDeload: draft.isDeload,
      dateKey: draft.dateKey,
      conditionScore: draft.conditionScore,
      soreness: draft.soreness,
      exercises: draft.exercises,
      durationSeconds: elapsedSeconds(),
      totalSets: doneSets.length,
      totalVolume,
      completedAt: new Date().toISOString()
    };

    const previousSessions = window.JHP.getSessions();
    const coaching = window.JHPCoaching.buildCoaching(session, previousSessions, {
      enabled: window.JHP.getSettings().coachingEnabled !== false
    });
    session.coaching = coaching;
    await window.JHP.saveSession(session);
    window.JHP.saveCoachingAdjustments(
      routine.id,
      window.JHPCoaching.adjustmentsFromCoaching(coaching)
    );

    const progress = window.JHP.getProgress(routine.id);
    const slotKey = `${draft.week}-${draft.dayIndex}`;
    if (!progress.completedSlots.includes(slotKey)) {
      progress.completedSlots.push(slotKey);
      progress.completedSessions += 1;
      if (!progress.startedAt) progress.startedAt = session.completedAt;
      window.JHP.saveProgress(progress);
    }

    window.JHP.removeState('workoutDraft');
    draft = null;
    stopRestTimer();
    releaseWakeLock();
    renderSummary(session);
    renderCardio(session);
    renderFeedback(session);
    window.JHP.switchView('view-summary');
    renderHome();
  }

  function renderSummary(session) {
    const done = session.exercises.map((exercise) => ({
      exercise,
      sets: exercise.sets.filter((set) => set.done && (set.type === 'top' || set.type === 'main'))
    })).filter((item) => item.sets.length);
    const totalSets = done.reduce((sum, item) => sum + item.sets.length, 0);
    const [, month, day] = session.dateKey.split('-');
    const banner = session.conditionScore >= 3
      ? '무리없이 해냈고, 강도가 딱 알맞았어요!'
      : '컨디션이 낮은 날에도 끝까지 해냈어요. 다음 운동은 강도를 조금 낮출게요.';
    $('#summary-render-area').innerHTML = `
      <div class="summary-head"><strong>${Number(month)}월 ${Number(day)}일</strong><span>${done.length}개 운동 · ${totalSets}세트</span></div>
      <p class="summary-banner">${banner}</p>
      ${done.map(({ exercise, sets }) => `
        <section class="summary-exercise">
          <div class="summary-exercise-head"><strong>${escapeHtml(exercise.name)}</strong><span>${sets.length}세트</span></div>
          <div class="summary-set-grid">
            <span class="summary-set-label">중량 (kg)</span>${sets.map((set) => `<span>${escapeHtml(set.weight)}</span>`).join('')}
            <span></span>${sets.map(() => '<span class="summary-dot">·</span>').join('')}
            <span class="summary-set-label">횟수 (회)</span>${sets.map((set) => `<span>${escapeHtml(set.reps)}</span>`).join('')}
          </div>
        </section>`).join('')}`;
  }


  // 근력운동 직후 유산소 추천: 식단 방향 기준 분, 하체 중심 날은 절반(올림).
  const CARDIO_MINUTES = { diet: 20, maintain: 15, lean: 15, bulk: 10 };
  const LOWER_BODY_MUSCLES = ['대퇴사두', '햄스트링', '둔근', '종아리', '내전근', '하체'];
  let cardioMinutes = 15;
  let cardioInterval = null;
  let cardioEndsAt = null;
  let cardioRemainMs = null;
  let cardioSessionId = null;
  let cardioSelectedType = null;
  let cardioTargetSeconds = 15 * 60;
  let cardioGoalReached = false;

  function cardioRecommendation(session) {
    const dietMode = CARDIO_MINUTES[window.JHP.readState('dietMode', 'lean')]
      ? window.JHP.readState('dietMode', 'lean') : 'lean';
    const doneExercises = (session?.exercises || []).filter((e) => e.sets?.some((set) => set.done));
    const lowerCount = doneExercises.filter((e) => LOWER_BODY_MUSCLES.includes(e.muscle)).length;
    const lowerBodyDay = /하체|둔근|힙/.test(session?.dayLabel || '')
      || (doneExercises.length > 0 && lowerCount * 2 >= doneExercises.length);
    const base = CARDIO_MINUTES[dietMode];
    // 강도 단계는 임의 기본값: 하체 중심 날이 가장 보수적이라 우선 적용
    const level = lowerBodyDay ? 'lower' : isBeginner() ? 'beginner' : 'default';
    return { dietMode, lowerBodyDay, minutes: lowerBodyDay ? Math.ceil(base / 2) : base, level };
  }

  function stopCardioTimer() {
    clearInterval(cardioInterval);
    cardioInterval = null;
    cardioEndsAt = null;
    cardioRemainMs = null;
  }

  // 유산소 종류별 강도 추천값은 임의 기본값. 하체 중심 날·초보자는 한 단계 낮춘다.
  const CARDIO_TYPES = [
    { key: 'incline', label: '인클라인 걷기',
      guide: '대화가 가능한 강도로 걸어주세요. 손잡이를 잡으면 효과가 줄어드니 가볍게만 짚어주세요.',
      stats: { default: [['경사도', '10%'], ['속도', '5.0km/h']],
               beginner: [['경사도', '8%'], ['속도', '4.5km/h']],
               lower: [['경사도', '6%'], ['속도', '4.5km/h']] } },
    { key: 'running', label: '러닝',
      guide: '대화가 가능한 강도로 달려주세요. 숨이 차서 말이 끊기면 속도를 낮춰주세요.',
      stats: { default: [['속도', '8.0km/h'], ['강도', '대화 가능']],
               beginner: [['속도', '7.5km/h'], ['강도', '대화 가능']],
               lower: [['속도', '7.0km/h'], ['강도', '대화 가능']] } },
    { key: 'cycle', label: '사이클',
      guide: '대화가 가능한 강도로 페달을 밟아주세요. 무릎이 아프면 저항을 낮춰주세요.',
      stats: { default: [['저항', '중간'], ['케이던스', '80rpm']],
               beginner: [['저항', '낮음'], ['케이던스', '75rpm']],
               lower: [['저항', '낮음'], ['케이던스', '70rpm']] } },
    { key: 'stairs', label: '천국의 계단',
      guide: '손잡이는 가볍게만 짚고, 허리를 세워 올라가주세요.',
      stats: { default: [['속도', '6단계'], ['손잡이', '가볍게']],
               beginner: [['속도', '5단계'], ['손잡이', '가볍게']],
               lower: [['속도', '4단계'], ['손잡이', '가볍게']] } },
  ];

  function renderCardio(session) {
    stopCardioTimer();
    const rec = cardioRecommendation(session);
    cardioMinutes = rec.minutes;
    const doneCount = (session?.exercises || []).filter((e) => e.sets?.some((set) => set.done)).length;
    $('#cardio-sub').textContent = `${session?.dayLabel || '오늘 운동'} · ${doneCount}개 운동 완료${rec.lowerBodyDay ? ' · 하체 중심이라 시간을 줄였어요' : ''}`;
    $('#cardio-badge').textContent = `추천 ${rec.minutes}분`;
    $('#cardio-minutes-value').textContent = `${rec.minutes}분`;
    cardioSessionId = session?.id || null;
    cardioTargetSeconds = rec.minutes * 60;
    cardioGoalReached = false;
    const selectType = (type) => {
      cardioSelectedType = type;
      $('#cardio-type-title').textContent = type.label;
      const [[label1, value1], [label2, value2]] = type.stats[rec.level];
      $('#cardio-stat1-label').textContent = label1;
      $('#cardio-stat1-value').textContent = value1;
      $('#cardio-stat2-label').textContent = label2;
      $('#cardio-stat2-value').textContent = value2;
      $('#cardio-guide').textContent = type.guide;
      $$('#cardio-type-chips [data-cardio-type]').forEach((chip) =>
        chip.classList.toggle('active', chip.dataset.cardioType === type.key));
    };
    $('#cardio-type-chips').innerHTML = CARDIO_TYPES.map((type) =>
      `<button type="button" data-cardio-type="${type.key}">${type.label}</button>`).join('');
    $$('#cardio-type-chips [data-cardio-type]').forEach((chip) => chip.addEventListener('click', () =>
      selectType(CARDIO_TYPES.find((type) => type.key === chip.dataset.cardioType))));
    selectType(CARDIO_TYPES[0]);
    $('#cardio-timer').textContent = formatTime(rec.minutes * 60);
    $('#cardio-elapsed').hidden = true;
    $('#cardio-elapsed').textContent = '경과 시간 00:00';
    const startBtn = $('#btn-cardio-start');
    startBtn.hidden = false;
    startBtn.textContent = '시작하기';
    startBtn.disabled = false;
    $('#cardio-run-btns').hidden = true;
    $('#btn-cardio-pause').textContent = '일시정지';
    const skipBtn = $('#btn-cardio-skip');
    skipBtn.hidden = false;
    skipBtn.textContent = '오늘은 건너뛰기';
  }

  function cardioElapsedSeconds() {
    const targetMs = cardioTargetSeconds * 1000;
    const remainMs = cardioEndsAt ? Math.max(0, cardioEndsAt - Date.now())
      : cardioRemainMs != null ? cardioRemainMs : targetMs;
    return Math.min(cardioTargetSeconds, Math.max(0, Math.round((targetMs - remainMs) / 1000)));
  }

  function addCardioMinutes(minutes) {
    cardioTargetSeconds += minutes * 60;
    if (cardioEndsAt) cardioEndsAt += minutes * 60 * 1000;
    else if (cardioRemainMs != null) cardioRemainMs += minutes * 60 * 1000;
    if (cardioEndsAt) tickCardio();
    else {
      $('#cardio-timer').textContent = formatTime(Math.ceil((cardioRemainMs || 0) / 1000));
      $('#cardio-elapsed').textContent = `경과 시간 ${formatTime(cardioElapsedSeconds())}`;
    }
  }

  function finishCardio(completed, expired = false) {
    const elapsed = completed ? cardioElapsedSeconds() : 0;
    stopCardioTimer();
    if (completed) {
      if (cardioSessionId) {
        window.JHP.updateSession(cardioSessionId, {
          cardio: {
            type: cardioSelectedType?.key || 'incline',
            label: cardioSelectedType?.label || '인클라인 걷기',
            seconds: elapsed,
            targetSeconds: cardioTargetSeconds,
            completed: expired,
          },
        });
      }
      if (expired && navigator.vibrate) navigator.vibrate([200, 100, 200]);
      window.JHP.toast(expired ? '유산소까지 완료했어요.' : `유산소 ${formatTime(elapsed)} 수행했어요.`);
    }
    window.JHP.switchView('view-feedback');
  }

  function tickCardio() {
    const remain = Math.ceil((cardioEndsAt - Date.now()) / 1000);
    $('#cardio-timer').textContent = formatTime(Math.max(0, remain));
    $('#cardio-elapsed').textContent = `경과 시간 ${formatTime(cardioElapsedSeconds())}`;
    if (remain <= 0) onCardioGoalReached();
  }

  function startCardio() {
    if (cardioEndsAt || cardioRemainMs != null) return;
    cardioEndsAt = Date.now() + cardioTargetSeconds * 1000;
    $('#cardio-elapsed').hidden = false;
    $('#btn-cardio-start').hidden = true;
    $('#btn-cardio-skip').hidden = true;
    $('#cardio-run-btns').hidden = false;
    $('#btn-cardio-pause').textContent = '일시정지';
    tickCardio();
    cardioInterval = setInterval(tickCardio, 500);
  }

  async function onCardioGoalReached() {
    cardioGoalReached = true;
    stopCardioTimer();
    cardioRemainMs = 0;
    $('#cardio-timer').textContent = formatTime(0);
    $('#cardio-elapsed').textContent = `경과 시간 ${formatTime(cardioElapsedSeconds())}`;
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    const more = await window.JHP.confirmDialog('목표 시간을 채웠어요', '컨디션이 좋으면 더 이어갈 수 있어요.', '+5분 더 하기', '종료하기');
    if (more) {
      cardioTargetSeconds += 5 * 60;
      cardioRemainMs = null;
      cardioEndsAt = Date.now() + 5 * 60 * 1000;
      $('#btn-cardio-pause').textContent = '일시정지';
      tickCardio();
      cardioInterval = setInterval(tickCardio, 500);
    } else {
      finishCardio(true, true);
    }
  }

  async function requestCardioEnd() {
    const wasRunning = Boolean(cardioEndsAt);
    if (wasRunning) {
      cardioRemainMs = Math.max(0, cardioEndsAt - Date.now());
      cardioEndsAt = null;
      clearInterval(cardioInterval);
      cardioInterval = null;
    }
    const end = await window.JHP.confirmDialog('오늘은 여기까지 할까요?',
      `지금까지 ${formatTime(cardioElapsedSeconds())} 수행했어요. 컨디션이 안 좋으면 무리하지 않아도 됩니다.`,
      '종료하기', '계속하기');
    if (end) { finishCardio(true, cardioGoalReached); return; }
    if (wasRunning && cardioRemainMs != null) {
      cardioEndsAt = Date.now() + cardioRemainMs;
      cardioRemainMs = null;
      tickCardio();
      cardioInterval = setInterval(tickCardio, 500);
    }
  }

  function toggleCardioPause() {
    if (cardioEndsAt) {
      cardioRemainMs = Math.max(0, cardioEndsAt - Date.now());
      cardioEndsAt = null;
      clearInterval(cardioInterval);
      cardioInterval = null;
      $('#btn-cardio-pause').textContent = '재개하기';
    } else if (cardioRemainMs != null) {
      cardioEndsAt = Date.now() + cardioRemainMs;
      cardioRemainMs = null;
      $('#btn-cardio-pause').textContent = '일시정지';
      tickCardio();
      cardioInterval = setInterval(tickCardio, 500);
    }
  }

  function renderFeedback(session) {
    const muscles = [...new Set(session.exercises.filter((e) => e.sets.some((set) => set.done)).map((e) => e.muscle))];
    const byMuscle = new Map((session.coaching || []).map((item) => [item.muscle, item]));
    $('#feedback-render-area').innerHTML = muscles.map((muscle) => {
      const item = byMuscle.get(muscle);
      const state = !item ? ['유지', 'keep'] : item.changePercent >= 3 ? ['증가', 'up'] : item.changePercent <= -3 ? ['감소', 'down'] : ['유지', 'keep'];
      return `<div class="feedback-row"><span>${escapeHtml(muscle)}</span><span class="feedback-badge ${state[1]}">${state[0]}</span></div>`;
    }).join('') || '<p class="set-empty">비교할 부위가 없습니다.</p>';
  }


  function bindEvents() {
    $('#home-purpose-range').addEventListener('input', (event) => {
      const hypertrophy = Number(event.target.value);
      const strength = 100 - hypertrophy;
      event.target.style.setProperty('--purpose-fill', `${hypertrophy}%`);
      $('#home-ratio-text').textContent = `스트렝스 ${strength} · 근비대 ${hypertrophy}`;
      // 루틴 수정 슬라이더와 같은 값(purpose=스트렝스 비율)을 공유하고 반복 횟수 범위에 즉시 반영한다.
      window.JHP.saveRoutineSettings({ purpose: strength });
      window.JHP.saveProfile({ strengthRatio: strength });
    });
    $('#btn-go-condition').addEventListener('click', openCondition);
    $('#btn-preview').addEventListener('click', renderPreview);
    $('#btn-condition-back').addEventListener('click', () => window.JHP.goBack('view-home'));
    $('#cond-slider').addEventListener('input', updateCondition);
    $('#btn-muscle-pain').addEventListener('click', () => {
      renderPainGroups();
      window.JHP.openBottomSheet('sheet-pain');
    });
    $('#btn-pain-done').addEventListener('click', () => {
      updatePainSummary();
      window.JHP.closeBottomSheet('sheet-pain');
    });
    $('#btn-start-workout-list').addEventListener('click', startWorkout);
    $('#btn-complete-workout')?.addEventListener('click', completeWorkout);
    $('#btn-summary-next')?.addEventListener('click', () => window.JHP.switchView('view-cardio'));
    $('#btn-cardio-start')?.addEventListener('click', startCardio);
    $('#btn-cardio-pause')?.addEventListener('click', toggleCardioPause);
    $('#btn-cardio-add1')?.addEventListener('click', () => addCardioMinutes(1));
    $('#btn-cardio-add5')?.addEventListener('click', () => addCardioMinutes(5));
    $('#btn-cardio-end')?.addEventListener('click', requestCardioEnd);
    $('#btn-cardio-skip')?.addEventListener('click', () => finishCardio(false));
    $('#btn-feedback-home')?.addEventListener('click', () => { renderHome(); window.JHP.switchView('view-home'); });

    $('#btn-rest-skip')?.addEventListener('click', stopRestTimer);
    $('#btn-workout-back').addEventListener('click', async () => {
      if (await window.JHP.confirmDialog('홈으로 돌아갈까요?', '운동을 중단하고 홈으로 돌아갑니다. 입력한 기록은 이어서 할 수 있게 저장됩니다.', '돌아가기')) {
        pauseTimer();
        clearExerciseView();
        saveDraft();
        releaseWakeLock();
        renderHome();
        window.JHP.goBack('view-home');
      }
    });
    $('#btn-exercise-back').addEventListener('click', () => {
      renderWorkoutList();
      rememberWorkoutView();
      window.JHP.goBack('view-workout');
    });

    document.addEventListener('jhp:view-pop', (event) => {
      const viewId = event.detail?.viewId;
      if (viewId !== 'view-cardio') stopCardioTimer();
      if (viewId === 'view-home') renderHome();
      if (viewId === 'view-workout') renderWorkoutList();
      if (viewId === 'view-exercise' && draft?.exercises?.[currentExerciseIndex]) renderExerciseDetail();
    });
    document.addEventListener('jhp:auth-changed', renderHome);
    document.addEventListener('jhp:data-synced', (event) => { homeDataLoaded = !event.detail?.reset; renderHome(); });
  }

  window.renderWorkoutList = renderWorkoutList;
  window.startTodayWorkout = openCondition;
  window.startWorkout = openCondition;
  window.forceExitWorkout = () => $('#btn-workout-back')?.click();


  document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    renderHome();
    restoreExerciseView();
    await window.JHP.authReady;
    homeDataLoaded = true;
    renderHome();
    if (!restoreExerciseView() && location.hash === '#condition' && routine) openCondition();
  });
})();
