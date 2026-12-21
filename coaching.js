// JHP 코칭 규칙
// 같은 종목의 직전 기록과 비교해 부위별 다음 세션 조정안을 만듭니다.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.JHPCoaching = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const estimateOneRepMax = (weight, reps) => {
    const w = Number(weight);
    const r = Number(reps);
    if (!Number.isFinite(w) || !Number.isFinite(r) || w <= 0 || r <= 0) return 0;
    return w * (1 + r / 30);
  };

  function exercisePerformance(exercise) {
    const topSets = (exercise?.sets || []).filter((set) => (set.type === 'top' || set.type === 'main') && set.done);
    if (!topSets.length) return null;
    const bestEstimated = Math.max(...topSets.map((set) => estimateOneRepMax(set.weight, set.reps)));
    const volume = topSets.reduce((sum, set) => sum + Number(set.weight || 0) * Number(set.reps || 0), 0);
    return { bestEstimated, volume, completedSets: topSets.length };
  }

  function previousExercise(session, previousSessions) {
    const map = new Map();
    for (const previous of previousSessions || []) {
      if (previous.id === session.id) continue;
      for (const exercise of previous.exercises || []) {
        if (!map.has(exercise.name)) map.set(exercise.name, exercise);
      }
    }
    return map;
  }

  function buildCoaching(session, previousSessions = [], options = {}) {
    if (!session || options.enabled === false) return [];
    const previousByName = previousExercise(session, previousSessions);
    const byMuscle = new Map();

    for (const exercise of session.exercises || []) {
      const current = exercisePerformance(exercise);
      const previous = exercisePerformance(previousByName.get(exercise.name));
      if (!current || !previous || previous.bestEstimated <= 0) continue;
      const changePercent = ((current.bestEstimated - previous.bestEstimated) / previous.bestEstimated) * 100;
      const bucket = byMuscle.get(exercise.muscle) || {
        muscle: exercise.muscle,
        exercises: [],
        changes: []
      };
      bucket.exercises.push(exercise.name);
      bucket.changes.push(changePercent);
      byMuscle.set(exercise.muscle, bucket);
    }

    return Array.from(byMuscle.values()).map((bucket) => {
      const averageChange = bucket.changes.reduce((sum, value) => sum + value, 0) / bucket.changes.length;
      const sore = (session.soreness || []).includes(bucket.muscle);
      const lowCondition = Number(session.conditionScore || 3) <= 2;
      const shouldReduce = averageChange <= -3 || (averageChange < 0 && sore && lowCondition);
      const rounded = Math.round(averageChange * 10) / 10;
      if (shouldReduce) {
        return {
          muscle: bucket.muscle,
          exercises: bucket.exercises,
          changePercent: rounded,
          action: 'reduce',
          headline: '세트 수를 줄일게요',
          explanation: `지난 기록보다 퍼포먼스가 ${Math.abs(rounded)}% 낮아 회복이 충분하지 않았을 수 있어요. 다음 세션에서 ${bucket.muscle} 종목은 1세트 줄이고 목표 RIR을 1 높여 강도를 낮춥니다.`,
          setDelta: -1,
          rirDelta: 1,
          sourceSessionId: session.id,
          createdAt: new Date().toISOString()
        };
      }
      return {
        muscle: bucket.muscle,
        exercises: bucket.exercises,
        changePercent: rounded,
        action: 'maintain',
        headline: '현재 루틴을 유지할게요',
        explanation: averageChange >= 3
          ? `지난 기록보다 퍼포먼스가 ${rounded}% 좋아졌어요. 세트 수는 유지하고, 다음 세션 첫 탑 세트 중량을 약 2.5% 올려보세요.`
          : `지난 기록과 비슷한 퍼포먼스예요. 다음 세션도 같은 세트 수와 강도를 유지합니다.`,
        setDelta: 0,
        rirDelta: 0,
        suggestedWeightDeltaPercent: averageChange >= 3 ? 2.5 : 0,
        sourceSessionId: session.id,
        createdAt: new Date().toISOString()
      };
    });
  }

  function adjustmentsFromCoaching(coaching) {
    return (coaching || [])
      .filter((item) => item.action === 'reduce')
      .map((item) => ({
        muscle: item.muscle,
        setDelta: item.setDelta,
        rirDelta: item.rirDelta,
        sourceSessionId: item.sourceSessionId,
        createdAt: item.createdAt
      }));
  }

  function readinessAdjustments(conditionScore, soreness = [], exercises = []) {
    const score = Number(conditionScore || 3);
    if (score >= 3) return [];
    const muscles = [...new Set(exercises.map((exercise) => exercise.muscle))];
    return muscles
      .filter((muscle) => score === 1 || soreness.includes(muscle))
      .map((muscle) => ({
        muscle,
        setDelta: -1,
        rirDelta: 1,
        reason: score === 1 ? '컨디션 1점' : '근육통과 낮은 컨디션'
      }));
  }

  function plateBreakdown(totalKg, barKg = 20) {
    let perSide = Math.max(0, (Number(totalKg || 0) - barKg) / 2);
    const plates = [25, 20, 15, 10, 5, 2.5, 1.25];
    const result = [];
    for (const plate of plates) {
      const count = Math.floor((perSide + 1e-9) / plate);
      if (count) result.push({ plate, count });
      perSide = Math.round((perSide - count * plate) * 100) / 100;
    }
    return { barKg, perSideKg: Math.max(0, (Number(totalKg || 0) - barKg) / 2), plates: result, remainderKg: perSide };
  }

  function suggestNextSet(previousTop, repRange = '8-12') {
    if (!previousTop) return null;
    const [minReps, maxReps] = String(repRange).split('-').map(Number);
    const weight = Number(previousTop.weight || 0);
    const reps = Number(previousTop.reps || 0);
    const actualRir = previousTop.actualRir === undefined || previousTop.actualRir === ''
      ? null : Number(previousTop.actualRir);
    let suggestedWeight = weight;
    let suggestedReps = reps;
    let reason = '지난 기록을 기준으로 시작하세요.';
    if (maxReps && reps >= maxReps && (actualRir === null || actualRir >= 1)) {
      suggestedWeight = Math.round(weight * 1.025 * 2) / 2;
      suggestedReps = minReps || reps;
      reason = '목표 횟수 상단에 도달해 중량을 약 2.5% 올렸어요.';
    } else if (actualRir !== null && actualRir >= 3) {
      suggestedWeight = Math.round(weight * 1.025 * 2) / 2;
      reason = '지난 세트에 여유가 있어 중량을 약 2.5% 올렸어요.';
    } else if (minReps && reps < minReps) {
      suggestedWeight = Math.round(weight * 0.95 * 2) / 2;
      suggestedReps = minReps;
      reason = '목표 횟수에 못 미쳐 중량을 약 5% 낮췄어요.';
    } else if (reps) {
      suggestedReps = reps + 1;
      reason = '같은 중량에서 1회 더 목표로 해보세요.';
    }
    return { weight: suggestedWeight, reps: suggestedReps, reason };
  }

  function formCues(exercise) {
    const name = exercise?.name || '';
    const muscle = exercise?.muscle || '';
    if (/스쿼트|레그 프레스|핵 스쿼트/.test(name)) return ['발 전체로 바닥을 밀어내세요.', '무릎은 발끝 방향을 따라가게 하세요.', '내려갈 때 숨을 들이마시고 몸통을 단단히 유지하세요.'];
    if (/데드리프트|힙 쓰러스트/.test(name)) return ['엉덩이를 뒤로 보내며 힌지 동작을 만드세요.', '등이 둥글게 말리지 않게 가슴을 펴세요.', '정점에서 둔근을 강하게 조이세요.'];
    if (/프레스|푸시다운|딥/.test(name)) return ['어깨가 귀 쪽으로 올라가지 않게 내리세요.', '손목과 팔꿈치를 같은 선에 두세요.', '내릴 때 근육이 늘어나는 느낌을 유지하세요.'];
    if (/로우|풀업|랫풀다운|풀다운/.test(name)) return ['팔보다 팔꿈치를 뒤로 보낸다고 생각하세요.', '어깨를 내리고 가슴을 펴세요.', '반동 없이 등 근육으로 당기세요.'];
    if (/컬/.test(name)) return ['팔꿈치 위치를 고정하세요.', '손목을 꺾지 말고 이두로 들어 올리세요.', '내릴 때도 천천히 버티세요.'];
    if (/레터럴|레이즈|펙덱/.test(name)) return ['팔꿈치를 살짝 굽힌 채 유지하세요.', '승모근보다 어깨 옆면으로 들어 올리세요.', '내릴 때 힘을 풀지 마세요.'];
    if (muscle === '복근') return ['갈비뼈를 골반 쪽으로 말아 넣으세요.', '허리를 과하게 꺾지 마세요.', '호흡을 내쉬며 복근을 조이세요.'];
    return ['통증 없는 범위에서 움직이세요.', '내릴 때 천천히, 올릴 때 힘 있게 움직이세요.', '목표 RIR에 맞춰 자세가 무너지기 전에 멈추세요.'];
  }

  return {
    estimateOneRepMax, exercisePerformance, buildCoaching, adjustmentsFromCoaching,
    readinessAdjustments, plateBreakdown, suggestNextSet, formCues
  };
});
