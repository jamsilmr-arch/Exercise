const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const coaching = require('../coaching.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function session(id, weight, reps, conditionScore = 3, soreness = []) {
  return {
    id,
    conditionScore,
    soreness,
    exercises: [
      {
        name: '바벨 프리처 컬',
        muscle: '이두근',
        sets: [{ type: 'top', done: true, weight, reps }]
      },
      {
        name: '덤벨 레터럴 레이즈',
        muscle: '어깨(전/측면)',
        sets: [{ type: 'top', done: true, weight: 10, reps: 12 }]
      }
    ]
  };
}

const previous = session('previous', 20, 10);
const declined = session('current', 18, 8);
const cards = coaching.buildCoaching(declined, [previous]);
assert.equal(cards.find((item) => item.muscle === '이두근').action, 'reduce');
assert.equal(cards.find((item) => item.muscle === '이두근').setDelta, -1);
assert.equal(cards.find((item) => item.muscle === '이두근').rirDelta, 1);
assert.equal(cards.find((item) => item.muscle === '어깨(전/측면)').action, 'maintain');
assert.equal(coaching.adjustmentsFromCoaching(cards).length, 1);
assert.deepEqual(coaching.buildCoaching(previous, []), []);
assert.deepEqual(coaching.buildCoaching(declined, [previous], { enabled: false }), []);

const app = read('app.js');
for (const token of [
  'getCustomRoutines',
  'saveCustomRoutine',
  'duplicateRoutine',
  'getMyRoutineIds',
  'getExerciseCatalog',
  'getCoachingAdjustments',
  'weightToDisplay',
  'weightFromDisplay'
]) assert.ok(app.includes(token), `app.js missing ${token}`);

const home = read('home.js');
for (const token of ['openReplaceSheet', 'toggleSuperset', 'addDropSet', 'renderCoaching', 'exercise-memo']) {
  assert.ok(home.includes(token), `home.js missing ${token}`);
}

const routine = read('routine.js');
for (const token of ['openEditor', 'collectEditorRoutine', 'saveRoutineOnly', 'duplicateViewedRoutine']) {
  assert.ok(routine.includes(token), `routine.js missing ${token}`);
}
assert.ok(!routine.includes('window.JHP.setActiveRoutine(rtId);\n  loadActiveRoutineUI();\n  window.closeDetail();'));

const settingsHtml = read('settings.html');
for (const token of ['weight-unit', 'warmup-default', 'btn-coaching']) {
  assert.ok(settingsHtml.includes(token), `settings.html missing ${token}`);
}

const analysis = read('analysis.js');
for (const token of ['periodDays', 'selectedMuscle', "get('exercise')"]) {
  assert.ok(analysis.includes(token), `analysis.js missing ${token}`);
}

for (const file of ['index.html', 'home.html', 'routine.html', 'analysis.html', 'settings.html']) {
  const html = read(file);
  assert.ok(html.indexOf('coaching.js') < html.indexOf('app.js'), `${file} script order`);
}

const rules = read('firestore.rules');
assert.ok(rules.includes('request.auth.uid == userId'));

console.log('P1 checks passed');
