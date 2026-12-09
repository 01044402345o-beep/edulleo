import { places } from './data';
import { CHAT_LANGS, HTML_LANG, isChatLang, textFor } from './lang';

describe('ChatLang (PRD 7.1)', () => {
  it('네 언어, 한국어 먼저', () => {
    expect(CHAT_LANGS).toEqual(['ko', 'en', 'ja', 'zh']);
    expect(CHAT_LANGS.map((l) => HTML_LANG[l])).toEqual(['ko', 'en', 'ja', 'zh-Hans']);
  });

  it('저장값 검사', () => {
    expect(isChatLang('ko')).toBe(true);
    expect(isChatLang('zh')).toBe(true);
    expect(isChatLang('zh-Hans')).toBe(false);
    expect(isChatLang('fr')).toBe(false);
    expect(isChatLang(undefined)).toBe(false);
  });

  it('textFor: ko는 한국어 표, 나머지는 L10n', () => {
    const l10n = { en: 'Station', ja: '駅', zh: '车站' };
    expect(textFor('ko', l10n, '역')).toBe('역');
    expect(textFor('ja', l10n, '역')).toBe('駅');
  });

  it('textFor: 빈 값은 다른 언어로 숨기지 않고 오류', () => {
    expect(() => textFor('ko', { en: 'A', ja: 'B', zh: 'C' }, ' ')).toThrow();
    expect(() => textFor('zh', { en: 'A', ja: 'B', zh: '' }, '가')).toThrow();
  });

  it('실제 데이터의 장소 이름이 네 언어 모두 있음 (코스 한국어 이름은 CH2.1 대본 표 시험)', () => {
    for (const lang of CHAT_LANGS) {
      for (const p of places) expect(textFor(lang, p.name, p.nameKo).trim()).not.toBe('');
    }
  });
});
