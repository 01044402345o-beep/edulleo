/**
 * 말로 고르기 — 알아듣는 말 표와 문맥별 해석 (chat/prd.md 8장, task CH2.3).
 *
 * 원칙: 잘못 고르는 것보다 다시 묻는 편이 안전합니다(고른 뒤에도 C5 확인을 거치지만, 도착 확인은 바로 진행됨).
 * - 고른 언어로 듣지만, 장소·코스 이름은 네 언어 이름과 로마자 한국어 이름을 모두 받아 줍니다.
 * - 이름은 둘로 나눔: 강한 이름(고유명사 — 문장 속 어디에 있어도 인정)과 넓은 낱말(bakery·history·시장·market 등 —
 *   말 전체가 그 낱말과 덧말(the·please·코스·으로·に行きたい·我想去 등)뿐일 때만 인정. "Paris Baguette bakery"·"Tell me the history" 방지).
 * - 이름과 번호가 다른 곳을 가리키거나, 제외 표현(말고·not·じゃなくて·不是 등)이 있으면 null.
 * - 번호는 분명한 꼴만: "2번·두 번째·number two·二番目·にばん·第二·2号", 또는 말 전체가 숫자 하나("둘"·"two"·"に").
 * - 도착 확인: 질문이면 null, 부정을 먼저, '예'는 짧은 대답 전체가 예 낱말로만 이뤄질 때만.
 */
import type { ChatLang } from '../shared/lang';

/** 숫자 사이 소수점을 지키는 표시(문장부호를 지울 때 2.2가 "2 2"가 되지 않게) */
const DECIMAL = '¤';

/** 대소문자·전각·문장부호를 고른 꼴로 */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/(\d)\.(\d)/g, `$1${DECIMAL}$2`)
    .replace(/[.,!?;:"'“”‘’()[\]{}。、！？「」『』・~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ── 번호 ──
const KO_NUM: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 하나: 1, 둘: 2, 셋: 3, 넷: 4 };
const KO_ORD: Record<string, number> = { 첫: 1, 두: 2, 세: 3, 네: 4 };
const EN_CARD: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};
const EN_ORD: Record<string, number> = {
  first: 1,
  '1st': 1,
  second: 2,
  '2nd': 2,
  third: 3,
  '3rd': 3,
  fourth: 4,
  '4th': 4,
};
const ONE_AFTER = new Set([
  'or',
  'and',
  'number',
  'no',
  'stop',
  'option',
  'to',
  'pick',
  'choose',
  'take',
  'is',
  'go',
]);
/** "the second one"·"the market one"·"this one"의 one은 고른 것을 가리키는 대명사 */
function isPronounOne(words: readonly string[], i: number): boolean {
  if (i === 0 || ONE_AFTER.has(words[i - 1])) return false;
  const prev = words[i - 1];
  return prev in EN_ORD || DEMONSTRATIVE.has(prev) || (i >= 2 && DEMONSTRATIVE.has(words[i - 2]));
}
const EN_IDIOM =
  /\b(one (moment|minute|sec|second)|(a|just a|one) (sec|second|minute|moment)|(either|any|every|no|some) one|anyone|someone)\b/g;
const EN_VAGUE = new Set(['either', 'any', 'both', 'other', 'whichever', 'whatever', 'neither']);
/** 수 낱말 바로 뒤에 오면 번호가 아닌 것: 시간·양·사람 수 (two seconds·one more minute·two of us) */
const EN_NOT_PICK = new Set([
  'second',
  'seconds',
  'sec',
  'secs',
  'minute',
  'minutes',
  'min',
  'mins',
  'moment',
  'moments',
  'hour',
  'hours',
  'day',
  'days',
  'more',
  'of',
  'people',
  'person',
  'persons',
  'times',
  'time',
  'adults',
  'adult',
  'kids',
  'kid',
  'children',
  'tickets',
  'ticket',
  'pieces',
  'won',
  'dollars',
]);
const DEMONSTRATIVE = new Set(['the', 'a', 'this', 'that', 'which', 'another', 'other']);
const JA_NUM: Record<string, number> = {
  いち: 1,
  一: 1,
  ひとつ: 1,
  最初: 1,
  に: 2,
  二: 2,
  ふたつ: 2,
  さん: 3,
  三: 3,
  みっつ: 3,
  よん: 4,
  し: 4,
  四: 4,
  よっつ: 4,
};
const ZH_NUM: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4 };

function numbersIn(lang: ChatLang, t: string): number[] {
  const found = new Set<number>();
  const add = (n: number | undefined) => {
    // 범위 밖(5~9)도 모아 둠: "2 or 5"는 번호 둘이라 다시 묻기
    if (n !== undefined && n >= 1) found.add(n);
  };
  // 아라비아 숫자 한 자리(다른 숫자·소수점에 붙지 않은 것) — 모든 언어. 옛 사파리를 위해 정규식 뒤보기는 쓰지 않음
  for (const m of t.matchAll(/(?:^|[^\d¤])([1-9])(?![\d¤])/g)) add(Number(m[1]));
  if (lang === 'ko') {
    // '이번'(this time)은 말 전체가 "이번(이요·으로·요)"일 때만 2번
    for (const m of t.matchAll(/(?:^|\s)(일|삼|사)\s?번(?=\s|$|요|이요|으로|째)/g))
      add(KO_NUM[m[1]]);
    if (/^이\s?번(이요|으로|요)?$/.test(t)) add(2);
    for (const m of t.matchAll(/(첫|두|세|네)\s?번째/g)) add(KO_ORD[m[1]]);
    for (const m of t.matchAll(/(?:^|\s)(하나|둘|셋|넷)(?=\s|$)/g)) add(KO_NUM[m[1]]);
    if (t in KO_NUM) add(KO_NUM[t]);
    if (/(?:^|\s)첫째(?=\s|$)/.test(t)) add(1);
  } else if (lang === 'en') {
    // 고르는 말이 아닌 관용구(one moment·a second·either one)는 지우고 셈
    const words = t.replace(EN_IDIOM, ' ').trim().split(' ');
    // 어느 쪽이든·둘 다 같은 말이면 특정 번호를 고른 게 아님 ("either of the two", "one or the other")
    if (words.some((w) => EN_VAGUE.has(w))) return [];
    // 수(낱말·숫자) 바로 뒤에 시간·양 낱말이 오면(two seconds·one or two minutes·2 people) 그 말은
    // 시간·양 이야기라 번호를 하나도 세지 않음 — "one or two seconds"의 one까지 빠지도록 말 전체를 버림
    const isNum = (w: string) => w in EN_CARD || w in EN_ORD || /^\d+$/.test(w);
    if (words.some((w, i) => isNum(w) && EN_NOT_PICK.has(words[i + 1] ?? ''))) return [];
    const nextOk = (i: number) => !EN_NOT_PICK.has(words[i + 1] ?? '');
    words.forEach((w, i) => {
      if (w in EN_ORD) {
        if (nextOk(i)) add(EN_ORD[w]);
        return;
      }
      if (!(w in EN_CARD)) return;
      // "the second one"·"the market one"의 one은 고른 것을 가리키는 대명사
      if (w === 'one' && isPronounOne(words, i)) return;
      if (nextOk(i)) add(EN_CARD[w]);
    });
  } else if (lang === 'ja') {
    for (const m of t.matchAll(/([一二三四])\s?番/g)) add(JA_NUM[m[1]]);
    for (const m of t.matchAll(/(いち|に|さん|よん)ばん/g)) add(JA_NUM[m[1]]);
    for (const m of t.matchAll(/(ひとつ|ふたつ|みっつ|よっつ|最初)/g)) add(JA_NUM[m[1]]);
    if (t in JA_NUM) add(JA_NUM[t]);
  } else {
    for (const m of t.matchAll(/第\s?([一二两三四])/g)) add(ZH_NUM[m[1]]);
    for (const m of t.matchAll(/([一二两三四])\s?(?:号|个|站)/g)) add(ZH_NUM[m[1]]);
    if (t in ZH_NUM) add(ZH_NUM[t]);
  }
  return [...found];
}

/** 말 속의 번호 하나(1~4). 없거나 둘 이상이면 null */
export function matchNumber(lang: ChatLang, text: string): number | null {
  const ns = numbersIn(lang, normalize(text));
  return ns.length === 1 && ns[0] <= 4 ? ns[0] : null;
}

// ── 이름 ──
export type NameWords = { readonly strong: readonly string[]; readonly weak?: readonly string[] };

/** 장소별 낱말: strong = 고유명사(네 언어 이름·로마자 한국어 이름), weak = 넓은 낱말 */
export const PLACE_WORDS: Readonly<Record<string, NameWords>> = {
  ssd: {
    strong: [
      '성심당',
      'sungsimdang',
      'sung sim dang',
      'seongsimdang',
      '聖心堂',
      'ソンシムダン',
      '圣心堂',
    ],
    weak: ['bakery', '빵집', 'パン屋', '面包店'],
  },
  eun: {
    strong: [
      '으능정이',
      '문화의거리',
      '문화의 거리',
      '스카이로드',
      'euneungjeongi',
      'culture street',
      'sky road',
      'ウヌンジョンイ',
      '文化の街',
      'スカイロード',
      '银杏亭',
      '文化街',
      '天空之路',
    ],
  },
  mus: {
    strong: [
      '근현대사',
      '충남도청',
      'history hall',
      'modern history',
      '近現代史',
      '展示館',
      '近现代史',
      '展览馆',
    ],
    weak: ['전시관', 'history', 'exhibition', 'museum', '博物館', '博物馆'],
  },
  gwc: {
    strong: ['광천', 'gwangcheon', 'kwangcheon', 'クァンチョン', '広川', '广川'],
    weak: ['duruchigi', '두루치기'],
  },
  sy: { strong: ['수연', 'suyeon', 'su yeon', 'スヨン'], weak: ['bunsik', '분식', '粉食', '小吃'] },
  gc: {
    strong: ['개천', 'gaecheon', 'gae cheon', 'ケチョン'],
    weak: ['dumpling', '만두', '餃子', '饺子'],
  },
  sj: {
    strong: ['생일집', 'saengiljip', 'センイル', '生日家'],
    weak: ['sundae', '순대', 'スンデ'],
  },
  hg: {
    strong: ['홍가네', '풀빵', 'honggane', 'pulppang', 'ホンガネ', 'プルッパン', '洪家'],
    weak: ['烤饼'],
  },
};

export const COURSE_WORDS: Readonly<Record<string, NameWords>> = {
  'downtown-halfday': {
    strong: ['원도심', '구도심', 'downtown', 'old town', '旧市街', '老城'],
    weak: ['반나절', 'half day', 'half-day', '半日', '半日游'],
  },
  'jungang-market': {
    strong: ['중앙시장', 'jungang', '中央市場', '中央市场'],
    weak: ['시장', '먹거리', 'market', 'food walk', 'food', '市場', '食べ歩き', '市场', '美食'],
  },
};

/** 넓은 낱말 곁에 있어도 되는 덧말 (이것을 지우고 남는 글이 없으면 그 낱말만 말한 것) */
const FILLER: Record<ChatLang, RegExp> = {
  ko: /코스|으로|로|이요|요|에|갈래|가요|갈게|할래|할게|주세요|가자|저|그거|거|해|좋아|이|가|을|를|은|는/g,
  en: /\b(the|a|an|one|please|go|to|let|lets|s|i|d|like|want|wanna|take|me|that|this|course|tour|walk|ok|okay|place|shop|store)\b/g,
  ja: /に|へ|で|が|を|の|は|コース|行きたい|行く|する|いい|お願い|します|ください|です|ね|よ|たい/g,
  zh: /我|想|要|去|的|路线|吧|呢|这个|那个|请|带|个/g,
};

/** 제외·부정 표현: 들리면 고르지 않고 다시 묻기 ("시장 말고 1번", "not the bakery") */
const EXCLUDE: Record<ChatLang, RegExp> = {
  ko: /말고|빼고|아니|싫/,
  // bare 'no'는 넣지 않음: "No. 2"(번호 약어)
  en: /\b(not|instead|except|other than|don t|dont)\b/,
  ja: /じゃなくて|じゃない|ではなく|以外|いや/,
  zh: /不是|不要|不去|除了|别/,
};

function standaloneWeak(lang: ChatLang, t: string, word: string): boolean {
  if (!t.includes(word)) return false;
  const rest = t.split(word).join(' ').replace(FILLER[lang], ' ').replace(/\s+/g, '');
  return rest === '';
}

function idsIn(
  lang: ChatLang,
  table: Readonly<Record<string, NameWords>>,
  ids: readonly string[],
  t: string,
): string[] {
  return ids.filter((id) => {
    const w = table[id];
    if (!w) return false;
    return (
      w.strong.some((s) => t.includes(normalize(s))) ||
      (w.weak ?? []).some((s) => standaloneWeak(lang, t, normalize(s)))
    );
  });
}

function choose(
  lang: ChatLang,
  text: string,
  table: Readonly<Record<string, NameWords>>,
  ids: readonly string[],
): string | null {
  const t = normalize(text);
  if (!t || EXCLUDE[lang].test(t)) return null;
  const nums = numbersIn(lang, t);
  if (nums.length > 1) return null; // "Sungsimdang 1 or 2"
  const byNumber = nums.length === 1 ? (ids[nums[0] - 1] ?? 'out-of-range') : null;
  const names = idsIn(lang, table, ids, t);
  if (names.length > 1) return null;
  const pick = names.length === 1 ? names[0] : byNumber;
  if (pick === null || pick === 'out-of-range') return null;
  if (byNumber !== null && byNumber !== pick) return null; // "2 bakery"·번호와 이름이 다름
  // 넓은 낱말이라도 다른 곳을 가리키는 말이 함께 있으면 다시 묻기 ("Sungsimdang or museum")
  // 지금 목록 밖(다른 코스)의 장소·코스 이름도 셈
  const mentioned = Object.keys(table).filter((id) =>
    allWords(table[id]).some((w) => t.includes(normalize(w))),
  );
  return mentioned.some((id) => id !== pick) ? null : pick;
}

const allWords = (w: NameWords | undefined) => (w ? [...w.strong, ...(w.weak ?? [])] : []);

// ── 문맥별 ──
/** C2 코스 고르기. `courseIds`는 화면에 보이는 순서(번호 = 그 순서). 결과: 코스 id 또는 null(못 알아들음) */
export function matchCourse(
  lang: ChatLang,
  text: string,
  courseIds: readonly string[],
): string | null {
  return choose(lang, text, COURSE_WORDS, courseIds);
}

/** C4 정류장 고르기. `stopIds`는 코스 순서(번호 = 정류장 번호). 결과: 장소 id 또는 null */
export function matchStop(lang: ChatLang, text: string, stopIds: readonly string[]): string | null {
  return choose(lang, text, PLACE_WORDS, stopIds);
}

const QUESTION: Record<ChatLang, RegExp> = {
  ko: /어디|뭐|무슨|어떻게|언제|왜|나요$|까요$/,
  // 의문사, 또는 조동사로 시작하는 말(am I here·have I arrived·are we here)
  en: /\b(where|what|how|when|why|which|who)\b|^(am|are|is|was|were|have|has|did|do|does|can|could|should|will)\b/,
  ja: /どこ|何|なに|いつ|どう|なぜ|ですか|ますか|か$/,
  zh: /哪|什么|怎么|为什么|吗|呢/,
};
const NO: Record<ChatLang, RegExp> = {
  ko: /아니|아직|않|못|안\s?(왔|도착|됐)/,
  en: /\b(no|nope|nah|not|never)\b|\b\w+n t\b/,
  ja: /いいえ|まだ|ううん|いや|ない|ません/,
  zh: /不|没|未|还没/,
};
/**
 * 예: ① 말 전체가 대답 꼴(FORM)이고 ② 예의 핵심 낱말(CORE)이 있어야 함 — 덧말만("저요"·"もう"·"我")으로는 예가 아님.
 * 한국어·일본어·중국어는 공백을 지운 글, 영어는 낱말 사이 공백 하나로 맞춤.
 */
const YES_FORM: Record<ChatLang, RegExp> = {
  ko: /^(네|예|응|어|맞아요?|그래요?)*(저)?(여기|다)?(도착(했어요|했어|했습니다|함|이요|요)?|왔어요?|왔습니다|왔다)?(요)?$/,
  en: /^((yes|yeah|yep|yup|sure|ok|okay) ?)*((i m|im|i am|we re|we are) here|here|((i|we) (ve |have )?)?(just )?(arrived|made it))?( now| already)?$/,
  ja: /^(はい|うん|ええ)?(もう)?(着いた|ついた|着きました|つきました|到着しました|到着)?(よ|ね|です)?$/,
  zh: /^(是的|是|对的|对|嗯|好的)?(我)?(已经)?(到了|到啦)?(啊|呀)?$/,
};
const YES_CORE: Record<ChatLang, RegExp> = {
  ko: /^(네|예|응|어)|맞아|그래|도착|왔/,
  en: /\b(yes|yeah|yep|yup|sure|here|arrived|made it)\b/,
  ja: /はい|うん|ええ|着|つい|つき|到着/,
  zh: /是|对|嗯|好的|到/,
};

/** C6 도착 확인. 'yes' | 'no' | null(못 알아들음 — 다시 묻기) */
export function matchArrival(lang: ChatLang, text: string): 'yes' | 'no' | null {
  if (/[?？]/.test(text)) return null;
  const t = normalize(text);
  if (!t) return null;
  if (QUESTION[lang].test(t)) return null;
  if (NO[lang].test(t)) return 'no';
  const form = lang === 'en' ? t : t.replace(/\s/g, '');
  return YES_FORM[lang].test(form) && YES_CORE[lang].test(form) ? 'yes' : null;
}

/**
 * 인식 후보(maxAlternatives) 여러 개에 해석을 적용. 결과가 하나로 모이면 그것, 서로 다르면 null(다시 묻기).
 * 첫 후보가 못 알아들은 말이어도 다른 후보가 알아들으면 그것을 씀.
 */
export function pickFromAlternatives<T>(
  texts: readonly string[],
  fn: (text: string) => T | null,
): T | null {
  const results = new Set<T>();
  for (const t of texts) {
    const r = fn(t);
    if (r !== null) results.add(r);
  }
  return results.size === 1 ? [...results][0] : null;
}
