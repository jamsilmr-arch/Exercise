// JHP 루틴 원본 데이터
// 온보딩, 홈, 루틴, 운동 화면은 모두 이 파일의 routineDB를 사용합니다.
(function () {
  const ex = (name, muscle, sets = 3, targetRir = 1, repRange = '8-12', warmupSets = 1) => ({
    name,
    muscle,
    sets,
    targetRir,
    repRange,
    warmupSets
  });

  const day = (label, exercises) => ({
    type: 'workout',
    label,
    exercises,
    count: exercises.length,
    texts: exercises.map((item) => item.name)
  });

  const rest = (days = 1) => ({ type: 'rest', days });

  const routine = (id, title, chips, desc, timeline, strengthRatio = 25) => ({
    id,
    title,
    chips,
    desc,
    timeline,
    strengthRatio,
    frequency: timeline.filter((item) => item.type === 'workout').length
  });

  const fullA = (label = 'Day 1') => day(label, [
    ex('스쿼트', '대퇴사두', 3, 2, '5-8'),
    ex('벤치 프레스', '가슴', 3, 1, '6-10'),
    ex('바벨 로우', '등 중/상부', 3, 1, '8-12'),
    ex('루마니안 데드리프트', '햄스트링', 2, 2, '8-10'),
    ex('덤벨 레터럴 레이즈', '어깨(전/측면)', 3, 0, '12-20'),
    ex('케이블 크런치', '복근', 3, 1, '10-15')
  ]);

  const fullB = (label = 'Day 2') => day(label, [
    ex('레그 프레스', '대퇴사두', 3, 1, '10-15'),
    ex('인클라인 덤벨 프레스', '가슴', 3, 1, '8-12'),
    ex('랫풀다운', '광배근', 3, 1, '8-12'),
    ex('힙 쓰러스트', '둔근', 3, 1, '8-12'),
    ex('머신 숄더 프레스', '어깨(전/측면)', 3, 1, '8-12'),
    ex('바벨 프리처 컬', '이두근', 2, 0, '8-12')
  ]);

  const fullC = (label = 'Day 3') => day(label, [
    ex('머신 핵 스쿼트', '대퇴사두', 3, 1, '8-12'),
    ex('체스트 프레스 머신', '가슴', 3, 1, '8-12'),
    ex('체스트 서포티드 티바 로우', '등 중/상부', 3, 1, '8-12'),
    ex('시티드 햄스트링 컬', '햄스트링', 3, 0, '10-15'),
    ex('케이블 레터럴 레이즈', '어깨(전/측면)', 3, 0, '12-20'),
    ex('트라이셉 푸시다운', '삼두근', 2, 0, '10-15')
  ]);

  const upperA = (label = 'Day 1') => day(label, [
    ex('벤치 프레스', '가슴', 4, 1, '6-10'),
    ex('체스트 서포티드 티바 로우', '등 중/상부', 4, 1, '8-12'),
    ex('머신 숄더 프레스', '어깨(전/측면)', 3, 1, '8-12'),
    ex('랫풀다운', '광배근', 3, 1, '8-12'),
    ex('덤벨 레터럴 레이즈', '어깨(전/측면)', 4, 0, '12-20'),
    ex('바벨 프리처 컬', '이두근', 3, 0, '8-12'),
    ex('트라이셉 푸시다운', '삼두근', 3, 0, '10-15')
  ]);

  const upperB = (label = 'Day 3') => day(label, [
    ex('인클라인 프레스', '가슴', 4, 1, '8-12'),
    ex('풀업 오버 그립', '광배근', 3, 1, '5-10'),
    ex('펙덱 플라이', '가슴', 3, 0, '12-15'),
    ex('시티드 로우', '등 중/상부', 3, 1, '10-15'),
    ex('리버스 펙덱', '어깨(후면)', 3, 0, '12-20'),
    ex('해머 컬', '이두근', 3, 0, '10-15'),
    ex('오버헤드 트라이셉 익스텐션', '삼두근', 3, 0, '10-15')
  ]);

  const lowerA = (label = 'Day 2') => day(label, [
    ex('스쿼트', '대퇴사두', 4, 2, '5-8'),
    ex('루마니안 데드리프트', '햄스트링', 3, 2, '8-10'),
    ex('레그 익스텐션', '대퇴사두', 3, 0, '12-15'),
    ex('시티드 햄스트링 컬', '햄스트링', 3, 0, '10-15'),
    ex('힙 어브덕션', '둔근', 3, 0, '12-20'),
    ex('카프 레이즈', '종아리', 4, 0, '10-15')
  ]);

  const lowerB = (label = 'Day 4') => day(label, [
    ex('머신 핵 스쿼트', '대퇴사두', 4, 1, '8-12'),
    ex('힙 쓰러스트', '둔근', 3, 1, '8-12'),
    ex('레그 프레스', '대퇴사두', 3, 1, '10-15'),
    ex('레그 컬', '햄스트링', 3, 0, '10-15'),
    ex('이너 타이', '내전근', 2, 0, '12-20'),
    ex('카프 레이즈', '종아리', 4, 0, '10-15')
  ]);

  const pushDay = (label = 'Day 1') => day(label, [
    ex('벤치 프레스', '가슴', 4, 1, '6-10'),
    ex('인클라인 프레스', '가슴', 3, 1, '8-12'),
    ex('머신 숄더 프레스', '어깨(전/측면)', 3, 1, '8-12'),
    ex('덤벨 레터럴 레이즈', '어깨(전/측면)', 4, 0, '12-20'),
    ex('펙덱 플라이', '가슴', 3, 0, '12-15'),
    ex('트라이셉 푸시다운', '삼두근', 3, 0, '10-15')
  ]);

  const pullDay = (label = 'Day 2') => day(label, [
    ex('풀업 오버 그립', '광배근', 4, 1, '5-10'),
    ex('체스트 서포티드 티바 로우', '등 중/상부', 3, 1, '8-12'),
    ex('랫풀다운', '광배근', 3, 1, '8-12'),
    ex('리버스 펙덱', '어깨(후면)', 3, 0, '12-20'),
    ex('바벨 프리처 컬', '이두근', 3, 0, '8-12'),
    ex('해머 컬', '이두근', 2, 0, '10-15')
  ]);

  const legsDay = (label = 'Day 3') => lowerA(label);

  const torsoDay = (label = 'Day 1') => day(label, [
    ex('벤치 프레스', '가슴', 4, 1, '6-10'),
    ex('체스트 서포티드 티바 로우', '등 중/상부', 4, 1, '8-12'),
    ex('인클라인 프레스', '가슴', 3, 1, '8-12'),
    ex('랫풀다운', '광배근', 3, 1, '8-12'),
    ex('머신 숄더 프레스', '어깨(전/측면)', 3, 1, '8-12'),
    ex('케이블 크런치', '복근', 3, 1, '10-15')
  ]);

  const limbsDay = (label = 'Day 2') => day(label, [
    ex('덤벨 레터럴 레이즈', '어깨(전/측면)', 5, 0, '12-20'),
    ex('바벨 프리처 컬', '이두근', 4, 0, '8-12'),
    ex('트라이셉 푸시다운', '삼두근', 4, 0, '10-15'),
    ex('리버스 펙덱', '어깨(후면)', 3, 0, '12-20'),
    ex('해머 컬', '이두근', 3, 0, '10-15'),
    ex('오버헤드 트라이셉 익스텐션', '삼두근', 3, 0, '10-15')
  ]);

  const captainDay2a = () => day('Day 2a', [
    ex('머신 숄더 프레스', '어깨(전/측면)', 4, 1, '8-12'),
    ex('풀업 오버 그립', '광배근', 3, 1, '5-10'),
    ex('덤벨 레터럴 레이즈', '어깨(전/측면)', 5, 0, '12-20'),
    ex('체스트 서포티드 티바 로우', '등 중/상부', 3, 1, '8-12'),
    ex('바벨 프리처 컬', '이두근', 3, 0, '8-12'),
    ex('AB 슬라이스', '복근', 3, 1, '10-15')
  ]);

  const womenFull = (label = 'Day 1') => day(label, [
    ex('힙 쓰러스트', '둔근', 4, 1, '8-12'),
    ex('레그 프레스', '대퇴사두', 3, 1, '10-15'),
    ex('랫풀다운', '광배근', 3, 1, '8-12'),
    ex('체스트 프레스 머신', '가슴', 3, 1, '8-12'),
    ex('힙 어브덕션', '둔근', 3, 0, '12-20'),
    ex('케이블 킥백', '둔근', 2, 0, '12-15')
  ]);

  window.routineDB = {
    rt_captain: routine(
      'rt_captain',
      '캡틴 아메리카 루틴',
      ['남성'],
      '상체 볼륨과 어깨·팔 자극을 높게 가져가는 루틴입니다. 5주 진행 후 1주 디로딩으로 이어집니다.',
      [upperA('Day 1'), limbsDay('Day 2'), lowerA('Day 3'), rest(), upperB('Day 1a'), captainDay2a(), lowerB('Day 3a')],
      0
    ),
    rt_fashion: routine(
      'rt_fashion',
      '패션근육 루틴',
      ['패션근육', '미니멀리스트', '남성'],
      '어깨, 가슴, 등, 팔의 시각적 균형을 우선하는 루틴입니다.',
      [upperA('Day 1'), lowerA('Day 2'), upperB('Day 3'), rest()],
      0
    ),
    rt_2_full: routine(
      'rt_2_full',
      '주 2회 무분할 루틴',
      ['남성'],
      '주 2회 전신을 고르게 자극하는 루틴입니다.',
      [fullA('Day 1'), rest(2), fullB('Day 2'), rest(3)]
    ),
    rt_3_hybrid: routine(
      'rt_3_hybrid',
      '주 3회 (상체-하체-전신) 루틴',
      ['상체-하체-전신', '남성'],
      '상체와 하체를 나누고 마지막 날 전신으로 보완하는 루틴입니다.',
      [upperA('Day 1'), rest(), lowerA('Day 2'), rest(), fullC('Day 3'), rest(2)]
    ),
    rt_3_full: routine(
      'rt_3_full',
      '주 3회 무분할 (전신-전신-전신) 루틴',
      ['전신-전신-전신', '남성'],
      '매 세션 전신을 자극해 부위별 빈도를 높이는 루틴입니다.',
      [fullA('Day 1'), rest(), fullB('Day 2'), rest(), fullC('Day 3'), rest(2)]
    ),
    rt_4_hybrid: routine(
      'rt_4_hybrid',
      '주 4회 (밀기-당기기-하체-전신) 루틴',
      ['밀기-당기기-하체-전신', '남성'],
      '밀기, 당기기, 하체를 나눈 뒤 전신으로 부족한 부위를 보완합니다.',
      [pushDay('Day 1'), pullDay('Day 2'), rest(), legsDay('Day 3'), fullA('Day 4'), rest(2)]
    ),
    rt_4_split: routine(
      'rt_4_split',
      '주 4회 (상체-하체-상체-하체) 루틴',
      ['상체-하체-상체-하체', '남성'],
      '상체와 하체를 각각 주 2회 자극하는 루틴입니다.',
      [upperA('Day 1'), lowerA('Day 2'), rest(), upperB('Day 3'), lowerB('Day 4'), rest(2)]
    ),
    rt_5_push_pull: routine(
      'rt_5_push_pull',
      '주 5회 (밀기-당기기-하체-밀기-당기기) 루틴',
      ['밀기-당기기-하체-밀기-당기기', '남성'],
      '상체 빈도를 높이고 하체를 주 1회 강하게 가져가는 루틴입니다.',
      [pushDay('Day 1'), pullDay('Day 2'), legsDay('Day 3'), rest(), pushDay('Day 4'), pullDay('Day 5'), rest()]
    ),
    rt_5_hybrid: routine(
      'rt_5_hybrid',
      '주 5회 (상체-하체-상체-하체-상체) 루틴',
      ['상체-하체-상체-하체-상체', '남성'],
      '상체 3회, 하체 2회로 구성한 루틴입니다.',
      [upperA('Day 1'), lowerA('Day 2'), upperB('Day 3'), rest(), lowerB('Day 4'), torsoDay('Day 5'), rest()]
    ),
    rt_6_push_pull: routine(
      'rt_6_push_pull',
      '주 6회 (밀기-당기기-하체) 루틴',
      ['밀기-당기기-하체', '남성'],
      '밀기, 당기기, 하체를 주 2회씩 반복하는 루틴입니다.',
      [pushDay('Day 1'), pullDay('Day 2'), legsDay('Day 3'), pushDay('Day 4'), pullDay('Day 5'), lowerB('Day 6'), rest()]
    ),
    rt_6_body_limb_lower: routine(
      'rt_6_body_limb_lower',
      '주 6회 (몸통-말단-하체) 루틴',
      ['몸통-말단-하체', '남성'],
      '몸통, 말단, 하체를 주 2회씩 반복하는 루틴입니다.',
      [torsoDay('Day 1'), limbsDay('Day 2'), lowerA('Day 3'), torsoDay('Day 4'), limbsDay('Day 5'), lowerB('Day 6'), rest()]
    ),
    rt_w_fitness: routine(
      'rt_w_fitness',
      '여성 헬스 루틴',
      ['여성'],
      '전신 균형과 둔근 자극을 함께 가져가는 루틴입니다.',
      [womenFull('Day 1'), rest(), upperA('Day 2'), rest(), lowerB('Day 3'), rest(2)]
    ),
    rt_w_hipup: routine(
      'rt_w_hipup',
      '힙업 루틴',
      ['여성'],
      '둔근 빈도와 볼륨을 높인 루틴입니다.',
      [womenFull('Day 1'), upperA('Day 2'), rest(), lowerB('Day 3'), womenFull('Day 4'), rest(2)]
    ),
    rt_w_hiponly: routine(
      'rt_w_hiponly',
      '힙 only 루틴',
      ['여성', '힙 only'],
      '둔근 운동 비중을 가장 높인 루틴입니다.',
      [womenFull('Day 1'), rest(), lowerB('Day 2'), rest(), womenFull('Day 3'), rest(2)]
    )
  };

  window.JHP_MUSCLE_GROUPS = [
    { title: '기타', items: ['복근', '목', '기립근'] },
    { title: '상체', items: ['가슴', '어깨(전/측면)', '어깨(후면)', '등 중/상부', '광배근', '이두근', '삼두근', '전완'] },
    { title: '하체', items: ['대퇴사두', '둔근', '종아리', '내전근', '햄스트링'] }
  ];

  window.JHP_CONDITION_TEXT = {
    1: '의욕이 없고 아주 피곤해요',
    2: '조금 지치고 귀찮아요',
    3: '평소와 같이 무난해요',
    4: '의욕이 넘치고 컨디션 최상이에요!'
  };
})();
