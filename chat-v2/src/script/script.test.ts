import { stationPlan } from '../screens/Station/stationPlan';
import { places } from '../shared/data';
import { CHAT_LANGS } from '../shared/lang';
import type { Lang } from '../shared/types';
import { COURSES } from '../subway/courses';
import { ROUTES } from '../subway/data';
import {
  fill,
  joinSentences,
  line,
  placeName,
  SCRIPTS,
  splitSentences,
  ui,
  type LineKey,
  type UiKey,
} from './index';
import { STAFF_KO } from './ko';

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/;
const FOREIGN: readonly Lang[] = ['en', 'ja', 'zh'];
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const allText = (lang: Lang | 'ko') => {
  const t = SCRIPTS[lang];
  return [...Object.values(t.lines).flat(), ...Object.values(t.ui)];
};
const SAMPLE = { n: 2, total: 5, place: 'Sungsimdang', km: '2.2', min: 6, h: 3 };

/** PRD 4장·7.4·8장·11장이 부르는 핀냥 말·문구 (네 언어 모두 빠지면 여기서 잡힘) */
const REQUIRED_LINES: readonly LineKey[] = [
  'chooseLang',
  'lineHello',
  'noCourse',
  'courseStops',
  'courseStopsOnly',
  'courseStopsWalkPart',
  'courseTransit',
  'shopSample',
  'pickDest',
  'pickNext',
  'goWalk',
  'goTransit',
  'nearShops',
  'nearFar',
  'nearNone',
  'shopAsk',
  'nextAsk',
  'showWholeCourse',
  'madeIt',
  'didArrive',
  'orderAsk',
  'goodChoice',
  'orderCard',
  'wentWell',
  'replyOk',
  'replySold',
  'replySuggest',
  'replyWait',
  'replyPay',
  'replyAsk',
  'orderUpdated',
  'answerShow',
  'finished',
  'notCaught',
  'micOff',
  'voiceInputOff',
  'voicePrivacy',
  'noVoice',
];
const REQUIRED_UI: readonly UiKey[] = [
  'demoLocation',
  'textOnly',
  'lastTime',
  'next',
  'pause',
  'resume',
  'again',
  'skipAll',
  'walkMin',
  'mapFallback',
  'openNaver',
  'chooseAnother',
  'imBack',
  'imHere',
  'notYet',
  'chooseAnotherStop',
  'notHereYet',
  'takeout',
  'eatHere',
  'eatInOnly',
  'makeOrder',
  'playKorean',
  'noKoreanVoice',
  'showStaff',
  'close',
  'done',
  'yes',
  'nextStop',
  'staffReply',
  'staffOk',
  'staffSold',
  'staffSuggest',
  'staffWait',
  'staffWaitMin',
  'staffPay',
  'staffPayWon',
  'staffAskQty',
  'staffAskTakeout',
  'orderStaffSaw',
  'restKept',
  'removeItem',
  'chooseElse',
  'changeTo',
  'addOrChange',
  'okWait',
  'yesRight',
  'changeQty',
  'updatedOrder',
  'showStaffAgain',
  'chgAdd',
  'chgRemove',
  'chgQty',
  'chgToGo',
  'chgEatHere',
  'yourAnswer',
  'history',
  'histStaff',
  'histYou',
  'soldOutStaff',
  'actRemove',
  'actSwap',
  'actPickOther',
  'actWaitOk',
  'backToOrder',
  'priceAskStaff',
  'allergyNotChecked',
  'allergyAskStaff',
  'sampleInfo',
  'playAgain',
  'play',
  'listening',
  'buttonsWorkToo',
  'more',
  'changeLanguage',
  'soundOn',
  'soundOff',
  'startOver',
  'info',
  'infoSample',
  'infoCredits',
  'infoPrivacy',
  'infoVoice',
  'infoUpdate',
];

describe('대본 표 (4개 언어)', () => {
  it('네 언어의 키 집합이 같고 빈 값이 없음', () => {
    const keys = (lang: keyof typeof SCRIPTS) => ({
      lines: Object.keys(SCRIPTS[lang].lines).sort(),
      ui: Object.keys(SCRIPTS[lang].ui).sort(),
    });
    for (const lang of CHAT_LANGS) {
      expect(keys(lang), lang).toEqual(keys('en'));
      for (const s of allText(lang)) expect(s.trim(), lang).not.toBe('');
    }
  });

  it('PRD가 부르는 문구가 모두 있음', () => {
    expect(REQUIRED_LINES.filter((k) => !(k in SCRIPTS.en.lines))).toEqual([]);
    expect(REQUIRED_UI.filter((k) => !(k in SCRIPTS.en.ui))).toEqual([]);
    // 직원 화면(PRD C7c): 정상 응답 문구와 버튼 순서
    expect(STAFF_KO.ok).toBe('이 주문 가능해요');
    expect([STAFF_KO.sold, STAFF_KO.wait, STAFF_KO.pay]).toEqual([
      '품절·변경',
      '잠시만요',
      '계산대 결제',
    ]);
  });

  it('직원 쪽 한국어(STAFF_KO): 빈 값 없음, 한글만 쓰는 고정 문구', () => {
    for (const [k, v] of Object.entries(STAFF_KO)) {
      expect(v.trim(), k).not.toBe('');
      expect(HANGUL.test(v), k).toBe(true);
    }
  });

  it('말풍선 하나는 실제 문장 1~2개 (PRD 10장)', () => {
    for (const lang of CHAT_LANGS)
      for (const k of Object.keys(SCRIPTS.en.lines) as LineKey[]) {
        const n = line(lang, k, SAMPLE).flatMap(splitSentences).length;
        expect(n, `${lang}.${k}`).toBeGreaterThanOrEqual(1);
        expect(n, `${lang}.${k}`).toBeLessThanOrEqual(2);
      }
  });

  it('{자리} 이름이 네 언어에서 같음', () => {
    for (const lang of CHAT_LANGS) {
      for (const k of Object.keys(SCRIPTS.en.lines) as LineKey[])
        expect(holes(SCRIPTS[lang].lines[k].join(' ')), `${lang}.${k}`).toEqual(
          holes(SCRIPTS.en.lines[k].join(' ')),
        );
      for (const k of Object.keys(SCRIPTS.en.ui) as UiKey[])
        expect(holes(SCRIPTS[lang].ui[k]), `${lang}.${k}`).toEqual(holes(SCRIPTS.en.ui[k]));
    }
  });

  it('영어·일본어·중국어 대본에 한글 0', () => {
    for (const lang of FOREIGN)
      for (const s of allText(lang)) expect(HANGUL.test(s), `${lang}: ${s}`).toBe(false);
  });

  it('fill·line·ui', () => {
    expect(fill('Stop {n}, {place}', { n: 2, place: 'X' })).toBe('Stop 2, X');
    expect(() => fill('{n}')).toThrow();
    expect(line('en', 'shopAsk', { place: 'Sungsimdang' })[0]).toBe(
      'Shall I guide you to Sungsimdang on foot?',
    );
    expect(ui('ko', 'walkMin', { min: 6 })).toBe('약 6분');
    expect(joinSentences('ja', ['あ。', 'い。'])).toBe('あ。い。');
    expect(joinSentences('ko', ['가.', '나.'])).toBe('가. 나.');
  });

  it('가게 이름이 네 언어 모두 있음', () => {
    for (const lang of CHAT_LANGS)
      for (const p of places) expect(placeName(lang, p).trim()).not.toBe('');
  });
});

describe('문장 나누기·2문장 묶기', () => {
  it('소수점은 문장 끝이 아니고, 한 문자열의 두 문장은 나눔', () => {
    expect(splitSentences('The walk is about 2.2 kilometers. Enjoy!')).toEqual([
      'The walk is about 2.2 kilometers.',
      'Enjoy!',
    ]);
    expect(splitSentences('約2.2キロです。楽しんでね！')).toEqual([
      '約2.2キロです。',
      '楽しんでね！',
    ]);
    expect(splitSentences('“天空之路”。晚上见！')).toEqual(['“天空之路”。', '晚上见！']);
    expect(splitSentences('가운데 계단은 꼭 보세요. 인기 있는 사진 명소예요.')).toHaveLength(2);
  });

  it('말줄임표·약어·따옴표 안 감탄·붙은 부호', () => {
    expect(splitSentences('Wait... Go now.')).toEqual(['Wait...', 'Go now.']);
    expect(splitSentences('잠깐만요… 이제 가요.')).toEqual(['잠깐만요…', '이제 가요.']);
    expect(splitSentences('Visit Dr. Kim.')).toEqual(['Visit Dr. Kim.']);
    expect(splitSentences('He said "Go!" and left.')).toEqual(['He said "Go!" and left.']);
    expect(splitSentences('Done!2 stops left.')).toEqual(['Done!2 stops left.']);
    expect(splitSentences('She said "Hi." Then she left.')).toEqual([
      'She said "Hi."',
      'Then she left.',
    ]);
  });
});

describe('chat-v2 코스 원고 (CV0.3)', () => {
  const SIDS = Object.keys(ROUTES);

  it('17개 코스 모두 원고·출처·확인일이 있고, 정류장 수가 경로와 같음', () => {
    expect(Object.keys(COURSES).sort()).toEqual([...SIDS].sort());
    for (const sid of SIDS) {
      const c = COURSES[sid];
      expect(c.sources.length, sid).toBeGreaterThan(0);
      for (const u of c.sources) expect(u, sid).toMatch(/^https:\/\//);
      expect(c.sources.join(' '), sid).not.toMatch(/hopesns/); // Korea by Subway 미사용 (PRD 8장)
      expect(c.checked, sid).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const lang of CHAT_LANGS) {
        const t = c.text[lang];
        expect(t.stops.length, `${sid} ${lang}`).toBe(ROUTES[sid].stops.length);
        for (const s of [t.title, t.theme, t.intro, ...t.stops.flatMap((x) => [x.name, x.desc])])
          expect(s.trim(), `${sid} ${lang}`).not.toBe('');
      }
    }
  });

  it('외국어 원고에 한글 0, 한국어 원고에 가나 0', () => {
    for (const sid of SIDS) {
      for (const lang of FOREIGN)
        expect(HANGUL.test(JSON.stringify(COURSES[sid].text[lang])), `${sid} ${lang}`).toBe(false);
      expect(/[぀-ヿ]/.test(JSON.stringify(COURSES[sid].text.ko)), sid).toBe(false);
    }
  });

  it.each(Object.keys(ROUTES))('%s 설명 대본: 네 언어 모두 묶음은 1~2문장', (sid) => {
    for (const lang of CHAT_LANGS) {
      const plan = stationPlan(lang, sid);
      expect(plan.length, lang).toBeGreaterThan(4);
      for (const b of plan) {
        expect(b.lines.length, `${lang}: ${b.lines.join(' ')}`).toBeGreaterThanOrEqual(1);
        expect(b.lines.length, `${lang}: ${b.lines.join(' ')}`).toBeLessThanOrEqual(2);
      }
      // 정류장 설명이 순서대로 모두 나옴
      const stops = [...new Set(plan.flatMap((b) => (b.stop === null ? [] : [b.stop])))];
      expect(stops, lang).toEqual(ROUTES[sid].stops.map((_, i) => i));
      // 마지막 말은 예시 정보 안내
      expect(plan[plan.length - 1].lines, lang).toEqual(line(lang, 'shopSample'));
    }
  });
});
