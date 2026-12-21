(() => {
  const $ = (s) => document.querySelector(s);
  const FIELDS = [
    ['weight', '체중 (kg)'], ['muscle', '골격근량 (kg)'], ['fatMass', '체지방량 (kg)'],
    ['bodyFat', '체지방률 (%)'], ['bmi', 'BMI'], ['score', '인바디 점수'],
    ['visceral', '내장지방레벨'], ['bmr', '기초대사량 (kcal)'], ['leanMass', '제지방량 (kg)'],
  ];
  let parsed = {};
  let selectedFile = null;

  function parseInBody(text) {
    const clean = text.replace(/,/g, '').replace(/(\d)\s*\.\s*(\d)/g, '$1.$2').replace(/\s+/g, ' ');
    const find = (patterns, min = -Infinity, max = Infinity, skipTicks = false) => {
      for (const pattern of patterns) {
        const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g');
        for (const match of clean.matchAll(global)) {
          const value = Number(match[1]);
          if (value >= min && value <= max && !(skipTicks && Math.round(value * 10) % 5 === 0)) return value;
        }
      }
      return null;
    };
    const result = {
      weight: find([/체중\s*\(kg\)\s*(\d{2,3}\.\d)/, /체중[^0-9]{0,40}(\d{2,3}\.\d)/], 30, 250),
      muscle: find([/골격근[량랑][\s\S]{0,160}?(\d{2}\.\d)/, /Skeletal Muscle Mass[\s\S]{0,160}?(\d{2}\.\d)/i], 20, 70),
      fatMass: find([/체지방[량랑]\s*\(kg\)\s*(\d{1,2}\.\d)/, /체지방[량랑][^0-9]{0,40}(\d{1,2}\.\d)/], 2, 80),
      bodyFat: find([/체지방[률율][\s\S]{0,200}?(\d{1,2}\.\d)/, /Percent Body Fat[\s\S]{0,200}?(\d{1,2}\.\d)/i], 3, 60, true),
      bmi: find([/BM[I1l][\s\S]{0,240}?(\d{2}\.\d)/i], 14, 45, true),
      score: find([/(\d{2,3})\s*\/\s*100/, /인바디\s*점수[\s\S]{0,60}?(\d{2,3})/, /InBody Score[\s\S]{0,60}?(\d{2,3})/i], 40, 110),
      visceral: find([/내장지방\s*레벨[\s\S]{0,60}?(\d{1,2})(?!\.\d)(?!\s*높음)/, /Visceral Fat Level[\s\S]{0,60}?(\d{1,2})(?!\.\d)/i], 1, 20),
      bmr: find([/기초대사량[^0-9]{0,16}(\d{3,4})/], 800, 3500),
      leanMass: find([/제지방량[^0-9]{0,16}(\d{2}\.\d)/], 25, 120),
      height: find([/신장[^0-9]{0,8}(\d{3})/], 120, 220),
      age: find([/나이[^0-9]{0,8}(\d{2})(?!\d)/]),
    };
    if (result.weight && result.leanMass && !result.fatMass) {
      result.fatMass = Math.round((result.weight - result.leanMass) * 10) / 10;
    }
    if (result.weight && result.fatMass && !result.bodyFat) {
      result.bodyFat = Math.round(result.fatMass / result.weight * 1000) / 10;
    }
    if (result.weight && result.bodyFat && !result.fatMass) {
      result.fatMass = Math.round(result.weight * result.bodyFat) / 100;
    }
    if (result.muscle && result.weight && (result.muscle < result.weight * 0.3 || result.muscle > result.weight * 0.65)) result.muscle = null;
    if (result.weight && result.height && !result.bmi) {
      result.bmi = Math.round(result.weight / Math.pow(result.height / 100, 2) * 10) / 10;
    }
    return result;
  }

  function interpret(v) {
    const lines = [];
    if (v.bodyFat) {
      const level = v.bodyFat < 10 ? '매우 낮은 편이라 벌크업 여유가 큽니다'
        : v.bodyFat < 15 ? '선명한 편으로 린매스업에 유리합니다'
        : v.bodyFat < 20 ? '표준 범위입니다. 근육을 늘리며 체지방률을 낮추는 린매스업이 잘 맞는 구간이에요'
        : v.bodyFat < 25 ? '다소 높은 편이라 유지 칼로리에서 재구성이 유리합니다'
        : '높은 편이라 다이어트를 먼저 고려할 구간입니다';
      lines.push(`체지방률 ${v.bodyFat}%는 ${level}.`);
    }
    if (v.weight && v.muscle) {
      const ratio = Math.round(v.muscle / v.weight * 1000) / 10;
      lines.push(`골격근량은 체중의 ${ratio}%입니다${ratio >= 45 ? ' (높은 편)' : ratio >= 40 ? ' (표준 이상)' : ''}.`);
    }
    if (v.visceral) lines.push(`내장지방레벨 ${v.visceral}은 ${v.visceral <= 9 ? '정상 범위(9 이하)' : '높은 편이라 관리가 필요합니다'}.`);
    if (v.score) lines.push(`인바디 점수 ${v.score}점은 ${v.score >= 90 ? '매우 우수' : v.score >= 80 ? '우수' : v.score >= 70 ? '양호' : '개선 여지가 있는'} 수준입니다.`);
    if (v.bmr) lines.push(`기초대사량 ${v.bmr}kcal 기준, 주 3회 운동이면 유지 칼로리는 약 ${Math.round(v.bmr * 1.55)}kcal로 추정됩니다.`);
    if (v.weight && v.muscle && v.bodyFat) {
      const direction = v.bodyFat >= 20 ? '다이어트' : v.bodyFat >= 12 ? '린매스업' : '벌크업';
      lines.push(`추천 식단 방향은 ${direction}입니다. 식단 화면에서 방향을 선택하면 단백질·탄수화물·지방 목표가 계산돼요.`);
      const targetFat = Math.round(v.weight * 0.12 * 10) / 10;
      if (v.fatMass && v.fatMass > targetFat) lines.push(`체지방률 12%까지는 체지방 약 ${Math.round((v.fatMass - targetFat) * 10) / 10}kg 감량이 필요합니다.`);
      lines.push(`단백질은 하루 약 ${Math.round(v.weight * 2)}g(체중×2g) 섭취를 권장합니다.`);
    }
    const previous = window.JHP.getBodyMetrics().filter((m) => m.muscle).slice(-1)[0];
    if (previous && v.muscle) {
      const diff = Math.round((v.muscle - previous.muscle) * 10) / 10;
      lines.push(`지난 기록 대비 골격근량 ${diff > 0 ? '+' : ''}${diff}kg 변화입니다.`);
    }
    return lines;
  }

  function renderFields() {
    $('#inbody-fields').innerHTML = FIELDS.map(([key, label]) => `
      <div><label class="form-label">${label}</label>
      <input class="form-input" type="number" inputmode="decimal" step="0.1" data-inbody="${key}" value="${parsed[key] ?? ''}"></div>`).join('');
    $('#inbody-result').innerHTML = '';
    const showButton = $('#inbody-show-result');
    if (showButton) showButton.hidden = !interpret(parsed).length;
  }
  function showResult() {
    const lines = interpret(parsed);
    $('#inbody-result').innerHTML = lines.length
      ? `<h3 class="diet-list-title">분석 결과</h3>${lines.map((line) => `<p class="inbody-line">· ${line}</p>`).join('')}`
      : '<p class="inbody-line">분석할 수치가 부족해요. 값을 입력해 주세요.</p>';
    $('#inbody-result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function binarizeImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(2, 2400 / img.width) || 1;
        const canvas = document.createElement('canvas');
        canvas.width = img.width * scale; canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
          const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          const value = gray > 160 ? 255 : 0;
          data[i] = data[i + 1] = data[i + 2] = value;
        }
        ctx.putImageData(imageData, 0, 0);
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('binarize failed')), 'image/png');
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }
  function preprocessImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(2, 2400 / img.width) || 1;
        const canvas = document.createElement('canvas');
        canvas.width = img.width * scale; canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx.filter = 'grayscale(1) contrast(1.4)';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('preprocess failed')), 'image/png');
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  async function runOcr(file) {
    const status = $('#inbody-status');
    status.textContent = '이미지에서 수치를 읽는 중이에요… (처음에는 시간이 걸릴 수 있어요)';
    try {
      if (!window.Tesseract) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          script.onload = resolve; script.onerror = reject;
          document.head.appendChild(script);
        });
      }
      const processed = await preprocessImage(file).catch(() => null);
      const binarized = await binarizeImage(file).catch(() => null);
      const texts = [];
      for (const source of [file, processed, binarized].filter(Boolean)) {
        const { data } = await window.Tesseract.recognize(source, 'kor+eng', { tessedit_pageseg_mode: '6' });
        texts.push(data.text || '');
      }
      parsed = {};
      texts.map(parseInBody).forEach((result) => {
        Object.entries(result).forEach(([key, value]) => { if (value && !parsed[key]) parsed[key] = value; });
      });
      if (parsed.weight && parsed.leanMass && !parsed.fatMass) parsed.fatMass = Math.round((parsed.weight - parsed.leanMass) * 10) / 10;
      if (parsed.weight && parsed.fatMass && !parsed.bodyFat) parsed.bodyFat = Math.round(parsed.fatMass / parsed.weight * 1000) / 10;
      window.__inbodyOcrText = texts.join('\n---\n');
      const found = FIELDS.filter(([key]) => parsed[key]).length;
      status.textContent = found
        ? `${found}개 항목을 읽었어요. 값이 맞는지 확인하고 저장하세요.`
        : '수치를 자동으로 읽지 못했어요. 아래에 직접 입력해 주세요.';
    } catch {
      status.textContent = '이미지 분석에 실패했어요. 네트워크를 확인하거나 아래에 직접 입력해 주세요.';
    }
    renderFields();
  }

  function bind() {
    $('#btn-inbody-open')?.addEventListener('click', () => window.JHP.openBottomSheet('sheet-inbody'));
    $('#inbody-file')?.addEventListener('change', (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const preview = $('#inbody-preview');
      preview.src = URL.createObjectURL(file);
      preview.hidden = false;
      selectedFile = file;
      $('#inbody-status').textContent = '이미지가 첨부됐어요. 분석하기 버튼을 눌러주세요.';
    });
    $('#inbody-fields')?.addEventListener('input', () => {
      document.querySelectorAll('[data-inbody]').forEach((input) => {
        parsed[input.dataset.inbody] = input.value === '' ? null : Number(input.value);
      });
      const showButton = $('#inbody-show-result');
      if (showButton) showButton.hidden = !interpret(parsed).length;
    });
    $('#inbody-show-result')?.addEventListener('click', showResult);
    $('#inbody-ocr-text-btn')?.addEventListener('click', () => {
      const box = $('#inbody-ocr-text');
      box.hidden = !box.hidden;
      box.textContent = window.__inbodyOcrText || '아직 분석한 이미지가 없어요.';
    });
    $('#inbody-analyze')?.addEventListener('click', () => {
      if (selectedFile) runOcr(selectedFile);
      else { renderFields(); window.JHP.toast('먼저 이미지를 첨부하거나 값을 입력해 주세요'); }
    });
    $('#inbody-save')?.addEventListener('click', () => {
      if (!parsed.weight) { window.JHP.toast('체중을 입력해 주세요'); return; }
      window.JHP.saveBodyMetric({
        dateKey: window.JHP.todayKey(),
        weight: parsed.weight, bodyFat: parsed.bodyFat || null,
        muscle: parsed.muscle || null, fatMass: parsed.fatMass || null,
        bmi: parsed.bmi || null, score: parsed.score || null,
        visceral: parsed.visceral || null, bmr: parsed.bmr || null, leanMass: parsed.leanMass || null,
      });
      const profilePatch = { weight: parsed.weight };
      if (parsed.bodyFat) profilePatch.bodyFat = parsed.bodyFat;
      if (parsed.height) profilePatch.height = parsed.height;
      if (parsed.age) profilePatch.age = parsed.age;
      window.JHP.saveProfile(profilePatch);
      window.JHP.closeBottomSheet('sheet-inbody');
      window.JHP.toast('인바디 기록을 저장했어요');
    });
    renderFields();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
