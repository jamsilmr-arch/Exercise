(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (v) => window.JHP.escapeHtml(String(v ?? ''));
  const num = (v) => Math.max(0, Number(v) || 0);
  const MODES = {
    diet: { label: '다이어트', kcalRate: 0.8, proteinPerKg: 2.2 },
    maintain: { label: '현재 체중 유지', kcalRate: 1, proteinPerKg: 1.8 },
    lean: { label: '린매스업', kcalRate: 1.08, proteinPerKg: 2 },
    bulk: { label: '벌크업', kcalRate: 1.18, proteinPerKg: 1.8 },
  };
  const meals = () => window.JHP.readState('meals', []) || [];
  const favorites = () => window.JHP.readState('favoriteFoods', []) || [];
  let dietDataLoaded = window.JHP.hasCachedData;
  const mode = () => MODES[window.JHP.readState('dietMode', 'lean')] ? window.JHP.readState('dietMode', 'lean') : 'lean';

  function targets() { return planTargets(); }
  function totals(list) {
    return list.reduce((t, m) => ({
      protein: t.protein + num(m.protein), carbs: t.carbs + num(m.carbs), fat: t.fat + num(m.fat),
    }), { protein: 0, carbs: 0, fat: 0 });
  }

  // 밀프랩: 기준 목표(단백질 140g·탄수화물 380g) 대비 비율로 재료 그램수 조정
  const MEALPREP_BASE = { protein: 140, carbs: 380 };
  const mealprepDays = () => [3, 5, 7].includes(Number(window.JHP.readState('mealprepDays', 5)))
    ? Number(window.JHP.readState('mealprepDays', 5)) : 5;
  const round5 = (v) => Math.max(5, Math.round(v / 5) * 5);
  // 재료별 영양 계수: 100g당 단백질/탄수화물 g (파스타는 건조 기준)
  const PROTEIN_INGREDIENTS = {
    chicken: { label: '닭가슴살', protein: 23 },
    salmon: { label: '연어', protein: 20 },
    pork: { label: '돼지고기', protein: 21 },
    beef: { label: '소고기', protein: 22 },
    duck: { label: '오리고기', protein: 19 },
    chickenThigh: { label: '닭다리살', protein: 20 },
  };
  const CARB_INGREDIENTS = {
    brownRice: { label: '현미밥', carbs: 28, shopLabel: '현미 (생)', shopRatio: 1 / 2.6 },
    sweetPotato: { label: '고구마', carbs: 20 },
    pasta: { label: '파스타(건조)', carbs: 72 },
    friedRice: { label: '볶음밥', carbs: 26 },
  };
  const MEALPREP_SLOTS = [
    { key: 'proteinMain', title: '아침·점심 단백질', options: PROTEIN_INGREDIENTS, fallback: 'chicken' },
    { key: 'proteinDinner', title: '저녁 단백질', options: PROTEIN_INGREDIENTS, fallback: 'beef' },
    { key: 'carbMain', title: '아침·점심 탄수화물', options: CARB_INGREDIENTS, fallback: 'brownRice' },
    { key: 'carbDinner', title: '저녁 탄수화물', options: CARB_INGREDIENTS, fallback: 'sweetPotato' },
  ];
  function mealprepIngredients() {
    const saved = window.JHP.readState('mealprepIngredients', {}) || {};
    const selected = {};
    MEALPREP_SLOTS.forEach((slot) => {
      selected[slot.key] = slot.options[saved[slot.key]] ? saved[slot.key] : slot.fallback;
    });
    return selected;
  }
  function mealprepPlan(goal) {
    const pRatio = goal.protein / MEALPREP_BASE.protein;
    const cRatio = goal.carbs / MEALPREP_BASE.carbs;
    const sel = mealprepIngredients();
    const proteinMain = PROTEIN_INGREDIENTS[sel.proteinMain];
    const proteinDinner = PROTEIN_INGREDIENTS[sel.proteinDinner];
    const carbMain = CARB_INGREDIENTS[sel.carbMain];
    const carbDinner = CARB_INGREDIENTS[sel.carbDinner];
    // 기본 재료(닭가슴살 23·소고기 22·현미밥 28·고구마 20)와 같은 영양량이 되게 환산
    return {
      sel, proteinMain, proteinDinner, carbMain, carbDinner,
      proteinBreakfast: round5(100 * pRatio * 23 / proteinMain.protein),
      carbBreakfast: round5(210 * cRatio * 28 / carbMain.carbs),
      eggs: Math.max(1, Math.round(2 * pRatio)),
      proteinLunch: round5(150 * pRatio * 23 / proteinMain.protein),
      carbLunch: round5(300 * cRatio * 28 / carbMain.carbs),
      proteinDinnerGrams: round5(150 * pRatio * 22 / proteinDinner.protein),
      carbDinnerGrams: round5(250 * cRatio * 20 / carbDinner.carbs),
      vegetables: 200,
    };
  }
  function renderMealprepIngredientGroups() {
    const wrap = $('#mealprep-ingredient-groups');
    if (!wrap) return;
    const panel = wrap.closest('.sheet-panel');
    const scrollTop = panel ? panel.scrollTop : 0;
    const sel = mealprepIngredients();
    wrap.innerHTML = MEALPREP_SLOTS.map((slot) => `
      <h3 class="mealprep-subtitle">${slot.title}</h3>
      <div class="mealprep-ingredient-chips" role="group" aria-label="${slot.title}">
        ${Object.entries(slot.options).map(([value, item]) => `<button type="button" data-mealprep-slot="${slot.key}" data-mealprep-value="${value}" class="${sel[slot.key] === value ? 'active' : ''}">${item.label}</button>`).join('')}
      </div>`).join('');
    // 칩마다 직접 바인딩해 아침·점심/저녁 전 슬롯이 동일하게 적용되게 한다.
    wrap.querySelectorAll('[data-mealprep-slot]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const next = { ...mealprepIngredients(), [chip.dataset.mealprepSlot]: chip.dataset.mealprepValue };
        window.JHP.writeState('mealprepIngredients', next);
        render();
      });
    });
    if (panel) panel.scrollTop = scrollTop;
  }

  // ===== 식단 플랜 (v129): 활동 수준·목표 체중/속도·단백질/지방 비율·대시보드·목표 관리·통계·7일 조정 =====
  const ACTIVITY_LEVELS = {
    inactive: { label: '활동적이지 않음', desc: '거의 하루종일 앉아있음', factor: 1.35 },
    moderate: { label: '적당히 활동적', desc: '하루 걷는 시간이 1시간 정도', factor: 1.55 },
    active: { label: '활동적', desc: '하루 상당부분을 걷거나 움직임', factor: 1.725 },
    very: { label: '매우 활동적', desc: '하루 종일 활동함 (예: 건설업, 운동선수, 택배 상하차 등)', factor: 1.9 },
  };
  const PROTEIN_LEVELS = {
    low: { label: '낮은 단백질', perKg: 1.6 },
    standard: { label: '표준 단백질', perKg: 2.0, recommended: true },
    high: { label: '높은 단백질', perKg: 2.4 },
  };
  // 방향별 월간 체중 변화율(%) 범위와 권장값. 린매스업 권장 1.0%는 승인된 샘플 값.
  const RATE_RULES = {
    diet: { min: 1.0, max: 4.0, recommended: 2.5, sign: -1 },
    lean: { min: 0.5, max: 1.5, recommended: 1.0, sign: 1 },
    bulk: { min: 0.7, max: 2.0, recommended: 1.25, sign: 1 },
  };
  const KCAL_PER_KG = 7700;
  const DAYS_PER_MONTH = 30.44;
  const plan = () => {
    const saved = window.JHP.readState('dietPlan', null) || {};
    return {
      activityLevel: ACTIVITY_LEVELS[saved.activityLevel] ? saved.activityLevel : 'moderate',
      proteinLevel: PROTEIN_LEVELS[saved.proteinLevel] ? saved.proteinLevel : 'standard',
      fatRatio: Math.min(40, Math.max(15, num(saved.fatRatio) || 28)),
      goalWeight: num(saved.goalWeight) || null,
      ratePercent: num(saved.ratePercent) || null,
      startDateKey: saved.startDateKey || null,
      startWeight: num(saved.startWeight) || null,
      autoAdjustment: saved.autoAdjustment || null,
      configured: Boolean(saved.configured),
    };
  };
  const bodyMetrics = () => (window.JHP.readState('bodyMetrics', []) || [])
    .filter((m) => m && m.dateKey && num(m.weight))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  function currentWeight() {
    const metrics = bodyMetrics();
    if (metrics.length) return num(metrics[metrics.length - 1].weight);
    return num(window.JHP.getProfile().weight) || 70;
  }
  const dateOf = (key) => { const [y, m, d] = String(key).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const fmtDate = (date) => `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
  const signed = (v, unit = '') => `${v > 0 ? '+' : ''}${Math.round(v).toLocaleString()}${unit}`;

  // 플랜 기준 목표 계산. override가 있으면 마법사 미리보기용으로 그 값을 쓴다.
  function planTargets(override) {
    const p = window.JHP.getProfile();
    const pl = override ? { ...plan(), ...override } : plan();
    const modeKey = override?.mode && MODES[override.mode] ? override.mode : mode();
    const weight = num(p.weight) || currentWeight();
    const height = num(p.height) || 175;
    const age = num(p.age) || 30;
    const female = String(p.gender || '').includes('여성') || String(p.gender || '').toLowerCase().startsWith('f');
    const bmr = 10 * weight + 6.25 * height - 5 * age + (female ? -161 : 5);
    const maintenance = bmr * ACTIVITY_LEVELS[pl.activityLevel].factor;
    const rule = RATE_RULES[modeKey];
    let dailyAdjustment;
    let monthlyKg = 0;
    if (rule && pl.goalWeight && pl.ratePercent) {
      monthlyKg = rule.sign * weight * pl.ratePercent / 100;
      dailyAdjustment = monthlyKg * KCAL_PER_KG / DAYS_PER_MONTH;
    } else {
      // 목표를 아직 정하지 않은 기존 사용자는 기존 방향별 비율을 그대로 쓴다.
      dailyAdjustment = maintenance * (MODES[modeKey].kcalRate - 1);
      monthlyKg = dailyAdjustment * DAYS_PER_MONTH / KCAL_PER_KG;
    }
    const autoKcal = override ? 0 : (Number(pl.autoAdjustment?.kcal) || 0);
    const kcal = Math.max(1000, maintenance + dailyAdjustment + autoKcal);
    const protein = weight * PROTEIN_LEVELS[pl.proteinLevel].perKg;
    const fat = kcal * pl.fatRatio / 100 / 9;
    const carbs = Math.max(0, (kcal - protein * 4 - fat * 9) / 4);
    return {
      protein: Math.round(protein), carbs: Math.round(carbs), fat: Math.round(fat),
      kcal: Math.round(kcal), maintenance: Math.round(maintenance),
      dailyAdjustment: Math.round(dailyAdjustment), autoAdjustment: Math.round(autoKcal),
      monthlyKg, weight, modeKey,
    };
  }
  function goalProgress(pl = plan()) {
    const rule = RATE_RULES[mode()];
    if (!rule || !pl.goalWeight || !pl.ratePercent || !pl.startDateKey) return null;
    const startWeight = pl.startWeight || currentWeight();
    const cur = currentWeight();
    const monthlyKg = Math.abs(cur * pl.ratePercent / 100) || Math.abs(startWeight * pl.ratePercent / 100);
    const totalKg = Math.abs(pl.goalWeight - startWeight);
    const totalDays = monthlyKg ? totalKg / monthlyKg * DAYS_PER_MONTH : 0;
    const start = dateOf(pl.startDateKey);
    const targetDate = new Date(start.getTime() + totalDays * 86400000);
    const elapsedDays = Math.max(0, Math.floor((dateOf(window.JHP.todayKey()) - start) / 86400000));
    const dDay = Math.ceil((targetDate - dateOf(window.JHP.todayKey())) / 86400000);
    const achieved = totalKg ? Math.min(100, Math.max(0, (cur - startWeight) / (pl.goalWeight - startWeight) * 100)) : 0;
    return {
      startWeight, current: cur, goalWeight: pl.goalWeight, totalKg, totalDays,
      weeks: totalDays / 7, targetDate, elapsedDays, dDay, achieved,
      periodPercent: totalDays ? Math.min(100, elapsedDays / totalDays * 100) : 0,
      monthlyKg: rule.sign * monthlyKg,
    };
  }

  // 7일마다 체중 추세 기반 칼로리 조정: 최근 기록 추세와 목표 속도의 차이만큼 소폭 조정(최대 ±150kcal).
  function weeklyAdjustment() {
    const pl = plan();
    const rule = RATE_RULES[mode()];
    if (!pl.configured || !rule || !pl.goalWeight || !pl.ratePercent) return { status: 'no-plan' };
    const today = dateOf(window.JHP.todayKey());
    const last = pl.autoAdjustment?.dateKey ? dateOf(pl.autoAdjustment.dateKey) : null;
    const metrics = bodyMetrics().filter((m) => (today - dateOf(m.dateKey)) / 86400000 <= 21);
    const spanDays = metrics.length > 1
      ? (dateOf(metrics[metrics.length - 1].dateKey) - dateOf(metrics[0].dateKey)) / 86400000 : 0;
    if (metrics.length < 4 || spanDays < 7) {
      return { status: 'insufficient', count: metrics.length, spanDays, current: pl.autoAdjustment };
    }
    if (last && (today - last) / 86400000 < 7) return { status: 'waiting', current: pl.autoAdjustment };
    // 선형 회귀로 일간 체중 변화 기울기 계산
    const xs = metrics.map((m) => (dateOf(m.dateKey) - dateOf(metrics[0].dateKey)) / 86400000);
    const ys = metrics.map((m) => num(m.weight));
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const denom = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    const slopePerDay = denom ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / denom : 0;
    const actualMonthlyKg = slopePerDay * DAYS_PER_MONTH;
    const targetMonthlyKg = rule.sign * currentWeight() * pl.ratePercent / 100;
    const diffKg = actualMonthlyKg - targetMonthlyKg;
    let deltaKcal = 0;
    if (Math.abs(diffKg) >= 0.2) {
      deltaKcal = Math.round(Math.max(-150, Math.min(150, -diffKg * KCAL_PER_KG / DAYS_PER_MONTH)) / 10) * 10;
    }
    const nextKcal = Math.max(-300, Math.min(300, (pl.autoAdjustment?.kcal || 0) + deltaKcal));
    const adjustment = {
      kcal: nextKcal, deltaKcal, dateKey: window.JHP.todayKey(),
      actualMonthlyKg: Math.round(actualMonthlyKg * 100) / 100,
      targetMonthlyKg: Math.round(targetMonthlyKg * 100) / 100,
    };
    window.JHP.writeState('dietPlan', { ...window.JHP.readState('dietPlan', {}), autoAdjustment: adjustment });
    return { status: 'adjusted', current: adjustment };
  }

  function renderDashboard(goal, todayTotals) {
    const wrap = $('#plan-dashboard');
    if (!wrap) return;
    const kcalOf = (t) => t.protein * 4 + t.carbs * 4 + t.fat * 9;
    const eaten = Math.round(kcalOf(todayTotals));
    const pct = (v, g) => g ? Math.round(v / g * 100) : 0;
    const remain = goal.kcal - eaten;
    const metrics = bodyMetrics();
    const trend = metrics.length > 1
      ? `${num(metrics[metrics.length - 1].weight).toFixed(1)} kg`
      : `${currentWeight().toFixed(1)} kg`;
    const prog = goalProgress();
    const adj = weeklyAdjustment();
    if (adj.status === 'adjusted') goal = planTargets();
    const goalNow = goal;
    let adjustHtml = '';
    if (adj.status === 'adjusted' || adj.current) {
      const a = adj.current;
      adjustHtml = `<div class="plan-adjust-card"><strong>새로운 식단 목표</strong>
        <p>최근 체중 추세(월 ${a.actualMonthlyKg > 0 ? '+' : ''}${a.actualMonthlyKg}kg)와 목표 속도(월 ${a.targetMonthlyKg > 0 ? '+' : ''}${a.targetMonthlyKg}kg)를 비교해 칼로리를 ${signed(a.kcal, 'kcal')} 조정했어요.</p>
        <div class="plan-adjust-values"><span>칼로리 <b>${goalNow.kcal.toLocaleString()} kcal</b></span><span>탄수화물 ${goalNow.carbs}g</span><span>단백질 ${goalNow.protein}g</span><span>지방 ${goalNow.fat}g</span></div></div>`;
    } else if (adj.status === 'insufficient') {
      adjustHtml = `<div class="plan-adjust-card"><strong>7일마다 식단 조정</strong>
        <p>체중 기록이 7일 이상 쌓이면 최근 체중 추세와 목표 속도를 비교해 칼로리를 조금씩 조정합니다. 지금은 기록이 부족해 조정하지 않았어요.</p></div>`;
    }
    // 식단 순응도: 최근 7일 실제 섭취 vs 목표 칼로리
    const byDate = {};
    meals().forEach((m) => { byDate[m.dateKey] = (byDate[m.dateKey] || 0) + kcalOf({ protein: num(m.protein), carbs: num(m.carbs), fat: num(m.fat) }); });
    const days = [...Array(7)].map((_, i) => {
      const d = new Date(); d.setDate(d.getDate() - (6 - i));
      const key = window.JHP.todayKey(d);
      return { label: `${d.getMonth() + 1}/${d.getDate()}`, kcal: Math.round(byDate[key] || 0) };
    });
    const maxKcal = Math.max(goal.kcal, ...days.map((d) => d.kcal), 1);
    wrap.innerHTML = `
      <div class="plan-pct-row">
        ${[['총 칼로리', pct(eaten, goal.kcal)], ['탄수화물', pct(todayTotals.carbs, goal.carbs)], ['단백질', pct(todayTotals.protein, goal.protein)], ['지방', pct(todayTotals.fat, goal.fat)]]
          .map(([label, v]) => `<div><strong>${v}%</strong><span>${label}</span></div>`).join('')}
      </div>
      <div class="plan-today-row">
        <div><span class="plan-sub">오늘 섭취한 칼로리</span>
          <strong class="plan-today-kcal">${eaten.toLocaleString()} / ${goal.kcal.toLocaleString()} kcal</strong>
          <span class="plan-achieve">${pct(eaten, goal.kcal)}% 달성 · ${remain >= 0 ? `${remain.toLocaleString()} kcal 남음` : `${Math.abs(remain).toLocaleString()} kcal 초과`}</span></div>
        <div class="plan-badges">
          <span class="plan-badge-carbs">탄 ${pct(todayTotals.carbs, goal.carbs)}%</span><span class="plan-badge-protein">단 ${pct(todayTotals.protein, goal.protein)}%</span><span class="plan-badge-fat">지 ${pct(todayTotals.fat, goal.fat)}%</span>
        </div>
      </div>
      <div class="plan-two-cards">
        <div class="plan-mini-card"><span>소비 칼로리</span><strong>${goal.maintenance.toLocaleString()} kcal</strong><small>하루에 쓰는 칼로리</small></div>
        <div class="plan-mini-card"><span>체중 추세</span><strong>${trend}</strong><small>최근 기록 기준</small></div>
      </div>
      ${prog ? `<div class="plan-progress-card">
        <strong>${MODES[mode()].label} 진행 상황</strong>
        <div class="plan-progress-row"><span>목표 체중</span><b>${prog.goalWeight.toFixed(1)}kg</b></div>
        <div class="plan-progress-row"><span>현재 체중</span><b class="plan-red">${prog.current.toFixed(2)}kg</b></div>
        <div class="plan-bar"><span style="width:${prog.achieved}%"></span></div>
        <div class="plan-progress-row"><span>목표 기간 진행률</span><b class="plan-red">${Math.round(prog.periodPercent)}%</b></div>
        <p class="plan-sub plan-center">목표 날짜: ${fmtDate(prog.targetDate)} (D-${Math.max(0, prog.dDay)}) · 경과: ${Math.round(prog.periodPercent)}%</p>
      </div>` : ''}
      ${adjustHtml}
      <div class="plan-compliance">
        <strong>식단 순응도</strong>
        <div class="plan-compliance-chart">
          ${days.map((d) => `<div class="plan-compliance-col">
            <div class="plan-compliance-track"><span class="plan-compliance-target" style="bottom:${goal.kcal / maxKcal * 100}%"></span>
            <span class="plan-compliance-bar" style="height:${d.kcal / maxKcal * 100}%"></span></div>
            <small>${d.label}</small></div>`).join('')}
        </div>
        <p class="plan-sub">막대는 실제 섭취 칼로리, 가로선은 목표 칼로리예요.</p>
      </div>`;
  }

  function renderGoalCard() {
    const wrap = $('#plan-goal');
    if (!wrap) return;
    const pl = plan();
    const prog = goalProgress(pl);
    if (!pl.configured) {
      wrap.innerHTML = `<p class="plan-sub">활동 수준, 목표 체중과 달성 속도, 단백질 섭취량과 식단 유형을 정하면 맞춤 식단 플랜이 계산돼요.</p>
        <button class="primary-btn full-btn plan-setup-btn" type="button" data-plan-open="new">식단 플랜 설정하기</button>`;
      return;
    }
    wrap.innerHTML = `
      <div class="plan-goal-head"><strong>현재 목표: ${MODES[mode()].label}</strong>
      <span class="plan-sub">${pl.startDateKey ? `${fmtDate(dateOf(pl.startDateKey))}부터 진행중` : ''}</span></div>
      <div class="plan-goal-actions">
        <button class="secondary-btn" type="button" data-plan-open="edit">수정</button>
        <button class="secondary-btn" type="button" data-plan-open="new">+ 새 목표</button>
      </div>
      ${prog ? `<div class="plan-three-cards">
        <div class="plan-mini-card"><span>목표 체중</span><strong>${prog.goalWeight.toFixed(1)}kg</strong><small>현재: ${prog.current.toFixed(1)}kg</small></div>
        <div class="plan-mini-card"><span>달성 속도</span><strong>${Math.abs(prog.monthlyKg).toFixed(2)} kg/월</strong><small>(${pl.ratePercent}%/월)</small></div>
        <div class="plan-mini-card"><span>목표 날짜</span><strong>D-${Math.max(0, prog.dDay)}</strong><small>약 ${Math.round(prog.weeks)}주</small></div>
      </div>
      <div class="plan-progress-row"><span>목표 달성률</span><b class="plan-red">${Math.round(prog.achieved)}%</b></div>
      <div class="plan-bar"><span style="width:${prog.achieved}%"></span></div>
      <div class="plan-progress-row plan-sub"><span>시작</span><span>목표</span></div>`
      : `<p class="plan-sub">체중 유지 목표예요. 목표 체중과 달성 속도는 설정하지 않습니다.</p>`}`;
  }

  let statsPeriod = 7;
  let statsTab = 'weight';
  function renderStats() {
    const wrap = $('#plan-stats');
    if (!wrap) return;
    const cutoff = statsPeriod ? Date.now() - statsPeriod * 86400000 : 0;
    const inPeriod = (key) => !statsPeriod || dateOf(key).getTime() >= cutoff;
    const dayTotals = {};
    meals().filter((m) => inPeriod(m.dateKey)).forEach((m) => {
      const t = dayTotals[m.dateKey] || (dayTotals[m.dateKey] = { protein: 0, carbs: 0, fat: 0 });
      t.protein += num(m.protein); t.carbs += num(m.carbs); t.fat += num(m.fat);
    });
    const dayKeys = Object.keys(dayTotals).sort();
    const avg = (fn) => dayKeys.length ? dayKeys.reduce((a, k) => a + fn(dayTotals[k]), 0) / dayKeys.length : 0;
    const avgKcal = avg((t) => t.protein * 4 + t.carbs * 4 + t.fat * 9);
    const weights = bodyMetrics().filter((m) => inPeriod(m.dateKey));
    let chart = '';
    if (statsTab === 'weight') {
      const pts = weights.slice(-14);
      if (!pts.length) chart = '<p class="plan-sub">체중 기록이 없습니다. 인바디 분석에서 체중을 저장하면 변화가 표시돼요.</p>';
      else {
        const vals = pts.map((m) => num(m.weight));
        const min = Math.min(...vals) - 0.5; const max = Math.max(...vals) + 0.5;
        chart = `<div class="plan-compliance-chart">${pts.map((m) => `<div class="plan-compliance-col">
          <div class="plan-compliance-track"><span class="plan-compliance-bar" style="height:${(num(m.weight) - min) / (max - min) * 100}%"></span></div>
          <small>${num(m.weight).toFixed(1)}</small></div>`).join('')}</div>
          <p class="plan-sub">최근 체중 ${vals[vals.length - 1].toFixed(1)}kg · 기록 ${weights.length}건</p>`;
      }
    } else if (!dayKeys.length) {
      chart = '<p class="plan-sub">영양소 기록이 없습니다. 식사를 기록하면 영양소 변화를 확인할 수 있습니다.</p>';
    } else {
      const pts = dayKeys.slice(-14).map((k) => ({
        label: k.slice(5).replace('-', '/'),
        value: statsTab === 'calorie'
          ? dayTotals[k].protein * 4 + dayTotals[k].carbs * 4 + dayTotals[k].fat * 9
          : dayTotals[k].protein + dayTotals[k].carbs + dayTotals[k].fat,
      }));
      const max = Math.max(...pts.map((p) => p.value), 1);
      chart = `<div class="plan-compliance-chart">${pts.map((p) => `<div class="plan-compliance-col">
        <div class="plan-compliance-track"><span class="plan-compliance-bar" style="height:${p.value / max * 100}%"></span></div>
        <small>${p.label}</small></div>`).join('')}</div>`;
    }
    wrap.innerHTML = `
      <div class="plan-chip-grid" role="group" aria-label="분석 기간">
        ${[[7, '1주'], [28, '4주'], [90, '3개월'], [180, '6개월'], [365, '1년'], [0, '전체']]
          .map(([v, label]) => `<button type="button" data-stats-period="${v}" class="${statsPeriod === v ? 'active' : ''}">${label}</button>`).join('')}
      </div>
      <div class="plan-tab-row" role="group" aria-label="통계 항목">
        ${[['weight', '체중'], ['calorie', '칼로리'], ['nutrient', '영양소']]
          .map(([v, label]) => `<button type="button" data-stats-tab="${v}" class="${statsTab === v ? 'active' : ''}">${label}</button>`).join('')}
      </div>
      <div class="plan-avg-grid">
        <div class="plan-mini-card"><span>평균 kcal</span><strong>${dayKeys.length ? Math.round(avgKcal).toLocaleString() : '-'}</strong></div>
        <div class="plan-mini-card"><span class="plan-avg-carbs">평균 탄수화물</span><strong>${dayKeys.length ? `${Math.round(avg((t) => t.carbs))}g` : '-'}</strong></div>
        <div class="plan-mini-card"><span class="plan-avg-protein">평균 단백질</span><strong>${dayKeys.length ? `${Math.round(avg((t) => t.protein))}g` : '-'}</strong></div>
        <div class="plan-mini-card"><span class="plan-avg-fat">평균 지방</span><strong>${dayKeys.length ? `${Math.round(avg((t) => t.fat))}g` : '-'}</strong></div>
      </div>
      ${chart}`;
  }

  // ===== 식단 플랜 설정 마법사 (기존 식단 메뉴에 시트로 추가) =====
  let draft = null;
  let draftStep = 0;
  let draftIsNew = true;
  const draftSteps = () => draft.mode === 'maintain'
    ? ['activity', 'goal', 'protein', 'type', 'summary']
    : ['activity', 'goal', 'target', 'protein', 'type', 'summary'];
  function openPlanWizard(kind) {
    const pl = plan();
    draftIsNew = kind === 'new';
    draft = {
      activityLevel: pl.activityLevel, proteinLevel: pl.proteinLevel, fatRatio: pl.fatRatio,
      mode: mode(),
      goalWeight: draftIsNew ? null : pl.goalWeight,
      ratePercent: draftIsNew ? null : pl.ratePercent,
    };
    if (!draft.goalWeight && RATE_RULES[draft.mode]) {
      const sign = RATE_RULES[draft.mode].sign;
      draft.goalWeight = Math.round((currentWeight() + sign * 3) * 10) / 10;
    }
    if (!draft.ratePercent && RATE_RULES[draft.mode]) draft.ratePercent = RATE_RULES[draft.mode].recommended;
    draftStep = 0;
    renderWizard();
    window.JHP.openBottomSheet('diet-plan-sheet');
  }
  function wizardOption(attrs, title, desc, active, badge = '') {
    return `<button type="button" class="plan-option ${active ? 'active' : ''}" ${attrs}>
      <span><strong>${title}</strong>${desc ? `<small>${desc}</small>` : ''}</span>${badge}</button>`;
  }
  function renderWizard() {
    const wrap = $('#diet-plan-body');
    if (!wrap || !draft) return;
    const steps = draftSteps();
    const step = steps[Math.min(draftStep, steps.length - 1)];
    const weight = currentWeight();
    let body = '';
    if (step === 'activity') {
      body = `<h3 class="plan-wizard-title">평균적인 활동 수준이 어떻게 되시나요?</h3>
        <p class="plan-sub">일상 활동량을 기반으로 칼로리 소모량을 계산해드려요.</p>
        ${Object.entries(ACTIVITY_LEVELS).map(([key, a]) =>
          wizardOption(`data-plan-activity="${key}"`, a.label, a.desc, draft.activityLevel === key)).join('')}`;
    } else if (step === 'goal') {
      const descs = { diet: '체중을 감량하고 싶어요', maintain: '현재 체중을 유지하고 싶어요', lean: '지방 증가를 줄이며 근육량을 늘리고 싶어요', bulk: '근육량을 늘리고 싶어요' };
      body = `<h3 class="plan-wizard-title">목표가 무엇인가요?</h3>
        <p class="plan-sub">선택하신 목표에 맞는 맞춤형 계획을 제공해드려요.</p>
        ${Object.entries(MODES).map(([key, m]) =>
          wizardOption(`data-plan-mode="${key}"`, m.label, descs[key], draft.mode === key)).join('')}`;
    } else if (step === 'target') {
      const rule = RATE_RULES[draft.mode];
      const monthlyKg = weight * draft.ratePercent / 100;
      const dailyAdj = rule.sign * monthlyKg * KCAL_PER_KG / DAYS_PER_MONTH;
      const totalKg = Math.abs(draft.goalWeight - weight);
      const weeks = monthlyKg ? totalKg / monthlyKg * DAYS_PER_MONTH / 7 : 0;
      const targetDate = new Date(Date.now() + weeks * 7 * 86400000);
      body = `<h3 class="plan-wizard-title">${MODES[draft.mode].label} 목표를 설정해주세요</h3>
        <div class="plan-two-cards">
          <div class="plan-mini-card"><span>현재 체중</span><strong>${weight.toFixed(1)} kg</strong></div>
          <div class="plan-mini-card plan-mini-red"><span>${rule.sign > 0 ? '증량' : '감량'} 목표</span><strong>${signed(draft.goalWeight - weight, ' kg').replace(/(\d) kg/, '$1kg')}</strong></div>
        </div>
        <label class="form-label">목표 체중 (kg)</label>
        <input id="plan-goal-weight" class="form-input" type="number" inputmode="decimal" step="0.1" min="30" max="250" value="${draft.goalWeight}">
        <label class="form-label">목표 달성 속도 (월간 체중 변화율 ${draft.ratePercent}%)</label>
        <input id="plan-rate" class="plan-range" type="range" min="${rule.min}" max="${rule.max}" step="0.25" value="${draft.ratePercent}">
        <div class="plan-range-labels"><span>느리게</span><b class="plan-red">권장 ${rule.recommended}%</b><span>빠르게</span></div>
        <div class="plan-summary-box"><strong>목표 및 예상 결과</strong>
          <p>목표: ${fmtDate(targetDate)}까지 ${totalKg.toFixed(1)} kg ${rule.sign > 0 ? '증량' : '감량'} (약 ${Math.round(weeks)}주간 진행)</p>
          <p>월간 ${rule.sign > 0 ? '증량' : '감량'} <b>${monthlyKg.toFixed(2)} kg/월 (${draft.ratePercent}%/월)</b></p>
          <p>일일 칼로리 조정 <b>${signed(dailyAdj, ' kcal/일')}</b></p></div>`;
    } else if (step === 'protein') {
      body = `<h3 class="plan-wizard-title">선호하는 단백질 섭취량을 선택해주세요</h3>
        <p class="plan-sub">현재 체중 ${weight.toFixed(1)}kg 기준입니다.</p>
        ${Object.entries(PROTEIN_LEVELS).map(([key, p]) =>
          wizardOption(`data-plan-protein="${key}"`, p.label,
            p.recommended ? '가장 많이 선택되는 권장 옵션입니다' : '',
            draft.proteinLevel === key,
            `<span class="plan-option-value">체중 × ${p.perKg.toFixed(1)}g</span>`)).join('')}`;
    } else if (step === 'type') {
      const typeLabel = draft.fatRatio <= 22 ? '고탄수화물 식단' : draft.fatRatio >= 34 ? '저탄수화물 식단' : '균형 잡힌 식단';
      body = `<h3 class="plan-wizard-title">선호하는 식단 유형을 선택해주세요</h3>
        <p class="plan-sub">탄수화물과 지방의 비율을 조정하여 맞춤형 식단을 구성해드려요.</p>
        <input id="plan-fat-ratio" class="plan-range" type="range" min="15" max="40" step="1" value="${draft.fatRatio}">
        <div class="plan-range-labels"><span>고탄수화물<br>저지방</span><b class="plan-red">균형<br>잡힌</b><span>저탄수화물<br>고지방</span></div>
        <div class="plan-fat-ratio"><span>지방 비율</span><strong>${draft.fatRatio}%</strong><small>선택 가능 범위: 15% ~ 40%</small></div>
        <div class="plan-summary-box"><strong>${typeLabel}</strong><p>탄수화물과 지방의 균형</p></div>`;
    } else {
      const t = planTargets(draft);
      const rule = RATE_RULES[draft.mode];
      const totalKg = draft.goalWeight ? Math.abs(draft.goalWeight - weight) : 0;
      const monthlyKg = Math.abs(t.monthlyKg);
      const weeks = monthlyKg ? totalKg / monthlyKg * DAYS_PER_MONTH / 7 : 0;
      const macroKcal = t.carbs * 4 + t.protein * 4 + t.fat * 9;
      const share = (v) => macroKcal ? Math.round(v / macroKcal * 100) : 0;
      body = `<h3 class="plan-wizard-title">식단 플랜 요약</h3>
        <div class="plan-summary-head"><strong>${MODES[draft.mode].label}</strong><span class="mealprep-badge">권장</span>
          <p>${rule ? `예상 달성 기간 약 ${Math.round(weeks)}주 · 월간 체중 변화 ${t.monthlyKg > 0 ? '+' : ''}${t.monthlyKg.toFixed(1)}kg` : '현재 체중을 유지하는 플랜이에요.'}</p></div>
        <div class="plan-three-cards">
          <div class="plan-mini-card"><span>유지 칼로리</span><strong>${t.maintenance.toLocaleString()}</strong><small>kcal/일</small></div>
          <div class="plan-mini-card"><span>일일 칼로리 조정</span><strong class="plan-red">${signed(t.dailyAdjustment)}</strong><small>kcal/일</small></div>
          <div class="plan-mini-card plan-mini-red"><span>목표 섭취 칼로리</span><strong>${t.kcal.toLocaleString()}</strong><small>kcal/일</small></div>
        </div>
        <div class="plan-macro-summary">
          <div><span>탄수화물</span><strong>${t.carbs}g</strong><small>${share(t.carbs * 4)}%</small></div>
          <div><span>단백질</span><strong>${t.protein}g</strong><small>${share(t.protein * 4)}%</small></div>
          <div><span>지방</span><strong>${t.fat}g</strong><small>${share(t.fat * 9)}%</small></div>
        </div>
        <div class="plan-macro-bar"><span style="width:${share(t.carbs * 4)}%"></span><span class="plan-macro-protein" style="width:${share(t.protein * 4)}%"></span><span class="plan-macro-fat" style="width:${share(t.fat * 9)}%"></span></div>`;
    }
    const isLast = draftStep >= steps.length - 1;
    wrap.innerHTML = `
      <div class="plan-wizard-progress"><span>식단 설정 ${draftStep + 1} / ${steps.length}</span>
        <div class="plan-bar"><span style="width:${(draftStep + 1) / steps.length * 100}%"></span></div></div>
      ${body}
      <div class="plan-wizard-actions">
        <button class="secondary-btn" type="button" data-plan-prev ${draftStep === 0 ? 'disabled' : ''}>이전</button>
        <button class="primary-btn" type="button" data-plan-next>${isLast ? '이 식단 플랜 사용하기' : '다음'}</button>
      </div>`;
  }
  function savePlan() {
    const existing = window.JHP.readState('dietPlan', {}) || {};
    const isMaintain = draft.mode === 'maintain';
    window.JHP.writeState('dietMode', draft.mode);
    window.JHP.writeState('dietPlan', {
      activityLevel: draft.activityLevel,
      proteinLevel: draft.proteinLevel,
      fatRatio: draft.fatRatio,
      goalWeight: isMaintain ? null : draft.goalWeight,
      ratePercent: isMaintain ? null : draft.ratePercent,
      startDateKey: draftIsNew || !existing.startDateKey ? window.JHP.todayKey() : existing.startDateKey,
      startWeight: draftIsNew || !existing.startWeight ? currentWeight() : existing.startWeight,
      autoAdjustment: draftIsNew ? null : (existing.autoAdjustment || null),
      configured: true,
    });
    window.JHP.closeBottomSheet('diet-plan-sheet');
    render();
    window.JHP.toast('식단 플랜을 저장했어요');
  }
  function bindPlan() {
    $('#btn-plan-open')?.addEventListener('click', () => openPlanWizard(plan().configured ? 'edit' : 'new'));
    document.addEventListener('click', (e) => {
      const open = e.target.closest('[data-plan-open]');
      if (open) { openPlanWizard(open.dataset.planOpen); return; }
      const period = e.target.closest('[data-stats-period]');
      if (period) { statsPeriod = Number(period.dataset.statsPeriod); renderStats(); return; }
      const tab = e.target.closest('[data-stats-tab]');
      if (tab) { statsTab = tab.dataset.statsTab; renderStats(); return; }
      if (!draft) return;
      const act = e.target.closest('[data-plan-activity]');
      if (act) { draft.activityLevel = act.dataset.planActivity; renderWizard(); return; }
      const md = e.target.closest('[data-plan-mode]');
      if (md) {
        draft.mode = md.dataset.planMode;
        const rule = RATE_RULES[draft.mode];
        if (rule) {
          draft.ratePercent = rule.recommended;
          draft.goalWeight = Math.round((currentWeight() + rule.sign * 3) * 10) / 10;
        }
        renderWizard(); return;
      }
      const pro = e.target.closest('[data-plan-protein]');
      if (pro) { draft.proteinLevel = pro.dataset.planProtein; renderWizard(); return; }
      if (e.target.closest('[data-plan-prev]')) { draftStep = Math.max(0, draftStep - 1); renderWizard(); return; }
      if (e.target.closest('[data-plan-next]')) {
        const steps = draftSteps();
        if (steps[draftStep] === 'target') {
          const gw = num($('#plan-goal-weight')?.value);
          const rule = RATE_RULES[draft.mode];
          if (!gw || (rule.sign > 0 && gw <= currentWeight()) || (rule.sign < 0 && gw >= currentWeight())) {
            window.JHP.toast(rule.sign > 0 ? '목표 체중은 현재 체중보다 크게 입력해주세요' : '목표 체중은 현재 체중보다 작게 입력해주세요');
            return;
          }
          draft.goalWeight = gw;
        }
        if (draftStep >= steps.length - 1) savePlan();
        else { draftStep += 1; renderWizard(); }
      }
    });
    document.addEventListener('input', (e) => {
      if (!draft) return;
      if (e.target.id === 'plan-rate') { draft.ratePercent = Number(e.target.value); renderWizard(); }
      if (e.target.id === 'plan-fat-ratio') { draft.fatRatio = Number(e.target.value); renderWizard(); }
      if (e.target.id === 'plan-goal-weight') { draft.goalWeight = num(e.target.value); }
    });
  }

  function renderMealprep(goal) {
    const badge = $('#mealprep-mode-badge');
    if (!badge) return;
    badge.textContent = MODES[mode()].label;
    const days = mealprepDays();
    document.querySelectorAll('[data-mealprep-days]').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.mealprepDays) === days));
    $('#mealprep-macros').innerHTML = [['단백질', goal.protein], ['탄수화물', goal.carbs], ['지방', goal.fat]]
      .map(([label, value]) => `<div class="mealprep-macro"><span>하루 ${label}</span><strong>${value}g</strong></div>`).join('');
    const d = mealprepPlan(goal);
    $('#mealprep-meals').innerHTML = [
      ['아침', `${d.proteinMain.label} ${d.proteinBreakfast}g + ${d.carbMain.label} ${d.carbBreakfast}g + 계란 ${d.eggs}개`],
      ['점심', `${d.proteinMain.label} ${d.proteinLunch}g + ${d.carbMain.label} ${d.carbLunch}g + 채소`],
      ['저녁', `${d.proteinDinner.label} ${d.proteinDinnerGrams}g + ${d.carbDinner.label} ${d.carbDinnerGrams}g + 채소`],
    ].map(([label, text]) => `<div class="mealprep-meal"><strong>${label}</strong><span>${text}</span></div>`).join('');
    const kg = (grams) => grams >= 1000 ? `${(grams / 1000).toFixed(1)}kg` : `${grams}g`;
    const shopMap = new Map();
    const addShop = (label, grams) => shopMap.set(label, (shopMap.get(label) || 0) + grams);
    addShop(d.proteinMain.label, (d.proteinBreakfast + d.proteinLunch) * days);
    addShop(d.proteinDinner.label, d.proteinDinnerGrams * days);
    addShop(d.carbMain.shopLabel || d.carbMain.label, Math.round((d.carbBreakfast + d.carbLunch) * days * (d.carbMain.shopRatio || 1)));
    addShop(d.carbDinner.shopLabel || d.carbDinner.label, Math.round(d.carbDinnerGrams * days * (d.carbDinner.shopRatio || 1)));
    const shopping = [
      ...[...shopMap.entries()].map(([label, grams]) => [label, kg(grams)]),
      ['계란', `${d.eggs * days}개`],
      ['채소', kg(d.vegetables * days)],
    ];
    renderMealprepIngredientGroups();
    $('#mealprep-shopping').innerHTML = shopping
      .map(([label, value]) => `<div class="mealprep-shop-row"><span>${label}</span><strong>${value}</strong></div>`).join('');
  }
  function render() {
    const todayMeals = meals().filter((m) => m.dateKey === window.JHP.todayKey());
    const t = totals(todayMeals); const goal = targets();
    $('#diet-main')?.classList.toggle('diet-loading', !dietDataLoaded);
    renderMealprep(goal);
    renderDashboard(goal, t);
    renderGoalCard();
    renderStats();
    [['protein','단백질'],['carbs','탄수화물'],['fat','지방']].forEach(([key]) => {
      const remain = Math.round(goal[key] - t[key]);
      $(`#diet-remain-${key}`).textContent = remain >= 0 ? `${remain}g 남음` : `${Math.abs(remain)}g 초과`;
      $(`#diet-target-${key}`).textContent = `목표 ${goal[key]}g · 섭취 ${Math.round(t[key])}g`;
      $(`#diet-fill-${key}`).style.width = Math.min(100, goal[key] ? t[key] / goal[key] * 100 : 0) + '%';
    });
    const p = window.JHP.getProfile();
    const profileComplete = Boolean(p.gender && num(p.age) && num(p.height) && num(p.weight));
    const profileBtn = $('#btn-diet-profile-open');
    if (profileBtn) profileBtn.hidden = profileComplete || !dietDataLoaded;
    if ($('#diet-gender')) $('#diet-gender').value = p.gender || '남성';
    if ($('#diet-age')) $('#diet-age').value = p.age || '';
    if ($('#diet-height')) $('#diet-height').value = p.height || '';
    if ($('#diet-weight')) $('#diet-weight').value = p.weight || '';
    $('#diet-list').innerHTML = todayMeals.length ? todayMeals.map((m) => `
      <div class="diet-row"><span><strong>${esc(m.name || '식사')}</strong>
      <small>단백질 ${Math.round(num(m.protein))}g · 탄수화물 ${Math.round(num(m.carbs))}g · 지방 ${Math.round(num(m.fat))}g</small></span>
      <button type="button" data-diet-delete="${esc(m.id)}" aria-label="삭제">✕</button></div>`).join('')
      : '<p class="diet-empty">오늘 기록한 식단이 없어요.</p>';
    $('#diet-favorites').innerHTML = favorites().map((f, i) =>
      `<button type="button" class="diet-chip" data-diet-fav="${i}">${esc(f.name)} +</button>`).join('');
  }
  function addMeal(meal) {
    const list = meals();
    list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), dateKey: window.JHP.todayKey(), ...meal });
    window.JHP.writeState('meals', list.slice(-500));
    render();
  }
  function bind() {
    $('#btn-diet-open')?.addEventListener('click', () => { window.JHP.openBottomSheet('diet-sheet'); render(); });
    $('#btn-diet-profile-open')?.addEventListener('click', () => { window.JHP.openBottomSheet('diet-profile-sheet'); render(); });
    $('#diet-profile-save')?.addEventListener('click', () => {
      const weight = num($('#diet-weight').value), height = num($('#diet-height').value), age = num($('#diet-age').value);
      if (!weight || !height || !age) { window.JHP.toast('성별·나이·키·몸무게를 모두 입력해주세요'); return; }
      window.JHP.saveProfile({ gender: $('#diet-gender').value, age, height, weight });
      render(); window.JHP.closeBottomSheet('diet-profile-sheet'); window.JHP.toast('필요한 영양소를 계산했어요. 수정은 설정에서 할 수 있어요');
    });
    $('#diet-search')?.addEventListener('click', () => {
      const name = $('#diet-name').value.trim();
      if (!name) { window.JHP.toast('음식 이름을 먼저 입력해주세요'); $('#diet-name').focus(); return; }
      window.open('https://www.google.com/search?q=' + encodeURIComponent(name + ' 탄단지'), '_blank', 'noopener');
    });
    $('#diet-add')?.addEventListener('click', () => {
      const meal = { name: $('#diet-name').value.trim() || '식사',
        protein: num($('#diet-input-protein').value), carbs: num($('#diet-input-carbs').value), fat: num($('#diet-input-fat').value) };
      if (!meal.protein && !meal.carbs && !meal.fat) { window.JHP.toast('단백질·탄수화물·지방 중 하나는 입력해주세요'); return; }
      addMeal(meal);
      if ($('#diet-save-fav').checked && meal.name !== '식사') {
        const favs = favorites().filter((f) => f.name !== meal.name);
        favs.unshift(meal); window.JHP.writeState('favoriteFoods', favs.slice(0, 20));
      }
      ['diet-name','diet-input-protein','diet-input-carbs','diet-input-fat']
        .forEach((id) => { document.getElementById(id).value = ''; });
      render(); window.JHP.toast('식단을 기록했어요');
    });
    document.querySelectorAll('[data-mealprep-days]').forEach((b) => b.addEventListener('click', () => {
      window.JHP.writeState('mealprepDays', Number(b.dataset.mealprepDays)); render();
    }));
    $('#btn-mealprep-ingredients')?.addEventListener('click', () => {
      renderMealprepIngredientGroups();
      window.JHP.openBottomSheet('mealprep-sheet');
    });
    $('#btn-mealprep-add')?.addEventListener('click', () => {
      const goal = targets();
      addMeal({ name: '밀프랩 하루', protein: goal.protein, carbs: goal.carbs, fat: goal.fat });
      window.JHP.toast('오늘 식단에 밀프랩 하루분을 추가했어요');
    });
    document.addEventListener('click', (e) => {
      const del = e.target.closest('[data-diet-delete]');
      if (del) { window.JHP.writeState('meals', meals().filter((m) => m.id !== del.dataset.dietDelete)); render(); }
      const fav = e.target.closest('[data-diet-fav]');
      if (fav) { const f = favorites()[Number(fav.dataset.dietFav)]; if (f) { addMeal({ ...f }); window.JHP.toast('즐겨찾기를 추가했어요'); } }
    });
  }
  bind(); bindPlan(); render();
  window.JHP.authReady.then(() => { dietDataLoaded = true; render(); });
  document.addEventListener('jhp:data-synced', (event) => { dietDataLoaded = !event.detail?.reset; render(); });
  document.addEventListener('jhp:auth-changed', render);
})();
