window.activeTab = 'routine';

// ==========================================
// 1. 유저 데이터 연동 및 내 루틴 화면 동적 반영
// ==========================================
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
        return;
    }

    titleElem.textContent = routine.title;
    chipsElem.innerHTML = routine.chips.map(c => `<span class="rt-chip">${window.JHP.escapeHtml(c)}</span>`).join('');
    if (badgeElem) badgeElem.style.display = '';
    cardElem.onclick = () => openDetail(routine.id);
}

document.addEventListener('DOMContentLoaded', loadActiveRoutineUI);
document.addEventListener('jhp:auth-changed', loadActiveRoutineUI);
document.addEventListener('jhp:data-synced', loadActiveRoutineUI);

// ==========================================
// 2. 네이티브 뒤로가기(History API) 지원 및 상세 화면 로직
// ==========================================
window.openDetail = function(rtId) {
    window.currentViewedRoutineId = rtId; 
    // routineDB는 app.js에서 전역으로 가져옵니다.
    const data = window.routineDB[rtId];
    if (!data) { window.JHP.toast('루틴 정보를 찾지 못했습니다.'); return; } 
    
    let html = `
        <div class="rd-header">
            <h1 class="rd-title">${data.title}</h1>
            <div class="rd-chips">${data.chips.map(c => `<span class="rt-chip">${c}</span>`).join('')}</div>
            <p class="rd-desc">${data.desc}</p>
        </div>
        <div class="rd-preview-title">루틴 미리보기 (1주 기준)</div>
        <div class="rd-timeline">
    `;
    
    data.timeline.forEach((item, dayIndex) => {
        if(item.type === 'workout') {
            html += `<div class="rd-item"><div class="rd-dot"></div><div class="rd-content"><div class="rd-day-title">${item.label} <span>| 총 ${item.count}개 운동</span></div>`;
            
            html += `<div class="rd-thumbnails" id="thumb-col-${dayIndex}">`;
            const displayTexts = item.texts.slice(0, 4);
            
            displayTexts.forEach((txt, index) => {
                // 텍스트가 박스를 뚫고 나가지 않도록 띄어쓰기를 줄바꿈으로 변경
                const formattedTxt = txt.replace(/ /g, '\n');
                
                if (index === 3 && item.count > 4) {
                    html += `
                        <div class="rd-thumb" style="cursor:pointer;" onclick="document.getElementById('thumb-col-${dayIndex}').style.display='none'; document.getElementById('thumb-exp-${dayIndex}').style.display='grid';">
                            <span class="rd-thumb-text">${formattedTxt}</span>
                            <div style="position:absolute; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.8); display:flex; justify-content:center; align-items:center; color:#fff; font-size:1.1rem; font-weight:bold;">
                                +${item.count - 4}
                            </div>
                        </div>`;
                } else {
                    html += `<div class="rd-thumb"><span class="rd-thumb-text">${formattedTxt}</span></div>`;
                }
            });
            html += `</div>`;
            
            if (item.count > 4) {
                html += `<div class="rd-thumbnails" id="thumb-exp-${dayIndex}" style="display:none;">`;
                const expandedTexts = item.texts.slice(0, item.count);
                expandedTexts.forEach((txt) => {
                    const expandedFormattedTxt = txt.replace(/ /g, '\n');
                    html += `<div class="rd-thumb"><span class="rd-thumb-text">${expandedFormattedTxt}</span></div>`;
                });
                html += `</div>`;
            }

            html += `</div>`;
            html += `<ul class="rd-exercise-list">${item.exercises.map(exercise => `<li><span>${window.JHP.escapeHtml(exercise.name)}</span><strong>${exercise.sets}세트 · ${exercise.targetRir} RIR · ${window.JHP.escapeHtml(exercise.repRange)}회</strong></li>`).join('')}</ul>`;
            html += `</div></div>`;
        } else {
            html += `<div class="rd-item"><div class="rd-dot rest"></div><div class="rd-content"><div class="rd-day-title" style="color:#aaa;">휴식 <span>| ${item.days}일</span></div></div></div>`;
        }
    });
    
    html += `</div>
        <div class="rd-footer">
            <div class="rd-footer-inner">
                <button class="secondary-btn" onclick="saveRoutineOnly()">내 루틴에 저장</button>
                <button class="primary-btn" onclick="useRoutineNow()">루틴 바로 사용</button>
            </div>
        </div>
    `;
    
    document.getElementById('rd-render-area').innerHTML = html;
    
    document.getElementById('view-list').classList.remove('active');
    document.getElementById('view-list').style.display = 'none';
    document.getElementById('view-detail').classList.add('active');
    document.getElementById('view-detail').style.display = 'block';
    
    const mainNav = document.getElementById('main-nav');
    if (mainNav) mainNav.style.display = 'none';
    window.scrollTo(0, 0);

    history.pushState({ view: 'detail' }, '', '#detail');
};

window.closeDetail = function(fromPopState = false) {
    document.getElementById('view-detail').classList.remove('active');
    document.getElementById('view-detail').style.display = 'none';
    document.getElementById('view-list').classList.add('active');
    document.getElementById('view-list').style.display = 'block';
    
    const mainNav = document.getElementById('main-nav');
    if (mainNav) mainNav.style.display = 'flex';
    
    if (!fromPopState && location.hash === '#detail') {
        history.back();
    }
};

window.addEventListener('popstate', (e) => {
    if (location.hash !== '#detail') {
        window.closeDetail(true);
    }
});

// ==========================================
// 3. 로컬 데이터 연동 함수
// ==========================================
window.saveRoutineToLocal = function() {
    const rtId = window.currentViewedRoutineId;
    if (!window.routineDB[rtId]) return false;
    const current = window.JHP.getActiveRoutine();
    if (current?.id !== rtId && current && !confirm('루틴을 바꾸면 현재 블록 진행 상태가 초기화됩니다. 계속할까요?')) return false;
    window.JHP.setActiveRoutine(rtId);
    localStorage.setItem('onboardingCompleted', 'true');
    return true;
};

window.saveRoutineOnly = function() {
    if (!saveRoutineToLocal()) return;
    loadActiveRoutineUI();
    window.closeDetail();
    window.JHP.toast('내 루틴으로 저장되었습니다.');
};

window.useRoutineNow = function() {
    if (!saveRoutineToLocal()) return;
    location.href = 'home.html';
};

window.scrollToSection = function(sectionId, btn) {
    document.querySelectorAll('.rt-filter').forEach(el => el.classList.remove('active'));
    btn.classList.add('active');

    const target = document.getElementById(sectionId);
    if (target) {
        const headerOffset = 80;
        const elementPosition = target.getBoundingClientRect().top;
        const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

        window.scrollTo({
            top: offsetPosition,
            behavior: "smooth"
        });
    }
};
