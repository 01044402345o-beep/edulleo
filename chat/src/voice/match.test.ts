import { courses, places } from '../shared/data';
import { CHAT_LANGS, type ChatLang } from '../shared/lang';
import {
  COURSE_WORDS,
  matchArrival,
  matchCourse,
  matchNumber,
  matchStop,
  normalize,
  pickFromAlternatives,
  PLACE_WORDS,
} from './match';

/** 언어마다 번호 1~4로 들려야 하는 말 (PRD 8장) */
const NUMBER_SAYINGS: Record<ChatLang, readonly (readonly string[])[]> = {
  ko: [
    ['일', '1', '일 번', '1번', '첫 번째', '하나', '첫째', '1번이요'],
    ['이', '2', '이번', '이 번', '2번', '두 번째', '둘', '2번으로 갈게요', '이번이요'],
    ['삼', '3', '삼 번', '3번', '세 번째', '셋'],
    ['사', '4', '사 번', '4번', '네 번째', '넷'],
  ],
  en: [
    ['one', '1', 'first', 'number one', 'the first one', '1st', 'one please'],
    ['two', '2', 'second', 'number two', "Let's go to number two.", 'the second one'],
    ['three', '3', 'third', 'number three', 'Number 3!', 'the third one'],
    ['four', '4', 'fourth', 'number four', '4th', 'the fourth one'],
  ],
  ja: [
    ['いち', '一', '1', '1番', '一番', '一番目', 'ひとつ', '最初', 'いちばん'],
    ['に', '二', '2', '2番', '二番目', 'ふたつ', '２番', 'にばん', 'にばんめ'],
    ['さん', '三', '3', '3番', '三番目', 'みっつ', 'さんばん'],
    ['よん', '四', '4', '4番', '四番目', 'よっつ', 'よんばん'],
  ],
  zh: [
    ['一', '1', '第一', '第一个', '一号', '1号'],
    ['二', '两', '2', '第二', '第二个', '二号', '第2个'],
    ['三', '3', '第三', '三号'],
    ['四', '4', '第四', '四号', '第四站'],
  ],
};

describe('번호 (언어마다 1~4)', () => {
  it.each(CHAT_LANGS)('%s', (lang) => {
    NUMBER_SAYINGS[lang].forEach((sayings, i) => {
      for (const s of sayings) expect(matchNumber(lang, s), `${lang}: ${s}`).toBe(i + 1);
    });
  });

  it('번호가 아닌 말·여러 번호·범위 밖', () => {
    expect(matchNumber('ko', '이번에는 저기로')).toBeNull();
    expect(matchNumber('ko', '이번 코스는 뭐예요')).toBeNull();
    expect(matchNumber('ko', '생일집')).toBeNull();
    expect(matchNumber('ko', '사과')).toBeNull();
    expect(matchNumber('en', 'one or two')).toBeNull();
    expect(matchNumber('en', 'is it for me')).toBeNull();
    expect(matchNumber('en', 'I want to go there too')).toBeNull();
    expect(matchNumber('en', 'the market one')).toBeNull();
    expect(matchNumber('en', 'about 2.2 km')).toBeNull();
    expect(matchNumber('en', '12')).toBeNull();
    expect(matchNumber('en', '5')).toBeNull();
    expect(matchNumber('ja', 'ここに行きたい')).toBeNull();
    expect(matchNumber('ja', '田中さん')).toBeNull();
    expect(matchNumber('zh', '一二')).toBeNull();
  });
});

const placeNames = (id: string) => {
  const p = places.find((x) => x.id === id)!;
  return [p.nameKo, p.name.en, p.name.ja, p.name.zh];
};
const allWords = (w: { strong: readonly string[]; weak?: readonly string[] }) => [
  ...w.strong,
  ...(w.weak ?? []),
];

describe('장소 이름 (네 언어 이름 + 로마자)', () => {
  it('모든 장소에 낱말이 있고 서로 겹치지 않음', () => {
    expect(Object.keys(PLACE_WORDS).sort()).toEqual(places.map((p) => p.id).sort());
    const all = Object.entries(PLACE_WORDS).flatMap(([id, w]) =>
      allWords(w).map((x) => [id, normalize(x)] as const),
    );
    for (const [id, w] of all)
      for (const [id2, w2] of all)
        if (id !== id2) expect(w2.includes(w), `${w} ⊂ ${w2}`).toBe(false);
  });

  it.each(courses.map((c) => [c.id, c.stops] as const))(
    '%s: 각 장소의 네 언어 이름으로 고르기 (어느 언어로 들어도)',
    (_, stops) => {
      for (const id of stops)
        for (const name of placeNames(id))
          for (const lang of CHAT_LANGS)
            expect(matchStop(lang, name, stops), `${lang}: ${name}`).toBe(id);
    },
  );

  it('문장 속 이름·로마자 이름', () => {
    const [downtown, market] = courses;
    expect(matchStop('en', "Let's go to Sungsimdang", downtown.stops)).toBe('ssd');
    expect(matchStop('ja', 'ソンシムダンに行きたい', downtown.stops)).toBe('ssd');
    expect(matchStop('ko', '생일집 갈래요', market.stops)).toBe('sj');
    expect(matchStop('zh', '我想去圣心堂', downtown.stops)).toBe('ssd');
    expect(matchStop('en', 'Sungsimdang, the first one', downtown.stops)).toBe('ssd');
    // 이 코스에 없는 장소 이름은 못 알아들음
    expect(matchStop('ko', '생일집', downtown.stops)).toBeNull();
    // 이름 둘 → 다시 묻기
    expect(matchStop('ko', '성심당이랑 광천식당', downtown.stops)).toBeNull();
  });

  it('넓은 낱말은 그 낱말만 말했을 때만', () => {
    const [downtown, market] = courses;
    expect(matchStop('en', 'the bakery please', downtown.stops)).toBe('ssd');
    expect(matchStop('en', 'bakery', downtown.stops)).toBe('ssd');
    expect(matchStop('en', 'museum', downtown.stops)).toBe('mus');
    expect(matchStop('ko', '만두요', market.stops)).toBe('gc');
    expect(matchStop('zh', '我想去饺子', market.stops)).toBe('gc');
    expect(matchStop('en', 'Paris Baguette bakery', downtown.stops)).toBeNull();
    expect(matchStop('en', 'Tell me the history', downtown.stops)).toBeNull();
    expect(matchStop('ko', '만두 말고 순대', market.stops)).toBeNull();
  });

  it('이름과 번호가 다르거나 제외 표현이 있으면 다시 묻기', () => {
    const [downtown] = courses;
    expect(matchStop('en', '2 bakery', downtown.stops)).toBeNull();
    expect(matchStop('en', 'not Sungsimdang', downtown.stops)).toBeNull();
    expect(matchStop('ko', '성심당 말고', downtown.stops)).toBeNull();
    expect(matchStop('ja', '聖心堂じゃなくて', downtown.stops)).toBeNull();
    expect(matchStop('zh', '不是圣心堂', downtown.stops)).toBeNull();
    expect(matchStop('en', 'Sungsimdang 1 or 2', downtown.stops)).toBeNull();
    expect(matchStop('en', 'Sungsimdang or museum', downtown.stops)).toBeNull();
    expect(matchStop('en', 'number one or the second one', downtown.stops)).toBeNull();
    expect(matchStop('en', 'No. 2', downtown.stops)).toBe(downtown.stops[1]);
    expect(matchStop('en', 'number two or one', downtown.stops)).toBeNull();
    expect(matchStop('en', 'number two or maybe one', downtown.stops)).toBeNull();
    expect(matchStop('en', 'perhaps one', downtown.stops)).toBe(downtown.stops[0]);
    expect(matchStop('en', '2 or 5', downtown.stops)).toBeNull();
    expect(matchStop('en', 'number two or five', downtown.stops)).toBeNull();
    expect(matchStop('en', 'this one', downtown.stops)).toBeNull();
    expect(matchStop('en', 'number two would be great', downtown.stops)).toBe(downtown.stops[1]);
    expect(matchStop('en', 'number two works', downtown.stops)).toBe(downtown.stops[1]);
    for (const s of [
      'one moment',
      'give me a second',
      'either one',
      'any one',
      'just a sec',
      'give me two seconds',
      'one more minute',
      'either of the two',
      'one or the other',
      'one or two would be fine',
      'give me one or two seconds',
      'one or two minutes please',
      '1 or 2 minutes',
    ])
      expect(matchStop('en', s, downtown.stops), s).toBeNull();
    expect(matchStop('en', 'one moment, number two', downtown.stops)).toBe(downtown.stops[1]);
    expect(matchStop('en', 'Sungsimdang or Suyeon', downtown.stops)).toBeNull();
    expect(matchStop('en', 'Sungsimdang or dumpling', downtown.stops)).toBeNull();
  });

  it('번호로 고르기는 코스 순서대로', () => {
    const [downtown, market] = courses;
    expect(matchStop('ko', '2번', downtown.stops)).toBe(downtown.stops[1]);
    expect(matchStop('zh', '第四个', market.stops)).toBe(market.stops[3]);
    expect(matchStop('ja', 'にばん', market.stops)).toBe(market.stops[1]);
    expect(matchStop('en', 'number five', downtown.stops)).toBeNull();
  });
});

describe('코스 이름', () => {
  const ids = courses.map((c) => c.id);
  it('모든 코스에 낱말이 있음', () => {
    expect(Object.keys(COURSE_WORDS).sort()).toEqual([...ids].sort());
  });
  it.each(CHAT_LANGS)('%s: 코스 이름 핵심 낱말과 번호', (lang) => {
    const say: Record<ChatLang, [string, string]> = {
      ko: ['원도심 코스', '시장'],
      en: ['downtown', 'the market one'],
      ja: ['旧市街', '市場'],
      zh: ['老城', '市场'],
    };
    expect(matchCourse(lang, say[lang][0], ids)).toBe('downtown-halfday');
    expect(matchCourse(lang, say[lang][1], ids)).toBe('jungang-market');
    expect(matchCourse(lang, NUMBER_SAYINGS[lang][1][0], ids)).toBe(ids[1]);
    expect(matchCourse(lang, NUMBER_SAYINGS[lang][2][0], ids)).toBeNull();
  });
  it('데이터의 코스 제목으로도', () => {
    for (const c of courses)
      for (const lang of ['en', 'ja', 'zh'] as const)
        expect(matchCourse(lang, c.title[lang], ids), c.title[lang]).toBe(c.id);
  });
  it('제외 표현·이름과 번호 충돌·넓은 낱말이 문장 속에', () => {
    expect(matchCourse('ko', '시장 말고 1번', ids)).toBeNull();
    expect(matchCourse('ko', '시장 코스로 갈래요', ids)).toBe('jungang-market');
    expect(matchCourse('ko', '광장시장 가고 싶어', ids)).toBeNull();
    expect(matchCourse('en', 'is there a supermarket', ids)).toBeNull();
  });
});

describe('도착 확인 (예/아니오)', () => {
  const cases: Record<ChatLang, { yes: string[]; no: string[]; none: string[] }> = {
    ko: {
      yes: ['네', '예', '응', '도착했어요', '왔어요', '네 왔어요', '여기 도착했어요'],
      no: ['아니요', '아직이요', '아직 안 왔어', '못 왔어요', '도착하지 않았어요'],
      none: ['음', '배고파', '여기 어디예요', '도착했나요', '저', '저요'],
    },
    en: {
      yes: ['yes', 'yeah', "I'm here", 'arrived', 'Yes, I made it!'],
      no: ['no', 'not yet', 'not here yet', 'nope', "I haven't arrived", "I didn't make it"],
      none: [
        'hmm',
        'what',
        'Where do I go from here?',
        'here is the menu',
        'is it here',
        'am I here',
        'have I arrived',
        'are we here',
        'ok',
      ],
    },
    ja: {
      yes: ['はい', 'うん', '着いた', 'ついたよ', 'もう着きました', 'つきました', 'もうつきました'],
      no: ['いいえ', 'まだ', 'まだ着いてない', 'ううん', '着いていません'],
      none: ['えっと', 'ここはどこ', '着きましたか', 'もう', 'です'],
    },
    zh: {
      yes: ['是', '对', '到了', '嗯', '是的，到了', '我已经到了'],
      no: ['不是', '没有', '还没到', '还没'],
      none: ['什么', '这是哪里', '到了吗', '是这里吗', '我', '已经'],
    },
  };
  it.each(CHAT_LANGS)('%s', (lang) => {
    for (const s of cases[lang].yes) expect(matchArrival(lang, s), s).toBe('yes');
    for (const s of cases[lang].no) expect(matchArrival(lang, s), s).toBe('no');
    for (const s of cases[lang].none) expect(matchArrival(lang, s), s).toBeNull();
  });
});

describe('인식 후보 여러 개', () => {
  const stops = courses[0].stops;
  it('하나로 모이면 그것, 첫 후보를 못 알아들어도 다른 후보로', () => {
    expect(
      pickFromAlternatives(['number to', 'number two'], (t) => matchStop('en', t, stops)),
    ).toBe(stops[1]);
    expect(pickFromAlternatives(['two', '2'], (t) => matchNumber('en', t))).toBe(2);
  });
  it('서로 다른 결과면 다시 묻기, 모두 못 알아들으면 null', () => {
    expect(pickFromAlternatives(['one', 'two'], (t) => matchNumber('en', t))).toBeNull();
    expect(pickFromAlternatives(['hmm', 'uh'], (t) => matchNumber('en', t))).toBeNull();
    expect(pickFromAlternatives([], (t) => matchNumber('en', t))).toBeNull();
  });
});
