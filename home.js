// JHP 홈과 운동 실행 흐름
(function () {
  const { $, $$, escapeHtml } = window.JHP;
  let routine = null;
  let plan = null;
  let draft = null;
  let currentExerciseIndex = 0;
  let selectedPain = [];
  let timerInterval = null;
  let restInterval = null;
  let restEndsAt = null;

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
    if (draft) window.JHP.writeJson('workoutDraft', draft);
  }

  function loadDraft() {
    const saved = window.JHP.readJson('workoutDraft', null);
    if (!saved || !routine || saved.routineId !== routine.id) return null;
    if (saved.dayLabel !== plan.today.label || saved.week !== plan.week) return null;
    return saved;
  }

  function previousExerciseRecord(name) {
    for (const session of window.JHP.getSessions()) {
      const exercise = (session.exercises || []).find((item) => item.name === name);
      if (exercise) return { session, exercise };
    }
    return null;
  }

  function createDraft(conditionScore) {
    const exercises = window.JHP.plannedExercisesForDay(plan.today, plan.isDeload).map((planned) => {
      const previous = previousExerciseRecord(planned.name)?.exercise;
      const previousTop = previous?.sets?.filter((set) => set.type === 'top' && set.done).at(-1);
      const sets = [];
      for (let i = 0; i < (planned.warmupSets || 0); i += 1) {
        sets.push({ type: 'warmup', targetRir: 6, repRange: '6', weight: '', reps: '', done: false });
      }
      for (let i = 0; i < planned.sets; i += 1) {
        sets.push({
          type: 'top',
          targetRir: planned.targetRir,
          repRange: planned.repRange,
          weight: previousTop?.weight ?? '',
          reps: '',
          done: false
        });
      }
      return { name: planned.name, muscle: planned.muscle, sets };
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
      exercises,
      startedAt: new Date().toISOString(),
      elapsedBase: 0,
      runningSince: Date.now()
    };
  }

  function renderHome() {
    routine = window.JHP.getActiveRoutine();
    const empty = $('#home-empty');
    const main = $('#home-main');

    if (!routine) {
      $('#home-routine-title').textContent = 'JHP 운동 루틴';
      $('#home-ratio-wrap').hidden = true;
      empty.hidden = false;
      main.hidden = true;
      return;
    }

    plan = window.JHP.getPlanState(routine);
    draft = loadDraft();
    empty.hidden = true;
    main.hidden = false;
    $('#home-ratio-wrap').hidden = false;
    $('#home-routine-title').textContent = routine.title;

    const profile = window.JHP.getProfile();
    const strength = Number.isFinite(Number(profile.strengthRatio))
      ? Number(profile.strengthRatio)
      : Number(routine.strengthRatio ?? 25);
    $('#home-ratio-text').textContent = `스트렝스 ${strength} : 근비대 ${100 - strength}`;
    $('#home-ratio-blocks').innerHTML = [0, 1, 2, 3].map((index) =>
      `<span class="s-block ${index < Math.round(strength / 25) ? 'cyan' : ''}"></span>`).join('');

    const exercises = window.JHP.plannedExercisesForDay(plan.today, plan.isDeload);
    const totalSets = exercises.reduce((sum, item) => sum + item.sets, 0);
    $('#home-today-badge').textContent = plan.isDeload ? '디로딩' : '오늘 운동';
    $('#home-today-day').textContent = plan.today.label;
    $('#home-today-count').textContent = `${exercises.length}개 운동`;
    $('#home-today-sets').textContent = `${totalSets}세트`;
    $('#btn-go-condition').textContent = draft ? '운동 이어하기' : '오늘 운동 시작';
    $('#home-resume-note').hidden = !draft;

    const settings = window.JHP.getSettings();
    const showCardio = !settings.cardioDismissed;
    $('#cardio-banner-card').hidden = !showCardio;
    $('#cardio-desc').textContent = settings.cardioEnabled
      ? `근력 운동 후 유산소 ${settings.cardioMinutes}분으로 설정돼 있어요.`
      : '근력 운동 뒤에 이어서 할 수 있게 시간을 정해드려요.';
    $('#btn-cardio-setting').textContent = settings.cardioEnabled ? '유산소 시간 바꾸기' : '유산소 설정하기';

    const reportReady = plan.week >= 4 || plan.completed >= plan.frequency * 3;
    $('#report-title').textContent = reportReady ? '성과 보고서를 확인할 수 있어요' : '성과 보고서를 준비 중이에요';
    $('#report-desc').textContent = reportReady
      ? '분석 화면에서 종목별 변화와 부위별 볼륨을 확인하세요'
      : '3주차 운동을 마치고 상세한 분석을 받아보세요';

    $('#home-progress-fill').style.width = `${plan.percent}%`;
    $('#home-progress-text').textContent = `${plan.percent}%`;
    $('#home-week-title').textContent = plan.isDeload ? '디로딩 주' : `${plan.week}주차`;
    $('#home-week-blocks').innerHTML = routine.timeline.map((item) => {
      if (item.type === 'rest') return '<div class="wb-item rest"><span class="day-rest-text">휴식</span></div>';
      const workoutIndex = plan.workoutDays.indexOf(item);
      const state = workoutIndex < plan.dayIndex ? 'done' : workoutIndex === plan.dayIndex ? 'active' : '';
      const label = item.label.replace('Day ', '');
      return `<div class="wb-item ${state}"><span class="wb-label">Day</span><span class="wb-num">${escapeHtml(label)}</span></div>`;
    }).join('');

    $('#bpc-week-badge').textContent = plan.isDeload ? '디로딩 진행 중' : `${plan.week}주차 진행 중`;
    $('#bpc-percent').textContent = `${plan.percent}%`;
    $('#bpc-progress-fill').style.width = `${plan.percent}%`;
    $('#bpc-completed-sessions').textContent = `${plan.completed}회`;
    $('#bpc-remaining-days').textContent = plan.isDeload ? '진행 중' : `${Math.max(0, plan.totalPlanned - plan.completed)}회`;
    $('#bpc-ticks').innerHTML = [1, 2, 3, 4, 5].map((week) =>
      `<span class="tick ${week <= plan.week && !plan.isDeload ? 'active' : ''}">${week}주</span>`).join('')
      + `<span class="tick deload ${plan.isDeload ? 'active' : ''}">☾ 디로딩</span>`;
  }

  function renderPreview() {
    if (!routine || !plan) return;
    const exercises = window.JHP.plannedExercisesForDay(plan.today, plan.isDeload);
    const totalSets = exercises.reduce((sum, item) => sum + item.sets, 0);
    $('#preview-title').textContent = plan.today.label;
    $('#preview-summary').textContent = `${exercises.length}개 운동 · ${totalSets}세트`;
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

  function openCondition() {
    if (!routine) return;
    if (draft) {
      $('#cond-slider').value = draft.conditionScore || 3;
      selectedPain = [...(draft.soreness || [])];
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
    window.JHP.switchView('view-workout');
    startTimerLoop();
  }

  function setCounts(exercise) {
    return {
      done: exercise.sets.filter((set) => set.done).length,
      total: exercise.sets.length
    };
  }

  function renderWorkoutList() {
    if (!draft) return;
    $('#workout-day-title').textContent = draft.dayLabel;
    $('#workout-render-area').innerHTML = draft.exercises.map((exercise, index) => {
      const counts = setCounts(exercise);
      return `
        <button class="workout-exercise-card" type="button" data-exercise-index="${index}">
          <span class="exercise-thumb" aria-hidden="true">${escapeHtml(exercise.name.slice(0, 1))}</span>
          <span class="exercise-card-text">
            <strong>${escapeHtml(exercise.name)}</strong>
            <small>${escapeHtml(exercise.muscle)} · ${counts.done}/${counts.total} 완료</small>
          </span>
          <span class="exercise-card-arrow">›</span>
        </button>`;
    }).join('');
    $$('[data-exercise-index]').forEach((button) => button.addEventListener('click', () => {
      currentExerciseIndex = Number(button.dataset.exerciseIndex);
      renderExerciseDetail();
      window.JHP.switchView('view-exercise');
    }));
    updateTimerText();
  }

  function previousTopText(name) {
    const previous = previousExerciseRecord(name);
    if (!previous) return '이전 기록 없음';
    const topSets = previous.exercise.sets.filter((set) => set.type === 'top' && set.done);
    const best = topSets.sort((a, b) => (Number(b.weight) * Number(b.reps)) - (Number(a.weight) * Number(a.reps)))[0];
    return best ? `지난 기록 ${best.weight}kg × ${best.reps}회` : '이전 기록 없음';
  }

  function renderExerciseDetail() {
    if (!draft) return;
    const exercise = draft.exercises[currentExerciseIndex];
    $('#exercise-day-title').textContent = draft.dayLabel;
    const warmupSets = exercise.sets.map((set, index) => ({ set, index })).filter(({ set }) => set.type === 'warmup');
    const topSets = exercise.sets.map((set, index) => ({ set, index })).filter(({ set }) => set.type === 'top');

    const setRow = ({ set, index }) => `
      <div class="set-row ${set.done ? 'done' : ''}" data-set-index="${index}">
        <span class="set-rir">${set.targetRir} RIR</span>
        <label><span>중량 (kg)</span><input type="number" inputmode="decimal" min="0" step="0.5" value="${escapeHtml(set.weight)}" placeholder="0" data-field="weight"></label>
        <label><span>횟수</span><input type="number" inputmode="numeric" min="0" step="1" value="${escapeHtml(set.reps)}" placeholder="${escapeHtml(set.repRange)}" data-field="reps"></label>
        <button class="set-check" type="button" data-action="toggle" aria-label="세트 완료">${set.done ? '✓' : ''}</button>
        <button class="set-delete" type="button" data-action="delete" aria-label="세트 삭제">×</button>
      </div>`;

    $('#exercise-render-area').innerHTML = `
      <section class="exercise-detail-head">
        <div class="exercise-visual" aria-hidden="true"><span>JHP</span><strong>${escapeHtml(exercise.name.slice(0, 1))}</strong></div>
        <h2>${escapeHtml(exercise.name)}</h2>
        <p>${escapeHtml(exercise.muscle)} · ${escapeHtml(previousTopText(exercise.name))}</p>
      </section>
      <div class="rest-banner inline-rest" id="exercise-rest-banner" ${restEndsAt ? '' : 'hidden'}>
        <span>휴식 중</span><strong id="exercise-rest-countdown">00:00</strong>
        <button type="button" id="btn-exercise-rest-skip">건너뛰기</button>
      </div>
      <section class="set-section">
        <div class="set-section-head"><h3>웜업 세트</h3><button type="button" data-add-set="warmup">+ 추가</button></div>
        ${warmupSets.length ? warmupSets.map(setRow).join('') : '<p class="set-empty">웜업 세트가 없습니다.</p>'}
      </section>
      <section class="set-section">
        <div class="set-section-head"><h3>탑 세트</h3><button type="button" data-add-set="top">+ 추가</button></div>
        ${topSets.length ? topSets.map(setRow).join('') : '<p class="set-empty">탑 세트가 없습니다.</p>'}
      </section>`;

    $$('#exercise-render-area .set-row').forEach((row) => {
      const index = Number(row.dataset.setIndex);
      row.querySelectorAll('input').forEach((input) => input.addEventListener('input', () => {
        draft.exercises[currentExerciseIndex].sets[index][input.dataset.field] = input.value;
        saveDraft();
      }));
      row.querySelector('[data-action="toggle"]').addEventListener('click', () => toggleSet(index));
      row.querySelector('[data-action="delete"]').addEventListener('click', () => {
        draft.exercises[currentExerciseIndex].sets.splice(index, 1);
        saveDraft();
        renderExerciseDetail();
      });
    });
    $$('#exercise-render-area [data-add-set]').forEach((button) => button.addEventListener('click', () => {
      const type = button.dataset.addSet;
      const lastTop = [...exercise.sets].reverse().find((set) => set.type === 'top');
      exercise.sets.push({
        type,
        targetRir: type === 'warmup' ? 6 : (lastTop?.targetRir ?? 1),
        repRange: type === 'warmup' ? '6' : (lastTop?.repRange || '8-12'),
        weight: '', reps: '', done: false
      });
      saveDraft();
      renderExerciseDetail();
    }));
    $('#btn-exercise-rest-skip')?.addEventListener('click', stopRestTimer);
    updateTimerText();
    updateRestText();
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
    } else {
      set.done = false;
      delete set.completedAt;
      saveDraft();
      renderExerciseDetail();
    }
  }

  function updateTimerText() {
    const text = formatTime(elapsedSeconds());
    const workoutTimer = $('#workout-timer');
    const exerciseTimer = $('#exercise-timer');
    if (workoutTimer) workoutTimer.textContent = text;
    if (exerciseTimer) exerciseTimer.textContent = text;
    const toggle = $('#btn-timer-toggle');
    if (toggle) {
      toggle.textContent = draft?.runningSince ? 'Ⅱ' : '▶';
      toggle.setAttribute('aria-label', draft?.runningSince ? '타이머 일시정지' : '타이머 재생');
    }
  }

  function startTimerLoop() {
    clearInterval(timerInterval);
    updateTimerText();
    timerInterval = setInterval(updateTimerText, 1000);
  }

  function pauseTimer() {
    if (!draft?.runningSince) return;
    draft.elapsedBase = elapsedSeconds();
    draft.runningSince = null;
    saveDraft();
    updateTimerText();
  }

  function resumeTimer() {
    if (!draft || draft.runningSince) return;
    draft.runningSince = Date.now();
    saveDraft();
    updateTimerText();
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
    const settings = window.JHP.getSettings();
    restEndsAt = Date.now() + (Number(settings.restSeconds) || 90) * 1000;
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
    const detailBanner = $('#exercise-rest-banner');
    if (detailBanner) detailBanner.hidden = true;
  }

  function finishRestTimer() {
    const settings = window.JHP.getSettings();
    stopRestTimer();
    if (!settings.restNotification) return;
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    window.JHP.toast('휴식이 끝났어요. 다음 세트를 시작하세요.');
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('JHP', { body: '휴식이 끝났어요. 다음 세트를 시작하세요.' });
    }
  }

  async function completeWorkout() {
    if (!draft) return;
    const allSets = draft.exercises.flatMap((exercise) => exercise.sets);
    const doneSets = allSets.filter((set) => set.done);
    if (!doneSets.length) {
      window.JHP.toast('완료한 세트가 없어 저장할 수 없어요.');
      return;
    }
    const incomplete = allSets.length - doneSets.length;
    if (incomplete > 0 && !confirm(`아직 완료하지 않은 세트가 ${incomplete}개 있어요. 그래도 운동을 완료할까요?`)) return;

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
      .filter((set) => set.done && set.type === 'top')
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

    await window.JHP.saveSession(session);

    const progress = window.JHP.getProgress(routine.id);
    const slotKey = `${draft.week}-${draft.dayIndex}`;
    if (!progress.completedSlots.includes(slotKey)) {
      progress.completedSlots.push(slotKey);
      progress.completedSessions += 1;
      if (!progress.startedAt) progress.startedAt = session.completedAt;
      window.JHP.saveProgress(progress);
    }

    window.JHP.removeKey('workoutDraft');
    draft = null;
    stopRestTimer();
    renderSummary(session);
    window.JHP.switchView('view-summary');
    renderHome();
  }

  function renderSummary(session) {
    const completedExercises = session.exercises.filter((exercise) => exercise.sets.some((set) => set.done)).length;
    $('#summary-render-area').innerHTML = `
      <section class="summary-card">
        <p>${escapeHtml(session.dateKey)} · ${escapeHtml(session.dayLabel)}</p>
        <div class="summary-grid">
          <div><strong>${session.totalSets}</strong><span>완료 세트</span></div>
          <div><strong>${Math.round(session.totalVolume).toLocaleString()}</strong><span>총 볼륨 kg</span></div>
          <div><strong>${formatTime(session.durationSeconds)}</strong><span>소요 시간</span></div>
          <div><strong>${completedExercises}</strong><span>완료 종목</span></div>
        </div>
        <p class="summary-condition">컨디션 ${session.conditionScore}점${session.soreness?.length ? ` · 근육통 ${escapeHtml(session.soreness.join(', '))}` : ''}</p>
      </section>`;
  }

  function openGuide(type) {
    const isRir = type === 'rir';
    $('#guide-title').textContent = isRir ? 'RIR 가이드' : '웜업 가이드';
    $('#guide-body').innerHTML = isRir
      ? '<p><strong>RIR</strong>은 세트를 끝낸 뒤 몇 회를 더 할 수 있었는지를 뜻합니다.</p><ul><li>0 RIR: 더 이상 반복하기 어려운 지점</li><li>1 RIR: 1회 정도 더 가능한 지점</li><li>2 RIR: 2회 정도 더 가능한 지점</li></ul><p>자세가 무너지기 전 범위에서 목표 RIR에 맞춰 멈추세요.</p>'
      : '<p>탑 세트 전에 가벼운 중량으로 동작과 관절 움직임을 준비하세요.</p><ul><li>첫 종목은 1~2회 웜업 세트</li><li>웜업에서는 피로를 쌓지 않기</li><li>통증이 있으면 중량을 낮추거나 종목을 교체하기</li></ul>';
    window.JHP.openBottomSheet('sheet-guide');
  }

  function bindEvents() {
    $('#btn-go-condition').addEventListener('click', openCondition);
    $('#btn-preview').addEventListener('click', renderPreview);
    $('#btn-condition-back').addEventListener('click', () => window.JHP.switchView('view-home'));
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
    $('#btn-workout-back').addEventListener('click', () => {
      if (confirm('운동을 중단하고 홈으로 돌아갈까요? 입력한 기록은 이어서 할 수 있게 저장됩니다.')) {
        pauseTimer();
        saveDraft();
        renderHome();
        window.JHP.switchView('view-home');
      }
    });
    $('#btn-exercise-back').addEventListener('click', () => {
      renderWorkoutList();
      window.JHP.switchView('view-workout');
    });
    $('#btn-timer-toggle').addEventListener('click', () => draft?.runningSince ? pauseTimer() : resumeTimer());
    $('#btn-timer-reset').addEventListener('click', () => {
      if (!draft || !confirm('운동 타이머를 초기화할까요?')) return;
      draft.elapsedBase = 0;
      draft.runningSince = Date.now();
      saveDraft();
      updateTimerText();
    });
    $('#btn-rir-guide').addEventListener('click', () => openGuide('rir'));
    $('#btn-warmup-guide').addEventListener('click', () => openGuide('warmup'));
    $('#btn-rest-skip').addEventListener('click', stopRestTimer);
    $('#btn-complete-workout').addEventListener('click', completeWorkout);
    $('#btn-summary-home').addEventListener('click', () => {
      renderHome();
      window.JHP.switchView('view-home');
    });
    $('#report-card').addEventListener('click', () => { location.href = 'analysis.html'; });
    $('#block-progress-card').addEventListener('click', () => { location.href = 'analysis.html#block'; });

    $('#btn-cardio-setting').addEventListener('click', () => {
      $('#cardio-minutes').value = String(window.JHP.getSettings().cardioMinutes || 20);
      window.JHP.openBottomSheet('sheet-cardio');
    });
    $('#btn-cardio-save').addEventListener('click', () => {
      window.JHP.saveSettings({ cardioEnabled: true, cardioDismissed: false, cardioMinutes: Number($('#cardio-minutes').value) });
      window.JHP.closeBottomSheet('sheet-cardio');
      renderHome();
      window.JHP.toast('유산소 설정을 저장했어요.');
    });
    const dismissCardio = () => {
      window.JHP.saveSettings({ cardioEnabled: false, cardioDismissed: true });
      renderHome();
    };
    $('#btn-cardio-skip').addEventListener('click', dismissCardio);
    $('#btn-cardio-close').addEventListener('click', dismissCardio);

    document.addEventListener('jhp:auth-changed', renderHome);
    document.addEventListener('jhp:data-synced', renderHome);
  }

  window.renderWorkoutList = renderWorkoutList;
  window.startTodayWorkout = openCondition;
  window.startWorkout = openCondition;
  window.openBlockDetailModal = () => { location.href = 'analysis.html#block'; };
  window.openModal = openGuide;
  window.startCardioWizard = () => $('#btn-cardio-setting')?.click();
  window.forceExitWorkout = () => $('#btn-workout-back')?.click();

  document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    renderHome();
    await window.JHP.authReady;
    renderHome();
    if (location.hash === '#condition' && routine) openCondition();
  });
})();
