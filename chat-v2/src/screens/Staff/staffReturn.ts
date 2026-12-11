/**
 * 직원 화면 [Close] → 주문 카드의 [Show the staff]로 초점 (PRD C7).
 * 직원 화면을 열 때 표시하고, 주문 카드가 다시 보일 때 한 번 꺼냅니다.
 */
let openedFor: string | null = null;

export function markStaffOpen(placeId: string): void {
  openedFor = placeId;
}

/** 이 장소의 직원 화면에서 돌아왔으면 true(한 번만) */
export function takeStaffReturn(placeId: string): boolean {
  if (openedFor !== placeId) return false;
  openedFor = null;
  return true;
}

/** 직원 응답으로 떠날 때: 돌아옴 표시를 지움 */
export function clearStaffOpen(): void {
  openedFor = null;
}
