/**
 * 도착 축하 시트 (T6.24a). "I'm here!"를 누르면 스탬프를 찍고 이 시트를 엽니다.
 * 상태는 제목·본문 글자로 전달하고 핀냥·스탬프 그림은 꾸밈(aria-hidden).
 * 주 버튼: 코스를 다 모았으면 '완주 카드 보기', 아니면 '가이드 듣기'(가이드가 있는 장소).
 */
import { pickL10n, useLang, useT } from '../../i18n';
import type { ContentPlace } from '../../data';
import type { CourseStampState } from '../../domain/stamps';
import { Button, Pinyang } from '../../ui';
import { PinyangStamp } from '../../ui/PinyangStamp';
import { Sheet } from '../../ui/Sheet';

export type ArriveSheetProps = {
  open: boolean;
  place: ContentPlace;
  progress: CourseStampState | null;
  /** 가이드가 있으면 '가이드 듣기' */
  onListen?: () => void;
  onSeeCard: () => void;
  onClose: () => void;
};

export function ArriveSheet({
  open,
  place,
  progress,
  onListen,
  onSeeCard,
  onClose,
}: ArriveSheetProps) {
  const t = useT();
  const lang = useLang();
  const complete = !!progress?.complete;
  return (
    <Sheet open={open} onClose={onClose} title={t('stamp.sheetTitle')}>
      <div className="arrive-sheet" data-testid="arrive-sheet">
        <div className="arrive-sheet__art">
          <Pinyang
            size={84}
            eyes="love"
            mouth="yay"
            extra="sparkle"
            testId="arrive-pinyang"
            className="arrive-sheet__pinyang"
          />
          <PinyangStamp placeId={place.id} size={96} testId="arrive-stamp" />
        </div>
        <p className="arrive-sheet__body">
          {t('stamp.sheetBody', { place: pickL10n(lang, place.name) })}
        </p>
        {progress && (
          <p className="arrive-sheet__count" data-testid="arrive-count">
            {t('stamp.progress', { n: progress.got, total: progress.total })}
          </p>
        )}
        <div className="arrive-sheet__actions">
          {complete && (
            <Button variant="ink" onClick={onSeeCard} data-testid="arrive-see-card">
              {t('stamp.seeCard')}
            </Button>
          )}
          {onListen && (
            <Button
              variant={complete ? 'ghost' : 'ink'}
              icon="speaker"
              onClick={onListen}
              data-testid="arrive-listen"
            >
              {t('guide.placeButton')}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
