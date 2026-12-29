// JHP 설정
(function () {
  const { $ } = window.JHP;

  function renderSettings(user = window.auth?.currentUser || null) {
    const profile = window.JHP.getProfile();
    const settings = window.JHP.getSettings();

    if (user) {
      $('#set-profile-name').textContent = user.displayName ? `${user.displayName} 님` : '사용자 님';
      $('#set-profile-email').textContent = user.email || '';
    } else if (window.JHP.isGuestMode()) {
      $('#set-profile-name').textContent = '게스트 모드';
      $('#set-profile-email').textContent = '기록은 이 기기에만 저장돼요';
    }
    $('#account-card').hidden = false;
    $('#btn-logout').querySelector('.st-left').textContent = user ? '로그아웃' : 'Google 로그인하고 기록 옮기기';

    const infoParts = [];
    if (profile.weight) infoParts.push(`${profile.weight}kg`);
    if (profile.frequency) infoParts.push(`주 ${profile.frequency}회`);
    $('#my-info-summary').textContent = infoParts.join(' · ');

    const toggle = $('#toggle-rest');
    toggle.classList.toggle('active', Boolean(settings.restNotification));
    $('#btn-rest-notification').setAttribute('aria-pressed', settings.restNotification ? 'true' : 'false');

    const DIET_LABELS = { diet: '다이어트', maintain: '체중 유지', lean: '린매스업', bulk: '벌크업' };
    const dietMode = DIET_LABELS[window.JHP.readState('dietMode', 'lean')] ? window.JHP.readState('dietMode', 'lean') : 'lean';
    const bodyFat = Number(profile.bodyFat) || 0;
    const recommended = bodyFat >= 20 ? 'diet' : bodyFat && bodyFat < 12 ? 'bulk' : 'lean';
    document.querySelectorAll('[data-setting-diet-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.settingDietMode === dietMode);
      const isRecommended = b.dataset.settingDietMode === recommended;
      b.innerHTML = DIET_LABELS[b.dataset.settingDietMode]
        + (isRecommended ? '<span class="diet-recommend-badge">추천</span>' : '');
      b.setAttribute('aria-label', DIET_LABELS[b.dataset.settingDietMode] + (isRecommended ? ' (추천)' : ''));
    });
  }

  function fillInfoForm() {
    const profile = window.JHP.getProfile();
    $('#info-weight').value = profile.weight || '';
    $('#info-age').value = profile.age || '';
    $('#info-height').value = profile.height || '';
    $('#info-gender').value = profile.gender || '';
    $('#info-bodyfat').value = profile.bodyFat || '';
    $('#info-frequency').value = profile.frequency || '';
    $('#info-strength').value = String(profile.strengthRatio ?? 25);
  }

  function validateRange(value, min, max, label) {
    if (value === '') return true;
    const number = Number(value);
    if (!Number.isFinite(number) || number < min || number > max) {
      window.JHP.toast(`${label}은 ${min}~${max} 범위로 입력해주세요.`);
      return false;
    }
    return true;
  }

  function bindEvents() {
    $('#btn-my-info').addEventListener('click', () => {
      fillInfoForm();
      window.JHP.openBottomSheet('sheet-info');
    });

    $('#btn-info-save').addEventListener('click', () => {
      const weight = $('#info-weight').value;
      const age = $('#info-age').value;
      const bodyFat = $('#info-bodyfat').value;
      if (!validateRange(weight, 30, 250, '체중')) return;
      if (!validateRange(age, 10, 100, '나이')) return;
      const height = $('#info-height').value;
      if (!validateRange(height, 100, 230, '키')) return;
      if (!validateRange(bodyFat, 3, 60, '체지방')) return;

      const strengthRatio = Number($('#info-strength').value);
      window.JHP.saveProfile({
        weight: weight ? Number(weight) : null,
        age: age ? Number(age) : null,
        height: height ? Number(height) : null,
        gender: $('#info-gender').value || null,
        bodyFat: bodyFat ? Number(bodyFat) : null,
        frequency: $('#info-frequency').value ? Number($('#info-frequency').value) : null,
        strengthRatio
      });
      window.JHP.saveRoutineSettings({ purpose: strengthRatio });
      window.JHP.closeBottomSheet('sheet-info');
      renderSettings();
      window.JHP.toast('나의 정보를 저장했어요.');
    });

    document.querySelectorAll('[data-setting-diet-mode]').forEach((b) => b.addEventListener('click', () => {
      window.JHP.writeState('dietMode', b.dataset.settingDietMode);
      renderSettings();
      window.JHP.toast('식단 방향을 바꿨어요. 식단 목표에 반영됩니다.');
    }));

    $('#btn-info-edit-wizard').addEventListener('click', () => {
      location.href = 'index.html?edit=true';
    });

    $('#btn-rest-notification').addEventListener('click', async () => {
      const settings = window.JHP.getSettings();
      const next = !settings.restNotification;
      window.JHP.saveSettings({ restNotification: next });
      renderSettings();
      if (next && 'Notification' in window && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch (_) {}
      }
      window.JHP.toast(next ? '휴식 완료 알림을 켰어요.' : '휴식 완료 알림을 껐어요.');
    });




    $('#btn-reset-data').addEventListener('click', async () => {
      if (!await window.JHP.confirmDialog('데이터를 초기화할까요?', '계정에 저장된 운동 기록, 루틴, 설정을 모두 지웁니다.', '계속')) return;
      if (!await window.JHP.confirmDialog('정말 초기화할까요?', '되돌릴 수 없습니다.', '초기화')) return;
      try {
        await window.JHP.resetAccountData();
        location.replace('index.html');
      } catch (error) {
        window.JHP.toast(error.message || '초기화하지 못했어요.');
      }
    });

    $('#btn-logout').addEventListener('click', async () => {
      if (!window.auth?.currentUser) { location.replace('index.html'); return; }
      if (!await window.JHP.confirmDialog('로그아웃할까요?', '기록은 계정에 저장되어 있어 다시 로그인하면 이어서 볼 수 있어요.', '로그아웃')) return;
      await window.JHP.flushCloudSave();
      await window.auth.signOut();
      location.replace('index.html');
    });

    document.addEventListener('jhp:auth-changed', (event) => renderSettings(event.detail.user));
    document.addEventListener('jhp:data-synced', () => renderSettings());
  }

  window.toggleNotification = () => $('#btn-rest-notification')?.click();

  document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    renderSettings();
    await window.JHP.authReady;
    renderSettings();
  });
})();

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btn-faq')?.addEventListener('click', () => window.JHP.openBottomSheet('sheet-faq'));
});

