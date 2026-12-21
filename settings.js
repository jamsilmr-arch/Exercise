// JHP 설정
(function () {
  const { $ } = window.JHP;

  function renderSettings(user = window.auth?.currentUser || null) {
    const profile = window.JHP.getProfile();
    const settings = window.JHP.getSettings();

    if (user) {
      $('#set-profile-name').textContent = user.displayName ? `${user.displayName} 님` : '사용자 님';
      $('#set-profile-email').textContent = user.email || '';
    }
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
    $('#warmup-default').value = settings.warmupEnabled === false
      ? '0'
      : (settings.warmupSetsDefault === null || settings.warmupSetsDefault === undefined ? 'routine' : String(settings.warmupSetsDefault));
    const deletedCount = window.JHP.getDeletedExercises().length;
    $('#deleted-summary').textContent = deletedCount ? `${deletedCount}개 · 눌러서 관리` : '없음';
    const metrics = window.JHP.getBodyMetrics();
    const latestMetric = metrics.at(-1);
    $('#body-metric-summary').textContent = latestMetric
      ? `${latestMetric.dateKey} · ${latestMetric.weight}kg${latestMetric.bodyFat ? ` · 체지방 ${latestMetric.bodyFat}%` : ''}`
      : '오늘 체중을 기록해요';
    $('#weekly-goal').value = String(settings.weeklySessionGoal || 3);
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

    $('#warmup-default').addEventListener('change', (event) => {
      const value = event.target.value;
      window.JHP.saveSettings(value === 'routine'
        ? { warmupEnabled: true, warmupSetsDefault: null }
        : { warmupEnabled: Number(value) > 0, warmupSetsDefault: Number(value) });
      window.JHP.toast('웜업 세트 설정을 저장했어요.');
    });

    $('#btn-body-metric').addEventListener('click', () => {
      const latest = window.JHP.getBodyMetrics().at(-1);
      $('#metric-date').value = window.JHP.todayKey();
      $('#metric-weight').value = latest?.weight || window.JHP.getProfile().weight || '';
      $('#metric-bodyfat').value = latest?.bodyFat || window.JHP.getProfile().bodyFat || '';
      window.JHP.openBottomSheet('sheet-body-metric');
    });
    $('#btn-metric-save').addEventListener('click', () => {
      const dateKey = $('#metric-date').value;
      const weight = Number($('#metric-weight').value);
      const bodyFatValue = $('#metric-bodyfat').value;
      if (!dateKey || !Number.isFinite(weight) || weight < 30 || weight > 250) {
        window.JHP.toast('날짜와 체중 30~250kg을 입력해주세요.');
        return;
      }
      if (bodyFatValue && (Number(bodyFatValue) < 3 || Number(bodyFatValue) > 60)) {
        window.JHP.toast('체지방은 3~60% 범위로 입력해주세요.');
        return;
      }
      window.JHP.saveBodyMetric({ dateKey, weight, bodyFat: bodyFatValue ? Number(bodyFatValue) : null });
      window.JHP.closeBottomSheet('sheet-body-metric');
      renderSettings();
      window.JHP.toast('체중을 기록했어요.');
    });
    $('#weekly-goal').addEventListener('change', (event) => {
      window.JHP.saveSettings({ weeklySessionGoal: Number(event.target.value) });
      window.JHP.toast('운동 목표를 저장했어요.');
    });

    $('#btn-deleted-exercises').addEventListener('click', () => {
      const items = window.JHP.getDeletedExercises();
      $('#deleted-list').innerHTML = items.length ? items.map((item) => `
        <div class="deleted-exercises"><div><span>${window.JHP.escapeHtml(item.name)} · ${window.JHP.escapeHtml(item.muscle)}</span>
        <button type="button" data-restore-deleted="${window.JHP.escapeHtml(item.name)}">목록에서 제거</button></div></div>`).join('')
        : '<p class="set-empty">삭제한 종목이 없습니다.</p>';
      document.querySelectorAll('[data-restore-deleted]').forEach((button) => button.addEventListener('click', () => {
        window.JHP.removeDeletedExercise(button.dataset.restoreDeleted);
        window.JHP.closeBottomSheet('sheet-deleted');
        renderSettings();
      }));
      window.JHP.openBottomSheet('sheet-deleted');
    });
    $('#btn-reset-data').addEventListener('click', async () => {
      if (!confirm('계정에 저장된 운동 기록, 루틴, 설정을 모두 지울까요?')) return;
      if (!confirm('정말 초기화할까요? 되돌릴 수 없습니다.')) return;
      try {
        await window.JHP.resetAccountData();
        location.replace('index.html');
      } catch (error) {
        window.JHP.toast(error.message || '초기화하지 못했어요.');
      }
    });

    $('#btn-logout').addEventListener('click', async () => {
      if (!window.auth) return;
      await window.auth.signOut();
      await window.JHP.flushCloudSave();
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

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btn-faq')?.addEventListener('click', () => window.JHP.openBottomSheet('sheet-faq'));
});

/* 버전 확인 / 업데이트 */
async function currentAppVersion() {
  try {
    const keys = await caches.keys();
    const versions = keys.map((key) => Number((key.match(/jhp-v(\d+)/) || [])[1])).filter(Boolean);
    return versions.length ? Math.max(...versions) : null;
  } catch { return null; }
}
async function checkAppVersion(manual = false) {
  const desc = document.getElementById('version-desc');
  const current = await currentAppVersion();
  if (desc && current) desc.textContent = `현재 버전 v${current}`;
  try {
    const response = await fetch(`service-worker.js?check=${Date.now()}`, { cache: 'no-store' });
    const text = await response.text();
    const latest = Number((text.match(/jhp-v(\d+)/) || [])[1]) || null;
    if (!latest) throw new Error('version not found');
    if (current && latest > current) {
      if (desc) desc.textContent = `새 버전 v${latest} 사용 가능 · 눌러서 업데이트`;
      return { current, latest, updateAvailable: true };
    }
    if (desc) desc.textContent = `현재 버전 v${latest} · 최신 버전입니다`;
    if (manual) window.JHP.toast('최신 버전을 사용 중이에요.');
    return { current: current || latest, latest, updateAvailable: false };
  } catch {
    if (desc) desc.textContent = current ? `현재 버전 v${current}` : '버전을 확인할 수 없어요';
    if (manual) window.JHP.toast('버전 확인에 실패했어요. 네트워크를 확인해주세요.');
    return { current, latest: null, updateAvailable: false };
  }
}
async function applyAppUpdate() {
  window.JHP.toast('업데이트를 적용하고 있어요…');
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.update();
      const worker = registration.installing || registration.waiting;
      if (worker) {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 8000);
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated' || worker.state === 'redundant') { clearTimeout(timer); resolve(); }
          });
        });
      }
    }
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch { /* reload anyway */ }
  location.reload();
}
document.addEventListener('DOMContentLoaded', () => {
  checkAppVersion(false);
  document.getElementById('btn-version')?.addEventListener('click', async () => {
    const result = await checkAppVersion(true);
    if (result.updateAvailable && confirm(`새 버전 v${result.latest}이 있습니다. 지금 업데이트할까요?`)) {
      applyAppUpdate();
    }
  });
});
