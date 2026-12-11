import { CHAT_LANGS, type ChatLang } from '../shared/lang';
import { matchArrival, matchNumber, pickFromAlternatives } from './match';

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
  it('하나로 모이면 그것, 첫 후보를 못 알아들어도 다른 후보로', () => {
    expect(pickFromAlternatives(['yes uh', "I'm here"], (t) => matchArrival('en', t))).toBe('yes');
    expect(pickFromAlternatives(['two', '2'], (t) => matchNumber('en', t))).toBe(2);
  });
  it('서로 다른 결과면 다시 묻기, 모두 못 알아들으면 null', () => {
    expect(pickFromAlternatives(['one', 'two'], (t) => matchNumber('en', t))).toBeNull();
    expect(pickFromAlternatives(['hmm', 'uh'], (t) => matchNumber('en', t))).toBeNull();
    expect(pickFromAlternatives([], (t) => matchNumber('en', t))).toBeNull();
  });
});
