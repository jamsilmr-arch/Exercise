const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const app = read('app.js');
assert.ok(app.includes('scheduleCloudSave'));
assert.ok(app.includes('resetAccountData'));
assert.ok(app.includes('accountEmail'));
assert.ok(app.includes('lastLoginAt'));
assert.ok(app.includes('jhp-guest-state'));
assert.ok(read('index.html').includes('btn-login-guest'));
assert.ok(read('onboarding.js').includes('jhp-guest-notice-seen'));
assert.ok(!read('index.html').includes('btn-skip-login'));
assert.ok(read('onboarding.js').includes('signInWithRedirect'));
assert.ok(!read('settings.html').includes('JSON 파일'));
assert.ok(!read('routine.html').includes('JSON 내보내기'));
for (const page of ['index.html','home.html','routine.html','analysis.html','settings.html']) {
  const html = read(page);
  assert.ok(html.includes('apple-touch-icon'), page);
  assert.ok(html.includes('apple-mobile-web-app-capable'), page);
}
const manifest = JSON.parse(read('manifest.webmanifest'));
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.icons[0].sizes, '512x512');
assert.ok(read('icon.svg').includes('data:image/png;base64,'));
assert.ok(read('service-worker.js').includes("CACHE_NAME = 'jhp-v137'"));
console.log('P4 checks passed');

const swVersion = read('service-worker.js').match(/jhp-v(\d+)/)[1];
assert.ok(read('app.js').includes(`const APP_VERSION = ${swVersion};`), 'app APP_VERSION must match service worker cache version');
// 모든 페이지의 로컬 CSS/JS 자산 쿼리가 버전과 같아야 옛 파일이 캐시에 남지 않는다.
for (const page of ['index.html','home.html','routine.html','analysis.html','diet.html','settings.html']) {
  const html = read(page);
  const assets = [...html.matchAll(/(?:src|href)="([a-z-]+\.(?:js|css))(\?v=\d+)?"/g)];
  assert.ok(assets.length > 0, page);
  for (const [, file, query] of assets) {
    assert.equal(query, `?v=${swVersion}`, `${page} ${file} asset query must match version`);
  }
}
// 강제 자동 업데이트: 감지·안전 시점·저장 확인·루프 방지
const appJs = read('app.js');
for (const token of ['autoCheckForUpdate', 'isUpdateSafe', 'ensureSavedBeforeUpdate', 'jhp-update-attempt', 'setInterval(autoCheckForUpdate']) {
  assert.ok(appJs.includes(token), `auto update token missing: ${token}`);
}
assert.ok(!read('settings.html').includes('btn-version'), 'manual version button must be removed');
assert.ok(!read('settings.js').includes('checkAppVersion'), 'manual version check code must be removed');
assert.ok(read('style.css').includes('@media (max-width: 600px)'), 'mobile full-width layout media query exists');
assert.ok(read('style.css').includes('padding-left: 16px !important'), 'mobile side padding is 16px');
// 카드형 팝업 통일: 브라우저 기본 confirm/alert/prompt 사용 금지
for (const file of ['app.js','home.js','routine.js','settings.js','analysis.js','onboarding.js','diet.js']) {
  const src = read(file);
  assert.ok(!/(^|[^A-Za-z])(confirm|alert|prompt)\(/.test(src), `${file} must not use native dialogs`);
}
assert.ok(read('app.js').includes('confirmDialog'), 'shared confirm dialog exists');
assert.ok(read('home.js').includes('종목을 삭제할까요?'), 'exercise delete confirm exists');
assert.ok(read('home.js').includes('restore-exercise-btn'), 'restore button design exists');
assert.ok(read('style.css').includes('.jhp-dialog-overlay'), 'dialog styles exist');
assert.ok(!read('style.css').includes('overscroll-behavior'), 'pull-to-refresh block reverted');
assert.ok(!read('style.css').includes('repeating-linear-gradient'), 'splash vertical line pattern removed');
assert.ok(read('style.css').includes('.calendar-head button { display: grid; place-items: center;'), 'calendar month buttons vertically centered');
assert.ok(read('onboarding.js').includes('wizardGroups'), 'onboarding grouped into screens');
assert.ok(read('onboarding.js').includes('나중에 설정하기'), 'optional onboarding skip exists');
assert.ok(read('onboarding.js').includes('wizardOptionalDefaults'), 'optional defaults defined');
for (const token of ['.plan-badge-carbs{background:#F6CDD0;color:#8E2434}', '.plan-badge-protein{background:#C40812;color:#fff}', '.plan-macro-bar span{background:#E88A90}']) assert.ok(read('style.css').includes(token), `macro color A token missing: ${token}`);
assert.ok(!read('diet.html').includes('data-diet-mode'), 'diet mode chips removed from diet tab');
assert.ok(read('settings.html').includes('data-setting-diet-mode'), 'diet mode in settings');
assert.ok(!read('analysis.html').includes('analysis-block'), 'analysis block card removed');
assert.ok(!read('home.html').includes('block-progress-card'), 'home block card removed');
assert.ok(!read('home.html').includes('맞춤 루틴 만들기'), 'custom routine button removed');
assert.ok(read('diet.html').includes('mealprep-card'), 'mealprep section exists');
assert.ok(read('diet.js').includes('renderMealprep'), 'mealprep render exists');
assert.ok(read('diet.html').includes('식단을 불러오는 중'), 'diet loading text exists');
// 바텀시트 상단 고정: 타이틀·닫기 버튼 sticky
assert.ok(read('style.css').includes('.sheet-head { position: sticky;'), 'sheet header must be sticky');
assert.ok(read('style.css').includes('.sheet-close { flex-shrink: 0; width: 36px; height: 36px;'), 'sheet close button is circular');

assert.ok(read('home.html').includes('home-routine-change-btn'), 'home routine change button exists');
assert.ok(read('home.html').includes(">루틴 변경</button>"), 'home routine change label exists');
assert.ok(!read('home.html').includes('분석 보기'), 'analysis button must not be added');

assert.ok(read('home.html').includes('home-purpose-range'), 'home purpose slider exists');
assert.ok(read('home.html').includes('운동 목적'), 'home purpose title exists');
assert.ok(read('home.js').includes('saveRoutineSettings({ purpose: strength })'), 'home slider shares purpose value');
assert.ok(!read('home.html').includes('home-ratio-blocks'), 'old ratio blocks removed');

assert.ok(read('settings.js').includes('diet-recommend-badge'), 'diet recommend badge exists');
assert.ok(!read('settings.js').includes('[추천]'), 'diet recommend bracket label removed');
assert.ok(read('settings.html').includes('>체중 유지</button>'), 'maintain label shortened');
assert.ok(read('style.css').includes('.diet-mode-chips button.active{background:#E50914'), 'diet selected button is red');

assert.ok(read('app.js').includes('jhp-account-cache'), 'account cache exists');
assert.ok(read('app.js').includes('hasCachedData'), 'cache-first flag exposed');
assert.ok(read('home.js').includes('homeDataLoaded = window.JHP.hasCachedData'), 'home renders cache first');
assert.ok(read('diet.js').includes('dietDataLoaded = window.JHP.hasCachedData'), 'diet renders cache first');
assert.ok(read('routine.js').includes('routineDataLoaded = window.JHP.hasCachedData'), 'routine renders cache first');

assert.ok(read('diet.html').includes('btn-mealprep-ingredients'), 'mealprep ingredient button exists');
assert.ok(read('diet.js').includes('mealprepIngredients'), 'mealprep ingredient selection saved');
assert.ok(read('diet.js').includes('PROTEIN_INGREDIENTS'), 'mealprep protein options exist');
assert.ok(read('app.js').includes("'mealprepIngredients'"), 'mealprep ingredients sync to account');
assert.ok(read('diet.js').includes("wrap.querySelectorAll('[data-mealprep-slot]')"), 'mealprep chips bound directly per slot');
// 재료 교체 슬롯별 시뮬레이션: 아침·점심/저녁 전 슬롯이 각각 적용되는지 검증
{
  const src = read('diet.js');
  let saved = {};
  global.window = { JHP: { readState: (k, d) => (k in saved ? saved[k] : d) } };
  const planFn = eval(src.slice(src.indexOf('const MEALPREP_BASE'), src.indexOf('function renderMealprepIngredientGroups')) + '\nmealprepPlan;');
  const goal = { protein: 142, carbs: 364 };
  let d = planFn(goal);
  assert.equal(d.proteinMain.label, '닭가슴살'); assert.equal(d.proteinDinner.label, '소고기');
  saved = { mealprepIngredients: { proteinMain: 'salmon', carbMain: 'pasta' } };
  d = planFn(goal);
  assert.equal(d.proteinMain.label, '연어', 'breakfast/lunch protein slot applies');
  assert.equal(d.carbMain.label, '파스타(건조)', 'breakfast/lunch carb slot applies');
  assert.equal(d.proteinDinner.label, '소고기', 'dinner unchanged by main slot');
  saved = { mealprepIngredients: { proteinDinner: 'duck', carbDinner: 'friedRice' } };
  d = planFn(goal);
  assert.equal(d.proteinDinner.label, '오리고기', 'dinner protein slot applies');
  assert.equal(d.carbDinner.label, '볶음밥', 'dinner carb slot applies');
  assert.equal(d.proteinMain.label, '닭가슴살', 'main unchanged by dinner slot');
  delete global.window;
}

assert.ok(read('diet.js').includes('오리고기') && read('diet.js').includes('닭다리살'), 'duck and chicken thigh options exist');
assert.ok(!read('diet.js').includes('새우'), 'shrimp must not be added');

assert.ok(read('diet.js').includes('볶음밥') && read('diet.js').includes('파스타(건조)'), 'pasta and fried rice options exist');
assert.ok(!read('diet.js').includes('오트밀') && !read('diet.js').includes('감자'), 'oatmeal and potato must not be added');

assert.ok(read('style.css').includes('.mealprep-swap-btn{padding:7px 13px;border-radius:999px;border:none'), 'mealprep swap button has no border');
assert.ok(read('routine.js').includes('rd-notice-box'), 'routine once-a-week notice box exists');

assert.ok(read('style.css').includes('#view-settings{padding:0 0'), 'settings top spacing matches other tabs');

assert.ok(read('home.html').includes('home-purpose-badge'), 'purpose recommend badge exists');
assert.ok(read('home.js').includes('recommendedStrength'), 'purpose recommendation by diet mode');
assert.ok(read('style.css').includes('.purpose-recommend-badge{display:inline-block;margin-left:8px;background:#FBE3E4;color:#C40812'), 'purpose badge light red');

assert.ok(read('onboarding.js').includes('home-purpose onboarding-purpose'), 'onboarding purpose slider matches home design');
assert.ok(read('onboarding.js').includes('purpose-recommend-badge'), 'onboarding purpose recommend badge exists');
assert.ok(read('onboarding.js').includes('recommendedPurposeStrength'), 'onboarding recommendation by diet direction');
assert.ok(read('onboarding.js').includes('min="0" max="100" step="25"'), 'onboarding slider steps 0/25/50/75/100');
assert.ok(!read('onboarding.js').includes('← 근비대'), 'old onboarding slider labels removed');
assert.ok(!read('onboarding.js').includes('근비대 집중'), 'old onboarding slider titles removed');

assert.ok(read('style.css').includes('.workout-header{position:sticky;top:0'), 'workout header sticky');
assert.ok(read('style.css').includes('.complete-workout-btn{margin-top:auto}'), 'complete button pinned to bottom');
assert.ok(read('style.css').includes('overflow-x:clip'), 'sticky-safe overflow');

assert.ok(read('style.css').includes('.set-pill.warmup-pill{background:#F3EAD9;color:#1A1512}'), 'warmup pill cream');
assert.ok(read('style.css').includes('.set-pill.main-pill{background:#FBE3E4;color:#C40812}'), 'main pill light red');
assert.ok(!read('style.css').includes('#2f6fed') && !read('style.css').includes('#7c4dff'), 'no blue purple leftovers');

assert.ok(read('style.css').includes('.set-rir{display:block;width:48px;text-align:center'), 'RIR centered fixed width');

assert.ok(read('home.js').includes('aria-label="세트 삭제">삭제</button>'), 'set delete button label');
assert.ok(read('home.js').includes('data-delete-exercise'), 'exercise card delete kept');
assert.ok(read('style.css').includes('.set-delete{width:56px;min-width:56px;height:40px'), 'set delete pill size');
assert.ok(read('style.css').includes('background:#E50914;color:#fff;font-size:13px;font-weight:800;white-space:nowrap'), 'set delete red nowrap');
assert.ok(read('style.css').includes('.set-row label span{white-space:nowrap}'), 'weight reps labels nowrap');
assert.ok(read('style.css').includes('.set-rir{display:flex;align-items:center;justify-content:center;height:44px'), 'RIR vertically centered on input');

assert.ok(read('home.html').includes('sheet-superset'), 'superset sheet exists');
assert.ok(read('home.js').includes('openSupersetSheet'), 'superset partner selection exists');
assert.ok(read('home.js').includes('isSupersetEligible'), 'superset eligibility check exists');
assert.ok(read('home.js').includes("disabled aria-disabled"), 'ineligible superset partner disabled');
assert.ok(read('home.js').includes('jhp-current-exercise'), 'current exercise persisted');
assert.ok(read('home.js').includes('restoreExerciseView'), 'exercise view restored on refresh');
assert.ok(read('style.css').includes('.superset-row:disabled'), 'superset disabled style');
assert.ok(read('home.js').includes('원암|한팔|싱글'), 'unilateral superset ineligible');

assert.ok(read('app.js').includes("window.addEventListener('popstate'"), 'back navigation popstate handler');
assert.ok(read('app.js').includes('jhpSheet'), 'bottom sheet history state');
assert.ok(read('app.js').includes('jhpDialog'), 'dialog history state');
assert.ok(read('app.js').includes('function goBack'), 'goBack helper exists');
assert.ok(read('home.js').includes("goBack('view-workout')"), 'exercise back uses history');
assert.ok(read('home.js').includes('jhp:view-pop'), 'home re-renders on back navigation');
assert.ok(read('routine.js').includes('#routine-edit'), 'routine edit history entry');
assert.ok(read('app.js').includes('jhpHomeExitGuard'), 'home exit guard history state');
assert.ok(read('app.js').includes("confirmDialog('앱을 종료할까요?', '', '종료')"), 'home exit confirm popup without saved message');
assert.ok(!read('app.js').includes('기록은 저장되어 있습니다'), 'exit popup has no saved message');

assert.ok(!read('routine.html').includes('section-custom'), 'custom routine section removed');
assert.ok(!read('routine.html').includes('custom-routine-list'), 'custom routine list removed');
assert.ok(!read('routine.js').includes("getElementById('custom-routine-list')"), 'custom routine render removed');

assert.ok(read('style.css').includes('.top-nav-bar{position:sticky;top:0'), 'routine/detail header sticky');
assert.ok(!read('style.css').includes('.top-nav-bar.center-logo { justify-content: center; position: relative; }'), 'center-logo must not override sticky');

assert.ok(read('style.css').includes('.tw-stat-icon{display:grid;place-items:center;width:64px;height:64px;margin:0 auto 8px;border-radius:50%;background:#E50914;color:#fff}'), 'home stat icons red circle white (A안)');
assert.ok(read('home.html').includes('M4 20V10M10 20V4M16 20v-8M22 20H2'), 'home sets bar chart icon');

// 헤더 운동 시간 삭제: 표시·일시정지·초기화 버튼 없음, 휴식 타이머 유지
for (const gone of ['workout-timer','exercise-timer','btn-timer-toggle','btn-timer-reset']) {
  assert.ok(!read('home.html').includes(gone), `header timer removed: ${gone}`);
  assert.ok(!read('home.js').includes(gone), `header timer code removed: ${gone}`);
}
assert.ok(!read('style.css').includes('.workout-timer'), 'header timer style removed');
assert.ok(read('home.html').includes('rest-banner'), 'rest timer banner kept');
assert.ok(read('settings.html').includes('휴식 타이머는 어떻게 동작하나요?'), 'rest timer FAQ kept');

assert.ok(read('home.html').includes('남은 휴식 시간'));
assert.ok(read('home.html').includes('휴식완료'));
assert.ok(!read('home.html').includes('휴식 중'));
assert.ok(!read('home.html').includes('>건너뛰기</button>'), 'rest timer skip label removed');
assert.ok(!read('home.js').includes('data-rest-adjust'));
assert.ok(!read('home.html').includes('30초'));
assert.ok(read('home.js').includes("view: 'workout'"));
assert.ok(read('home.js').includes('rememberWorkoutView'));

// 근력운동 직후 유산소 추천 (v128)
assert.ok(read('home.html').includes('view-cardio'), 'cardio view exists');
assert.ok(read('home.html').includes('근력운동 직후 유산소'), 'cardio title exists');
assert.ok(read('home.html').includes('btn-cardio-start'), 'cardio start button exists');
assert.ok(read('home.html').includes('오늘은 건너뛰기'), 'cardio skip button exists');
assert.ok(read('home.js').includes('CARDIO_MINUTES = { diet: 20, maintain: 15, lean: 15, bulk: 10 }'), 'cardio minutes by diet mode');
assert.ok(read('home.js').includes('LOWER_BODY_MUSCLES'), 'lower body detection exists');
assert.ok(read('home.js').includes('Math.ceil(base / 2)'), 'lower body day halves cardio');
assert.ok(read('home.js').includes("$('#btn-complete-workout')?.addEventListener('click', completeWorkout)"), 'complete button bound');
assert.ok(read('home.js').includes("switchView('view-cardio')"), 'summary leads to cardio');
assert.ok(read('home.js').includes("switchView('view-feedback')"), 'cardio leads to feedback');
assert.ok(read('settings.html').includes('근력운동 직후 유산소는 몇 분이 추천되나요?'), 'cardio FAQ exists');
assert.ok(read('style.css').includes('.cardio-card'), 'cardio styles exist');

// 식단 플랜 (v129): 기존 식단 메뉴 유지 + 카드/시트 추가
assert.ok(read('diet.html').includes('오늘의 영양 섭취량'), 'diet dashboard exists');
assert.ok(read('diet.html').includes('목표 관리'), 'goal management exists');
assert.ok(read('diet.html').includes('영양 통계'), 'nutrition stats exists');
assert.ok(read('diet.html').includes('diet-plan-sheet'), 'plan wizard sheet exists');
assert.ok(read('diet.html').includes('mealprep-card'), 'existing mealprep menu kept');
assert.ok(read('diet.html').includes('btn-diet-open'), 'existing diet record menu kept');
assert.ok(read('diet.js').includes('ACTIVITY_LEVELS'), 'activity levels exist');
assert.ok(read('diet.js').includes('factor: 1.55'), 'moderate activity factor');
assert.ok(read('diet.js').includes('PROTEIN_LEVELS'), 'protein levels exist');
assert.ok(read('diet.js').includes('perKg: 2.0'), 'standard protein 2.0g/kg');
assert.ok(read('diet.js').includes('fatRatio'), 'fat ratio slider state');
assert.ok(read('diet.js').includes('RATE_RULES'), 'rate rules exist');
assert.ok(read('diet.js').includes('recommended: 1.0'), 'lean recommended rate 1.0%');
assert.ok(read('diet.js').includes('이 식단 플랜 사용하기'), 'plan summary button');
assert.ok(read('diet.js').includes('식단 순응도'), 'compliance chart');
assert.ok(read('diet.js').includes('weeklyAdjustment'), 'weekly adjustment exists');
assert.ok(read('diet.js').includes('새로운 식단 목표'), 'adjustment card');
assert.ok(read('app.js').includes("'dietPlan'"), 'dietPlan is an account field');
assert.ok(read('settings.html').includes('칼로리 자동 조정은 어떻게 동작하나요?'), 'adjustment FAQ');
assert.ok(read('style.css').includes('.plan-card'), 'plan styles exist');

// 지난 기록 표시 (v133): 표시 전용, 복사 버튼 없음
assert.ok(read('home.js').includes('previousRecordHtml'), 'previous record renderer exists');
assert.ok(read('home.js').includes('지난 기록${dateText'), 'previous record title with date');
assert.ok(read('home.js').includes("set.done && Number(set.reps) > 0"), 'only completed sets shown');
assert.ok(read('home.js').includes('previous-record-row'), 'previous record rows exist');
assert.ok(!read('home.js').includes('지난 세트 그대로 복사'), 'no copy button');
assert.ok(!read('home.js').includes('previousTopText'), 'old one-line previous text replaced');
assert.ok(read('style.css').includes('.previous-record-row.is-top{background:#FBE3E4;border-color:#E50914}'), 'top set row highlighted');
assert.ok(read('settings.html').includes('지난 기록은 어디서 볼 수 있나요?'), 'previous record FAQ exists');

// 인클라인 걷기 추천 (v133)
assert.ok(read('home.html').includes('인클라인 걷기'), 'incline walk title exists');
assert.ok(read('home.html').includes('id="cardio-type-chips"'), 'cardio type chips exist');
assert.ok(read('home.html').includes('id="cardio-stat1-value"'), 'cardio stat exists');
assert.ok(read('home.html').includes('손잡이를 잡으면 효과가 줄어드니 가볍게만 짚어주세요'), 'incline guide text');
assert.ok(read('home.js').includes("lower: [['경사도', '6%'], ['속도', '4.5km/h']]"), 'lower body incline');
assert.ok(read('home.js').includes("beginner: [['경사도', '8%'], ['속도', '4.5km/h']]"), 'beginner incline');
assert.ok(read('home.js').includes("default: [['경사도', '10%'], ['속도', '5.0km/h']]"), 'default incline');
assert.ok(read('style.css').includes('.cardio-stat.is-accent{background:#FBE3E4;border-color:#E50914}'), 'accent stat style');
assert.ok(read('settings.html').includes('경사 10%·5.0km/h'), 'incline FAQ exists');

// 유산소 종류 선택 (v134): 4종만, 로잉·일립티컬 제외
assert.ok(read('home.js').includes('CARDIO_TYPES'), 'cardio types exist');
for (const label of ['인클라인 걷기', '러닝', '사이클', '천국의 계단']) {
  assert.ok(read('home.js').includes(`label: '${label}'`), `cardio type ${label}`);
}
assert.ok(!read('home.js').includes('로잉'), 'rowing excluded');
assert.ok(!read('home.js').includes('일립티컬'), 'elliptical excluded');
assert.ok(read('home.js').includes("'8.0km/h'"), 'running speed');
assert.ok(read('home.js').includes("'80rpm'"), 'cycle cadence');
assert.ok(read('home.js').includes("'6단계'"), 'stairs level');
assert.ok(read('style.css').includes('.cardio-type-chips button.active'), 'chip active style');

// 유산소 타이머 시작·종료 (v134)
assert.ok(read('home.html').includes('남은 시간'), 'cardio remaining label');
assert.ok(read('home.html').includes('id="btn-cardio-pause"'), 'cardio pause button');
assert.ok(read('home.html').includes('id="btn-cardio-end"'), 'cardio end button');
assert.ok(read('home.html').includes('>시작하기</button>'), 'cardio start label');
assert.ok(read('home.js').includes('toggleCardioPause'), 'cardio pause toggle');
assert.ok(read('home.js').includes("'재개하기'"), 'cardio resume label');
assert.ok(read('home.js').includes('경과 시간 ${formatTime(cardioElapsedSeconds())}'), 'cardio elapsed display');
assert.ok(read('home.js').includes('updateSession(cardioSessionId'), 'cardio actual time recorded');
assert.ok(read('home.js').includes('finishCardio(true, true)'), 'cardio expiry finish');

// 유산소 시간 추가·조기 종료 안내 (v134)
assert.ok(read('home.html').includes('id="btn-cardio-add1"'), 'cardio +1 button');
assert.ok(read('home.html').includes('id="btn-cardio-add5"'), 'cardio +5 button');
assert.ok(read('home.js').includes('addCardioMinutes(1)'), 'add 1 minute wired');
assert.ok(read('home.js').includes('addCardioMinutes(5)'), 'add 5 minutes wired');
assert.ok(read('home.js').includes('오늘은 여기까지 할까요?'), 'early end popup title');
assert.ok(read('home.js').includes('무리하지 않아도 됩니다'), 'early end popup body');
assert.ok(read('home.js').includes('목표 시간을 채웠어요'), 'goal popup title');
assert.ok(read('home.js').includes("'+5분 더 하기'"), 'goal popup extend button');
assert.ok(read('app.js').includes("cancelText = '취소'"), 'dialog custom cancel text');

// 종목 상세 칩 버튼 4등분 간격 (v136)
assert.ok(read('style.css').includes('.exercise-actions{display:flex;flex-wrap:nowrap;gap:8px'), 'exercise actions nowrap gap');
assert.ok(read('style.css').includes('.exercise-actions button{flex:1 1 0;min-width:0'), 'exercise action chips equal width');

// 종목 교체 검색 스크롤 고정·키보드 대응 (v136)
assert.ok(read('style.css').includes('#sheet-replace .sheet-panel{height:min(88dvh,calc(var(--vvh,100dvh) - 16px))'), 'replace sheet fixed height');
assert.ok(read('style.css').includes('#sheet-replace .replace-list{flex:1;min-height:0;height:auto}'), 'replace list internal scroll');
assert.ok(read('style.css').includes('height: var(--vvh, 100dvh)'), 'sheet container visual viewport height');
assert.ok(read('app.js').includes('syncVisualViewportHeight'), 'visual viewport sync');
assert.ok(read('style.css').includes('.replace-list{height:min(55dvh,480px)'), 'editor catalog fixed height');

// 종목 교체 옵션 문구 (v137)
assert.ok(read('home.html').includes('오늘만 적용'), 'replace scope today label');
assert.ok(read('home.html').includes('다음에도 이 종목으로'), 'replace scope always label');
assert.ok(!read('home.html').includes('오늘만 변경'), 'old today label removed');
assert.ok(!read('home.html').includes('앞으로 계속 변경'), 'old always label removed');
assert.ok(read('settings.html').includes('오늘만 적용과 다음에도 이 종목으로'), 'faq replace wording');
