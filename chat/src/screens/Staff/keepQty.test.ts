import { keepQty } from './keepQty';

it('수량과 단위 사이만 줄바꿈 없는 공백', () => {
  expect(keepQty('튀김소보로 한 개, 판타롱부추빵 두 개 주세요.')).toBe(
    '튀김소보로 한\u00a0개, 판타롱부추빵 두\u00a0개 주세요.',
  );
  expect(keepQty('한우국밥 한 그릇 주세요.')).toBe('한우국밥 한\u00a0그릇 주세요.');
});
