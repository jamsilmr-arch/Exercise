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

  function workingSetsOf(record) {
    const sets = Array.isArray(record) ? record : (record?.sets || []);
    return sets.filter((set) => (set.type === 'top' || set.type === 'main' || !set.type) && set.done !== false && Number(set.weight) > 0 && Number(set.reps) > 0);
  }

  // 더블 프로그레션: 전 세트(탑+본)가 반복 범위 상한에 도달했을 때만 중량을 올리고
  // 반복은 하한으로 리셋한다. 미달이면 중량은 유지하고 반복 +1을 목표로 한다.
  // 같은 중량에서 3회 연속 정체(전 세트 상한 미도달 + 총 반복수 무진전)면 -10% 감량을 제안한다.
  function suggestNextSet(previous, repRange = '8-12', history = []) {
    const sets = workingSetsOf(previous);
    if (!sets.length) return null;
    const [minReps, maxReps] = String(repRange).split('-').map(Number);
    const topSet = sets.find((set) => set.type === 'top') || sets[0];
    const weight = Number(topSet.weight || 0);
    const roundHalf = (value) => Math.round(value * 2) / 2;
    const allAtMax = maxReps > 0 && sets.every((set) => Number(set.reps) >= maxReps);

    const recent = (history || []).map(workingSetsOf).filter((items) => items.length).slice(0, 3);
    if (!allAtMax && recent.length >= 3) {
      const sameWeight = recent.every((items) => {
        const top = items.find((set) => set.type === 'top') || items[0];
        return Math.abs(Number(top.weight) - weight) < 0.01;
      });
      const noneAtMax = recent.every((items) => !(maxReps > 0 && items.every((set) => Number(set.reps) >= maxReps)));
      const totalReps = recent.map((items) => items.reduce((sum, set) => sum + Number(set.reps || 0), 0));
      if (sameWeight && noneAtMax && totalReps[0] <= totalReps[2]) {
        return {
          weight: roundHalf(weight * 0.9),
          reps: minReps || Number(topSet.reps),
          reason: `같은 중량에서 3회 연속 정체라 중량을 10% 낮춰 다시 쌓아 올려요.`
        };
      }
    }

    if (allAtMax) {
      return {
        weight: roundHalf(weight * 1.025),
        reps: minReps || Number(topSet.reps),
        reason: '지난번 전 세트 상한 도달이라 중량을 2.5% 올리고 반복은 하한부터 다시 시작해요.'
      };
    }
    const lowestReps = Math.min(...sets.map((set) => Number(set.reps)));
    if (minReps && lowestReps < minReps) {
      return {
        weight,
        reps: Math.min(minReps, lowestReps + 1),
        reason: '지난번 반복 하한에 못 미쳐 중량은 유지하고 1회 더 목표로 해요.'
      };
    }
    return {
      weight,
      reps: Math.min(maxReps || lowestReps + 1, lowestReps + 1),
      reason: '전 세트 상한 도달 전이라 중량은 유지하고 1회 더 목표로 해요.'
    };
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
