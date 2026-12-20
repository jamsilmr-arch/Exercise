(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (v) => window.JHP.escapeHtml(String(v ?? ''));
  const num = (v) => Math.max(0, Number(v) || 0);
  const meals = () => window.JHP.readState('meals', []) || [];
  const favorites = () => window.JHP.readState('favoriteFoods', []) || [];
  const goals = () => ({ calories: 2600, protein: 140, ...(window.JHP.readState('dietGoals', {}) || {}) });

  function totals(list) {
    return list.reduce((t, m) => ({
      calories: t.calories + num(m.calories), protein: t.protein + num(m.protein),
      carbs: t.carbs + num(m.carbs), fat: t.fat + num(m.fat),
    }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  }
  function render() {
    const today = window.JHP.todayKey();
    const todayMeals = meals().filter((m) => m.dateKey === today);
    const t = totals(todayMeals); const g = goals();
    const pct = (v, goal) => goal > 0 ? Math.min(100, Math.round(v / goal * 100)) : 0;
    $('#diet-calories').textContent = `${Math.round(t.calories)} / ${g.calories} kcal`;
    $('#diet-protein').textContent = `단백질 ${Math.round(t.protein)} / ${g.protein}g`;
    $('#diet-macros').textContent = `탄수화물 ${Math.round(t.carbs)}g · 지방 ${Math.round(t.fat)}g`;
    $('#diet-cal-fill').style.width = pct(t.calories, g.calories) + '%';
    $('#diet-protein-fill').style.width = pct(t.protein, g.protein) + '%';
    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 6);
    const week = meals().filter((m) => m.dateKey >= window.JHP.todayKey(weekAgo));
    const days = new Set(week.map((m) => m.dateKey)).size || 1;
    const wt = totals(week);
    $('#diet-week').textContent = week.length
      ? `최근 7일 평균 ${Math.round(wt.calories / days)}kcal · 단백질 ${Math.round(wt.protein / days)}g (${days}일 기록)`
      : '최근 7일 기록이 없어요';
    $('#diet-list').innerHTML = todayMeals.length ? todayMeals.map((m) => `
      <div class="diet-row"><span><strong>${esc(m.name)}</strong><small>${Math.round(num(m.calories))}kcal · 단백질 ${Math.round(num(m.protein))}g</small></span>
      <button type="button" data-diet-delete="${esc(m.id)}" aria-label="삭제">✕</button></div>`).join('')
      : '<p class="diet-empty">오늘 기록한 식단이 없어요.</p>';
    $('#diet-favorites').innerHTML = favorites().map((f, i) =>
      `<button type="button" class="diet-chip" data-diet-fav="${i}">${esc(f.name)} +</button>`).join('');
    $('#diet-goal-calories').value = g.calories;
    $('#diet-goal-protein').value = g.protein;
  }
  function addMeal(meal) {
    const list = meals();
    list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), dateKey: window.JHP.todayKey(), ...meal });
    window.JHP.writeState('meals', list.slice(-500));
    render();
  }
  function bind() {
    $('#btn-diet-open')?.addEventListener('click', () => { render(); window.JHP.openBottomSheet('diet-sheet'); });
    $('#diet-add')?.addEventListener('click', () => {
      const name = $('#diet-name').value.trim();
      const calories = num($('#diet-input-calories').value);
      if (!name || calories <= 0) { window.JHP.toast('음식 이름과 칼로리를 입력해주세요'); return; }
      const meal = { name, calories, protein: num($('#diet-input-protein').value),
        carbs: num($('#diet-input-carbs').value), fat: num($('#diet-input-fat').value) };
      addMeal(meal);
      if ($('#diet-save-fav').checked) {
        const favs = favorites().filter((f) => f.name !== name);
        favs.unshift(meal); window.JHP.writeState('favoriteFoods', favs.slice(0, 20));
      }
      ['diet-name','diet-input-calories','diet-input-protein','diet-input-carbs','diet-input-fat']
        .forEach((id) => { document.getElementById(id).value = ''; });
      render(); window.JHP.toast('식단을 기록했어요');
    });
    $('#diet-goal-save')?.addEventListener('click', () => {
      window.JHP.writeState('dietGoals', {
        calories: num($('#diet-goal-calories').value) || 2600,
        protein: num($('#diet-goal-protein').value) || 140,
      });
      render(); window.JHP.toast('식단 목표를 저장했어요');
    });
    document.addEventListener('click', (e) => {
      const del = e.target.closest('[data-diet-delete]');
      if (del) { window.JHP.writeState('meals', meals().filter((m) => m.id !== del.dataset.dietDelete)); render(); }
      const fav = e.target.closest('[data-diet-fav]');
      if (fav) { const f = favorites()[Number(fav.dataset.dietFav)]; if (f) { addMeal({ ...f }); window.JHP.toast('즐겨찾기를 추가했어요'); } }
    });
  }
  window.JHP.authReady.then(() => { bind(); render(); });
  document.addEventListener('jhp:auth-changed', render);
})();
