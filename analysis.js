// JHP 분석: 저장된 운동 기록만 사용합니다.
(function () {
  const { $, $$, escapeHtml } = window.JHP;
  let calendarCursor = new Date();
  let periodDays = 0;
  let selectedMuscle = '';
  calendarCursor.setDate(1);

  function calculate1RM(weight, reps) {
    if (!weight || !reps) return 0;
    if (reps === 1) return weight;
    return Math.round(weight * (1 + reps / 30) * 10) / 10;
  }
  window.calculate1RM = calculate1RM;

  window.switchAnalysisView = function (viewName) {
    $$('.view-container').forEach((view) => {
      view.classList.remove('active');
      view.style.display = 'none';
    });
    const target = document.getElementById(`view-analysis-${viewName}`);
    if (target) {
      target.classList.add('active');
      target.style.display = 'block';
      window.scrollTo(0, 0);
    }
    const nav = $('#main-nav');
    if (nav) nav.style.display = viewName === 'dash' ? 'flex' : 'none';
    try {
      history.pushState({ view: viewName }, '', viewName === 'dash' ? location.pathname : `#${viewName}`);
    } catch (_) {}
  };

  window.addEventListener('popstate', () => {
    const hash = location.hash.replace('#', '');
    const view = ['volume', 'growth', 'list', 'detail'].includes(hash) ? hash : 'dash';
    $$('.view-container').forEach((item) => { item.style.display = 'none'; item.classList.remove('active'); });
    const target = document.getElementById(`view-analysis-${view}`);
    if (target) { target.style.display = 'block'; target.classList.add('active'); }
    const nav = $('#main-nav');
    if (nav) nav.style.display = view === 'dash' ? 'flex' : 'none';
  });

  function topSets(session) {
    return (session.exercises || []).flatMap((exercise) =>
      (exercise.sets || [])
        .filter((set) => set.type === 'top' && set.done)
        .map((set) => ({ ...set, exerciseName: exercise.name, muscle: exercise.muscle })));
  }

  function muscleStats(sessions) {
    const stats = new Map();
    sessions.forEach((session) => topSets(session).forEach((set) => {
      const current = stats.get(set.muscle) || { sets: 0, volume: 0 };
      current.sets += 1;
      current.volume += Number(set.weight || 0) * Number(set.reps || 0);
      stats.set(set.muscle, current);
    }));
    return Array.from(stats.entries())
      .map(([muscle, value]) => ({ muscle, ...value }))
      .sort((a, b) => b.sets - a.sets);
  }

  function renderCalendar(sessions) {
    const container = $('#analysis-calendar');
    if (!container) return;
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const lastDate = new Date(year, month + 1, 0).getDate();
    const counts = new Map();
    sessions.forEach((session) => counts.set(session.dateKey, (counts.get(session.dateKey) || 0) + 1));

    let cells = '';
    for (let i = 0; i < firstDay; i += 1) cells += '<span class="calendar-cell empty"></span>';
    for (let date = 1; date <= lastDate; date += 1) {
      const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
      const count = counts.get(key) || 0;
      cells += `<button type="button" class="calendar-cell ${count ? 'has-workout' : ''}" data-date="${key}" ${count ? '' : 'disabled'}>
        <span>${date}</span>${count ? `<i>${count > 1 ? '••' : '•'}</i>` : ''}
      </button>`;
    }

    container.innerHTML = `
      <section class="analysis-card">
        <div class="calendar-head">
          <h2>운동 기록</h2>
          <div>
            <button type="button" id="calendar-prev" aria-label="이전 달">‹</button>
            <strong>${year}.${String(month + 1).padStart(2, '0')}</strong>
            <button type="button" id="calendar-next" aria-label="다음 달">›</button>
          </div>
        </div>
        <div class="calendar-week"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>
        <div class="calendar-grid">${cells}</div>
        <div id="calendar-detail" class="calendar-detail">${sessions.length ? '운동한 날짜를 눌러 기록을 확인하세요.' : '아직 저장된 운동 기록이 없습니다.'}</div>
      </section>`;

    $('#calendar-prev').addEventListener('click', () => {
      calendarCursor.setMonth(calendarCursor.getMonth() - 1);
      renderCalendar(sessions);
    });
    $('#calendar-next').addEventListener('click', () => {
      calendarCursor.setMonth(calendarCursor.getMonth() + 1);
      renderCalendar(sessions);
    });
    $$('.calendar-cell[data-date]', container).forEach((button) => button.addEventListener('click', () => {
      const daySessions = sessions.filter((session) => session.dateKey === button.dataset.date);
      $('#calendar-detail').innerHTML = daySessions.map((session) => `
        <div class="calendar-session">
          <strong>${escapeHtml(session.dayLabel)}</strong>
          <span>${session.totalSets || 0}세트 · ${Math.round(session.totalVolume || 0).toLocaleString()}kg</span>
          <small>${(session.exercises || []).map((exercise) => escapeHtml(exercise.name)).join(', ')}</small>
        </div>`).join('');
    }));
  }

  function renderBlock() {
    const container = $('#analysis-block');
    const routine = window.JHP.getActiveRoutine();
    if (!container) return;
    if (!routine) {
      container.innerHTML = '<section class="analysis-card"><h2>블록 진행 상황</h2><p class="analysis-muted">선택한 루틴이 없습니다.</p></section>';
      return;
    }
    const plan = window.JHP.getPlanState(routine);
    container.innerHTML = `
      <section class="analysis-card">
        <div class="analysis-card-head"><h2>블록 진행 상황</h2><strong>${plan.percent}%</strong></div>
        <p class="analysis-muted">${escapeHtml(routine.title)} · ${plan.isDeload ? '디로딩 주' : `${plan.week}주차`} · 완료 ${plan.completed}/${plan.totalPlanned}회</p>
        <div class="analysis-progress"><span style="width:${plan.percent}%"></span></div>
      </section>`;
  }

  function renderVolume(sessions) {
    const allStats = muscleStats(sessions);
    const stats = selectedMuscle ? allStats.filter((item) => item.muscle === selectedMuscle) : allStats;
    const title = $('#volume-title');
    const chart = $('#volume-chart');
    if (title) title.textContent = stats.length ? '부위별 볼륨' : '데이터 없음';
    if (!chart) return;
    if (!stats.length) {
      chart.className = 'analysis-empty';
      chart.textContent = '누적된 운동 데이터가 없습니다.';
      return;
    }
    const maxSets = Math.max(...allStats.map((item) => item.sets));
    chart.className = 'muscle-bars';
    chart.innerHTML = stats.map((item) => `
      <div class="muscle-bar-row">
        <span>${escapeHtml(item.muscle)}</span>
        <div><i style="width:${Math.round(item.sets / maxSets * 100)}%"></i></div>
        <strong>${item.sets}세트</strong>
      </div>`).join('');
  }

  function exerciseHistory(sessions, name) {
    return sessions
      .map((session) => {
        const exercise = (session.exercises || []).find((item) => item.name === name);
        if (!exercise) return null;
        const sets = (exercise.sets || []).filter((set) => set.type === 'top' && set.done);
        if (!sets.length) return null;
        const best = sets.reduce((winner, set) =>
          calculate1RM(Number(set.weight), Number(set.reps)) > calculate1RM(Number(winner.weight), Number(winner.reps)) ? set : winner, sets[0]);
        return { dateKey: session.dateKey, best, estimated1RM: calculate1RM(Number(best.weight), Number(best.reps)) };
      })
      .filter(Boolean)
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }

  function renderGrowth(sessions) {
    const chart = $('#growth-chart');
    if (!chart) return;
    const names = [...new Set(sessions.flatMap((session) => (session.exercises || []).map((exercise) => exercise.name)))];
    const comparable = names
      .map((name) => ({ name, history: exerciseHistory(sessions, name) }))
      .filter((item) => item.history.length >= 2)
      .sort((a, b) => b.history.length - a.history.length)[0];
    if (!comparable) {
      chart.className = 'analysis-empty';
      chart.textContent = sessions.length ? '같은 종목을 2회 이상 기록하면 성장률을 계산합니다.' : '비교할 과거 데이터가 없습니다.';
      return;
    }
    const first = comparable.history[0].estimated1RM;
    const latest = comparable.history.at(-1).estimated1RM;
    const rate = first ? ((latest - first) / first * 100) : 0;
    chart.className = 'growth-summary';
    chart.innerHTML = `
      <strong>${escapeHtml(comparable.name)}</strong>
      <span>추정 1RM ${first}kg → ${latest}kg</span>
      <b class="${rate >= 0 ? 'positive' : 'negative'}">${rate >= 0 ? '+' : ''}${rate.toFixed(1)}%</b>`;
  }

  window.openPerfDetail = function (exerciseName) {
    const sessions = window.JHP.getSessions();
    const history = exerciseHistory(sessions, exerciseName);
    const latest = history.at(-1);
    const best1RM = history.length ? Math.max(...history.map((item) => item.estimated1RM)) : 0;
    $('#ad-title').textContent = exerciseName;
    $('#ad-render').innerHTML = `
      <section class="analysis-card">
        <div class="summary-grid three">
          <div><strong>${latest ? `${window.JHP.weightToDisplay(latest.best.weight)}${window.JHP.getSettings().weightUnit}` : '기록 없음'}</strong><span>최근 중량</span></div>
          <div><strong>${latest ? `${latest.best.reps}회` : '-'}</strong><span>최근 횟수</span></div>
          <div><strong>${best1RM ? `${window.JHP.weightToDisplay(best1RM)}${window.JHP.getSettings().weightUnit}` : '-'}</strong><span>최고 추정 1RM</span></div>
        </div>
      </section>
      ${history.length
        ? `<section class="analysis-card"><h2>기록</h2><div class="history-list">${history.slice().reverse().map((item) => `
            <div><span>${escapeHtml(item.dateKey)}</span><strong>${window.JHP.weightToDisplay(item.best.weight)}${window.JHP.getSettings().weightUnit} × ${item.best.reps}회</strong><small>추정 1RM ${window.JHP.weightToDisplay(item.estimated1RM)}${window.JHP.getSettings().weightUnit}</small></div>`).join('')}</div></section>`
        : '<div class="analysis-empty">아직 이 종목의 완료 기록이 없습니다.</div>'}`;
    window.switchAnalysisView('detail');
  };
  window.openExerciseDetail = window.openPerfDetail;

  function renderDashboardChart(sessions) {
    const stats = muscleStats(sessions).slice(0, 5);
    const chart = $('#analysis-volume-chart');
    if (!chart) return;
    if (!stats.length) {
      chart.innerHTML = '<div class="analysis-empty compact">운동 기록이 쌓이면 부위별 세트 수가 표시됩니다.</div>';
      return;
    }
    const maxSets = Math.max(...stats.map((item) => item.sets));
    chart.innerHTML = stats.map((item) => `
      <div class="bar-item">
        <div class="bar-value">${item.sets}</div>
        <div class="bar-fill" style="height:${Math.max(12, item.sets / maxSets * 100)}%"></div>
        <div class="bar-label">${escapeHtml(item.muscle)}</div>
      </div>`).join('');
  }

  function filteredSessions() {
    const sessions = window.JHP.getSessions();
    if (!periodDays) return sessions;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - periodDays + 1);
    const cutoffKey = window.JHP.todayKey(cutoff);
    return sessions.filter((session) => session.dateKey >= cutoffKey);
  }

  function bindAnalysisFilters() {
    $$('[data-period]').forEach((button) => button.addEventListener('click', () => {
      periodDays = Number(button.dataset.period);
      $$('[data-period]').forEach((item) => item.classList.toggle('active', item === button));
      renderAll();
    }));
    $$('.filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const muscle = chip.textContent.trim();
        selectedMuscle = selectedMuscle === muscle ? '' : muscle;
        $$('.filter-chip').forEach((item) => item.classList.toggle('active', item.textContent.trim() === selectedMuscle));
        renderVolume(filteredSessions());
      });
    });
  }

  function renderAll() {
    const sessions = filteredSessions();
    renderCalendar(window.JHP.getSessions());
    renderBlock();
    renderDashboardChart(sessions);
    renderVolume(sessions);
    renderGrowth(sessions);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    bindAnalysisFilters();
    renderAll();
    await window.JHP.authReady;
    renderAll();
    if (location.hash === '#block') $('#analysis-block')?.scrollIntoView({ behavior: 'smooth' });
    const exerciseName = new URLSearchParams(location.search).get('exercise');
    if (exerciseName) window.openPerfDetail(exerciseName);
  });
  document.addEventListener('jhp:auth-changed', renderAll);
  document.addEventListener('jhp:data-synced', renderAll);
})();
