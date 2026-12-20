window.activeTab = 'routine';

const esc = (value) => window.JHP.escapeHtml(value);
let editorState = null;
let editorDayIndex = 0;

function routineCard(routine, activeId) {
  return `
    <div class="my-routine-row">
      <strong>${esc(routine.title)}<small>${routine.frequency}회 · ${routine.custom ? '커스텀' : '기본 루틴'}${routine.id === activeId ? ' · 사용중' : ''}</small></strong>
      <button type="button" data-my-action="detail" data-id="${esc(routine.id)}">보기</button>
      ${routine.id !== activeId ? `<button type="button" data-my-action="use" data-id="${esc(routine.id)}">사용</button>` : ''}
      <button type="button" data-my-action="duplicate" data-id="${esc(routine.id)}">복제</button>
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

  if (!routine) {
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
  const myRoutines = window.JHP.getMyRoutineIds()
    .map((id) => window.JHP.getRoutine(id))
    .filter(Boolean);
  document.getElementById('my-routine-list').innerHTML = myRoutines.length
    ? myRoutines.map((item) => routineCard(item, activeId)).join('')
    : '<p class="set-empty">저장한 루틴이 없습니다.</p>';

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
      <button class="secondary-btn" onclick="duplicateViewedRoutine()">복제</button>
      ${data.custom ? '<button class="secondary-btn" onclick="editViewedRoutine()">편집</button>' : ''}
      <button class="primary-btn" onclick="useRoutineNow()">루틴 바로 사용</button>
    </div></div>`;

  document.getElementById('rd-render-area').innerHTML = html;
  showRoutineView('view-detail');
  history.pushState({ view: 'detail' }, '', '#detail');
};

function showRoutineView(viewId) {
  ['view-list', 'view-detail', 'view-editor'].forEach((id) => {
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
  localStorage.setItem('onboardingCompleted', 'true');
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
  document.getElementById('btn-create-custom').addEventListener('click', () => openEditor());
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
  document.getElementById('btn-export-routines').addEventListener('click', () => {
    const routines = window.JHP.getMyRoutineIds().map((id) => window.JHP.getRoutine(id)).filter(Boolean);
    const blob = new Blob([JSON.stringify({ app: 'JHP', type: 'routines', routines }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jhp-routines-${window.JHP.todayKey()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  });
  document.getElementById('import-routines-file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const routines = Array.isArray(data) ? data : data.routines;
      if (!Array.isArray(routines) || !routines.length) throw new Error('가져올 루틴이 없습니다.');
      routines.forEach((routine) => {
        const saved = window.JHP.saveCustomRoutine({
          ...routine,
          id: routine.custom ? routine.id : `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          custom: true,
          chips: [...new Set([...(routine.chips || []), '커스텀'])]
        });
        window.JHP.saveToMyRoutines(saved.id);
      });
      loadActiveRoutineUI();
      window.JHP.toast(`${routines.length}개 루틴을 가져왔어요.`);
    } catch (error) {
      window.JHP.toast(error.message || '루틴 파일을 읽지 못했어요.');
    } finally {
      event.target.value = '';
    }
  });
  document.getElementById('btn-editor-save').addEventListener('click', () => saveEditor(false));
  document.getElementById('btn-editor-use').addEventListener('click', () => saveEditor(true));

  loadActiveRoutineUI();
  await window.JHP.authReady;
  loadActiveRoutineUI();
  if (location.hash === '#custom') openEditor();
});
document.addEventListener('jhp:auth-changed', loadActiveRoutineUI);
document.addEventListener('jhp:data-synced', loadActiveRoutineUI);
