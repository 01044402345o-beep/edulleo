/**
 * 내 스탬프 (T6.24b). 코스 정류장 순서대로 스탬프 칸을 보여 줍니다.
 * - 칸은 44px 이상 버튼: 누르면 그 장소. 이름 = "{번호}. {장소} · 받음/아직" (그림은 꾸밈).
 * - 안 받은 칸은 점선 원 + 번호. 다 모으면 '완주 카드 보기'.
 * - 기기 저장 안내 + 이 브라우저가 저장하지 못하면(메모리 저장) 경고 (계획 R1 M-06).
 */
import { useNavigate } from 'react-router-dom';
import type { ContentPlace } from '../../data';
import { courseStamps } from '../../domain/stamps';
import { pickL10n, useLang, useT } from '../../i18n';
import { completePath, placePath } from '../../router/routes';
import { appStorage, useAppStore } from '../../store/useAppStore';
import { StampStorageNote } from './StampStorageNote';
import { Button, cx } from '../../ui';
import { PinyangStamp } from '../../ui/PinyangStamp';

export type StampBookProps = {
  courseId: string;
  stops: readonly ContentPlace[];
  /** 테스트용: 저장 방식 */
  storageMode?: 'local' | 'memory';
};

export function StampBook({ courseId, stops, storageMode = appStorage.mode }: StampBookProps) {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const stamps = useAppStore((s) => s.stamps);
  const st = courseStamps(courseId, stamps);
  if (!st) return null;
  return (
    <section className="stampbook" aria-labelledby="stampbook-h" data-testid="stampbook">
      <h3 className="stampbook__title" id="stampbook-h">
        {t('stamp.bookTitle')}
        <span className="stampbook__count num" data-testid="stampbook-count">
          {t('stamp.bookCount', { n: st.got, total: st.total })}
        </span>
      </h3>
      <ol className="stampbook__grid">
        {stops.map((p, i) => {
          const got = stamps[p.id] !== undefined;
          const name = pickL10n(lang, p.name);
          return (
            <li key={p.id}>
              <button
                type="button"
                className={cx('stampbook__cell', got && 'is-got')}
                data-testid={`stamp-${p.id}`}
                data-got={got ? 'true' : 'false'}
                aria-label={t('stamp.stopLabel', {
                  n: i + 1,
                  place: name,
                  state: t(got ? 'stamp.arrived' : 'stamp.notYet'),
                })}
                onClick={() => navigate(placePath(p.id))}
              >
                {got ? (
                  <PinyangStamp placeId={p.id} size={64} />
                ) : (
                  <span className="stampbook__empty num" aria-hidden="true">
                    {i + 1}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      {st.complete && (
        <Button
          variant="ink"
          className="stampbook__card"
          data-testid="stampbook-see-card"
          onClick={() => navigate(completePath(courseId))}
        >
          {t('stamp.seeCard')}
        </Button>
      )}
      <StampStorageNote storageMode={storageMode} testId="stampbook" />
    </section>
  );
}
