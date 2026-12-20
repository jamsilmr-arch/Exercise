const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const coaching = require('../coaching.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const exercises = [
  { name: '벤치 프레스', muscle: '가슴' },
  { name: '바벨 프리처 컬', muscle: '이두근' }
];
assert.deepEqual(coaching.readinessAdjustments(3, ['가슴'], exercises), []);
assert.equal(coaching.readinessAdjustments(2, ['가슴'], exercises)[0].muscle, '가슴');
assert.equal(coaching.readinessAdjustments(1, [], exercises).length, 2);

const plates = coaching.plateBreakdown(100, 20);
assert.equal(plates.perSideKg, 40);
assert.deepEqual(plates.plates, [{ plate: 25, count: 1 }, { plate: 15, count: 1 }]);

function session(id, weight, reps) {
  return {
    id,
    conditionScore: 3,
    soreness: [],
    exercises: [{ name: '벤치 프레스', muscle: '가슴', sets: [{ type: 'top', done: true, weight, reps }] }]
  };
}
const improved = coaching.buildCoaching(session('now', 62.5, 10), [session('before', 60, 10)])[0];
assert.equal(improved.suggestedWeightDeltaPercent, 2.5);

for (const [file, tokens] of Object.entries({
  'app.js': ['startNextBlock', 'exportData', 'importData', 'resetLocalData', 'serviceWorker'],
  'home.js': ['readinessAdjustments', 'data-delete-exercise', 'data-restore-exercise', 'actualRir', 'openPlateCalculator', 'adjustRestTimer'],
  'analysis.js': ['renderInsights', 'weeklyVolume', 'exportCsv'],
  'settings.js': ['btn-export-data', 'import-data-file', 'btn-reset-data'],
  'routine.js': ['btn-export-routines', 'import-routines-file']
})) {
  const content = read(file);
  tokens.forEach((token) => assert.ok(content.includes(token), `${file} missing ${token}`));
}

for (const file of ['index.html', 'home.html', 'routine.html', 'analysis.html', 'settings.html']) {
  assert.ok(read(file).includes('manifest.webmanifest'), `${file} missing manifest`);
}
assert.ok(read('service-worker.js').includes("CACHE_NAME = 'jhp-v2'"));
assert.equal(JSON.parse(read('manifest.webmanifest')).short_name, 'JHP');

console.log('P2 checks passed');
