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

  function targets() {
    const p = window.JHP.getProfile();
    const profileComplete = Boolean(p.gender && num(p.age) && num(p.height) && num(p.weight));
    const profileBtn = $('#btn-diet-profile-open');
    if (profileBtn) profileBtn.hidden = profileComplete || !dietDataLoaded;
    const weight = num(p.weight) || 70;
    const height = num(p.height) || 175;
    const age = num(p.age) || 30;
    const female = String(p.gender || '').includes('여성') || String(p.gender || '').toLowerCase().startsWith('f');
    const bmr = 10 * weight + 6.25 * height - 5 * age + (female ? -161 : 5);
    const freq = num(p.frequency) || 3;
    const activity = freq <= 2 ? 1.4 : freq <= 4 ? 1.55 : 1.7;
    const m = MODES[mode()];
    const kcal = bmr * activity * m.kcalRate;
    const protein = weight * m.proteinPerKg;
    const fat = kcal * 0.25 / 9;
    const carbs = Math.max(0, (kcal - protein * 4 - fat * 9) / 4);
    return { protein: Math.round(protein), carbs: Math.round(carbs), fat: Math.round(fat) };
  }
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
  // 재료별 영양 계수: 100g당 단백질/탄수화물 g (오트밀·파스타는 건조 기준)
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
    whiteRice: { label: '백미밥', carbs: 28, shopLabel: '백미 (생)', shopRatio: 1 / 2.6 },
    sweetPotato: { label: '고구마', carbs: 20 },
    potato: { label: '감자', carbs: 17 },
    oatmeal: { label: '오트밀(건조)', carbs: 66 },
    pasta: { label: '파스타(건조)', carbs: 72 },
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
    const sel = mealprepIngredients();
    wrap.innerHTML = MEALPREP_SLOTS.map((slot) => `
      <h3 class="mealprep-subtitle">${slot.title}</h3>
      <div class="mealprep-ingredient-chips" role="group" aria-label="${slot.title}">
        ${Object.entries(slot.options).map(([value, item]) => `<button type="button" data-mealprep-slot="${slot.key}" data-mealprep-value="${value}" class="${sel[slot.key] === value ? 'active' : ''}">${item.label}</button>`).join('')}
      </div>`).join('');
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
    document.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-mealprep-slot]');
      if (!chip) return;
      const next = { ...mealprepIngredients(), [chip.dataset.mealprepSlot]: chip.dataset.mealprepValue };
      window.JHP.writeState('mealprepIngredients', next);
      render();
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
  bind(); render();
  window.JHP.authReady.then(() => { dietDataLoaded = true; render(); });
  document.addEventListener('jhp:data-synced', (event) => { dietDataLoaded = !event.detail?.reset; render(); });
  document.addEventListener('jhp:auth-changed', render);
})();
