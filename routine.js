window.activeTab = 'routine';

const esc = (value) => window.JHP.escapeHtml(value);
let editorState = null;
let editorDayIndex = 0;
let routineDataLoaded = false;

function routineCard(routine, activeId) {
  return `
    <div class="my-routine-row">
      <strong>${esc(routine.title)}<small>${routine.frequency}회 · ${routine.custom ? '커스텀' : '기본 루틴'}${routine.id === activeId ? ' · 사용중' : ''}</small></strong>
      ${routine.id !== activeId ? `<button type="button" data-my-action="use" data-id="${esc(routine.id)}">사용</button>` : ''}
      ${routine.custom ? `<button type="button" data-my-action="edit" data-id="${esc(routine.id)}">편집</button>` : ''}
      ${routine.id !== activeId ? `<button type="button" data-my-action="remove" data-id="${esc(routine.id)}">삭제</button>` : ''}
    </div>`;
}

function loadActiveRoutineUI() {
  const routine = window.JHP.getActiveRoutine();
  const titleElem = document.getElementById('rl-current-title');
  const chipsElem = document.getElementById('rl-current-chips');
  const cardElem = document.getElementById('rl-current-card');
  const badgeElem = document.getElementById('rl-current-badge');
  if (!titleElem || !chipsElem || !cardElem) return;

  if (!routine && !routineDataLoaded) {
    titleElem.textContent = '루틴을 불러오는 중';
    chipsElem.innerHTML = '';
    if (badgeElem) badgeElem.style.display = 'none';
    cardElem.onclick = null;
  } else if (!routine) {
    titleElem.textContent = '선택한 루틴이 없습니다';
    chipsElem.innerHTML = '<span class="rt-chip">아래에서 루틴을 선택해주세요</span>';
    if (badgeElem) badgeElem.style.display = 'none';
    cardElem.onclick = () => scrollToSection('section-freq', document.querySelector('.rt-filter'));
  } else {
    titleElem.textContent = routine.title;
    chipsElem.innerHTML = routine.chips.map((chip) => `<span class="rt-chip">${esc(chip)}</span>`).join('');
    if (badgeElem) badgeElem.style.display = '';
    cardElem.onclick = () => openDetail(routine.id);
  }

  const activeId = routine?.id;
  const myRoutines = [...new Set(window.JHP.getMyRoutineIds())]
    .filter((id) => id !== activeId)
    .map((id) => window.JHP.getRoutine(id))
    .filter(Boolean);
  document.getElementById('my-routine-list').innerHTML = myRoutines.length
    ? myRoutines.map((item) => routineCard(item, activeId)).join('')
    : '';

  const customRoutines = window.JHP.getCustomRoutines();
  document.getElementById('custom-routine-list').innerHTML = customRoutines.length
    ? customRoutines.map((item) => `
      <div class="rt-card" onclick="openDetail('${esc(item.id)}')">
        <div class="rt-c-title" style="margin-bottom:10px;">${esc(item.title)}</div>
        <div class="rt-c-chips"><span class="rt-chip">커스텀</span><span class="rt-chip">주 ${item.frequency}회</span></div>
      </div>`).join('')
    : '<p class="set-empty">아직 커스텀 루틴이 없습니다.</p>';

  document.querySelectorAll('[data-my-action]').forEach((button) => {
    button.addEventListener('click', () => handleMyRoutineAction(button.dataset.myAction, button.dataset.id));
  });
}

function handleMyRoutineAction(action, routineId) {
  const routine = window.JHP.getRoutine(routineId);
  if (!routine) return;
  if (action === 'detail') openDetail(routineId);
  if (action === 'use') {
    if (!confirm('루틴을 바꾸면 현재 블록 진행 상태가 초기화됩니다. 계속할까요?')) return;
    window.JHP.setActiveRoutine(routineId);
    loadActiveRoutineUI();
    window.JHP.toast('사용 루틴을 바꿨어요.');
  }
  if (action === 'duplicate') {
    const copy = window.JHP.duplicateRoutine(routineId);
    loadActiveRoutineUI();
    window.JHP.toast(`${copy.title}을 만들었어요.`);
  }
  if (action === 'edit') openEditor(routine);
  if (action === 'remove') {
    if (!confirm(routine.custom ? '커스텀 루틴을 삭제할까요?' : '내 루틴 목록에서 제거할까요?')) return;
    if (routine.custom) window.JHP.deleteCustomRoutine(routineId);
    else window.JHP.removeFromMyRoutines(routineId);
    loadActiveRoutineUI();
  }
}

window.openDetail = function (rtId) {
  window.currentViewedRoutineId = rtId;
  const data = window.JHP.getRoutine(rtId);
  if (!data) { window.JHP.toast('루틴 정보를 찾지 못했습니다.'); return; }

  let html = `
    <div class="rd-header">
      <h1 class="rd-title">${esc(data.title)}</h1>
      <div class="rd-chips">${data.chips.map((chip) => `<span class="rt-chip">${esc(chip)}</span>`).join('')}</div>
      <p class="rd-desc">${esc(data.desc || '')}</p>
    </div>
    ${(() => { const freq = {}; data.timeline.filter((i) => i.type === 'workout').forEach((i) => [...new Set(i.exercises.map((e) => e.muscle))].forEach((m) => { freq[m] = (freq[m] || 0) + 1; })); const once = Object.keys(freq).filter((m) => freq[m] === 1); return once.length ? `<p class="rd-desc">주 1회 부위: ${once.map(esc).join(', ')} · 주 2회 이상이면 점진적 성장에 유리해요.</p>` : ''; })()}
    <div class="rd-preview-title">루틴 미리보기 (1주 기준)</div>
    <div class="rd-timeline">`;

  data.timeline.forEach((item) => {
    if (item.type === 'workout') {
      html += `<div class="rd-item"><div class="rd-dot"></div><div class="rd-content">
        <div class="rd-day-title">${esc(item.label)} <span>| 총 ${item.count}개 운동</span></div>
        <ul class="rd-exercise-list">${item.exercises.map((exercise) => `<li><span>${esc(exercise.name)}</span><strong>${exercise.sets}세트 · ${exercise.targetRir} RIR · ${esc(exercise.repRange)}회</strong></li>`).join('')}</ul>
      </div></div>`;
    } else {
      html += `<div class="rd-item"><div class="rd-dot rest"></div><div class="rd-content"><div class="rd-day-title" style="color:#aaa;">휴식 <span>| ${item.days || 1}일</span></div></div></div>`;
    }
  });

  html += `</div>
    <div class="rd-footer"><div class="rd-footer-inner">
      <button class="secondary-btn" onclick="saveRoutineOnly()">내 루틴에 저장</button>
      ${data.custom ? '<button class="secondary-btn" onclick="editViewedRoutine()">편집</button>' : ''}
      <button class="primary-btn" onclick="useRoutineNow()">루틴 바로 사용</button>
    </div></div>`;

  document.getElementById('rd-render-area').innerHTML = html;
  showRoutineView('view-detail');
  history.pushState({ view: 'detail' }, '', '#detail');
};

function showRoutineView(viewId) {
  ['view-list', 'view-detail', 'view-editor', 'view-routine-edit'].forEach((id) => {
    const element = document.getElementById(id);
    element.classList.toggle('active', id === viewId);
    element.style.display = id === viewId ? 'block' : 'none';
  });
  const mainNav = document.getElementById('main-nav');
  if (mainNav) mainNav.style.display = viewId === 'view-list' ? 'flex' : 'none';
  window.scrollTo(0, 0);
}

window.closeDetail = function (fromPopState = false) {
  showRoutineView('view-list');
  if (!fromPopState && location.hash === '#detail') history.back();
};

window.addEventListener('popstate', () => {
  if (location.hash !== '#detail') window.closeDetail(true);
});

window.saveRoutineOnly = function () {
  const rtId = window.currentViewedRoutineId;
  if (!window.JHP.getRoutine(rtId)) return;
  window.JHP.saveToMyRoutines(rtId);
  loadActiveRoutineUI();
  window.closeDetail();
  window.JHP.toast('내 루틴에 저장했어요. 사용 중인 루틴은 바뀌지 않았습니다.');
};

window.useRoutineNow = function () {
  const rtId = window.currentViewedRoutineId;
  const current = window.JHP.getActiveRoutine();
  if (current?.id !== rtId && current && !confirm('루틴을 바꾸면 현재 블록 진행 상태가 초기화됩니다. 계속할까요?')) return;
  window.JHP.setActiveRoutine(rtId);
  window.JHP.writeState('onboardingCompleted', true);
  location.href = 'home.html';
};

window.duplicateViewedRoutine = function () {
  const copy = window.JHP.duplicateRoutine(window.currentViewedRoutineId);
  if (!copy) return;
  loadActiveRoutineUI();
  window.JHP.toast(`${copy.title}을 만들었어요.`);
  openDetail(copy.id);
};

window.editViewedRoutine = function () {
  const routine = window.JHP.getRoutine(window.currentViewedRoutineId);
  if (routine?.custom) openEditor(routine);
};

function blankEditor(frequency = 3) {
  return {
    id: null,
    title: '',
    desc: '',
    chips: ['커스텀'],
    strengthRatio: 25,
    custom: true,
    timeline: Array.from({ length: frequency }, (_, index) => ({
      type: 'workout',
      label: `Day ${index + 1}`,
      exercises: []
    }))
  };
}

function editorWorkoutDays() {
  return editorState.timeline.filter((item) => item.type === 'workout');
}

function openEditor(routine = null) {
  editorState = routine
    ? JSON.parse(JSON.stringify(routine))
    : blankEditor(3);
  editorDayIndex = 0;
  document.getElementById('editor-title').value = editorState.title || '';
  document.getElementById('editor-desc').value = editorState.desc || '';
  document.getElementById('editor-frequency').value = String(editorWorkoutDays().length || 3);
  renderEditor();
  showRoutineView('view-editor');
  history.pushState({ view: 'editor' }, '', '#custom');
}

function renderEditor() {
  const days = editorWorkoutDays();
  document.getElementById('editor-days').innerHTML = days.map((day, index) => `
    <button type="button" class="${index === editorDayIndex ? 'active' : ''}" data-editor-day="${index}">${esc(day.label)} · ${day.exercises.length}개</button>`).join('');
  document.querySelectorAll('[data-editor-day]').forEach((button) => {
    button.addEventListener('click', () => {
      editorDayIndex = Number(button.dataset.editorDay);
      renderEditor();
    });
  });

  const day = days[editorDayIndex];
  document.getElementById('editor-exercise-list').innerHTML = day.exercises.length
    ? day.exercises.map((exercise, index) => `
      <section class="editor-exercise">
        <div class="editor-exercise-head">
          <strong>${esc(exercise.name)}<small> ${esc(exercise.muscle)}</small></strong>
          <span class="editor-row-actions">
            <button type="button" data-editor-move="-1" data-index="${index}">↑</button>
            <button type="button" data-editor-move="1" data-index="${index}">↓</button>
            <button type="button" data-editor-remove="${index}">삭제</button>
          </span>
        </div>
        <div class="editor-fields">
          <label>세트<input type="number" min="1" max="10" value="${exercise.sets}" data-editor-field="sets" data-index="${index}"></label>
          <label>RIR<input type="number" min="0" max="5" value="${exercise.targetRir}" data-editor-field="targetRir" data-index="${index}"></label>
          <label>횟수 범위<input type="text" value="${esc(exercise.repRange)}" data-editor-field="repRange" data-index="${index}"></label>
        </div>
      </section>`).join('')
    : '<p class="set-empty">아래에서 종목을 추가해주세요.</p>';

  document.querySelectorAll('[data-editor-field]').forEach((input) => {
    input.addEventListener('input', () => {
      const exercise = day.exercises[Number(input.dataset.index)];
      exercise[input.dataset.editorField] = input.dataset.editorField === 'repRange'
        ? input.value
        : Number(input.value);
    });
  });
  document.querySelectorAll('[data-editor-remove]').forEach((button) => {
    button.addEventListener('click', () => {
      day.exercises.splice(Number(button.dataset.editorRemove), 1);
      renderEditor();
    });
  });
  document.querySelectorAll('[data-editor-move]').forEach((button) => {
    button.addEventListener('click', () => {
      const index = Number(button.dataset.index);
      const next = index + Number(button.dataset.editorMove);
      if (next < 0 || next >= day.exercises.length) return;
      [day.exercises[index], day.exercises[next]] = [day.exercises[next], day.exercises[index]];
      renderEditor();
    });
  });
  renderEditorCatalog(document.getElementById('editor-search').value.trim());
}

function renderEditorCatalog(query = '') {
  const catalog = window.JHP.getExerciseCatalog()
    .filter((item) => !query || item.name.includes(query) || item.muscle.includes(query))
    .slice(0, 40);
  document.getElementById('editor-catalog').innerHTML = catalog.map((item) => `
    <button type="button" class="replace-row" data-editor-add="${esc(item.name)}">
      <span>${esc(item.name)}</span><small>${esc(item.muscle)} · 추가</small>
    </button>`).join('') || '<p class="set-empty">검색 결과가 없습니다.</p>';
  document.querySelectorAll('[data-editor-add]').forEach((button) => {
    button.addEventListener('click', () => {
      const item = window.JHP.getExerciseCatalog().find((exercise) => exercise.name === button.dataset.editorAdd);
      addEditorExercise(item);
    });
  });
}

function addEditorExercise(item) {
  const day = editorWorkoutDays()[editorDayIndex];
  day.exercises.push({
    name: item.name,
    muscle: item.muscle,
    sets: Number(item.sets) || 3,
    targetRir: Number(item.targetRir ?? 1),
    repRange: item.repRange || '8-12',
    warmupSets: Number(item.warmupSets ?? 1)
  });
  renderEditor();
}

function collectEditorRoutine() {
  editorState.title = document.getElementById('editor-title').value.trim();
  editorState.desc = document.getElementById('editor-desc').value.trim();
  if (!editorState.title) {
    window.JHP.toast('루틴 이름을 입력해주세요.');
    return null;
  }
  const days = editorWorkoutDays();
  if (days.some((day) => !day.exercises.length)) {
    window.JHP.toast('모든 Day에 종목을 1개 이상 추가해주세요.');
    return null;
  }
  for (const day of days) {
    for (const exercise of day.exercises) {
      if (!Number.isInteger(exercise.sets) || exercise.sets < 1 || exercise.sets > 10) {
        window.JHP.toast(`${exercise.name} 세트 수를 1~10으로 입력해주세요.`);
        return null;
      }
      if (!Number.isInteger(exercise.targetRir) || exercise.targetRir < 0 || exercise.targetRir > 5) {
        window.JHP.toast(`${exercise.name} RIR을 0~5로 입력해주세요.`);
        return null;
      }
      if (!/^\d+(-\d+)?$/.test(String(exercise.repRange))) {
        window.JHP.toast(`${exercise.name} 횟수 범위를 8-12 형식으로 입력해주세요.`);
        return null;
      }
    }
  }
  const timeline = [];
  days.forEach((day, index) => {
    timeline.push(day);
    if (index < days.length - 1) timeline.push({ type: 'rest', days: 1 });
  });
  return { ...editorState, timeline, chips: ['커스텀'], custom: true };
}

function saveEditor(useNow = false) {
  const routine = collectEditorRoutine();
  if (!routine) return;
  const saved = window.JHP.saveCustomRoutine(routine);
  loadActiveRoutineUI();
  if (useNow) {
    const current = window.JHP.getActiveRoutine();
    if (current?.id !== saved.id && current && !confirm('루틴을 바꾸면 현재 블록 진행 상태가 초기화됩니다. 계속할까요?')) {
      showRoutineView('view-list');
      return;
    }
    window.JHP.setActiveRoutine(saved.id);
    location.href = 'home.html';
    return;
  }
  showRoutineView('view-list');
  window.JHP.toast('커스텀 루틴을 저장했어요.');
}

window.scrollToSection = function (sectionId, btn) {
  document.querySelectorAll('.rt-filter').forEach((element) => element.classList.remove('active'));
  btn.classList.add('active');
  const target = document.getElementById(sectionId);
  if (!target) return;
  const top = target.getBoundingClientRect().top + window.pageYOffset - 80;
  window.scrollTo({ top, behavior: 'smooth' });
};

document.addEventListener('DOMContentLoaded', async () => {
  const muscleSelect = document.getElementById('editor-custom-muscle');
  muscleSelect.innerHTML = window.JHP_MUSCLE_GROUPS.flatMap((group) => group.items)
    .map((muscle) => `<option value="${esc(muscle)}">${esc(muscle)}</option>`).join('');
  document.getElementById('btn-create-custom')?.addEventListener('click', () => openEditor());
  document.getElementById('btn-editor-back').addEventListener('click', () => showRoutineView('view-list'));
  document.getElementById('editor-frequency').addEventListener('change', (event) => {
    const frequency = Number(event.target.value);
    const days = editorWorkoutDays();
    while (days.length < frequency) {
      days.push({ type: 'workout', label: `Day ${days.length + 1}`, exercises: [] });
    }
    editorState.timeline = days.slice(0, frequency);
    editorDayIndex = Math.min(editorDayIndex, frequency - 1);
    renderEditor();
  });
  document.getElementById('editor-search').addEventListener('input', (event) => renderEditorCatalog(event.target.value.trim()));
  document.getElementById('btn-editor-add-custom').addEventListener('click', () => {
    const name = document.getElementById('editor-custom-name').value.trim();
    if (!name) { window.JHP.toast('새 종목명을 입력해주세요.'); return; }
    addEditorExercise({ name, muscle: muscleSelect.value, sets: 3, targetRir: 1, repRange: '8-12', warmupSets: 1 });
    document.getElementById('editor-custom-name').value = '';
  });
  document.getElementById('btn-editor-save').addEventListener('click', () => saveEditor(false));
  document.getElementById('btn-editor-use').addEventListener('click', () => saveEditor(true));

  loadActiveRoutineUI();
  await window.JHP.authReady;
  routineDataLoaded = true;
  loadActiveRoutineUI();
  if (location.hash === '#custom') openEditor();
});
document.addEventListener('jhp:auth-changed', loadActiveRoutineUI);
document.addEventListener('jhp:data-synced', () => { routineDataLoaded = true; loadActiveRoutineUI(); });

/* 루틴 수정 화면 */
const EDIT_MUSCLES = ['가슴','어깨(전/측면)','어깨(후면)','등 중/상부','광배근','이두근','삼두근','전완','대퇴사두','햄스트링','둔근','복근','목','기립근','종아리','내전근'];
let editTab = 'emphasis';

function weekSlotsOf(routine) {
  const slots = [];
  routine.timeline.forEach((item) => {
    if (item.type === 'workout') slots.push(item);
    else for (let i = 0; i < (item.days || 1); i += 1) slots.push(null);
  });
  while (slots.length < 7) slots.push(null);
  return slots.slice(0, 7);
}

function renderRoutineEdit() {
  const routine = window.JHP.getActiveRoutine();
  const body = document.getElementById('routine-edit-body');
  document.getElementById('routine-edit-header').textContent = '루틴 수정';
  if (!routine) { body.innerHTML = '<p class="set-empty">사용 중인 루틴이 없습니다.</p>'; return; }
  const settings = window.JHP.getRoutineSettings();
  const slots = weekSlotsOf(routine);
  const enabled = Array.isArray(settings.dayEnabled) ? settings.dayEnabled : slots.map(Boolean);
  const draft = window.JHP.readState('workoutDraft', null);
  const title = settings.title || routine.title;
  body.innerHTML = `
    <h2 class="re-title">${esc(title)} <button type="button" id="re-rename" aria-label="이름 수정">✎</button></h2>
    ${draft ? `<div class="re-notice">진행 중인 운동(${esc(draft.dayLabel || '')})이 있어요. 완료한 뒤 순서와 요일 구성을 바꿀 수 있어요.<br><a href="home.html">운동 이어하기</a></div>` : ''}
    <div class="re-days">${slots.map((slot, index) => `
      <div class="re-day-col">
        <label class="re-check"><input type="checkbox" data-re-day="${index}" ${enabled[index] ? 'checked' : ''}></label>
        <div class="re-day ${enabled[index] ? 'on' : ''}"><span>${slot ? 'Day' : '휴식'}</span><strong>${slot ? esc(slot.label.replace('Day ', '')) : ''}</strong></div>
        ${slot ? `<button type="button" class="re-edit-btn" data-re-edit-day="${esc(slot.label)}">편집</button>` : '<span class="re-edit-spacer"></span>'}
      </div>`).join('')}</div>
    <button type="button" class="re-card" id="re-open-emphasis">
      <strong>신체 부위 강조</strong>
      <span class="re-line"><em class="re-badge red">강조</em> ${settings.emphasis.length ? esc(settings.emphasis.join(', ')) : '없음'}</span>
      <span class="re-line"><em class="re-badge teal">유지</em> ${settings.maintain.length ? esc(settings.maintain.join(', ')) : '없음'}</span>
    </button>
    <button type="button" class="re-card" id="re-open-purpose">
      <strong>운동 목적</strong><span>스트렝스 ${settings.purpose} : 근비대 ${100 - settings.purpose}</span>
    </button>
    <div class="re-grid">
      <button type="button" class="re-card" id="re-open-weight"><strong>중량 선호도</strong><span>${{xheavy:'초고중량',heavy:'고중량',medium:'중간 중량',light:'저중량',xlight:'초저중량'}[settings.weightPref] || '중간 중량'}</span></button>
      <button type="button" class="re-card" id="re-open-cycle"><strong>훈련 주기</strong><span>${settings.cycleWeeks ? `${settings.cycleWeeks}주 운동 + 1주 디로딩` : '연속 운동 + 디로딩 없음'}</span></button>
    </div>
    <div class="re-footer">
      <button type="button" id="re-delete" aria-label="루틴 삭제">🗑</button>
      <button type="button" class="primary-btn" id="re-release">루틴 해제</button>
    </div>`;
  document.getElementById('re-rename').addEventListener('click', () => {
    const next = prompt('루틴 이름', title);
    if (next?.trim()) { window.JHP.saveRoutineSettings({ title: next.trim() }); renderRoutineEdit(); loadActiveRoutineUI(); }
  });
  body.querySelectorAll('[data-re-day]').forEach((box) => box.addEventListener('change', () => {
    const next = [...enabled]; next[Number(box.dataset.reDay)] = box.checked;
    if (!next.some(Boolean)) { box.checked = true; window.JHP.toast('최소 하루는 운동일로 남겨야 해요.'); return; }
    window.JHP.saveRoutineSettings({ dayEnabled: next }); renderRoutineEdit();
  }));
  body.querySelectorAll('[data-re-edit-day]').forEach((button) => button.addEventListener('click', () => openEditor(routine)));
  document.getElementById('re-open-emphasis').addEventListener('click', renderEmphasisEdit);
  document.getElementById('re-open-purpose').addEventListener('click', renderPurposeEdit);
  document.getElementById('re-open-weight').addEventListener('click', renderWeightEdit);
  document.getElementById('re-open-cycle').addEventListener('click', renderCycleEdit);
  document.getElementById('re-release').addEventListener('click', stopActiveRoutine);
  document.getElementById('re-delete').addEventListener('click', deleteActiveRoutine);
}

function editSubHeader(title) {
  document.getElementById('routine-edit-header').textContent = title;
}
function backToRoutineEdit() { renderRoutineEdit(); }

function renderEmphasisEdit() {
  editSubHeader('신체 부위 강조');
  const settings = window.JHP.getRoutineSettings();
  const selected = settings[editTab];
  const body = document.getElementById('routine-edit-body');
  body.innerHTML = `
    <div class="re-tabs">
      <button type="button" data-re-tab="emphasis" class="${editTab === 'emphasis' ? 'active' : ''}">강조</button>
      <button type="button" data-re-tab="maintain" class="${editTab === 'maintain' ? 'active' : ''}">유지</button>
    </div>
    <h3 class="re-question">어떤 근육을 ${editTab === 'emphasis' ? '강조' : '유지'}할까요?</h3>
    <p class="re-desc">${editTab === 'emphasis' ? '루틴에서 더 많은 볼륨과 자극을 받아요(최대 3개 선택)' : '균형있는 볼륨을 위해 유지 부위도 필요해요(최대 3개 선택)'}</p>
    <div class="re-muscles">${EDIT_MUSCLES.map((muscle) =>
      `<button type="button" data-re-muscle="${esc(muscle)}" class="${selected.includes(muscle) ? 'active' : ''}">${esc(muscle)}</button>`).join('')}</div>
    ${editTab === 'emphasis' ? `<h3 class="re-question">집중 강도를 선택해 주세요</h3>
    <div class="re-options">
      <button type="button" data-re-intensity="moderate" class="${settings.intensity === 'moderate' ? 'active' : ''}">적당히</button>
      <button type="button" data-re-intensity="strong" class="${settings.intensity === 'strong' ? 'active' : ''}">강하게</button>
    </div>` : ''}
    <div class="re-footer">
      <button type="button" id="re-reset" aria-label="초기화">↺</button>
      <button type="button" class="primary-btn" id="re-done">완료</button>
    </div>`;
  body.querySelectorAll('[data-re-tab]').forEach((button) => button.addEventListener('click', () => { editTab = button.dataset.reTab; renderEmphasisEdit(); }));
  body.querySelectorAll('[data-re-muscle]').forEach((button) => button.addEventListener('click', () => {
    const muscle = button.dataset.reMuscle;
    const current = window.JHP.getRoutineSettings();
    let next = current[editTab].includes(muscle)
      ? current[editTab].filter((item) => item !== muscle)
      : [...current[editTab], muscle];
    if (next.length > 3) { window.JHP.toast('최대 3개까지 선택할 수 있어요.'); return; }
    const other = editTab === 'emphasis' ? 'maintain' : 'emphasis';
    window.JHP.saveRoutineSettings({ [editTab]: next, [other]: current[other].filter((item) => item !== muscle) });
    renderEmphasisEdit();
  }));
  body.querySelectorAll('[data-re-intensity]').forEach((button) => button.addEventListener('click', () => {
    window.JHP.saveRoutineSettings({ intensity: button.dataset.reIntensity }); renderEmphasisEdit();
  }));
  document.getElementById('re-reset').addEventListener('click', () => {
    window.JHP.saveRoutineSettings({ emphasis: [], maintain: [] }); renderEmphasisEdit();
  });
  document.getElementById('re-done').addEventListener('click', backToRoutineEdit);
}

function renderPurposeEdit() {
  editSubHeader('운동 목적');
  const settings = window.JHP.getRoutineSettings();
  const body = document.getElementById('routine-edit-body');
  const label = (value) => value <= 25 ? '근비대 중심' : value >= 75 ? '스트렝스 중심' : '균형 잡힌 훈련';
  body.innerHTML = `
    <h3 class="re-question">근비대와 스트렝스,<br>어느쪽을 더 중요하게 생각하시나요?</h3>
    <div class="re-purpose-label" id="re-purpose-label">${label(settings.purpose)}</div>
    <p class="re-desc center">추천은 스트렝스 50 : 근비대 50 [추천]</p>
    <p class="re-desc center" id="re-purpose-ratio">스트렝스 ${settings.purpose} : 근비대 ${100 - settings.purpose}</p>
    <input type="range" id="re-purpose-range" min="0" max="100" step="25" value="${settings.purpose}">
    <div class="re-footer"><button type="button" class="primary-btn full-btn" id="re-done">저장</button></div>`;
  const range = document.getElementById('re-purpose-range');
  range.addEventListener('input', () => {
    document.getElementById('re-purpose-label').textContent = label(Number(range.value));
    document.getElementById('re-purpose-ratio').textContent = `스트렝스 ${range.value} : 근비대 ${100 - range.value}`;
  });
  document.getElementById('re-done').addEventListener('click', () => {
    window.JHP.saveRoutineSettings({ purpose: Number(range.value) });
    window.JHP.saveProfile({ strengthRatio: Number(range.value) });
    backToRoutineEdit();
  });
}

function renderWeightEdit() {
  editSubHeader('중량 선호도');
  const settings = window.JHP.getRoutineSettings();
  const profile = window.JHP.getProfile();
  const options = [['xheavy','초고중량'],['heavy','고중량'],['medium','중간 중량'],['light','저중량'],['xlight','초저중량']];
  const body = document.getElementById('routine-edit-body');
  body.innerHTML = `
    <h3 class="re-question">성별을 선택해 주세요</h3>
    <div class="re-options">
      <button type="button" data-re-gender="male" class="${profile.gender !== 'female' ? 'active' : ''}">남성</button>
      <button type="button" data-re-gender="female" class="${profile.gender === 'female' ? 'active' : ''}">여성</button>
    </div>
    <h3 class="re-question">중량 선호도를 선택해 주세요</h3>
    <div class="re-list">${options.map(([value, text]) =>
      `<button type="button" data-re-weight="${value}" class="${settings.weightPref === value ? 'active' : ''}">${text}${value === 'medium' ? ' [추천]' : ''}</button>`).join('')}</div>
    <p class="re-desc center">잦은 변경은 퍼포먼스 가늠과 정확한 코칭을 방해해요</p>
    <div class="re-footer"><button type="button" class="primary-btn full-btn" id="re-done">저장</button></div>`;
  body.querySelectorAll('[data-re-gender]').forEach((button) => button.addEventListener('click', () => {
    window.JHP.saveProfile({ gender: button.dataset.reGender }); renderWeightEdit();
  }));
  body.querySelectorAll('[data-re-weight]').forEach((button) => button.addEventListener('click', () => {
    window.JHP.saveRoutineSettings({ weightPref: button.dataset.reWeight }); renderWeightEdit();
  }));
  document.getElementById('re-done').addEventListener('click', backToRoutineEdit);
}

function renderCycleEdit() {
  editSubHeader('훈련 주기');
  const settings = window.JHP.getRoutineSettings();
  const options = [[0,'연속 운동 + 디로딩 없음'],[4,'4주 운동 + 1주 디로딩'],[5,'5주 운동 + 1주 디로딩'],[6,'6주 운동 + 1주 디로딩']];
  const body = document.getElementById('routine-edit-body');
  body.innerHTML = `
    <h3 class="re-question">원하는 훈련 주기를 선택하세요</h3>
    <div class="re-list">${options.map(([value, text]) =>
      `<button type="button" data-re-cycle="${value}" class="${settings.cycleWeeks === value ? 'active' : ''}">${text}${value === 5 ? ' [추천]' : ''}</button>`).join('')}</div>
    <div class="re-footer"><button type="button" class="primary-btn full-btn" id="re-done">저장</button></div>`;
  body.querySelectorAll('[data-re-cycle]').forEach((button) => button.addEventListener('click', () => {
    window.JHP.saveRoutineSettings({ cycleWeeks: Number(button.dataset.reCycle) }); renderCycleEdit();
  }));
  document.getElementById('re-done').addEventListener('click', backToRoutineEdit);
}

function stopActiveRoutine() {
  if (!confirm('루틴 사용을 중지할까요? 진행 중인 운동 기록도 함께 정리됩니다.')) return;
  window.JHP.clearActiveRoutine();
  showRoutineView('view-list');
  loadActiveRoutineUI();
  window.JHP.toast('루틴 사용을 중지했어요.');
}
function deleteActiveRoutine() {
  const routine = window.JHP.getActiveRoutine();
  if (!routine) return;
  if (!confirm(routine.custom ? '커스텀 루틴을 삭제할까요?' : '내 루틴에서 삭제하고 사용을 중지할까요?')) return;
  if (routine.custom) window.JHP.deleteCustomRoutine(routine.id);
  else window.JHP.removeFromMyRoutines(routine.id);
  window.JHP.clearActiveRoutine();
  showRoutineView('view-list');
  loadActiveRoutineUI();
  window.JHP.toast('루틴을 삭제했어요.');
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btn-routine-menu')?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!window.JHP.getActiveRoutine()) { window.JHP.toast('사용 중인 루틴이 없습니다.'); return; }
    window.JHP.openBottomSheet('sheet-routine-menu');
  });
  document.getElementById('menu-routine-stop')?.addEventListener('click', () => {
    window.JHP.closeBottomSheet('sheet-routine-menu'); stopActiveRoutine();
  });
  document.getElementById('menu-routine-edit')?.addEventListener('click', () => {
    window.JHP.closeBottomSheet('sheet-routine-menu');
    renderRoutineEdit(); showRoutineView('view-routine-edit');
  });
  document.getElementById('menu-routine-delete')?.addEventListener('click', () => {
    window.JHP.closeBottomSheet('sheet-routine-menu'); deleteActiveRoutine();
  });
  document.getElementById('btn-routine-edit-back')?.addEventListener('click', () => {
    if (document.getElementById('routine-edit-header').textContent !== '루틴 수정') renderRoutineEdit();
    else showRoutineView('view-list');
  });
});
