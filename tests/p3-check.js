const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const coaching = require('../coaching.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const record = (repsList, weight = 60) => ({ sets: repsList.map((reps, i) => ({ type: i === 0 ? 'top' : 'main', weight, reps, done: true })) });
// 더블 프로그레션: 전 세트 상한 도달 시에만 +2.5%, 반복 하한 리셋
assert.deepEqual(
  coaching.suggestNextSet(record([12, 12, 12]), '8-12'),
  { weight: 61.5, reps: 8, reason: '지난번 전 세트 상한 도달이라 중량을 2.5% 올리고 반복은 하한부터 다시 시작해요.' }
);
// 한 세트라도 미달이면 중량 유지, 반복 +1
assert.equal(coaching.suggestNextSet(record([12, 11, 10]), '8-12').weight, 60);
assert.equal(coaching.suggestNextSet(record([12, 11, 10]), '8-12').reps, 11);
// 반복 하한 미달이어도 중량 증가 금지, 유지 +1
assert.equal(coaching.suggestNextSet(record([6, 6]), '8-12').weight, 60);
assert.equal(coaching.suggestNextSet(record([6, 6]), '8-12').reps, 7);
// 같은 중량 3회 연속 정체면 -10%
const stalled = [record([10, 9, 8]), record([10, 9, 9]), record([10, 10, 9])];
assert.equal(coaching.suggestNextSet(stalled[0], '8-12', stalled).weight, 54);
// 진전이 있으면 감량하지 않음
const progressing = [record([11, 10, 10]), record([10, 9, 9]), record([9, 9, 8])];
assert.equal(coaching.suggestNextSet(progressing[0], '8-12', progressing).weight, 60);

for (const [file, tokens] of Object.entries({
  'app.js': ['getBodyMetrics', 'saveBodyMetric', 'deleteSession', 'updateSession', 'offline-banner'],
  'home.js': ['suggestNextSet', 'exercisePattern', 'suggestionReason', 'requestWakeLock', 'checkPersonalRecord', 'replace-quick'],
  'analysis.js': ['data-delete-session', 'data-edit-session', 'weeklySessionGoal', 'getBodyMetrics'],
  'settings.js': ['btn-reset-data', 'btn-faq'],
  'style.css': ['prefers-reduced-motion', ':focus-visible'],
})) {
  const content = read(file);
  tokens.forEach((token) => assert.ok(content.includes(token), `${file} missing ${token}`));
}

// 회귀: 탑 세트 행은 삭제 버튼이 없으므로 바인딩이 예외를 던지면 안 됨
assert.ok(read('home.js').includes("querySelector('[data-action=\"delete\"]')?.addEventListener"));
// 회귀: 이어하기 시 타이머 재개
assert.ok(read('home.js').includes('if (!draft.runningSince) { draft.runningSince = Date.now(); saveDraft(); }'));
// 회귀: 운동 목록 카드에 종목명 표시
assert.ok(read('home.js').includes('<strong>${escapeHtml(exercise.name)}</strong>'));
// 정리: 제거된 기능·죽은 코드가 되살아나지 않게 고정
const allCode = ['app.js','home.js','home.html','settings.js','settings.html','onboarding.js','routine.js','analysis.js','analysis.html','coaching.js','style.css'].map(read).join('\n');
for (const gone of ['중량 선호도','cardio-banner','report-card','btn-rir-guide','btn-warmup-guide','warmup-default','btn-deleted-exercises','view-coaching','exportCsv','plateBreakdown','formCues','lastReminderDate','light-theme','view-analysis-volume','view-analysis-growth']) {
  assert.ok(!allCode.includes(gone), `removed token still present: ${gone}`);
}
assert.equal((read('settings.html').match(/faq-item/g) || []).length, 32);
assert.ok(read('settings.html').includes('설문 질문을 건너뛸 수 있나요?'));
assert.ok(read('settings.html').includes('나중에 설정하기로 건너뛸 수 있습니다'));
console.log('P3 checks passed');
