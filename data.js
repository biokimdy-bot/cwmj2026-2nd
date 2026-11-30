(function (global) {
  "use strict";

  const AREA_META = {
    autonomy: {
      id: "autonomy",
      label: "자율·자치",
      fullLabel: "자율·자치활동",
      neisLimitBytes: 1500
    },
    career: {
      id: "career",
      label: "진로",
      fullLabel: "진로활동",
      neisLimitBytes: 1500
    },
    other: {
      id: "other",
      label: "기타",
      fullLabel: "기타 / 개인별 특기사항",
      neisLimitBytes: 1500
    }
  };

  function buildDefaultActivities() {
    const baseTemplates = [
      {
        key: "auto-1",
        area: "autonomy",
        title: "학급 자치 회의 및 공동체 약속 제정",
        period: "1·2학기 상시",
        description: "학급 현안을 스스로 발굴하고 토론과 합의를 통해 해결 방안을 실행하는 활동"
      },
      {
        key: "auto-2",
        area: "autonomy",
        title: "학교폭력 예방 및 상호존중 캠페인",
        period: "1학기(4월)",
        description: "또래 간 존중 문화를 확산하기 위한 홍보물 제작 및 캠페인 운영"
      },
      {
        key: "auto-3",
        area: "autonomy",
        title: "탄소중립·에너지 절약 실천 프로젝트",
        period: "연중(5~10월)",
        description: "교실 내 분리배출·전력 절감 방안을 기획하고 실천 결과를 점검하는 활동"
      },
      {
        key: "career-1",
        area: "career",
        title: "전공·계열 심화 탐구 프로젝트",
        period: "1~2학기",
        description: "관심 분야의 핵심 주제를 선정하여 자료 조사·분석 후 탐구 보고서를 작성하는 활동"
      },
      {
        key: "career-2",
        area: "career",
        title: "직업인 초청 특강 및 직무 인터뷰",
        period: "1학기(6월)",
        description: "현직 전문가의 강연을 듣고 직무 역량과 미래 변화에 대해 질의·성찰하는 활동"
      },
      {
        key: "career-3",
        area: "career",
        title: "진로 로드맵 및 포트폴리오 설계",
        period: "2학기(10월)",
        description: "자신의 흥미·적성 검사 결과를 바탕으로 선택 과목과 진로 계획을 구체화하는 활동"
      },
      {
        key: "other-1",
        area: "other",
        title: "독서·인문 나눔 및 학급 서평 공유회",
        period: "2학기(9월)",
        description: "공통 주제 도서를 읽고 비경쟁 독서토론과 서평 전시를 운영하는 활동"
      }
    ];

    const list = [];
    for (let classNum = 1; classNum <= 7; classNum++) {
      baseTemplates.forEach((tpl) => {
        list.push({
          id: `act-c${classNum}-${tpl.key}`,
          classNum,
          area: tpl.area,
          title: tpl.title,
          period: tpl.period,
          description: tpl.description,
          origin: "teacher",
          createdBy: "교사"
        });
      });
    }
    // 3반 특색 예시 활동 1개 추가
    list.push({
      id: "act-c3-career-extra",
      classNum: 3,
      area: "career",
      title: "우리 동네 사회문제 해결 데이터 탐구",
      period: "2학기(10월)",
      description: "3반 특색 활동: 지역 생활 데이터를 활용해 개선안을 제안하는 활동",
      origin: "teacher",
      createdBy: "교사"
    });
    return list;
  }

  const DEFAULT_ACTIVITIES = buildDefaultActivities();

  const DEFAULT_SUBMISSIONS = [
    {
      id: "sub-1",
      studentId: "20305",
      studentName: "김민준",
      classNum: 3,
      area: "autonomy",
      activityId: "act-c3-auto-1",
      activityTitle: "학급 자치 회의 및 공동체 약속 제정",
      activityOrigin: "teacher",
      period: "2026.03 ~ 2026.09",
      role: "학급 자치회 서기 및 안건 조율 담당",
      motivation: "쉬는 시간 교실 소음과 분리배출 미흡 문제로 학급 내 작은 갈등이 잦아, 모두가 납득할 수 있는 기준을 세우고 싶었음.",
      content: "학급 구성원 28명을 대상으로 익명 설문을 진행해 불편 사례를 수치로 정리하고, 자치 회의에서 찬반 의견을 정리하며 대안을 조율함. 일방적 벌칙 대신 '실천 체크리스트와 주간 칭찬 릴레이' 방식을 제안해 합의를 이끌어냄.",
      reflection: "규칙을 정하는 것보다 구성원이 스스로 동의하고 지키고 싶게 만드는 설득과 경청의 과정이 훨씬 중요함을 깨달음. 이후 회의 진행 시 소수 의견도 반드시 기록하고 반영하려 노력하게 됨.",
      createdAt: "2026-10-12T10:15:00"
    },
    {
      id: "sub-2",
      studentId: "20305",
      studentName: "김민준",
      classNum: 3,
      area: "autonomy",
      activityId: "act-c3-auto-3",
      activityTitle: "탄소중립·에너지 절약 실천 프로젝트",
      activityOrigin: "teacher",
      period: "2026.05 ~ 2026.10",
      role: "학급 에너지 지킴이 팀장",
      motivation: "빈 교실에도 냉난방기와 조명이 켜져 있는 경우가 많아 우리 반부터 에너지 낭비를 줄여보고자 지원함.",
      content: "2주간 점심시간과 방과 후 교실 대기전력 및 소등 여부를 직접 점검표로 기록해 시각화하고, 스위치 옆에 직관적인 안내 스티커를 부착함. 급우들의 참여를 높이기 위해 주간 실천 결과를 학급 게시판 그래프로 공유함.",
      reflection: "데이터로 현황을 보여주니 친구들의 행동 변화가 빠르게 나타나는 것을 확인함. 작은 생활 습관 개선도 기록과 피드백이 뒷받침되면 지속 가능한 공동체 문화로 자리 잡을 수 있음을 배움.",
      createdAt: "2026-10-18T14:20:00"
    },
    {
      id: "sub-3",
      studentId: "20305",
      studentName: "김민준",
      classNum: 3,
      area: "career",
      activityId: "act-c3-career-1",
      activityTitle: "전공·계열 심화 탐구 프로젝트",
      activityOrigin: "teacher",
      period: "2026.06 ~ 2026.10",
      role: "주제 선정 및 공공데이터 분석·발표",
      motivation: "도시공학 및 데이터 분석 분야에 관심이 생겨 우리 지역 통학로 안전 문제를 데이터로 분석해 보고 싶었음.",
      content: "공공데이터포털의 보행자 교통사고 통계와 학교 주변 횡단보도·신호등 위치 자료를 수집해 위험 구간 지도를 제작함. 설문조사를 통해 학생들의 실제 체감 위험 요소를 교차 검증하고 개선 제안서를 작성해 발표함.",
      reflection: "통계 수치만으로는 놓치기 쉬운 현장 맥락을 설문과 답사로 보완하며 데이터를 해석하는 시야가 넓어짐. 앞으로 공간정보(GIS) 기반 도시 안전 설계 분야로 탐구를 확장하고 싶음.",
      createdAt: "2026-10-25T16:40:00"
    },
    {
      id: "sub-4",
      studentId: "20305",
      studentName: "김민준",
      classNum: 3,
      area: "career",
      activityId: "act-career-custom-1",
      activityTitle: "교내 빅데이터·AI 윤리 동아리 연합 세미나",
      activityOrigin: "student",
      period: "2026.09 (3시간)",
      role: "발제자(알고리즘 편향 사례 발표)",
      motivation: "데이터 분석 진로를 준비하면서 기술의 정확성뿐만 아니라 사회적 공정성과 윤리적 기준이 궁금해 직접 세미나 참여를 신청함.",
      content: "교통·치안 예측 알고리즘에서 학습 데이터 편향이 어떤 차별을 낳는지 해외 사례를 조사해 10분 발제를 진행하고, 동료들과 '공공 데이터 활용 시 필수 검증 기준'에 대해 토론함.",
      reflection: "데이터는 객관적이라는 막연한 믿음에서 벗어나, 수집·가공 단계의 윤리적 책임이 중요함을 깊이 인식하게 됨.",
      createdAt: "2026-11-02T11:10:00"
    },
    {
      id: "sub-5",
      studentId: "20312",
      studentName: "이서연",
      classNum: 3,
      area: "autonomy",
      activityId: "act-c3-auto-2",
      activityTitle: "학교폭력 예방 및 상호존중 캠페인",
      activityOrigin: "teacher",
      period: "2026.04",
      role: "캠페인 카드뉴스 기획 및 또래 공감 부스 운영",
      motivation: "사소한 언어습관과 온라인 댓글이 친구에게 큰 상처가 될 수 있다는 문제의식에서 출발함.",
      content: "일상 속 무심코 쓰는 배제적 표현을 '존중의 말'로 바꿔보는 참여형 보드를 제작해 등굣길 부스를 운영함. 120여 명의 학생이 직접 다짐 문구를 작성하며 참여하도록 안내함.",
      reflection: "일방적인 경고 문구보다 친구들이 직접 참여해 생각을 적어보는 방식이 공감을 끌어내는 데 훨씬 효과적임을 체감함.",
      createdAt: "2026-09-20T09:30:00"
    },
    {
      id: "sub-6",
      studentId: "20312",
      studentName: "이서연",
      classNum: 3,
      area: "career",
      activityId: "act-c3-career-2",
      activityTitle: "직업인 초청 특강 및 직무 인터뷰",
      activityOrigin: "teacher",
      period: "2026.06",
      role: "사전 질문지 작성 및 보건의료 분야 인터뷰 진행",
      motivation: "간호·보건 계열 진학을 희망하며 실제 임상 현장에서 요구되는 의사소통 역량과 고충을 듣고 싶었음.",
      content: "현직 간호사 강연 전, 환자와 보호자 간 갈등 상황에서의 대처법과 팀 의료 협업에 관한 심층 질문을 준비해 인터뷰를 진행함. 강연 후 보건 계열 희망 친구들과 핵심 내용을 카드 요약본으로 정리해 공유함.",
      reflection: "전문 지식 못지않게 위기 상황에서의 침착한 경청과 공감 능력이 의료인의 핵심 역량임을 깨닫고, 평소 교내 또래 상담 활동에서도 경청 태도를 실천하려 노력하게 됨.",
      createdAt: "2026-09-28T15:10:00"
    },
    {
      id: "sub-7",
      studentId: "20319",
      studentName: "박지훈",
      classNum: 3,
      area: "other",
      activityId: "act-c3-other-1",
      activityTitle: "독서·인문 나눔 및 학급 서평 공유회",
      activityOrigin: "teacher",
      period: "2026.09",
      role: "독서토론 사회자 및 서평집 편집",
      motivation: "기후 위기와 기술 발전에 대한 다양한 관점을 친구들과 나누며 사고의 폭을 넓히고자 참여함.",
      content: "선정 도서 중 과학기술과 사회 책임을 다룬 부분을 발췌해 질문지를 만들고, 발언 기회가 고르게 돌아가도록 토론 진행 규칙을 설계함. 친구들의 서평을 모아 학급 미니 문집으로 엮어 게시함.",
      reflection: "다른 사람의 해석을 경청하고 질문을 던지는 과정을 통해 내 생각의 빈틈을 발견하고 논리적으로 표현하는 힘이 길러짐.",
      createdAt: "2026-10-08T13:05:00"
    },
    {
      id: "sub-8",
      studentId: "20104",
      studentName: "정하은",
      classNum: 1,
      area: "autonomy",
      activityId: "act-c1-auto-1",
      activityTitle: "학급 자치 회의 및 공동체 약속 제정",
      activityOrigin: "teacher",
      period: "2026.04",
      role: "1반 학급 반장 및 회의 진행",
      motivation: "학급 행사 준비 시 의견이 흩어지는 문제를 해결하고 모두가 참여하는 회의 구조를 만들고자 함.",
      content: "안건별 찬반 스티커 투표와 소그룹 5분 토의 방식을 도입해 모든 반원이 발언 기회를 갖도록 운영함.",
      reflection: "소수 의견까지 존중하는 절차가 공동체 신뢰를 높이는 핵심임을 확인함.",
      createdAt: "2026-10-02T11:00:00"
    }
  ];

  // ==================== 학번에서 반 추출 유틸 ====================
  function parseClassFromStudentId(studentId) {
    const raw = String(studentId || "").trim();
    if (!raw) return null;

    // 예: 20305 -> 5자리(학년1 + 반2 + 번호2) -> 가운데 2자리 '03' -> 3반
    if (/^\d{5}$/.test(raw)) {
      const cls = parseInt(raw.slice(1, 3), 10);
      return cls >= 1 && cls <= 20 ? cls : null;
    }
    // 예: 2305 -> 4자리(학년1 + 반1 + 번호2) -> 가운데 1자리 '3' -> 3반
    if (/^\d{4}$/.test(raw)) {
      const cls = parseInt(raw.slice(1, 2), 10);
      return cls >= 1 && cls <= 20 ? cls : null;
    }
    // 예: 2-3-5, 2학년 3반 등
    const separated = raw.match(/^\d+\D+(\d{1,2})(?:\D+\d+)?$/);
    if (separated) {
      const cls = parseInt(separated[1], 10);
      return cls >= 1 && cls <= 20 ? cls : null;
    }
    const banMatch = raw.match(/(\d{1,2})\s*반/);
    if (banMatch) {
      const cls = parseInt(banMatch[1], 10);
      return cls >= 1 && cls <= 20 ? cls : null;
    }
    return null;
  }

  // ==================== NEIS 바이트 & 기재요령 점검 유틸 ====================
  function calculateNeisStats(text) {
    const str = text || "";
    const charCount = str.length;
    const charCountNoSpace = str.replace(/\s/g, "").length;
    let bytes = 0;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      bytes += code <= 0x7f ? 1 : 3;
    }
    return { charCount, charCountNoSpace, bytes };
  }

  const DEFAULT_GUIDE = {
    title: "2026학년도 학교생활기록부 기재요령 (고등학교 공식 기준)",
    text: `[2026학년도 학교생활기록부 기재요령(교육부·17개 시도교육청·KERIS) 기반 필수 준수 사항]

1. 작성 주체·시점·문체 (훈령 제4조 및 p.19, p.30)
- 교사가 평소 학생을 직접 관찰·평가한 내용을 바탕으로 '3인칭 교사 관찰자 시점'으로 작성한다.
- 학생이 제출한 소감문·자기평가서 등의 1인칭 자기서술·희망 어투('~하고 싶음', '~고 싶었음', '~깨달음', '~느낌', '~배움', '~다짐함')를 그대로 옮기지 않고, 교사 관찰 표현('~하고자 하는 의지를 보임', '~의 중요성을 인식함', '~역량을 함양함')으로 변환한다.
- 문장은 명사형 어미('~함.', '~임.', '~보임.')로 종결하며, '학생은/본 학생은' 주어는 생략한다. 특수문자·문단구분 기호(번호) 입력을 지양한다.

2. 창의적 체험활동 영역별 기재 원칙 (제13조, p.77~86, p.208)
- 입력 가능 최대 글자수: 자율·자치활동 특기사항 500자(1,500 Byte), 진로활동 특기사항 500자(1,500 Byte).
- 자율·자치활동: 활동결과보다 과정에서 드러난 개별적 행동 특성, 참여도, 협력도, 실제적 역할 위주로 기재한다. (임원 활동 시 '전교/학년/학급' 구분 및 재임기간 병기)
- 진로활동: 특기·진로와 관련된 학생의 자질, 수행한 노력과 활동, 태도 변화 등 실제적인 활동과 역할 위주로 기재한다.
- 자율탐구활동(p.82): 사교육 개입 없이 학교 내 학생 주도로 수행한 경우 특기사항(자료 수집·분석 능력 등)만 기재하며, 산출물(소논문 포함) 실적(제목, 연구주제, 참여인원, 소요시간)은 기재하지 않는다.

3. 절대 기재 불가 항목 (p.18~19)
- 각종 공인어학시험(TOEIC, TOEFL, TEPS, HSK, JLPT 등) 및 교내·외 인증시험 참여 사실·성적
- 교내·외 대회 참여 사실·성적·수상실적 ('대회' 용어 자체 기재 불가, 단순 행사명 변경 입력도 불가)
- 교외상(표창장, 감사장, 공로상 등), 모의고사·학력평가 성적
- 논문 학회지 투고·등재·발표, 도서출간, 지식재산권(특허·실용신안·상표·디자인) 출원·등록 사실
- 해외 활동실적(어학연수, 해외 봉사 등), 장학생·장학금 관련 내용
- 부모·친인척의 사회·경제적 지위(직종·직업·직장·직위명) 암시 내용
- 특정 대학명, 기관명(교육부 및 소속 6개 기관, 시도교육청·지원청·직속기관 외 불가), 상호명, 강사명
- 재학 고등학교를 알 수 있는 내용(학교명, 재단명, 학교 축제명, 학교 별칭 등 일체)
- 자격증 명칭 및 취득 사실, 단순 사실의 과장·허위 기재`,
    forbiddenWords:
      "대회, 수상, 1등, 최우수상, 우수상, 장려상, 금상, 은상, 동상, 표창장, 대학교, 학원, 과외, 토익, 토플, 텝스, TOEIC, TOEFL, TEPS, HSK, JLPT, 소논문, 특허, 실용신안, 도서출간, 장학금, 장학생, 어학연수, 하고 싶음, 고 싶음, 싶었음, 깨달음, 느낌, 다짐함"
  };

  function checkSaengibuGuardrails(text, guide) {
    const warnings = [];
    if (!text || !text.trim()) return warnings;

    const rules = [
      {
        pattern: /(하고\s*싶음|고\s*싶음|싶었음|싶다\.|깨달음|느낌\.|다짐함|생각함|저는|제가|내가)/g,
        message: "학생 1인칭 소감·희망('~하고 싶음', '~깨달음' 등 셀프 기재 문체)이 남아 있습니다. 교사 관찰 표현('~의지를 보임', '~을 인식함')으로 수정하세요."
      },
      {
        pattern: /(대회|수상|입상|최우수상|우수상|장려상|금상|은상|동상|1등|대상|표창장|감사장|공로상)/g,
        message: "2026 기재요령상 '대회' 용어 및 수상 실적(상명·등위·표창)은 창체 특기사항에 기재할 수 없습니다."
      },
      {
        pattern: /(대학교|대학명|학원|과외|토익|토플|텝스|TOEIC|TOEFL|TEPS|HSK|JLPT|인증시험|모의고사)/gi,
        message: "특정 대학명, 사교육, 공인어학·인증시험, 모의고사 관련 표현 포함 여부를 확인하세요."
      },
      {
        pattern: /(소논문|학회지|도서출간|특허|실용신안|장학금|장학생|어학연수)/g,
        message: "논문, 도서출간, 지식재산권(특허), 장학금, 해외연수 등 사교육 유발·기재 불가 항목 여부를 확인하세요."
      },
      {
        pattern: /(학생은|본 학생은|OOO)/g,
        message: "'학생은' 등 주어 반복 대신 생략형 서술('~함.')이 권장됩니다."
      },
      {
        pattern: /(했다\.|하였다\.|였다\.|이다\.|입니다\.|습니다\.)/g,
        message: "기재문 종결어미는 명사형('~함.', '~임.', '~보임.')으로 통일해야 합니다."
      },
      {
        pattern: /[•▪◆▶①②③④⑤]/g,
        message: "서술형 항목에는 특수문자·문단구분 기호 입력을 지양해야 합니다."
      }
    ];

    rules.forEach((rule) => {
      const matches = text.match(rule.pattern);
      if (matches && matches.length > 0) {
        const uniq = Array.from(new Set(matches)).join(", ");
        warnings.push(`${rule.message} (감지: ${uniq})`);
      }
    });

    if (guide && guide.forbiddenWords) {
      const customTerms = String(guide.forbiddenWords)
        .split(",")
        .map((w) => w.trim())
        .filter((w) => w.length > 0);
      const customHits = customTerms.filter((term) => text.includes(term));
      if (customHits.length > 0) {
        warnings.push(`가이드 금지어/주의 표현이 감지되었습니다: ${Array.from(new Set(customHits)).join(", ")}`);
      }
    }

    return warnings;
  }

  // ==================== 내장 AI 시뮬레이션 (활동별 역량 분석 & 초안 생성) ====================
  const COMPETENCY_BLUEPRINTS = [
    {
      id: "comp-leadership",
      name: "공동체 의식 및 민주적 소통·조율 리더십",
      triggers: ["회의", "자치", "갈등", "설문", "합의", "토론", "조율", "사회", "캠페인", "공감", "경청", "서기", "팀장", "모둠", "반장", "투표"],
      reasonTemplate: (hits) =>
        `구성원 의견 수렴과 합의 과정(${hits.join(", ")})이 드러나 공동체 기여도와 소통 리더십을 강조하기 좋습니다.`,
      keywords: ["공동체 역량", "민주적 합의", "경청과 설득"],
      clauseAngle: "구성원 간 의견을 경청하고 합리적으로 조율하는 소통 리더십을 발휘함."
    },
    {
      id: "comp-problem",
      name: "데이터 기반 문제해결력 및 실행력",
      triggers: ["문제", "점검", "수치", "데이터", "조사", "설계", "분석", "체크리스트", "그래프", "개선", "제안", "시각화", "실천", "답사"],
      reasonTemplate: (hits) =>
        `현황을 객관적으로 분석해 대안을 실행한 점(${hits.join(", ")})이 돋보여 실천적 문제해결력을 부각하기 적합합니다.`,
      keywords: ["문제인식", "자료분석", "대안실행"],
      clauseAngle: "현황을 객관적 자료로 점검하고 실현 가능한 대안을 직접 실행하는 문제해결력을 보임."
    },
    {
      id: "comp-career-inquiry",
      name: "자기주도적 진로 탐색 및 심화 탐구 역량",
      triggers: ["진로", "전공", "탐구", "연구", "보고서", "직업", "인터뷰", "특강", "강연", "관심", "분야", "확장", "로드맵", "직무", "전문"],
      reasonTemplate: (hits) =>
        `관심 분야를 질문과 심화 탐구로 연결한 흐름(${hits.join(", ")})이 뚜렷해 진로 주도성과 탐구 역량을 강조하기 좋습니다.`,
      keywords: ["진로주도성", "심화탐구", "질문생성"],
      clauseAngle: "자신의 진로 관심사를 심화 탐구와 후속 질문으로 확장하는 자기주도적 탐구 역량이 돋보임."
    },
    {
      id: "comp-ethics",
      name: "비판적 사고력 및 사회적 책임·윤리 의식",
      triggers: ["윤리", "책임", "공정", "차별", "기후", "탄소", "환경", "인문", "독서", "존중", "배제", "성찰", "맥락", "편향"],
      reasonTemplate: (hits) =>
        `사회적 의미와 윤리적 책임을 성찰한 점(${hits.join(", ")})을 통해 성숙한 시민의식과 비판적 사고를 강조할 수 있습니다.`,
      keywords: ["비판적 성찰", "윤리의식", "사회적 책임"],
      clauseAngle: "활동 속 사회적·윤리적 쟁점을 다각도로 성찰하며 공동체 가치를 내면화하는 태도를 보임."
    },
    {
      id: "comp-collaboration",
      name: "타인 공감 및 협력적 실천 역량",
      triggers: ["친구", "또래", "참여", "공유", "부스", "카드뉴스", "편집", "함께", "도움", "릴레이", "협력", "안내", "배려", "소수"],
      reasonTemplate: (hits) =>
        `동료들의 자발적 참여를 이끌고 성과를 나눈 과정(${hits.join(", ")})을 통해 공감과 협업 역량을 부각할 수 있습니다.`,
      keywords: ["공감능력", "협업태도", "참여유도"],
      clauseAngle: "동료의 눈높이에 맞춘 참여 방식을 고안하고 결과를 공유하며 협력적 태도를 실천함."
    }
  ];

  function builtinAnalyzeForSingleActivity(sub) {
    const text = `${sub.activityTitle} ${sub.role} ${sub.motivation} ${sub.content} ${sub.reflection}`;
    const scored = COMPETENCY_BLUEPRINTS.map((bp) => {
      const hits = bp.triggers.filter((t) => text.includes(t));
      return { bp, hits, score: hits.length };
    });
    scored.sort((a, b) => b.score - a.score);

    return scored.slice(0, 3).map((item) => {
      const displayHits =
        item.hits.length > 0 ? item.hits.slice(0, 3) : [sub.activityTitle.slice(0, 10) || "활동 내용"];
      return {
        id: item.bp.id,
        name: item.bp.name,
        reason: item.bp.reasonTemplate(displayHits),
        keywords: item.bp.keywords,
        clauseAngle: item.bp.clauseAngle
      };
    });
  }

  function cleanSentenceForNeis(raw) {
    if (!raw) return "";
    let s = raw.trim().replace(/\s+/g, " ");
    // 학생 1인칭 자기서술/희망/소감 문체를 교사 관찰 시점의 객관 서술로 엄격히 변환
    s = s
      .replace(/저는\s*/g, "")
      .replace(/제가\s*/g, "")
      .replace(/내가\s*/g, "")
      .replace(/저희\s*/g, "")
      .replace(/앞으로\s*/g, "향후 ")
      .replace(/해\s*보고\s*싶었음\.?/g, "탐구하고자 참여함.")
      .replace(/보고\s*싶었음\.?/g, "살펴보고자 참여함.")
      .replace(/만들고\s*싶었음\.?/g, "구축하고자 함.")
      .replace(/줄여보고자\s*지원함\.?/g, "줄이고자 자발적으로 참여함.")
      .replace(/확장하고\s*싶음\.?/g, "심화 탐구를 이어가고자 하는 학업적 의지를 보임.")
      .replace(/공부하고\s*싶음\.?/g, "지속적으로 탐구하고자 하는 의지를 나타냄.")
      .replace(/([가-힣]+)하고\s*싶음\.?/g, "$1하고자 하는 적극적인 의지를 보임.")
      .replace(/([가-힣]+)고\s*싶음\.?/g, "$1고자 하는 지속적인 관심을 나타냄.")
      .replace(/싶었음\.?/g, "고자 참여함.")
      .replace(/깨달음\.?/g, "중요성을 깊이 인식하는 태도를 보임.")
      .replace(/느낌\.?/g, "성찰하는 모습을 보임.")
      .replace(/체감함\.?/g, "확인하며 역량을 키움.")
      .replace(/배움\.?/g, "체득하며 성장함.")
      .replace(/넓어짐\.?/g, "확장하는 계기가 됨.")
      .replace(/길러짐\.?/g, "함양하는 모습을 보임.")
      .replace(/생각이\s*들었음\.?/g, "관점을 형성함.")
      .replace(/노력하게\s*됨\.?/g, "꾸준히 실천하는 태도를 보임.")
      .replace(/다짐함\.?/g, "실천 의지를 다짐.");
    if (!/[.!?]$/.test(s)) s += ".";
    return s;
  }

  function ensureNounEnding(sentence) {
    let s = (sentence || "").trim();
    if (!s) return "";
    s = s
      .replace(/했습니다\.?$/, "함.")
      .replace(/하였다\.?$/, "함.")
      .replace(/했다\.?$/, "함.")
      .replace(/입니다\.?$/, "임.")
      .replace(/이다\.?$/, "임.")
      .replace(/보였습니다\.?$/, "보임.")
      .replace(/느꼈습니다\.?$/, "성찰함.")
      .replace(/되었습니다\.?$/, "됨.");
    if (!s.endsWith(".")) s += ".";
    return s;
  }

  function builtinGenerateDraft({ pairs, targetArea, lengthMode, teacherMemo }) {
    const areaTitle = AREA_META[targetArea]?.label || "창체";

    const activityParagraphs = pairs.map(({ submission: sub, competency }, idx) => {
      const rolePart = sub.role ? `(${sub.role}) ` : "";
      const motPart = cleanSentenceForNeis(sub.motivation);
      const actPart = ensureNounEnding(cleanSentenceForNeis(sub.content));
      const refPart = ensureNounEnding(cleanSentenceForNeis(sub.reflection));
      const compAngle =
        competency.clauseAngle || `${competency.name} 역량이 돋보임.`;

      if (lengthMode === "short") {
        return `'${sub.activityTitle}' 활동에 참여하여 ${rolePart}${actPart} 특히 ${compAngle}`;
      }
      if (lengthMode === "detailed") {
        return `${idx === 0 ? "" : "또한 "}'${sub.activityTitle}'${sub.period ? `(${sub.period})` : ""}에서 ${rolePart}역할을 맡아 참여함. ${motPart} 이를 바탕으로 ${actPart} 이 과정에서 ${compAngle} 이후 ${refPart}`;
      }
      // standard
      return `${idx === 0 ? "" : "또한 "}'${sub.activityTitle}'에서 ${rolePart}역할을 수행하며 ${actPart} 이를 통해 ${compAngle} ${refPart}`;
    });

    const compNames = Array.from(new Set(pairs.map((p) => p.competency.name))).join(" 및 ");
    const memoSentence =
      teacherMemo && teacherMemo.trim()
        ? ensureNounEnding(cleanSentenceForNeis(teacherMemo.trim()))
        : "";

    const closing =
      lengthMode === "short"
        ? `전반적으로 ${areaTitle} 활동에서 ${compNames} 역량이 돋보임.`
        : `일련의 ${areaTitle} 활동을 통해 ${compNames}을 균형 있게 함양하며 주도적으로 성장하는 모습을 보임.${
            memoSentence ? " " + memoSentence : ""
          }`;

    return `${activityParagraphs.join(" ")} ${closing}`.replace(/\s+/g, " ").trim();
  }

  global.ChangcheData = {
    AREA_META,
    DEFAULT_ACTIVITIES,
    DEFAULT_SUBMISSIONS,
    DEFAULT_GUIDE,
    parseClassFromStudentId,
    calculateNeisStats,
    checkSaengibuGuardrails,
    builtinAnalyzeForSingleActivity,
    builtinGenerateDraft
  };
})(window);
