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

  const DEFAULT_ACTIVITIES = [];

  const DEFAULT_SUBMISSIONS = [];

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

  function attachEulReul(word) {
    const str = String(word || "").trim();
    if (!str) return "";
    const lastChar = str.charAt(str.length - 1);
    const code = lastChar.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      return str + ((code - 0xac00) % 28 !== 0 ? "을" : "를");
    }
    if (/[013678]/.test(lastChar)) return str + "을";
    if (/[2459]/.test(lastChar)) return str + "를";
    return str + "을";
  }

  function builtinGenerateDraft({ pairs, targetArea, lengthMode, teacherMemo }) {
    const areaTitle = AREA_META[targetArea]?.label || "창체";

    const activityParagraphs = pairs.map(({ submission: sub, competency }, idx) => {
      const rawRole = (sub.role || "").trim();
      const rolePhrase = rawRole
        ? rawRole.endsWith("역할")
          ? `${rawRole}을 맡아 `
          : `${rawRole} 역할을 맡아 `
        : "";
      const motPart = cleanSentenceForNeis(sub.motivation);
      const actPart = ensureNounEnding(cleanSentenceForNeis(sub.content));
      const refPart = ensureNounEnding(cleanSentenceForNeis(sub.reflection));
      const compAngle =
        competency.clauseAngle || `${competency.name} 역량이 돋보임.`;

      if (lengthMode === "short") {
        return `${sub.activityTitle} 활동에 참여하여 ${rolePhrase}${actPart} 특히 ${compAngle}`;
      }
      if (lengthMode === "detailed") {
        return `${idx === 0 ? "" : "또한 "}${sub.activityTitle}${sub.period ? `(${sub.period})` : ""}에서 ${rolePhrase}활동함. ${motPart} 이를 바탕으로 ${actPart} 이 과정에서 ${compAngle} 이후 ${refPart}`;
      }
      // standard
      return `${idx === 0 ? "" : "또한 "}${sub.activityTitle}에서 ${rolePhrase}${actPart} 이를 통해 ${compAngle} ${refPart}`;
    });

    const compNames = Array.from(new Set(pairs.map((p) => p.competency.name))).join(" 및 ");
    const memoSentence =
      teacherMemo && teacherMemo.trim()
        ? ensureNounEnding(cleanSentenceForNeis(teacherMemo.trim()))
        : "";

    const closing =
      lengthMode === "short"
        ? `전반적으로 ${areaTitle} 활동에서 ${compNames} 역량이 돋보임.`
        : `일련의 ${areaTitle} 활동을 통해 ${attachEulReul(compNames)} 균형 있게 함양하며 주도적으로 성장하는 모습을 보임.${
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
    attachEulReul,
    builtinAnalyzeForSingleActivity,
    builtinGenerateDraft
  };
})(window);
