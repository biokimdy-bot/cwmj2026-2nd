(function (global) {
  "use strict";

  const { AREA_META, builtinAnalyzeForSingleActivity, builtinGenerateDraft } = global.ChangcheData;

  function formatSingleSubmission(sub, idxLabel) {
    const areaName = AREA_META[sub.area]?.fullLabel || sub.area;
    return [
      `[${idxLabel}] ID="${sub.id}" | (${areaName}) ${sub.activityTitle}`,
      `- 시기/시간: ${sub.period || "미기재"}`,
      `- 역할: ${sub.role || "미기재"}`,
      `- 동기/목표: ${sub.motivation}`,
      `- 구체적 활동 내용: ${sub.content}`,
      `- 배우고 느낀 점/변화: ${sub.reflection}`
    ].join("\n");
  }

  function extractJson(text) {
    if (!text) return null;
    const cleaned = text.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
    try {
      return JSON.parse(cleaned);
    } catch (_) {
      const startObj = cleaned.indexOf("{");
      const startArr = cleaned.indexOf("[");
      const start =
        startObj !== -1 && (startArr === -1 || startObj < startArr) ? startObj : startArr;
      const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
      if (start !== -1 && end > start) {
        try {
          return JSON.parse(cleaned.slice(start, end + 1));
        } catch (__) {
          return null;
        }
      }
      return null;
    }
  }

  async function callGemini({ apiKey, model, prompt, expectJson }) {
    const cleanKey = (apiKey || "").trim();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model || "gemini-3.8-flash"
    )}:generateContent`;

    const generationConfig = {
      temperature: expectJson ? 0.25 : 0.65
    };
    if (expectJson) {
      generationConfig.responseMimeType = "application/json";
      generationConfig.maxOutputTokens = 450;
    }

    const timeoutMs = expectJson ? 15000 : 30000;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    let res;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": cleanKey
        },
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig
        })
      });
    } catch (err) {
      if (err && err.name === "AbortError") {
        throw new Error(`Gemini 서버 응답 지연(${Math.round(timeoutMs / 1000)}초 초과)`);
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      let detail = errBody.slice(0, 180);
      try {
        const parsed = JSON.parse(errBody);
        if (parsed?.error?.message) {
          detail = parsed.error.message;
        }
      } catch (_) {}
      throw new Error(`Gemini API 오류 (${res.status}): ${detail}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (!text.trim()) {
      throw new Error("Gemini API가 빈 응답을 반환했습니다.");
    }
    return text.trim();
  }

  async function analyzeCompetenciesPerActivity({ submissions, apiKey, model }) {
    if (!apiKey || !apiKey.trim()) {
      const map = {};
      submissions.forEach((sub) => {
        map[sub.id] = builtinAnalyzeForSingleActivity(sub);
      });
      return { source: "builtin", bySubmissionId: map };
    }

    const compactList = submissions.map((s) => {
      const clip = (v) => String(v || "").trim().slice(0, 320);
      return `ID="${s.id}" | 제목: ${s.activityTitle} | 역할: ${s.role || "미기재"} | 동기: ${clip(s.motivation)} | 내용: ${clip(s.content)} | 느낀점: ${clip(s.reflection)}`;
    });

    const prompt = `한국 고교 창체 생기부용 핵심 역량 3가지를 활동 ID별로 JSON 배열로만 짧게 추천하세요.
${compactList.join("\n")}

JSON 형식(설명 금지):
[{"submissionId":"ID값","options":[{"id":"opt-1","name":"역량명(12자이내)","reason":"근거 1문장(35자이내)"}]}]`;

    const rawText = await callGemini({ apiKey: apiKey.trim(), model, prompt, expectJson: true });
    const parsed = extractJson(rawText);
    const list = Array.isArray(parsed) ? parsed : parsed?.items || parsed?.results || null;
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error("AI 활동별 역량 추천 응답을 해석하지 못했습니다.");
    }

    const bySubmissionId = {};
    submissions.forEach((sub) => {
      const found = list.find((item) => item.submissionId === sub.id);
      if (found && Array.isArray(found.options) && found.options.length > 0) {
        bySubmissionId[sub.id] = found.options.slice(0, 4).map((opt, idx) => ({
          id: opt.id || `${sub.id}-opt-${idx + 1}`,
          name: opt.name || `추천 역량 ${idx + 1}`,
          reason: opt.reason || "활동 기록에서 해당 역량의 근거가 확인됩니다.",
          clauseAngle: opt.clauseAngle || `${opt.name || "핵심 역량"}을 발휘함.`
        }));
      } else {
        bySubmissionId[sub.id] = builtinAnalyzeForSingleActivity(sub);
      }
    });

    return { source: "gemini", bySubmissionId };
  }

  function getLengthInstruction(lengthMode) {
    if (lengthMode === "short") return "약 350~450자(공백 포함), 간결하고 밀도 있게";
    if (lengthMode === "detailed") return "약 700~900자(공백 포함), 활동 맥락과 후속 성장까지 풍부하게";
    return "약 500~650자(공백 포함), 학교생활기록부 표준 분량으로";
  }

  function buildExternalPrompt({ pairs, targetArea, lengthMode, teacherMemo, guide }) {
    const areaLabel = AREA_META[targetArea]?.fullLabel || "창의적 체험활동";
    const lengthDesc = getLengthInstruction(lengthMode);

    const pairedText = pairs
      .map(({ submission, competency }, idx) => {
        return [
          formatSingleSubmission(submission, `반영 활동 ${idx + 1}`),
          `★ 이 활동에서 교사가 선택한 강조 역량: ${competency.name}`,
          `  - 강조 방향: ${competency.clauseAngle || competency.reason}`
        ].join("\n");
      })
      .join("\n\n");

    const guideBlock =
      guide && guide.text && guide.text.trim()
        ? `[반드시 준수해야 할 생기부 작성 가이드: ${guide.title || "교사 지정 가이드"}]\n${guide.text.trim()}\n${
            guide.forbiddenWords && guide.forbiddenWords.trim()
              ? `- 절대 사용 금지 단어/표현: ${guide.forbiddenWords.trim()}\n`
              : ""
          }\n`
        : "";

    return `당신은 대한민국 고등학교 교사입니다. 아래 학생의 창체 활동 기록과 각 활동별로 교사가 선택한 강조 역량을 반영하여 나이스(NEIS) 학교생활기록부 '${areaLabel} 특기사항' 초안을 작성해 주세요.

${guideBlock}${teacherMemo ? `[교사 추가 관찰/지시]\n- ${teacherMemo}\n\n` : ""}[엄격 준수 작성 원칙]
1. 교사 관찰 시점 변환 (매우 중요): 학생이 작성한 원문의 자기소감·희망 어투('~하고 싶음.', '~고 싶었음.', '~깨달음.', '~느낌.', '~배움.')를 절대 그대로 쓰지 마세요. 반드시 교사가 학생을 관찰·평가한 3인칭 객관적 서술로 바꾸세요.
   - 나쁜 예(셀프 기재 느낌): "앞으로 공간정보 분야로 탐구를 확장하고 싶음." / "경청이 중요함을 깨달음."
   - 올바른 예(교사 관찰 서술): "공간정보 분야로 후속 탐구를 이어가고자 하는 학업적 의지를 보임." / "경청과 합의의 중요성을 깊이 인식하는 성숙한 태도를 보임."
2. 문체: 반드시 학교생활기록부 공식 기재 문체인 명사형 종결어미('~함.', '~임.', '~보임.', '~성장함.')로 작성하고, '학생은', 'OOO은' 같은 주어는 생략하세요.
3. 가이드 준수: 위 '생기부 작성 가이드'의 모든 기준과 금지어를 절대 벗어나지 마세요. 사실에 없는 내용은 창작하지 마세요.
4. 활동별 역량 반영: 각 활동 서술 시 교사가 해당 활동에 지정한 강조 역량이 구체적 사례와 함께 자연스럽게 드러나도록 하나의 완성된 단락으로 연결하세요.
5. 분량: ${lengthDesc} 작성하세요.

[반영할 활동 및 활동별 선택 역량]
${pairedText}

위 조건과 가이드를 충실히 반영한 생기부 특기사항 본문만 출력해 주세요.`;
  }

  async function generateSaengibuDraft({
    pairs,
    targetArea,
    lengthMode,
    teacherMemo,
    guide,
    apiKey,
    model
  }) {
    if (!apiKey || !apiKey.trim()) {
      return {
        source: "builtin",
        text: builtinGenerateDraft({
          pairs,
          targetArea,
          lengthMode,
          teacherMemo,
          guide
        })
      };
    }

    const prompt = buildExternalPrompt({
      pairs,
      targetArea,
      lengthMode,
      teacherMemo,
      guide
    });

    const draftText = await callGemini({
      apiKey: apiKey.trim(),
      model,
      prompt,
      expectJson: false
    });

    return {
      source: "gemini",
      text: draftText.replace(/^["'`]+|["'`]+$/g, "").trim()
    };
  }

  global.ChangcheAI = {
    analyzeCompetenciesPerActivity,
    generateSaengibuDraft,
    buildExternalPrompt
  };
})(window);
