/**
 * 기존 원고 교체 표 (chat/prd.md 10장). 기존 앱 조작 안내(가이드 버튼·시즌 카드)를 새 앱 문장으로 바꾸거나 지웁니다.
 * 키는 `app/src/data/guides.ts` 문장 그대로 — 원본이 바뀌면 시험이 실패해 이 표를 다시 보게 합니다.
 * 값이 null이면 삭제. 한국어 원고(guides.ko.ts)는 처음부터 바뀐 문장으로 씁니다.
 */
import type { Lang } from '../shared/types';

const HELP_ORDER = {
  en: "When you get to each stop, I'll help you order in Korean.",
  ja: 'それぞれの場所に着いたら、韓国語で注文するのを手伝うよ。',
  zh: '到了每一站，我会帮你用韩语点餐。',
} as const;

export const GUIDE_REPLACE: Readonly<Record<Lang, Readonly<Record<string, string | null>>>> = {
  en: {
    'On each stop, tap the guide button to hear more, and use the Korean phrases to talk with the staff.':
      HELP_ORDER.en,
    'During the night market season, you will see a card for it on this screen.': null,
    'On each stop, tap the guide button to hear how to order.': HELP_ORDER.en,
  },
  ja: {
    'それぞれの場所では、ガイドボタンで説明を聞き、韓国語のフレーズでお店の人と話してみてください。':
      HELP_ORDER.ja,
    '夜市の季節には、この画面にお知らせのカードが表示されます。': null,
    'それぞれの場所では、ガイドボタンで注文のしかたを聞いてみてください。': HELP_ORDER.ja,
  },
  zh: {
    '在每一站，都可以点导览按钮听介绍，也可以用韩语短句和店员交流。': HELP_ORDER.zh,
    '夜市季节期间，这个画面上会出现夜市的介绍卡片。': null,
    '在每一站，都可以点导览按钮，听听怎么点餐。': HELP_ORDER.zh,
  },
};
