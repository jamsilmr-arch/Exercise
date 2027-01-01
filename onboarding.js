// ==========================================
// 1. Firebase SDK 초기화 및 글로벌 설정
// ==========================================
// Firebase 초기화는 firebase-init.js에서 공통으로 처리합니다.
const auth = window.auth;
const db = window.db;
const googleProvider = window.googleProvider;

const urlParams = new URLSearchParams(window.location.search);
const isEditMode = urlParams.get('edit') === 'true';

function switchView(targetId) {
    document.querySelectorAll('.view-container').forEach(view => {
        view.classList.remove('active');
        view.style.display = 'none';
    });
    const targetView = document.getElementById(targetId);
    if(targetView) {
        targetView.classList.add('active');
        targetView.style.display = '';
        window.scrollTo(0, 0);
    }
}

document.querySelectorAll('.view-container').forEach(view => {
    view.style.display = 'none';
    view.classList.remove('active');
});

// ==========================================
// 2. 인증 및 진입 분기 처리
// ==========================================
let authResolved = false;
function showSplashIfLoggedOut() {
    if (!authResolved) switchView('view-splash');
}
if (auth) {
    // 리다이렉트 로그인으로 돌아온 경우 결과를 먼저 확정합니다.
    auth.getRedirectResult().catch((error) => {
        if (error && error.code && error.code !== 'auth/no-auth-event') {
            console.error('Redirect login error:', error);
        }
    });
    auth.onAuthStateChanged(async (user) => {
        authResolved = true;
        if (isEditMode) {
            switchView('view-settings');
            renderWizardStep();
            return;
        }
        if (user) {
            document.querySelector('#view-loading .loading-title').innerText = '계정 정보를 불러오고 있어요';
            document.querySelector('#view-loading .loading-desc').innerText = '잠시만 기다려주세요.';
            switchView('view-loading');
            try {
                const userDoc = await db.collection('users').doc(user.uid).get();
                if (userDoc.exists && userDoc.data().onboardingCompleted) {
                    window.location.replace('home.html');
                } else {
                    switchView('view-settings');
                    renderWizardStep();
                }
            } catch (error) {
                console.error("DB 로드 에러:", error);
                switchView('view-settings');
                renderWizardStep();
            }
        } else {
            switchView('view-splash');
        }
    });
    // 인증 확인이 오래 걸려도 시작 화면에 갇히지 않게 합니다.
    setTimeout(showSplashIfLoggedOut, 6000);
} else switchView('view-splash');

document.getElementById('btn-start-onboarding').addEventListener('click', () => { switchView('view-login'); });

document.getElementById('btn-login-google').addEventListener('click', async () => {
    if (!auth || !googleProvider) { await window.JHP.alertDialog('로그인을 불러오지 못했습니다', '잠시 후 다시 시도해주세요.'); return; }
    const button = document.getElementById('btn-login-google');
    button.disabled = true;
    try {
        await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        // GitHub Pages처럼 authDomain과 다른 도메인에서는 리다이렉트 로그인 결과가
        // 브라우저 저장소 정책 때문에 유실될 수 있어 팝업 방식을 우선 사용합니다.
        await auth.signInWithPopup(googleProvider);
    } catch (error) {
        if (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment') {
            try { await auth.signInWithRedirect(googleProvider); return; }
            catch (redirectError) { error = redirectError; }
        }
        if (error.code === 'auth/unauthorized-domain') {
            await window.JHP.alertDialog('로그인할 수 없어요', 'Firebase Authentication 승인 도메인에 jamsilmr-arch.github.io를 추가해야 로그인할 수 있어요.');
        } else if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
            await window.JHP.alertDialog('로그인 오류', error.message);
        }
    } finally {
        button.disabled = false;
    }
});


function startWizard() {
    switchView('view-settings');
    renderWizardStep();
}

// ==========================================
// 3. 설문(위자드) 데이터 및 렌더링
// ==========================================
const wizardSteps = [
    { type: 'input', title: '체중을 알려주세요', desc: '정확한 중량 추천을 위해 필요해요', value: '', placeholder: '70', unit: 'kg', hint: '체중은 알고리즘이 권장 중량을 계산할 때 사용돼요.' },
    { type: 'input', title: '나이를 알려주세요', desc: '회복 속도와 훈련 강도 설계에 참고해요', value: '', placeholder: '20', unit: '세', hint: '연령에 따른 중추신경계 회복 속도를 반영해요.' },
    { type: 'grid-gender', title: '성별을 선택해주세요', desc: '루틴 구성 방식이 달라져요', options: [{icon:'♂', label:'남성'}, {icon:'♀', label:'여성'}], value: null, hint: '성별에 따라 근육 발달 속도와 권장 볼륨이 달라져요.' },
    { type: 'input', title: '현재 체지방을\n알려주세요', desc: '정확하지 않아도 괜찮아요 · 대략적인 수치면 충분해요', value: '', placeholder: '15', unit: '%', hint: '인바디 결과가 있으면 그 수치를 넣어주세요.' },
    { type: 'list', title: '운동 경력을\n알려주세요', desc: '목표 달성 기간 계산에 사용돼요', options: [{title:'초보자', sub:'운동 1-2년'}, {title:'중급자', sub:'운동 3-6년'}, {title:'상급자', sub:'7년 이상'}], value: null, hint: '운동 구력에 맞춰 점진적 성장 사이클이 조정돼요.' },
    { type: 'list', title: '어떤 기구를\n사용할 수 있나요?', desc: '보유한 기구에 맞춰 루틴의 운동을 교체해드려요', options: [{title:'맨몸 운동만 가능해요', sub:'풀업 바 필요'}, {title:'덤벨과 바벨, 기본적인 프리웨이트만 있어요', sub:''}, {title:'덤벨, 바벨, 그리고 기본적인 머신만 있어요', sub:'전형적인 아파트 헬스장'}, {title:'일반적인 헬스장이에요', sub:'프리웨이트, 머신 케이블 기본적인 요소 다 있음'}, {title:'대형 헬스장이에요', sub:'웬만한 머신은 다 있음'}], value: null, hint: '선택하신 환경에 맞춰 대체 가능한 운동을 추천해드려요.' },
    { type: 'grid-num', title: '주당 운동 횟수', desc: '일주일에 몇 번 운동할 수 있나요?', options: [1, 2, 3, 4, 5, 6], value: null, hint: '선택하신 횟수에 맞춰 최적의 분할 루틴을 구성할게요.' },
    { type: 'grid-bool', title: '신체 불균형이 있나요?', desc: '좌우 발달 차이가 있으면 한쪽 운동으로 보완해드려요', options: ['예, 있어요', '아니오'], value: null, hint: '불균형이 있다면 머신이나 덤벨 위주의 편측 운동을 우선해요.' },
    { type: 'slider', title: '근비대 vs 스트렝스,\n어느쪽이 목표인가요?', desc: '', value: 0, hint: '목표에 따라 세트당 반복 횟수(Reps)와 볼륨이 크게 달라져요.' },
    { type: 'multi', title: '강조/유지할 부위가\n있나요?', desc: '균형 잡힌 루틴을 원하면 선택하지 않아도 돼요 · 강조/유지 각 최대 3개', sections: [{id:'emph', name:'강조', color:'purple'}, {id:'maint', name:'유지', color:'green'}], items: ['가슴','어깨(전/측면)','어깨(후면)','등 중/상부','광배근','이두근','삼두근','전완','대퇴사두','햄스트링','둔근','복근','목','기립근','종아리','내전근'], values: [], hint: '선택하신 부위의 세트 수가 우선적으로 배정돼요.' },
];

// 홈 운동 목적 슬라이더와 같은 추천 기준: 식단 방향이 린매스업·벌크업이면 스트렝스 25, 그 외 50.
// 온보딩에서는 앞 단계 체지방으로 추천 식단 방향(20% 이상 다이어트, 12% 미만 벌크업, 그 외 린매스업)을 먼저 본다.
function recommendedPurposeStrength() {
    const bodyFat = Number(wizardSteps[3].value);
    if (Number.isFinite(bodyFat) && bodyFat > 0) return bodyFat >= 20 ? 50 : 25;
    const dietMode = window.JHP ? window.JHP.readState('dietMode', 'lean') : 'lean';
    return (dietMode === 'lean' || dietMode === 'bulk') ? 25 : 50;
}


// 설정에서 수정하러 온 경우 기존 답변을 복원합니다.
(function prefillWizardFromProfile() {
    if (!isEditMode || !window.JHP) return;
    const profile = window.JHP.getProfile();
    if (profile.weight) wizardSteps[0].value = profile.weight;
    if (profile.age) wizardSteps[1].value = profile.age;
    if (profile.gender) wizardSteps[2].value = profile.gender;
    if (profile.bodyFat) wizardSteps[3].value = profile.bodyFat;
    if (profile.experience) wizardSteps[4].value = profile.experience;
    if (profile.equipment) wizardSteps[5].value = profile.equipment;
    if (profile.frequency) wizardSteps[6].value = profile.frequency;
    if (profile.imbalance) wizardSteps[7].value = profile.imbalance;
    if (typeof profile.strengthRatio === 'number') wizardSteps[8].value = Math.round(profile.strengthRatio / 25);
    if (Array.isArray(profile.focusAreas)) wizardSteps[9].values = profile.focusAreas;
})();

let currentWizardStep = 0;

// 질문 10개는 그대로 유지하고 관련 질문 2개씩 한 화면에 묶어 5단계로 진행한다.
const wizardGroups = [
    { title: '기본 정보를 알려주세요', steps: [0, 1] },
    { title: '성별과 체지방을 알려주세요', steps: [2, 3] },
    { title: '운동 환경은 어떤가요?', steps: [4, 5] },
    { title: '운동 계획을 세워볼게요', steps: [6, 7] },
    { title: '목표를 정해주세요', steps: [8, 9] },
];

// 선택 질문은 "나중에 설정하기"로 건너뛸 수 있고 아래 기본값으로 시작한다. 설정에서 언제든 바꿀 수 있다.
// 필수 질문(체중·나이·성별·주당 횟수·운동 목적)은 건너뛰기 불가.
const wizardOptionalDefaults = { 3: '', 4: '중급자', 5: '일반적인 헬스장이에요', 7: '아니오', 9: [] };

function captureWizardInputs() {
    document.querySelectorAll('.wizard-question-block .input-val').forEach((input) => {
        const idx = Number(input.closest('.wizard-question-block').dataset.stepIndex);
        wizardSteps[idx].value = input.value;
    });
}

function renderWizardQuestion(step, idx) {
    let body = '';
    if (step.type === 'input') {
        body = `<div class="input-box"><input type="number" class="input-val" value="${step.value}" placeholder="${step.placeholder}"><span class="input-unit">${step.unit}</span></div>`;
    } else if (step.type === 'list') {
        body = `<div class="list-options">` + step.options.map(opt => `<div class="list-btn ${opt.title === step.value ? 'active' : ''}" data-value="${opt.title}"><div class="list-text-area"><div class="list-title">${opt.title} ${opt.badge ? `<span class="list-badge">${opt.badge}</span>` : ''}</div>${opt.sub ? `<div class="list-sub">${opt.sub}</div>` : ''}</div><div class="radio-circle"></div></div>`).join('') + `</div>`;
    } else if (step.type.startsWith('grid')) {
        const isCol3 = step.type === 'grid-num' ? 'cols-3' : '';
        body = `<div class="grid-options ${isCol3}">` + step.options.map(opt => {
            const val = opt.label || opt; const iconStr = opt.icon ? `<div class="opt-icon">${opt.icon}</div>` : ''; const subStr = step.type === 'grid-num' ? `<span class="opt-sub">회/주</span>` : '';
            return `<div class="opt-btn ${val == step.value ? 'active' : ''}" data-value="${val}">${iconStr}${val}${subStr}</div>`;
        }).join('') + `</div>`;
    } else if (step.type === 'slider') {
        const defaultIdx = typeof step.value === 'number' ? step.value : 0;
        const strength = defaultIdx * 25;
        const hypertrophy = 100 - strength;
        const recommendedStrength = recommendedPurposeStrength();
        body = `<div class="home-purpose onboarding-purpose"><div class="home-purpose-head"><span class="home-purpose-title">운동 목적<span class="purpose-recommend-badge">추천 ${recommendedStrength}:${100 - recommendedStrength}</span></span><span class="home-purpose-text" id="slider-sub">스트렝스 ${strength} · 근비대 ${hypertrophy}</span></div><input type="range" class="home-purpose-range" id="goal-slider" min="0" max="100" step="25" value="${hypertrophy}" style="--purpose-fill:${hypertrophy}%" aria-label="운동 목적 스트렝스 근비대 비율"><div class="home-purpose-labels" aria-hidden="true"><span>스트렝스</span><span>균형</span><span>근비대</span></div></div>`;
    } else if (step.type === 'multi') {
        body = step.sections.map(sec => `<div class="chip-section"><div class="chip-section-title c-${sec.color}">${sec.name}</div><div class="chip-grid">${step.items.map(item => `<div class="chip-btn ${step.values.some(v => v.id === sec.id && v.val === item) ? `active-${sec.color}` : ''}" data-sec="${sec.id}" data-color="${sec.color}" data-val="${item}">${item}</div>`).join('')}</div></div>`).join('');
    }
    return `<section class="wizard-question-block" data-step-index="${idx}">
        <h2 class="wizard-question-title">${step.title.replace(/\\n/g, ' ')}</h2>
        ${step.desc ? `<p class="wizard-question-desc">${step.desc}</p>` : ''}
        ${body}
        <p class="wizard-question-hint">${step.hint}</p>
        ${idx in wizardOptionalDefaults ? `<button type="button" class="wizard-skip-btn ${step.skipped ? 'skipped' : ''}" data-skip-step="${idx}">${step.skipped ? '나중에 설정하기로 했어요' : '나중에 설정하기'}</button>` : ''}
    </section>`;
}

function bindWizardQuestion(step, idx) {
    const block = document.querySelector(`.wizard-question-block[data-step-index="${idx}"]`);
    if (!block) return;
    block.querySelectorAll('.list-btn, .opt-btn').forEach(btn => btn.addEventListener('click', (e) => {
        block.querySelectorAll('.list-btn, .opt-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active'); step.value = e.currentTarget.getAttribute('data-value'); step.skipped = false; const sb = block.querySelector('.wizard-skip-btn'); if (sb) { sb.classList.remove('skipped'); sb.innerText = '나중에 설정하기'; }
    }));
    const skipBtn = block.querySelector('.wizard-skip-btn');
    if (skipBtn) skipBtn.addEventListener('click', () => {
        captureWizardInputs();
        if (idx === 9) step.values = [];
        else step.value = wizardOptionalDefaults[idx];
        step.skipped = true;
        renderWizardStep();
    });
    const slider = block.querySelector('#goal-slider');
    if (slider) slider.addEventListener('input', (e) => {
        const hypertrophyValue = parseInt(e.target.value);
        const strengthValue = 100 - hypertrophyValue;
        step.value = strengthValue / 25;
        e.target.style.setProperty('--purpose-fill', `${hypertrophyValue}%`);
        document.getElementById('slider-sub').innerText = `스트렝스 ${strengthValue} · 근비대 ${hypertrophyValue}`;
    });
    block.querySelectorAll('.chip-btn').forEach(btn => btn.addEventListener('click', (e) => {
        const target = e.currentTarget; const sec = target.getAttribute('data-sec'); const val = target.getAttribute('data-val'); const color = target.getAttribute('data-color');
        const existingIdx = step.values.findIndex(v => v.id === sec && v.val === val);
        if (existingIdx > -1) {
            step.values.splice(existingIdx, 1);
            target.classList.remove(`active-${color}`);
        } else {
            const secValues = step.values.filter(v => v.id === sec);
            if (secValues.length >= 3) { window.JHP.alertDialog('최대 3개까지 선택할 수 있어요', '해당 영역은 최대 3개까지만 선택 가능합니다.'); return; }
            step.values = step.values.filter(v => v.val !== val);
            step.values.push({id: sec, val: val}); step.skipped = false;
            captureWizardInputs();
            renderWizardStep();
        }
    }));
}

function renderWizardStep() {
    const group = wizardGroups[currentWizardStep];
    document.getElementById('q-title').innerText = group.title;
    document.getElementById('q-desc').innerText = '';
    document.getElementById('q-hint').innerText = '두 질문에 답하고 다음을 눌러주세요.';
    document.getElementById('step-counter').innerText = `단계 ${currentWizardStep + 1}/${wizardGroups.length}`;
    document.getElementById('wizard-progress').style.width = `${((currentWizardStep + 1) / wizardGroups.length) * 100}%`;
    const inputArea = document.getElementById('wizard-input-area');
    inputArea.innerHTML = group.steps.map((idx) => renderWizardQuestion(wizardSteps[idx], idx)).join('');
    group.steps.forEach((idx) => bindWizardQuestion(wizardSteps[idx], idx));
    document.getElementById('btn-next-step').innerText = currentWizardStep === wizardGroups.length - 1 ? '루틴 추천받기' : '다음';
    document.getElementById('btn-prev-step').style.opacity = currentWizardStep === 0 ? '0.3' : '1';
    window.scrollTo(0, 0);
}

function validateWizardStep(step) {
    if (step.skipped) return '';
    if (step.type === 'input') {
        const value = Number(step.value);
        if (!Number.isFinite(value) || value <= 0) return '숫자를 입력해주세요.';
        if (step.title.includes('체중') && (value < 30 || value > 250)) return '체중은 30~250kg 범위로 입력해주세요.';
        if (step.title.includes('나이') && (value < 10 || value > 100)) return '나이는 10~100세 범위로 입력해주세요.';
        if (step.title.includes('체지방') && (value < 3 || value > 60)) return '체지방은 3~60% 범위로 입력해주세요.';
        return '';
    }
    if (step.type === 'slider' || step.type === 'multi') return '';
    return step.value === null || step.value === undefined || step.value === '' ? '하나를 선택해주세요.' : '';
}

document.getElementById('btn-next-step').addEventListener('click', () => {
    captureWizardInputs();
    for (const idx of wizardGroups[currentWizardStep].steps) {
        const error = validateWizardStep(wizardSteps[idx]);
        if (error) { window.JHP.alertDialog('입력값을 확인해주세요', error); return; }
    }
    if (currentWizardStep < wizardGroups.length - 1) { currentWizardStep++; renderWizardStep(); }
    else { showLoadingScreen(); }
});

document.getElementById('btn-prev-step').addEventListener('click', () => {
    if (currentWizardStep > 0) {
        captureWizardInputs();
        currentWizardStep--; 
        renderWizardStep(); 
    } else {
        if (isEditMode) window.location.replace('home.html');
        else switchView('view-login');
    }
});

// ==========================================
// 4. 결과 설명 렌더링
// ==========================================
function showLoadingScreen() {
    document.querySelector('#view-loading .loading-title').innerHTML = '맞춤형 루틴을<br>생성하고 있어요';
    document.querySelector('#view-loading .loading-desc').innerHTML = '잠시만 기다려주세요.<br>곧 최적의 루틴 구조를 보여드릴게요.';
    switchView('view-loading');
    setTimeout(() => { startResultExplain(); }, 2500); 
}

const explainData = [
    { icon: '🏋️', title: '운동 종류', desc: "근육을 고르게 키우려면 한 부위도 여러 각도에서 자극해야 해요.\n\n사용자님께 필요한 운동을 부위별로 빠짐없이 배정했어요. 특히 '스트레치'와 '수축'을 강조하는 운동을 골고루 배치해 정체기 없는 성장을 도와요." },
    { icon: '⚖️', title: '중량', desc: "요청하신 <span style='color:#E50914; font-weight:bold;'>중간 중량</span> 기준으로 각 운동의 무게 범위를 잡았어요.\n\n알고리즘이 퍼포먼스 변화에 맞추어 적절히 무게를 변경해줄거예요." },
    { icon: '🔄', title: '횟수', desc: "같은 무게에서 목표 횟수에 도달하면 다음 회차에 무게를 올리는 '더블 프로그레션' 방식으로 횟수와 무게를 함께 늘려가요.\n\n입력하신 체중과 운동 경험을 기반으로 해 <span style='color:#E50914; font-weight:bold;'>가장 적절한 점진적 성장 속도</span>로 코칭해드릴게요." },
    { icon: '⏱️', title: '운동 강도', desc: "사용자님의 특징에 따라 <span style='color:#E50914; font-weight:bold;'>운동 강도 (RPE/RIR)</span>도 적절히 설정했어요.\n\n앱을 사용할 경우 알고리즘이 퍼포먼스 변화와 피로도에 따라 운동 강도를 자동 수정해줍니다." },
    { icon: '📅', title: '운동 주기', desc: `<div class="mock-graph"><svg class="mock-graph-svg" viewBox="0 0 100 30" preserveAspectRatio="none"><defs><linearGradient id="gradPurple" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="rgba(229, 9, 20, 0.4)" /><stop offset="100%" stop-color="rgba(229, 9, 20, 0)" /></linearGradient></defs><polygon points="5,30 15,25 75,5 75,30" fill="url(#gradPurple)"/><path d="M 15,25 Q 45,15 75,5" fill="none" stroke="#E50914" stroke-width="1.5" stroke-linecap="round"/><path d="M 75,5 L 95,20" fill="none" stroke="#8A7D6B" stroke-width="1.5" stroke-dasharray="2,2" stroke-linecap="round"/><circle cx="75" cy="5" r="2" fill="#E50914"/><circle cx="95" cy="20" r="2" fill="#8A7D6B"/></svg><div class="mock-graph-labels"><div class="mgl"><div class="mgl-circ">1</div><span class="mgl-txt">1주</span></div><div class="mgl"><div class="mgl-circ">2</div><span class="mgl-txt">2주</span></div><div class="mgl"><div class="mgl-circ">3</div><span class="mgl-txt">3주</span></div><div class="mgl"><div class="mgl-circ">4</div><span class="mgl-txt">4주</span></div><div class="mgl"><div class="mgl-circ active">5</div><span class="mgl-txt" style="color:#E50914; font-weight:bold;">5주</span></div><div class="mgl"><div class="mgl-circ green">☾</div><span class="mgl-txt green">디로딩</span></div></div></div>최적의 피로 회복과 장기적인 성장을 위해 '5주 운동 + 1주 디로딩'으로 배정했습니다. 체계적인 피로 관리를 통해 정체기 없는 성장을 경험할 수 있습니다.` },
    { icon: '⚖️', title: '근비대 : 스트렝스 비율', desc: "근비대는 볼륨과 자극에 집중, 스트렝스는 중량 증가에 더 집중해요.\n\n사용자님의 목표에 맞춰 <span style='color:#E50914; font-weight:bold;'>목표 비율</span>로 프로그램을 설계했어요." }
];

let currentExplainStep = 0;
function startResultExplain() { switchView('view-result-explain'); currentExplainStep = 0; renderExplainStep(); }

function renderExplainStep() {
    document.getElementById('explain-progress-bar').innerHTML = explainData.map((_, i) => `<div class="r-progress-bar ${i <= currentExplainStep ? 'active' : ''}"></div>`).join('') + `<span class="r-progress-text">${currentExplainStep + 1} / 6</span>`;
    let timelineHtml = '';
    for (let i = 0; i <= currentExplainStep; i++) {
        timelineHtml += `<div class="rt-item ${i === currentExplainStep ? 'active' : ''}"><div class="rt-icon-wrap">${explainData[i].icon}</div><div class="rt-text">${explainData[i].title}</div></div>`;
    }
    document.getElementById('explain-timeline').innerHTML = timelineHtml;
    document.getElementById('explain-desc').innerHTML = explainData[currentExplainStep].desc;
    
    const tapBtn = document.getElementById('explain-tap-text');
    if (currentExplainStep === explainData.length - 1) {
        tapBtn.innerText = '루틴 구조 보기 >';
        tapBtn.style.color = '#ffffff'; 
    } else {
        tapBtn.innerText = '탭하여 계속 >';
        tapBtn.style.color = '#ffffff';
    }
}

document.getElementById('explain-tap-text').onclick = function() {
    if (currentExplainStep < explainData.length - 1) { 
        currentExplainStep++; 
        renderExplainStep(); 
    } else { 
        generateRecommendedRoutine(); 
        switchView('view-recommended-routine'); 
    } 
};

// ==========================================
// 5. 추천 루틴 및 최종 데이터베이스 동기화 저장
// ==========================================

let recommendedRoutineId = null;
function generateRecommendedRoutine() {
    const gender = wizardSteps[2].value || '남성';
    const frequency = parseInt(wizardSteps[6].value) || 5; 

    // [수정됨] 가짜 데이터가 아닌, routine.js와 동일한 로직으로 실제 루틴 ID 매핑
    let targetRtId = 'rt_6_body_limb_lower';
    if (gender === '여성') {
        targetRtId = frequency <= 3 ? 'rt_w_fitness' : 'rt_w_hipup';
    } else {
        if (frequency <= 2) targetRtId = 'rt_2_full';
        else if (frequency === 3) targetRtId = 'rt_3_hybrid';
        else if (frequency === 4) targetRtId = 'rt_4_split';
        else if (frequency === 5) targetRtId = 'rt_5_push_pull';
        else targetRtId = 'rt_6_body_limb_lower';
    }

    // app.js에 정의된 전역 routineDB에서 실제 데이터를 긁어옴
    recommendedRoutineId = targetRtId;
    const actualRoutine = window.routineDB[targetRtId];
    if (!actualRoutine) { window.JHP.alertDialog('추천 루틴을 불러오지 못했습니다'); return; }

    document.getElementById('rec-subtitle').innerText = actualRoutine.title;
    document.getElementById('rec-chip-split').innerText = actualRoutine.chips[0] || '맞춤형';
    document.getElementById('rec-chip-gender').innerText = gender;

    const timelineArea = document.getElementById('rec-timeline-render');
    let html = '';

    // 실제 루틴 타임라인 데이터를 순회하며 정확한 운동 종목 출력
    actualRoutine.timeline.forEach((item, dayIndex) => {
        if(item.type === 'workout') {
            let thumbHtml = '';
            const displayTexts = item.texts.slice(0, 4);

            displayTexts.forEach((txt, tIndex) => {
                // 박스 뚫림 방지: 띄어쓰기를 줄바꿈으로 변환
                const formattedTxt = txt.replace(/ /g, '\n');
                
                if (tIndex === 3 && item.count > 4) {
                    thumbHtml += `
                        <div class="rtl-thumb" style="background:#F3EAD9; border:1px solid #E8DCC8; display:flex; justify-content:center; align-items:center; text-align:center; padding:5px; border-radius:8px; aspect-ratio:1/1; position:relative;">
                            <div class="target-label" style="font-size:0.75rem; color:#1A1512; font-weight:bold; line-height:1.3; white-space:pre-line;">${formattedTxt}</div>
                            <div style="position:absolute; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.8); display:flex; justify-content:center; align-items:center; color:#fff; font-size:1.1rem; font-weight:bold; border-radius:8px;">
                                +${item.count - 4}
                            </div>
                        </div>
                    `;
                } else {
                    thumbHtml += `
                        <div class="rtl-thumb" style="background:#F3EAD9; border:1px solid #E8DCC8; display:flex; justify-content:center; align-items:center; text-align:center; padding:5px; border-radius:8px; aspect-ratio:1/1;">
                            <div class="target-label" style="font-size:0.75rem; color:#1A1512; font-weight:bold; line-height:1.3; white-space:pre-line;">${formattedTxt}</div>
                        </div>
                    `;
                }
            });


            html += `
                <div class="rtl-item" style="margin-bottom:20px;">
                    <div class="rtl-day-title-wrapper" style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">
                        <div class="rtl-circle" style="width:12px; height:12px; background:var(--primary); border-radius:50%;"></div>
                        <div class="rtl-day-title" style="font-weight:bold;">${item.label} <span class="rtl-day-sub" style="color:#8A7D6B; font-weight:normal; font-size:0.85rem;">| 총 ${item.count}개 운동</span></div>
                    </div>
                    <div class="rtl-thumbnails" style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px;">${thumbHtml}</div>
                </div>
            `;
        }
    });

    timelineArea.innerHTML = html;
}

document.getElementById('btn-rec-back').addEventListener('click', () => { switchView('view-result-explain'); });

document.getElementById('btn-go-home').addEventListener('click', async () => {
    const btn = document.getElementById('btn-go-home');
    btn.innerText = '저장 중...';
    btn.disabled = true;

    const strengthRatio = [0, 25, 50, 75, 100][parseInt(wizardSteps[8].value) || 0];
    const profile = {
        weight: Number(wizardSteps[0].value) || null,
        age: Number(wizardSteps[1].value) || null,
        gender: wizardSteps[2].value || null,
        bodyFat: Number(wizardSteps[3].value) || null,
        experience: wizardSteps[4].value || null,
        equipment: wizardSteps[5].value || null,
        frequency: parseInt(wizardSteps[6].value) || null,
        imbalance: wizardSteps[7].value || null,
        strengthRatio,
        focusAreas: wizardSteps[9].values || []
    };

    try {
        if (!recommendedRoutineId) generateRecommendedRoutine();
        window.JHP.saveProfile(profile);
        window.JHP.saveRoutineSettings({
            purpose: strengthRatio,
            emphasis: (profile.focusAreas || []).filter((item) => item.id === 'emph').map((item) => item.val),
            maintain: (profile.focusAreas || []).filter((item) => item.id === 'maint').map((item) => item.val)
        });
        window.JHP.setActiveRoutine(recommendedRoutineId, { resetProgress: !isEditMode });
        window.JHP.writeState('onboardingCompleted', true);

        const currentUser = auth?.currentUser;
        if (currentUser && db) {
            const userWizardData = {};
            wizardSteps.forEach((step, index) => {
                let keyName = `question_${index}`;
                let finalValue = step.values && step.values.length > 0 ? step.values : (step.value || '');
                if (step.title.includes('근비대 vs 스트렝스')) { keyName = 'goal_strength'; finalValue = strengthRatio; }
                else if (step.title.includes('체중')) keyName = 'weight';
                else if (step.title.includes('성별')) keyName = 'gender';
                else if (step.title.includes('주당 운동 횟수')) keyName = 'frequency';
                userWizardData[keyName] = { title: step.title.replace(/\n/g, ' '), value: finalValue };
            });
            await db.collection('users').doc(currentUser.uid).set({
                onboardingCompleted: true,
                wizardData: userWizardData,
                profile,
                activeRoutineId: recommendedRoutineId,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
        }
        await window.JHP.flushCloudSave();
        window.location.replace('home.html');
    } catch (error) {
        console.error('온보딩 저장 실패:', error);
        await window.JHP.alertDialog('저장하지 못했습니다', '다시 시도해주세요.');
        btn.innerText = '루틴 시작하기';
        btn.disabled = false;
    }
});

document.getElementById('btn-login-guest')?.addEventListener('click', async () => {
    try {
        if (!localStorage.getItem('jhp-guest-notice-seen')) {
            await window.JHP.alertDialog('로그인 없이 사용하면', '다음 항목을 이용할 수 없어요.\n\n· 계정에 기록 저장\n· 다른 기기와 동기화\n· 앱 삭제·기기 변경 시 기록 복구\n\n기록은 이 기기에만 저장됩니다. 나중에 설정에서 로그인하면 기록을 계정으로 옮길 수 있어요.');
            localStorage.setItem('jhp-guest-notice-seen', '1');
        }
        localStorage.setItem('jhp-guest-mode', '1');
        const guest = JSON.parse(localStorage.getItem('jhp-guest-state') || '{}');
        if (guest.onboardingCompleted) { window.location.replace('home.html'); return; }
    } catch { /* 저장 불가 환경에서도 진행 */ }
    switchView('view-settings');
    renderWizardStep();
});
