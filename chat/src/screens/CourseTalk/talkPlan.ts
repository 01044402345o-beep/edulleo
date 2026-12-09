/**
 * C3 코스 설명 대본 짜기 (chat/prd.md C3, 10장, task CH3.2).
 * - 원고를 실제 문장으로 나눈 뒤 2문장씩(문단을 넘어 묶지 않음) — toBubbles와 같은 규칙.
 * - 묶음마다 "지금 이야기하는 정류장"을 함께 구함(노선 그림 강조용): 0 = 출발점, 1~n = 정류장 번호.
 *   문장 안의 정류장 표시(EN "Stop 2"·KO "2번은"·JA "2か所目"·ZH "第2站", 출발 문장)를 찾고,
 *   표시가 없는 문장은 같은 문단에서 바로 앞 문장의 정류장을 이어받음(그 정류장 이야기가 이어지는 것).
 *   문단이 바뀌면 끊음 — 인사·마무리 문단은 강조 없음.
 */
import { courseGuide, splitSentences } from '../../script';
import type { ChatLang } from '../../shared/lang';

export type TalkBubble = { lines: string[]; stops: number[] };

const STOP_MARK: Readonly<Record<ChatLang, RegExp>> = {
  en: /\bStop (\d)\b/g,
  ko: /(?:^|\s)(\d)번(?=은|이|째|\s|,)/g,
  ja: /(\d)か所目/g,
  zh: /第(\d)站/g,
};
const START_MARK: Readonly<Record<ChatLang, RegExp>> = {
  en: /\bstart at\b/i,
  ko: /^출발은/,
  ja: /^出発は/,
  zh: /出发/,
};

/** 한 문장이 가리키는 정류장들(없으면 빈 배열) */
export function stopsIn(lang: ChatLang, sentence: string): number[] {
  const out: number[] = [];
  if (START_MARK[lang].test(sentence)) out.push(0);
  for (const m of sentence.matchAll(STOP_MARK[lang])) out.push(Number(m[1]));
  return out;
}

export function talkPlan(lang: ChatLang, courseId: string): TalkBubble[] {
  const plan: TalkBubble[] = [];
  for (const paragraph of courseGuide(lang, courseId)) {
    const sentences = paragraph.flatMap(splitSentences);
    let carry: number[] = [];
    const stopsOf = sentences.map((s) => {
      const found = stopsIn(lang, s);
      if (found.length > 0) carry = [found[found.length - 1]];
      return found.length > 0 ? found : carry;
    });
    for (let i = 0; i < sentences.length; i += 2) {
      const stops = [...new Set([...stopsOf[i], ...(stopsOf[i + 1] ?? [])])];
      plan.push({ lines: sentences.slice(i, i + 2), stops });
    }
  }
  return plan;
}
