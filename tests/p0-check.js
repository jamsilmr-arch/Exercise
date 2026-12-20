const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const context = { window: {} };
vm.runInNewContext(read('data.js'), context);

const routineDB = context.window.routineDB;
const requiredRoutines = [
  'rt_captain', 'rt_fashion', 'rt_2_full', 'rt_3_hybrid', 'rt_3_full',
  'rt_4_hybrid', 'rt_4_split', 'rt_5_push_pull', 'rt_5_hybrid',
  'rt_6_push_pull', 'rt_6_body_limb_lower',
  'rt_w_fitness', 'rt_w_hipup', 'rt_w_hiponly'
];
requiredRoutines.forEach((id) => assert.ok(routineDB[id], `${id} 루틴이 필요합니다.`));

Object.values(routineDB).forEach((routine) => {
  assert.equal(
    routine.frequency,
    routine.timeline.filter((item) => item.type === 'workout').length,
    `${routine.id} 빈도가 타임라인과 다릅니다.`
  );
  routine.timeline.filter((item) => item.type === 'workout').forEach((day) => {
    assert.equal(day.count, day.exercises.length, `${routine.id} ${day.label} 종목 수가 다릅니다.`);
    assert.deepEqual(day.texts, day.exercises.map((item) => item.name));
    day.exercises.forEach((exercise) => {
      assert.ok(exercise.name && exercise.muscle && exercise.sets > 0);
    });
  });
});

const day2a = routineDB.rt_captain.timeline.find((item) => item.label === 'Day 2a');
assert.equal(day2a.exercises.length, 6);
assert.equal(day2a.exercises.reduce((sum, item) => sum + item.sets, 0), 21);
assert.equal(context.window.JHP_MUSCLE_GROUPS.flatMap((group) => group.items).length, 16);
assert.deepEqual(Object.keys(context.window.JHP_CONDITION_TEXT), ['1', '2', '3', '4']);

const appFiles = fs.readdirSync(root).filter((name) => /\.(html|js|css|md)$/.test(name));
const combined = appFiles.map(read).join('\n');
const bannedTerm = '\uACFC\uBD80\uD558';
assert.equal(combined.includes(bannedTerm), false, '사용하지 않기로 한 용어가 남아 있습니다.');
assert.equal(/\bRO\b/.test(combined), false, 'RO 표기가 남아 있습니다.');
assert.ok(combined.includes('JHP'), 'JHP 문구가 필요합니다.');

const settings = read('settings.html');
['자주 묻는 질문', '문의하기', '약관 및 정책', '탈퇴하기', '구독'].forEach((label) => {
  assert.equal(settings.includes(label), false, `설정에 제외 영역이 남아 있습니다: ${label}`);
});

['index.html', 'home.html', 'routine.html', 'analysis.html', 'settings.html'].forEach((name) => {
  const html = read(name);
  const initIndex = html.indexOf('firebase-init.js');
  const dataIndex = html.indexOf('data.js');
  const appIndex = html.indexOf('app.js');
  assert.ok(initIndex > -1 && dataIndex > initIndex && appIndex > dataIndex, `${name} 공통 스크립트 순서가 잘못됐습니다.`);
});

assert.ok(read('analysis.html').includes('<script src="analysis.js"></script>'));
assert.equal(read('home.html').includes('min="1" max="4"'), true);

console.log('P0 checks passed');
