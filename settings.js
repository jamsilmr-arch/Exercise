// JHP 설정
(function () {
  const { $ } = window.JHP;

  function renderSettings(user = window.auth?.currentUser || null) {
    const profile = window.JHP.getProfile();
    const settings = window.JHP.getSettings();

    $('#set-profile-name').textContent = user?.displayName ? `${user.displayName} 님` : '사용자 님';
    $('#set-profile-email').textContent = user?.email || '로그인 없이 이용 중';
    $('#account-card').hidden = !user;

    const infoParts = [];
    if (profile.weight) infoParts.push(`${profile.weight}kg`);
    if (profile.frequency) infoParts.push(`주 ${profile.frequency}회`);
    $('#my-info-summary').textContent = infoParts.join(' · ');
    $('#cardio-summary').textContent = settings.cardioEnabled ? `${settings.cardioMinutes}분` : '설정하기';

    const toggle = $('#toggle-rest');
    toggle.classList.toggle('active', Boolean(settings.restNotification));
    $('#btn-rest-notification').setAttribute('aria-pressed', settings.restNotification ? 'true' : 'false');
    $('#rest-seconds').value = String(settings.restSeconds || 90);
    $('#weight-unit').value = settings.weightUnit || 'kg';
    $('#warmup-default').value = settings.warmupEnabled === false
      ? '0'
      : (settings.warmupSetsDefault === null || settings.warmupSetsDefault === undefined ? 'routine' : String(settings.warmupSetsDefault));
    $('#toggle-coaching').classList.toggle('active', settings.coachingEnabled !== false);
    $('#btn-coaching').setAttribute('aria-pressed', settings.coachingEnabled !== false ? 'true' : 'false');
  }

  function fillInfoForm() {
    const profile = window.JHP.getProfile();
    $('#info-weight').value = profile.weight || '';
    $('#info-age').value = profile.age || '';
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
      if (!validateRange(bodyFat, 3, 60, '체지방')) return;

      const strengthRatio = Number($('#info-strength').value);
      window.JHP.saveProfile({
        weight: weight ? Number(weight) : null,
        age: age ? Number(age) : null,
        gender: $('#info-gender').value || null,
        bodyFat: bodyFat ? Number(bodyFat) : null,
        frequency: $('#info-frequency').value ? Number($('#info-frequency').value) : null,
        strengthRatio
      });
      localStorage.setItem('user_strength_ratio', String(strengthRatio));
      window.JHP.closeBottomSheet('sheet-info');
      renderSettings();
      window.JHP.toast('나의 정보를 저장했어요.');
    });

    $('#btn-info-edit-wizard').addEventListener('click', () => {
      location.href = 'index.html?edit=true';
    });

    $('#btn-cardio').addEventListener('click', () => {
      $('#cardio-minutes').value = String(window.JHP.getSettings().cardioMinutes || 20);
      window.JHP.openBottomSheet('sheet-cardio');
    });
    $('#btn-cardio-save').addEventListener('click', () => {
      window.JHP.saveSettings({
        cardioEnabled: true,
        cardioDismissed: false,
        cardioMinutes: Number($('#cardio-minutes').value)
      });
      window.JHP.closeBottomSheet('sheet-cardio');
      renderSettings();
      window.JHP.toast('유산소 설정을 저장했어요.');
    });
    $('#btn-cardio-off').addEventListener('click', () => {
      window.JHP.saveSettings({ cardioEnabled: false, cardioDismissed: true });
      window.JHP.closeBottomSheet('sheet-cardio');
      renderSettings();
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

    $('#rest-seconds').addEventListener('change', (event) => {
      window.JHP.saveSettings({ restSeconds: Number(event.target.value) });
      window.JHP.toast('기본 휴식 시간을 저장했어요.');
    });

    $('#weight-unit').addEventListener('change', (event) => {
      window.JHP.saveSettings({ weightUnit: event.target.value });
      window.JHP.toast(`중량 단위를 ${event.target.value}로 바꿨어요.`);
    });
    $('#warmup-default').addEventListener('change', (event) => {
      const value = event.target.value;
      window.JHP.saveSettings(value === 'routine'
        ? { warmupEnabled: true, warmupSetsDefault: null }
        : { warmupEnabled: Number(value) > 0, warmupSetsDefault: Number(value) });
      window.JHP.toast('웜업 세트 설정을 저장했어요.');
    });
    $('#btn-coaching').addEventListener('click', () => {
      const next = window.JHP.getSettings().coachingEnabled === false;
      window.JHP.saveSettings({ coachingEnabled: next });
      if (!next) {
        const routine = window.JHP.getActiveRoutine();
        if (routine) window.JHP.saveCoachingAdjustments(routine.id, []);
      }
      renderSettings();
      window.JHP.toast(next ? '코칭 조정을 켰어요.' : '코칭 조정을 껐어요.');
    });

    $('#btn-logout').addEventListener('click', async () => {
      if (!window.auth) return;
      await window.auth.signOut();
      localStorage.removeItem('jhp:lastUid');
      location.replace('index.html');
    });

    document.addEventListener('jhp:auth-changed', (event) => renderSettings(event.detail.user));
    document.addEventListener('jhp:data-synced', () => renderSettings());
  }

  window.toggleNotification = () => $('#btn-rest-notification')?.click();
  window.startCardioWizard = () => $('#btn-cardio')?.click();

  document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    renderSettings();
    await window.JHP.authReady;
    renderSettings();
  });
})();
