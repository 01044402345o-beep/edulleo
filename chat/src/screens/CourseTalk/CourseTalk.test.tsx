import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../../App';
import { resetNoVoiceNotice } from '../../flow/useTalk';
import { resetVoiceFlow, setVoice } from '../../flow/voice';
import { courseGuide, joinSentences, line, toBubbles, ui } from '../../script';
import { CHAT_LANGS, type ChatLang } from '../../shared/lang';
import { chatStore } from '../../store/chatStore';
import { fakeVoice } from '../../test/fakeVoice';
import { stopsIn, talkPlan } from './talkPlan';

const COURSES = ['downtown-halfday', 'jungang-market'] as const;
const bubble = () => document.querySelector('.bubble-text') as HTMLElement;
const dots = () => document.querySelectorAll('.dots i').length;
const activeStops = () =>
  [...document.querySelectorAll('.route-node[aria-current="step"]')].map(
    (e) => e.textContent ?? '',
  );

beforeEach(() => {
  resetVoiceFlow();
  resetNoVoiceNotice();
  chatStore.getState().startOver();
  window.location.hash = '';
});
afterEach(() => setVoice(null));

function open(lang: ChatLang, courseId: string, opts: Parameters<typeof fakeVoice>[0] = {}) {
  const v = fakeVoice(opts);
  chatStore.getState().chooseLang(lang);
  window.location.hash = `#/course/${courseId}/intro`;
  render(<App />);
  return v;
}

describe('대본 짜기', () => {
  it.each(CHAT_LANGS.flatMap((l) => COURSES.map((c) => [l, c] as const)))(
    '%s · %s: 묶음 = 원고를 2문장씩 나눈 것(toBubbles와 같음)',
    (lang, courseId) => {
      const plan = talkPlan(lang, courseId);
      expect(plan.map((b) => b.lines)).toEqual(toBubbles(courseGuide(lang, courseId)));
      expect(plan.every((b) => b.lines.length >= 1 && b.lines.length <= 2)).toBe(true);
    },
  );

  it('정류장 표시 찾기 (네 언어)', () => {
    expect(stopsIn('en', 'Stop 3 is the hall. Stop 4 is a diner.')).toEqual([3, 4]);
    expect(stopsIn('en', 'We start at Daejeon Station.')).toEqual([0]);
    expect(stopsIn('en', 'ride Metro Line 1 for one stop')).toEqual([]);
    expect(stopsIn('ko', '2번은 걸어서 2분이에요.')).toEqual([2]);
    expect(stopsIn('ko', '지하철 1호선을 타요.')).toEqual([]);
    expect(stopsIn('ko', '출발은 대전역이에요.')).toEqual([0]);
    expect(stopsIn('ja', '3か所目は展示館です。')).toEqual([3]);
    expect(stopsIn('zh', '第1站是圣心堂。')).toEqual([1]);
  });

  it('정류장 이야기가 이어지는 문장은 앞 정류장을 이어받고, 문단이 바뀌면 끊김', () => {
    const plan = talkPlan('en', 'downtown-halfday');
    expect(plan.map((b) => b.stops)).toEqual([[], [], [0], [1], [2], [3, 4], [4], [], []]);
    const ja = talkPlan('ja', 'downtown-halfday');
    // "夜のショー…(2 이어짐) / 3か所目…" · "1930年代…(3 이어짐) / 4か所目…" · "ピリ辛…(4 이어짐)"
    expect(ja.map((b) => b.stops)).toEqual([[], [], [0], [1], [2], [2, 3], [3, 4], [4], [], []]);
  });
});

describe('C3 화면', () => {
  it.each(CHAT_LANGS.flatMap((l) => COURSES.map((c) => [l, c] as const)))(
    '%s · %s: 진행 점 수 = 원고 묶음 수',
    async (lang, courseId) => {
      open(lang, courseId);
      await screen.findByRole('heading', { level: 2 });
      expect(dots()).toBe(toBubbles(courseGuide(lang, courseId)).length);
    },
  );

  it('정상으로 끝나면 다음 묶음, 노선 강조가 따라감', async () => {
    const v = open('en', 'downtown-halfday');
    const plan = talkPlan('en', 'downtown-halfday');
    await screen.findByText(joinSentences('en', plan[0].lines));
    expect(activeStops()).toEqual([]);
    await v.finish('done');
    await v.finish('done');
    expect(bubble()).toHaveTextContent(joinSentences('en', plan[2].lines));
    expect(activeStops()).toEqual(['🚉']);
    await v.finish('done');
    expect(activeStops()).toEqual(['1']);
    expect(chatStore.getState().courseId).toBe('downtown-halfday');
  });

  it('음성 실패 → 멈춤(자동으로 넘기지 않음) + [↺ Play again]으로 같은 묶음 다시', async () => {
    const v = open('en', 'jungang-market');
    const plan = talkPlan('en', 'jungang-market');
    await screen.findByText(joinSentences('en', plan[0].lines));
    await v.finish('fail');
    expect(bubble()).toHaveTextContent(joinSentences('en', plan[0].lines));
    expect(document.querySelector('.dots i.on')).toBe(document.querySelectorAll('.dots i')[0]);
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'playAgain') }));
    expect(v.last().lines).toEqual(plan[0].lines);
    expect(v.speech.speak).toHaveBeenCalledTimes(2);
  });

  it('멈춤 → 계속, Next, 말풍선 누르기 = 다음', async () => {
    const v = open('en', 'jungang-market');
    const plan = talkPlan('en', 'jungang-market');
    await screen.findByText(joinSentences('en', plan[0].lines));
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'pause') }));
    // 멈춤: 지금 음성을 끊고 [▶ Resume]만, 같은 묶음 유지
    expect(screen.queryByRole('button', { name: ui('en', 'pause') })).toBeNull();
    expect(bubble()).toHaveTextContent(joinSentences('en', plan[0].lines));
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'resume') }));
    expect(v.last().lines).toEqual(plan[0].lines);
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'next') }));
    expect(bubble()).toHaveTextContent(joinSentences('en', plan[1].lines));
    fireEvent.click(document.querySelector('.bubble')!);
    expect(bubble()).toHaveTextContent(joinSentences('en', plan[2].lines));
  });

  it('Skip all → "Let me show you the whole course!" → 끝나면 C4', async () => {
    const v = open('en', 'downtown-halfday');
    await screen.findByRole('button', { name: ui('en', 'skipAll') });
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'skipAll') }));
    expect(
      await screen.findByText(joinSentences('en', line('en', 'showWholeCourse'))),
    ).toBeInTheDocument();
    expect(activeStops()).toEqual([]);
    await v.finish('done');
    await waitFor(() => expect(window.location.hash).toBe('#/course/downtown-halfday/map'));
  });

  it('마무리로 바뀌면 초점이 말풍선으로(키보드로 Skip all을 눌러도 초점을 잃지 않음)', async () => {
    open('en', 'downtown-halfday');
    const skip = await screen.findByRole('button', { name: ui('en', 'skipAll') });
    skip.focus();
    fireEvent.click(skip);
    await screen.findByText(joinSentences('en', line('en', 'showWholeCourse')));
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();
  });

  it('마지막 묶음까지 정상으로 끝나면 같은 마무리 → C4', async () => {
    const v = open('zh', 'jungang-market');
    const n = toBubbles(courseGuide('zh', 'jungang-market')).length;
    await screen.findByRole('heading', { level: 2 });
    for (let i = 0; i < n; i++) await v.finish('done');
    expect(bubble()).toHaveTextContent(joinSentences('zh', line('zh', 'showWholeCourse')));
    await v.finish('done');
    await waitFor(() => expect(window.location.hash).toBe('#/course/jungang-market/map'));
  });

  it('자막만(소리 끔): 자동으로 넘기지 않고 Next로', async () => {
    const v = fakeVoice();
    chatStore.getState().chooseLang('ko');
    chatStore.getState().setSoundOn(false);
    window.location.hash = '#/course/downtown-halfday/intro';
    render(<App />);
    const plan = talkPlan('ko', 'downtown-halfday');
    await screen.findByText(joinSentences('ko', plan[0].lines));
    expect(v.speech.speak).not.toHaveBeenCalled();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(bubble()).toHaveTextContent(joinSentences('ko', plan[0].lines));
    fireEvent.click(screen.getByRole('button', { name: ui('ko', 'next') }));
    expect(bubble()).toHaveTextContent(joinSentences('ko', plan[1].lines));
  });

  it('목소리 없음 안내가 앞에 붙어도 강조는 원고 묶음과 맞음', async () => {
    const v = open('ja', 'downtown-halfday', { hasVoice: false });
    const plan = talkPlan('ja', 'downtown-halfday');
    await screen.findByText(joinSentences('ja', line('ja', 'noVoice')));
    expect(dots()).toBe(plan.length + 1);
    for (let i = 0; i < 3; i++)
      fireEvent.click(screen.getByRole('button', { name: ui('ja', 'next') }));
    expect(bubble()).toHaveTextContent(joinSentences('ja', plan[2].lines));
    expect(activeStops()).toEqual(['🚉']);
    expect(v.speech.speak).not.toHaveBeenCalled();
  });

  it('없는 코스 → C2, 언어 없음 → C0', async () => {
    fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/course/nope/intro';
    const r = render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/near'));
    r.unmount();
    chatStore.getState().startOver();
    window.location.hash = '#/course/downtown-halfday/intro';
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/'));
  });
});
