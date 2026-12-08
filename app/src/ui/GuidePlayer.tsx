/**
 * 음성 가이드 버튼 + 팝업 (T6.14). 버튼을 누르면 팝업(바텀시트)이 열리며 바로 화면 언어로 읽기 시작합니다.
 * - 팝업: 재생/멈춤, 천천히(0.75배), 원고 글(지금 읽는 문장 강조), 음성이 없을 때 안내.
 * - 글은 2문장씩(T6.17, guideChunks.ts): 읽는 문장이 다음 묶음으로 넘어가면 앞 묶음이 사라지고 다음 묶음이 나타납니다.
 *   칸 높이는 가장 긴 묶음에 맞춰 고정(모든 묶음을 같은 칸에 겹쳐 두고 지금 것만 보임 → 넘어갈 때 팝업 크기가 흔들리지 않음).
 *   이전/다음 버튼으로 직접 넘길 수 있고(재생 중이면 그 묶음부터 다시 읽음), '전체 글 보기'로 원고 전체를 펼칠 수 있습니다
 *   (버튼 이름은 누르면 할 일: 전체 글 보기 ↔ 2문장씩 표시, R1 L-01)
 *   (음성이 없는 기기·화면 읽기 프로그램 사용자). 움직임 줄이기 설정이면 흐려지는 효과 없이 바로 바뀝니다.
 * - 멈췄다 다시 누르면 멈춘 문장부터(다른 묶음으로 넘겨 두었으면 그 묶음 처음부터), 끝까지 읽었으면 처음부터.
 * - 팝업을 닫거나 화면을 떠나거나 앱이 숨겨지면 멈춥니다. 언어를 바꾸면 멈추고 새 언어 글을 처음부터.
 * - 누를 때마다 음성 상태를 다시 확인하고(R1 M-03), 재생이 오류로 끝나면 '다시 눌러 보세요·글로 읽기' 안내(R1 M-02).
 * - 이모지 없이 앱 아이콘(speaker·stop·slow)과 앱 버튼 모양을 씁니다(사용자 요청).
 * - T6.21 핀냥: 조작 줄 왼쪽에 핀냥 얼굴. 문장을 읽는 동안(문장 시작~끝) 입이 움직이고(useTalkingMouth, 단어 신호가 오면 박자 맞춤),
 *   문장 사이·멈춤·끝·오류·닫기에서는 닫힘. 움직임 줄이기면 입은 고정, '말하는 중' 표시만.
 * - T6.21 핀냥의 한마디(tip): 원고 뒤에 한 문단으로 붙여 같은 문장 배열로 읽습니다(마지막 묶음, n / N에 포함).
 *   그 묶음(전체 글 보기에서는 그 문단)에 라벨을 달고, 팁 묶음을 보고 있거나 팁을 읽는 동안 핀냥은 윙크.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GuideText, GuideTip } from '../data/guides';
import { useLang, useT } from '../i18n';
import {
  getGuideTts,
  type GuideRate,
  type GuideTts,
  type GuideVoiceState,
} from '../speech/guideTts';
import { GUIDE_CHUNK_MAX, chunkGuide } from './guideChunks';
import { Icon } from './Icon';
import { Pinyang } from './Pinyang';
import { usePrefersReducedMotion, useTalkingMouth } from './useTalkingMouth';
import { Sheet } from './Sheet';
import { cx } from './cx';
import './GuidePlayer.css';

export type GuidePlayerProps = {
  guide: GuideText;
  /** 팝업 제목 (코스 이름·장소 이름) */
  title: string;
  /** 버튼 문구 */
  buttonLabel: string;
  testId: string;
  className?: string;
  /** 핀냥의 한마디 (T6.21). 없으면 원고만 */
  tip?: GuideTip;
  /**
   * 바깥에서 팝업을 열고 바로 읽기 (T6.24 도착 시트 → '가이드 듣기'). 값이 바뀔 때마다 한 번만 열고,
   * 처음 값·같은 값으로 다시 그릴 때는 열지 않습니다(계획 R1 M-02).
   */
  openRequest?: number;
  /** 테스트용 */
  tts?: GuideTts;
};

export function GuidePlayer({
  guide,
  title,
  buttonLabel,
  testId,
  className,
  tip,
  openRequest,
  tts,
}: GuidePlayerProps) {
  const t = useT();
  const lang = useLang();
  const engine = tts ?? getGuideTts();
  const engineRef = useRef(engine);
  const langRef = useRef(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  const tipText = tip?.[lang];
  // 핀냥의 한마디는 원고 뒤 한 문단 (T6.21)
  const paragraphs = useMemo(
    () => (tipText ? [...guide[lang], [tipText]] : guide[lang]),
    [guide, lang, tipText],
  );
  // 문단마다 시작 문장 번호
  const { sentences, starts } = useMemo(() => {
    const flat: string[] = [];
    const st: number[] = [];
    for (const p of paragraphs) {
      st.push(flat.length);
      flat.push(...p);
    }
    return { sentences: flat, starts: st };
  }, [paragraphs]);
  const { chunks, chunkOf } = useMemo(
    () => chunkGuide(paragraphs, GUIDE_CHUNK_MAX[lang]),
    [paragraphs, lang],
  );
  /** 팁 문장 번호·문단 번호 (없으면 -1) */
  const tipIndex = tipText ? sentences.length - 1 : -1;
  const tipPara = tipText ? paragraphs.length - 1 : -1;

  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(-1);
  const [rate, setRate] = useState<GuideRate>(1);
  const [voice, setVoice] = useState<GuideVoiceState | null>(() => engine.voiceState(lang));
  /** 마지막 재생이 오류로 끝남 (R1 M-02) */
  const [failed, setFailed] = useState(false);
  /** 지금 보이는 묶음 (T6.17) */
  const [page, setPage] = useState(0);
  /** 끝까지 읽음: 다음 재생은 처음부터 */
  const [ended, setEnded] = useState(false);
  /** 원고 전체 펼치기 */
  const [showAll, setShowAll] = useState(false);
  /** 지금 문장을 소리 내 읽는 중 (문장 시작~끝, T6.21 입모양) */
  const [speaking, setSpeaking] = useState(false);
  /** 단어 신호 횟수 (바뀔 때마다 입을 크게) */
  const [wordTick, setWordTick] = useState(0);
  const reduce = usePrefersReducedMotion();
  /** 재생 세대: 교체된(이전) 재생의 늦은 콜백이 입모양·상태를 바꾸지 않게 (T6.21 R1 M-02) */
  const genRef = useRef(0);
  const mouth = useTalkingMouth(speaking, wordTick, reduce);
  // 언어가 바뀌면 멈춘 위치를 버리고 처음부터 (R1 L-02). 렌더 중 이전 값과 비교해 초기화
  const [shownLang, setShownLang] = useState(lang);
  if (shownLang !== lang) {
    setShownLang(lang);
    setCur(-1);
    setPlaying(false);
    setSpeaking(false);
    setFailed(false);
    setPage(0);
    setEnded(false);
  }

  // 음성 목록 확인 (늦게 오는 브라우저는 최대 2초)
  useEffect(() => {
    let alive = true;
    engineRef.current.init(lang).then((s) => {
      if (alive) setVoice(s);
    });
    return () => {
      alive = false;
    };
  }, [lang]);

  // 언어가 바뀌면 멈추고 처음부터 / 화면을 떠나면 멈춤 / 앱이 숨겨지면 멈춤
  useEffect(() => {
    const e = engineRef.current;
    return () => e.stop();
  }, [lang]);
  useEffect(() => engineRef.current.bindAutoCancel(), []);

  /** 사용자가 누를 때마다 음성 상태를 다시 봄: 늦게 생기거나 사라진 음성 반영 (R1 M-03) */
  function refreshVoice() {
    const now = engine.voiceState(lang);
    if (now) setVoice(now);
    else {
      const asked = lang;
      engine.init(asked).then((s) => {
        // 그 사이 언어가 바뀌었으면 버림 (R2 L-02)
        if (langRef.current === asked) setVoice(s);
      });
    }
  }

  function start(from: number, r: GuideRate = rate) {
    refreshVoice();
    setFailed(false);
    setEnded(false);
    genRef.current += 1;
    const gen = genRef.current;
    // 새 재생은 실제 문장이 시작될 때(onSentence)부터 입을 움직임: 넘기기·천천히로 바꾼 순간 입을 닫음
    setSpeaking(false);
    const live = () => genRef.current === gen;
    const res = engine.play(sentences, lang, r, from, {
      onSentence: (i) => {
        if (!live()) return;
        setCur(i);
        setPage(chunkOf[i] ?? 0);
        setSpeaking(true);
      },
      onSentenceEnd: () => {
        if (live()) setSpeaking(false);
      },
      onWord: () => {
        if (live()) setWordTick((n) => n + 1);
      },
      onEnd: (reason) => {
        if (!live()) return;
        setPlaying(false);
        setSpeaking(false);
        if (reason !== 'stopped') setCur(-1);
        if (reason === 'error') setFailed(true);
        if (reason === 'done') setEnded(true);
      },
    });
    if (res === 'started') {
      setPlaying(true);
      setCur(from);
      setPage(chunkOf[from] ?? 0);
    } else if (res === 'unsupported') {
      setVoice('unsupported');
    }
  }

  function openAndPlay() {
    setOpen(true);
    setCur(-1);
    setPage(0);
    start(0);
  }

  // 바깥 열기 요청: 마지막으로 처리한 값을 기억해 값마다 한 번만 (StrictMode 이중 실행에도 한 번)
  const handledReq = useRef(openRequest);
  const openAndPlayRef = useRef(openAndPlay);
  useEffect(() => {
    openAndPlayRef.current = openAndPlay;
  });
  useEffect(() => {
    if (openRequest === undefined || openRequest === handledReq.current) return;
    handledReq.current = openRequest;
    openAndPlayRef.current();
  }, [openRequest]);

  function close() {
    engine.stop();
    setOpen(false);
    setPlaying(false);
    setSpeaking(false);
    setCur(-1);
  }

  /** 멈춘 문장이 지금 보이는 묶음 안에 있는지 (아니면 그 묶음 처음부터) */
  const resumeHere = cur >= 0 && chunkOf[cur] === page;
  const pageStart = chunks[page]?.[0] ?? 0;

  function toggle() {
    if (playing) engine.stop();
    else start(ended ? 0 : resumeHere ? cur : pageStart);
  }

  function toggleSlow() {
    const next: GuideRate = rate === 1 ? 0.75 : 1;
    setRate(next);
    if (playing) start(cur >= 0 ? cur : pageStart, next);
  }

  /** 이전/다음 묶음. 재생 중이면 그 묶음 첫 문장부터 다시 읽음 */
  function goPage(p: number) {
    if (p < 0 || p >= chunks.length) return;
    setEnded(false);
    setPage(p);
    if (playing) start(chunks[p][0]);
  }

  const textLang = lang === 'zh' ? 'zh-Hans' : lang;
  /** 팁을 보고 있거나 읽는 중이면 윙크 */
  const onTip =
    tipIndex >= 0 && ((playing && cur === tipIndex) || (!showAll && page === chunkOf[tipIndex]));
  const tipLabel = (
    <span className="ui-guide__tiplabel" data-testid="guide-tip-label">
      {t('guide.tip')}
    </span>
  );

  const notice =
    voice === 'unsupported'
      ? t('guide.unsupported')
      : failed
        ? t('guide.failed')
        : voice === 'no-voice'
          ? t('guide.noVoice')
          : null;

  return (
    <>
      <button
        type="button"
        className={cx('ui-guide-btn', className)}
        onClick={openAndPlay}
        aria-haspopup="dialog"
        data-testid={testId}
      >
        <Icon name="speaker" size={20} />
        <span>{buttonLabel}</span>
      </button>

      <Sheet open={open} onClose={close} title={title}>
        <div className="ui-guide" data-testid={`${testId}-sheet`}>
          <div className="ui-guide__ctrl">
            <span className={cx('ui-guide__pinyang', speaking && 'is-talking')}>
              <Pinyang
                mouth={mouth}
                eyes={onTip ? 'wink' : 'open'}
                size={50}
                testId="guide-pinyang"
              />
            </span>
            <button
              type="button"
              className="ui-btn ui-btn--ink ui-guide__play"
              onClick={toggle}
              data-testid="guide-toggle"
            >
              <Icon name={playing ? 'stop' : 'speaker'} size={20} />
              {playing
                ? t('guide.stop')
                : resumeHere && !ended
                  ? t('guide.resume')
                  : t('guide.play')}
            </button>
            <button
              type="button"
              className={cx('ui-guide__slow', rate === 0.75 && 'is-on')}
              aria-pressed={rate === 0.75}
              onClick={toggleSlow}
              data-testid="guide-slow"
            >
              <Icon name="slow" size={18} />
              {t('guide.slow')}
            </button>
          </div>
          <p className="ui-guide__status" role="status" aria-live="polite">
            {playing ? t('guide.playing') : ''}
          </p>
          {notice && (
            <p className="ui-guide__notice" data-testid="guide-notice">
              <Icon name="info" size={16} />
              <span>{notice}</span>
            </p>
          )}
          {showAll ? (
            <div className="ui-guide__text" lang={textLang} data-testid="guide-full">
              {paragraphs.map((p, pi) => (
                <p
                  key={pi}
                  className={cx(pi === tipPara && 'ui-guide__tip')}
                  data-testid={pi === tipPara ? 'guide-tip' : undefined}
                >
                  {pi === tipPara && tipLabel}
                  {p.map((s, si) => {
                    const i = starts[pi] + si;
                    return (
                      <span
                        key={si}
                        className={cx('ui-guide__s', i === cur && playing && 'is-cur')}
                        data-testid={`guide-s-${i}`}
                      >
                        {s}
                        {lang === 'en' ? ' ' : ''}
                      </span>
                    );
                  })}
                </p>
              ))}
            </div>
          ) : (
            <div className="ui-guide__pager">
              {/* 모든 묶음을 한 칸에 겹쳐 둠: 칸 높이 = 가장 긴 묶음, 지금 묶음만 보임 */}
              <div className="ui-guide__stage" lang={textLang} data-testid="guide-stage">
                {chunks.map((c, k) => (
                  <p
                    key={k}
                    className={cx(
                      'ui-guide__chunk',
                      k === page && 'is-on',
                      c.includes(tipIndex) && 'ui-guide__tip',
                    )}
                    data-testid={`guide-chunk-${k}`}
                  >
                    {c.includes(tipIndex) && tipLabel}
                    {c.map((i) => (
                      <span
                        key={i}
                        className={cx('ui-guide__s', i === cur && playing && 'is-cur')}
                        data-testid={`guide-s-${i}`}
                      >
                        {sentences[i]}
                        {lang === 'en' ? ' ' : ''}
                      </span>
                    ))}
                  </p>
                ))}
              </div>
              <div className="ui-guide__nav">
                <button
                  type="button"
                  className="ui-guide__arrow"
                  onClick={() => goPage(page - 1)}
                  disabled={page === 0}
                  aria-label={t('guide.prev')}
                  data-testid="guide-prev"
                >
                  <Icon name="back" size={20} />
                </button>
                <span className="ui-guide__count" data-testid="guide-count">
                  <span aria-hidden="true">
                    {page + 1} / {chunks.length}
                  </span>
                  <span className="sr-only">
                    {t('guide.part', { n: page + 1, total: chunks.length })}
                  </span>
                </span>
                <button
                  type="button"
                  className="ui-guide__arrow"
                  onClick={() => goPage(page + 1)}
                  disabled={page >= chunks.length - 1}
                  aria-label={t('guide.next')}
                  data-testid="guide-next"
                >
                  <Icon name="forward" size={20} />
                </button>
              </div>
            </div>
          )}
          <button
            type="button"
            className="ui-guide__all"
            onClick={() => setShowAll((v) => !v)}
            data-testid="guide-all"
          >
            <Icon name="text" size={18} />
            {showAll ? t('guide.paged') : t('guide.full')}
          </button>
        </div>
      </Sheet>
    </>
  );
}
