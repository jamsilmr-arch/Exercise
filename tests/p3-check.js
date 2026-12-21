const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const coaching = require('../coaching.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

assert.deepEqual(
  coaching.suggestNextSet({ weight: 60, reps: 12, actualRir: 1 }, '8-12'),
  { weight: 61.5, reps: 8, reason: '목표 횟수 상단에 도달해 중량을 약 2.5% 올렸어요.' }
);
assert.equal(coaching.suggestNextSet({ weight: 60, reps: 6 }, '8-12').weight, 57);
assert.equal(coaching.suggestNextSet({ weight: 60, reps: 10 }, '8-12').reps, 11);
assert.ok(coaching.formCues({ name: '벤치 프레스', muscle: '가슴' }).length >= 3);
assert.ok(coaching.formCues({ name: '스쿼트', muscle: '대퇴사두' })[0].includes('발 전체'));

for (const [file, tokens] of Object.entries({
  'app.js': ['getBodyMetrics', 'saveBodyMetric', 'deleteSession', 'updateSession', 'applyTheme', 'offline-banner'],
  'home.js': ['suggestNextSet', 'exercisePattern', 'checkReminder', 'suggestionReason'],
  'analysis.js': ['data-delete-session', 'data-edit-session', 'weeklySessionGoal', 'getBodyMetrics'],
  'settings.js': ['btn-body-metric', 'weekly-goal', 'theme-select', 'btn-reminder'],
  'style.css': ['prefers-reduced-motion', 'light-theme', ':focus-visible'],
})) {
  const content = read(file);
  tokens.forEach((token) => assert.ok(content.includes(token), `${file} missing ${token}`));
}

console.log('P3 checks passed');
