/**
 * S14 코스 완주 (T6.24c, PRD F-23). `/complete?c=<코스 id>`
 * - c가 없거나 모르는 코스 → 기본 코스 완주 주소로, 아직 다 모으지 않았으면 그 코스 화면으로 (둘 다 replace).
 * - 완주일 = 그 코스 스탬프 시각의 최댓값, Asia/Seoul 날짜.
 * - '이미지 만들기' → 카드 SVG를 2배 PNG로 → 미리보기(img) + '내려받기'(a[download]) + 길게 눌러 저장 안내.
 *   만든 이미지 주소는 새로 만들거나 화면을 떠날 때 해제하고, 만드는 중에 떠나면 주소를 만들지 않습니다(R1 M-1).
 * - 다 만들면 초점을 '내려받기'로 옮기고 상태 영역이 알림(R1 M-3). 저장 안내·메모리 경고(R1 M-4).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { course as defaultCourse, getBundle } from '../../data';
import { courseStamps } from '../../domain/stamps';
import { pickL10n, useLang, useT } from '../../i18n';
import { completePath, coursePath } from '../../router/routes';
import { useAppStore } from '../../store/useAppStore';
import { Button, TopBar } from '../../ui';
import { StampStorageNote } from '../Course/StampStorageNote';
import { CompleteCard } from './CompleteCard';
import { cardToPng, completeDate } from './cardImage';
import './complete.css';

export default function CompleteScreen() {
  const [params] = useSearchParams();
  const c = params.get('c') ?? '';
  const bundle = getBundle(c);
  const stamps = useAppStore((s) => s.stamps);
  if (!bundle) return <Navigate to={completePath(defaultCourse.id)} replace />;
  const st = courseStamps(bundle.course.id, stamps);
  if (!st?.complete || st.completedAt === null) {
    return <Navigate to={coursePath(bundle.course.id)} replace />;
  }
  return (
    <CompleteView key={bundle.course.id} courseId={bundle.course.id} completedAt={st.completedAt} />
  );
}

type Img =
  | { phase: 'idle' }
  | { phase: 'making' }
  /** focus: 다 만들었을 때 초점이 '이미지 만들기'에 있었거나 잃었으면 '내려받기'로 옮김 */
  | { phase: 'ready'; url: string; focus: boolean }
  | { phase: 'fail' };

function CompleteView({ courseId, completedAt }: { courseId: string; completedAt: number }) {
  const t = useT();
  const lang = useLang();
  const bundle = getBundle(courseId)!;
  const stopIds = bundle.places.map((p) => p.id);
  const courseTitle = pickL10n(lang, bundle.course.title);
  const cardRef = useRef<SVGSVGElement>(null);
  const [img, setImg] = useState<Img>({ phase: 'idle' });
  const navigate = useNavigate();
  const downloadRef = useRef<HTMLAnchorElement>(null);
  const makeId = useId();
  /** 화면에 있는 동안만 true — 떠난 뒤 끝난 작업은 버림 */
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // 만든 이미지 주소 해제: 새 이미지로 바뀌거나 화면을 떠날 때
  const readyUrl = img.phase === 'ready' ? img.url : null;
  const focusDownload = img.phase === 'ready' && img.focus;
  useEffect(() => {
    if (!readyUrl) return;
    return () => URL.revokeObjectURL(readyUrl);
  }, [readyUrl]);
  // 사용자가 만드는 동안 다른 곳으로 옮긴 초점은 그대로 두고 상태 영역만 알림 (R2 M-2)
  useEffect(() => {
    if (focusDownload) downloadRef.current?.focus();
  }, [focusDownload]);

  const make = async () => {
    const el = cardRef.current;
    if (!el) return;
    setImg({ phase: 'making' });
    try {
      const blob = await cardToPng(el);
      if (!alive.current) return;
      const a = document.activeElement;
      const lost = !a || a === document.body || a.id === makeId;
      setImg({ phase: 'ready', url: URL.createObjectURL(blob), focus: lost });
    } catch {
      if (alive.current) setImg({ phase: 'fail' });
    }
  };

  const total = stopIds.length;
  const label = t('complete.imageAlt', { course: courseTitle });
  const fileName = ['edulleo', courseId, 'complete.png'].join('-');

  return (
    <section className="screen complete" data-testid="screen-complete">
      <TopBar title={t('complete.title')} backTo={coursePath(courseId)} />
      <div className="complete__body">
        <h2 className="complete__title">{t('complete.title')}</h2>
        <p className="complete__lead">{t('complete.body', { total })}</p>
        <p className="complete__date" data-testid="complete-date">
          {t('complete.date', { date: completeDate(completedAt, lang) })}
        </p>
        <div className="complete__frame">
          <CompleteCard
            ref={cardRef}
            heading={t('complete.cardTitle')}
            courseTitle={courseTitle}
            body={t('complete.body', { total })}
            date={t('complete.date', { date: completeDate(completedAt, lang) })}
            stopIds={stopIds}
            label={label}
            lang={lang}
            hidden={img.phase === 'ready'}
          />
          {img.phase === 'ready' && (
            <img className="complete__png" src={img.url} alt={label} data-testid="complete-png" />
          )}
        </div>
        <div className="complete__actions">
          {img.phase === 'ready' ? (
            <>
              <a
                ref={downloadRef}
                className="ui-btn ui-btn--ink"
                href={img.url}
                download={fileName}
                data-testid="complete-download"
              >
                {t('complete.download')}
              </a>
              <p className="complete__hint" data-testid="complete-hint">
                {t('complete.saveHint')}
              </p>
            </>
          ) : (
            <Button
              id={makeId}
              variant="ink"
              onClick={make}
              disabled={img.phase === 'making'}
              data-testid="complete-make"
            >
              {t('complete.make')}
            </Button>
          )}
          <p className="sr-only" role="status" data-testid="complete-status">
            {img.phase === 'making'
              ? t('complete.making')
              : img.phase === 'ready'
                ? t('complete.ready')
                : ''}
          </p>
          {img.phase === 'fail' && (
            <p className="complete__fail" role="alert" data-testid="complete-fail">
              {t('complete.fail')}
            </p>
          )}
          <Button
            variant="ghost"
            onClick={() => navigate(coursePath(courseId))}
            data-testid="complete-back"
          >
            {t('complete.back')}
          </Button>
        </div>
        <div className="complete__storage">
          <StampStorageNote testId="complete-storage" />
        </div>
      </div>
    </section>
  );
}
