import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HashRouter, Route, Routes, useNavigate } from 'react-router-dom';
import App from '../App';
import { usePinyang } from '../pinyang/usePinyang';
import { line, joinSentences, ui } from '../script';
import type { ChatLang } from '../shared/lang';
import { chatStore } from '../store/chatStore';
import { Stage } from '../ui/Stage';
import { createSpeech } from '../voice/speech';
import { fakeVoice } from '../test/fakeVoice';
import { useTalk } from './useTalk';
import { resetNoVoiceNotice } from './useTalk';
import { resetVoiceFlow, setVoice, speakNow, watchReturn } from './voice';

// ── 가짜 단계 2개 ──
const A_BUBBLES = [['A one.', 'A two.'], ['A three.']] as const;
const B_BUBBLES = [['B one.']] as const;

function StepA({ lang }: { lang: ChatLang }) {
  const navigate = useNavigate();
  const py = usePinyang();
  const talk = useTalk({
    lang,
    bubbles: A_BUBBLES,
    soundOn: chatStore.getState().soundOn,
    py,
    onFinish: () => navigate('/b'),
  });
  return <Stage lang={lang} py={py} focusKey="/a" talk={talk} top={<h1>A</h1>} />;
}
function StepB({ lang, onHeard }: { lang: ChatLang; onHeard?: (t: string[]) => boolean }) {
  const py = usePinyang();
  const talk = useTalk({ lang, bubbles: B_BUBBLES, soundOn: chatStore.getState().soundOn, py });
  return (
    <Stage
      lang={lang}
      py={py}
      focusKey="/b"
      talk={talk}
      top={<h1>B</h1>}
      mic={{ onHeard: onHeard ?? (() => false), onBeforeListen: talk.pause }}
    />
  );
}
function FakeFlow({
  lang = 'en',
  onHeard,
}: {
  lang?: ChatLang;
  onHeard?: (t: string[]) => boolean;
}) {
  return (
    <HashRouter>
      <Routes>
        <Route path="/a" element={<StepA lang={lang} />} />
        <Route path="/b" element={<StepB lang={lang} onHeard={onHeard} />} />
      </Routes>
    </HashRouter>
  );
}

const bubble = () => screen.getByRole('heading', { level: 2 });

beforeEach(() => {
  resetVoiceFlow();
  resetNoVoiceNotice();
  chatStore.getState().startOver();
  window.location.hash = '#/a';
});
afterEach(() => setVoice(null));

describe('가짜 단계 2개: 진행·실패·뒤로 가기', () => {
  it('음성이 정상으로 끝나면 다음 묶음, 마지막이면 다음 단계 + 말풍선에 초점', async () => {
    const v = fakeVoice();
    render(<FakeFlow />);
    expect(bubble()).toHaveTextContent('A one. A two.');
    expect(v.last().lines).toEqual(['A one.', 'A two.']);
    expect(bubble()).toHaveFocus();
    await v.finish('done');
    expect(bubble()).toHaveTextContent('A three.');
    await v.finish('done');
    expect(await screen.findByRole('heading', { level: 1, name: 'B' })).toBeInTheDocument();
    expect(bubble()).toHaveTextContent('B one.');
    expect(bubble()).toHaveFocus();
    expect(bubble().closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
  });

  it('음성 실패: 자막 유지·걱정·[Play again][Next], 자동 진행 없음', async () => {
    const v = fakeVoice();
    const { container } = render(<FakeFlow />);
    await v.finish('fail');
    expect(bubble()).toHaveTextContent('A one. A two.');
    expect(container.querySelector('svg.pinyang')).toHaveAttribute('data-face', 'worry');
    expect(container.querySelector('svg.pinyang')).toHaveAttribute('data-fx', 'sweat');
    expect(screen.getByRole('button', { name: ui('en', 'playAgain') })).toBeInTheDocument();
    const calls = v.calls.length;
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(v.calls.length).toBe(calls); // 자동으로 다시·다음으로 가지 않음
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'playAgain') }));
    expect(v.calls.length).toBe(calls + 1);
    expect(v.last().lines).toEqual(['A one.', 'A two.']);
    await v.finish('fail');
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'next') }));
    expect(bubble()).toHaveTextContent('A three.');
  });

  it('취소는 아무것도 하지 않음', async () => {
    const v = fakeVoice();
    render(<FakeFlow />);
    await v.finish('cancel');
    expect(bubble()).toHaveTextContent('A one. A two.');
    expect(screen.queryByRole('button', { name: ui('en', 'playAgain') })).toBeNull();
  });

  it('뒤로 가기 = 직전 단계', async () => {
    const v = fakeVoice();
    render(<FakeFlow />);
    await v.finish('done');
    await v.finish('done');
    await screen.findByRole('heading', { level: 1, name: 'B' });
    act(() => window.history.back());
    expect(await screen.findByRole('heading', { level: 1, name: 'A' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/a');
  });
});

describe('자막만 모드', () => {
  it('소리 끔: 말하지 않고 "Text only" + [Next]를 기다림', async () => {
    const v = fakeVoice();
    chatStore.getState().chooseLang('en');
    chatStore.getState().setSoundOn(false);
    render(<FakeFlow />);
    expect(v.speech.speak).not.toHaveBeenCalled();
    expect(screen.getByText(ui('en', 'textOnly'))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'next') }));
    expect(bubble()).toHaveTextContent('A three.');
  });

  it('이 언어 목소리 없음: 처음 한 번 안내 묶음을 앞에 붙임', async () => {
    fakeVoice({ hasVoice: false });
    const { unmount } = render(<FakeFlow lang="ja" />);
    expect(bubble()).toHaveTextContent(joinSentences('ja', line('ja', 'noVoice')));
    fireEvent.click(screen.getByRole('button', { name: ui('ja', 'next') }));
    expect(bubble()).toHaveTextContent('A one.');
    unmount();
    render(<FakeFlow lang="ja" />);
    expect(bubble()).toHaveTextContent('A one.'); // 두 번째부터는 안내 없음
  });
});

describe('음성 부품 연결 (통합)', () => {
  it('듣기 시작 시 speechSynthesis.cancel 호출(실제 speech 부품 + 가짜 엔진)', async () => {
    const synth = {
      speaking: false,
      pending: false,
      getVoices: () => [
        { lang: 'en-US', name: 'x', localService: true, voiceURI: 'x', default: true },
      ],
      speak: vi.fn(),
      cancel: vi.fn(),
    };
    class U {
      text: string;
      constructor(t: string) {
        this.text = t;
      }
    }
    const speech = createSpeech({
      synth: synth as never,
      Utterance: U as never,
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (h) => window.clearTimeout(h),
    });
    const fake = fakeVoice();
    setVoice({ speech, listener: fake.listener as never });
    window.location.hash = '#/b';
    render(<FakeFlow />);
    expect(synth.speak).toHaveBeenCalled();
    synth.cancel.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    expect(synth.cancel).toHaveBeenCalled();
    expect(fake.listener.listen).toHaveBeenCalledWith('en');
  });

  it('첫 마이크에서만 개인정보 안내', async () => {
    const v = fakeVoice();
    window.location.hash = '#/b';
    render(<FakeFlow />);
    const privacy = joinSentences('en', line('en', 'voicePrivacy'));
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    expect(screen.getByRole('status')).toHaveTextContent(privacy);
    await act(async () => {
      v.listens[0].resolve({ kind: 'silence' });
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      joinSentences('en', line('en', 'notCaught')),
    );
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    expect(screen.getByRole('status')).not.toHaveTextContent(privacy);
  });

  it('거절이면 마이크를 숨기고 "Mic is off"', async () => {
    const v = fakeVoice();
    window.location.hash = '#/b';
    render(<FakeFlow />);
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    await act(async () => {
      v.listens[0].resolve({ kind: 'denied' });
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: /Say it/ })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(joinSentences('en', line('en', 'micOff')));
  });

  it('알아들으면 화면이 진행(onHeard true), 지원 안 하면 마이크 없음', async () => {
    const v = fakeVoice();
    const heard = vi.fn(() => true);
    window.location.hash = '#/b';
    const { unmount } = render(<FakeFlow onHeard={heard} />);
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    await act(async () => {
      v.listens[0].resolve({ kind: 'heard', texts: ['number two'] });
      await Promise.resolve();
    });
    expect(heard).toHaveBeenCalledWith(['number two']);
    unmount();
    fakeVoice({ listen: false });
    render(<FakeFlow />);
    expect(screen.queryByRole('button', { name: /Say it/ })).toBeNull();
  });

  it('다른 앱에서 돌아온 뒤 첫 말은 [▶ Play]를 기다림', async () => {
    const v = fakeVoice();
    const stop = watchReturn(document, window);
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    vis.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    render(<FakeFlow />);
    expect(v.speech.speak).not.toHaveBeenCalled();
    expect(bubble()).toHaveTextContent('A one. A two.');
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'play') }));
    expect(v.speech.speak).toHaveBeenCalledTimes(1);
    await v.finish('done');
    expect(v.speech.speak).toHaveBeenCalledTimes(2); // 그 뒤로는 다시 저절로
    vis.mockRestore();
    stop();
  });

  it('사용자 동작 안에서 미리 시작한 말을 첫 묶음이 이어받음(두 번 말하지 않음)', async () => {
    const v = fakeVoice();
    speakNow('en', A_BUBBLES[0]);
    expect(v.speech.speak).toHaveBeenCalledTimes(1);
    render(<FakeFlow />);
    expect(v.speech.speak).toHaveBeenCalledTimes(1);
    await v.finish('done');
    expect(bubble()).toHaveTextContent('A three.');
  });
});

describe('⋯ 메뉴·소리·<html lang>', () => {
  it('열고 Esc로 닫으면 ⋯로 초점 복귀, 소리 끄기·처음부터', async () => {
    fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/hello';
    render(<App />);
    const more = await screen.findByRole('button', { name: ui('en', 'more') });
    fireEvent.click(more);
    const dialog = screen.getByRole('dialog');
    expect(screen.getByRole('button', { name: ui('en', 'changeLanguage') })).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(more).toHaveFocus();
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'soundOff') }));
    expect(chatStore.getState().soundOn).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'startOver') }));
    await waitFor(() => expect(window.location.hash).toBe('#/'));
    expect(chatStore.getState().lang).toBeNull();
  });

  it('C0에는 ⋯ 대신 작은 소리 끄기', async () => {
    fakeVoice();
    window.location.hash = '#/';
    render(<App />);
    const toggle = await screen.findByRole('button', { name: /Sound off/ });
    fireEvent.click(toggle);
    expect(chatStore.getState().soundOn).toBe(false);
    expect(screen.queryByRole('button', { name: ui('en', 'more') })).toBeNull();
  });

  it('<html lang>이 고른 언어를 따름', async () => {
    fakeVoice();
    window.location.hash = '#/';
    render(<App />);
    await screen.findByRole('button', { name: /English/ });
    expect(document.documentElement.lang).toBe('en');
    act(() => chatStore.getState().chooseLang('zh'));
    expect(document.documentElement.lang).toBe('zh-Hans');
    act(() => chatStore.getState().chooseLang('ko'));
    expect(document.documentElement.lang).toBe('ko');
  });
});

describe('R1 보완', () => {
  it('같은 화면에 머문 채 숨겨졌다 돌아오면 [▶ Play] 대기', async () => {
    const v = fakeVoice();
    const stop = watchReturn(document, window);
    render(<FakeFlow />);
    expect(v.speech.speak).toHaveBeenCalledTimes(1);
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    vis.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    const play = screen.getByRole('button', { name: ui('en', 'play') });
    fireEvent.click(play);
    expect(v.speech.speak).toHaveBeenCalledTimes(2);
    expect(v.last().lines).toEqual(['A one.', 'A two.']);
    vis.mockRestore();
    stop();
  });

  it('소리를 켜면 다음 말은 [▶ Play]로 시작(사용자 동작 안)', async () => {
    const v = fakeVoice();
    chatStore.getState().chooseLang('en');
    chatStore.getState().setSoundOn(false);
    window.location.hash = '#/hello';
    const app = render(<App />);
    expect(v.speech.speak).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'more') }));
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'soundOn') }));
    expect(chatStore.getState().soundOn).toBe(true);
    // 빈 자리 화면에는 useTalk가 없으므로 다음 화면(FakeFlow)에서 확인
    app.unmount();
    window.location.hash = '#/a';
    render(<FakeFlow />);
    expect(v.speech.speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'play') }));
    expect(v.speech.speak).toHaveBeenCalledTimes(1);
  });

  it('같은 화면에서 대본이 바뀌면 지금 음성을 멈추고 첫 묶음부터', async () => {
    const v = fakeVoice();
    function Swap({ bubbles }: { bubbles: readonly (readonly string[])[] }) {
      const py = usePinyang();
      const talk = useTalk({ lang: 'en', bubbles, soundOn: true, py });
      return <Stage lang="en" py={py} focusKey="x" talk={talk} />;
    }
    const { rerender } = render(
      <HashRouter>
        <Swap bubbles={[['Old one.'], ['Old two.']]} />
      </HashRouter>,
    );
    await v.finish('done');
    expect(bubble()).toHaveTextContent('Old two.');
    const oldCall = v.last();
    rerender(
      <HashRouter>
        <Swap bubbles={[['New one.'], ['New two.']]} />
      </HashRouter>,
    );
    expect(bubble()).toHaveTextContent('New one.');
    expect(v.last().lines).toEqual(['New one.']);
    await act(async () => {
      oldCall.resolve('done'); // 늦게 끝난 옛 음성은 무시
      await Promise.resolve();
    });
    expect(bubble()).toHaveTextContent('New one.');
  });

  it('목소리 없음이 늦게 확인돼도 첫 안내를 붙임', async () => {
    let has: boolean | null = null;
    const listeners: (() => void)[] = [];
    const v = fakeVoice();
    Object.assign(v.speech, {
      hasVoice: () => has,
      onVoicesChanged: (fn: () => void) => (listeners.push(fn), () => {}),
    });
    render(<FakeFlow lang="zh" />);
    expect(bubble()).toHaveTextContent('A one.');
    has = false;
    act(() => listeners.forEach((fn) => fn()));
    expect(bubble()).toHaveTextContent(joinSentences('zh', line('zh', 'noVoice')));
    expect(screen.getByText(ui('zh', 'textOnly'))).toBeInTheDocument();
  });

  it('목소리 없음 안내는 대본이 바뀌어도 다시 붙지 않음', async () => {
    fakeVoice({ hasVoice: false });
    function Swap({ bubbles }: { bubbles: readonly (readonly string[])[] }) {
      const py = usePinyang();
      const talk = useTalk({ lang: 'ko', bubbles, soundOn: true, py });
      return <Stage lang="ko" py={py} focusKey="x" talk={talk} />;
    }
    const { rerender } = render(
      <HashRouter>
        <Swap bubbles={[['처음.']]} />
      </HashRouter>,
    );
    expect(bubble()).toHaveTextContent(joinSentences('ko', line('ko', 'noVoice')));
    rerender(
      <HashRouter>
        <Swap bubbles={[['바뀜.']]} />
      </HashRouter>,
    );
    expect(bubble()).toHaveTextContent('바뀜.');
    rerender(
      <HashRouter>
        <Swap bubbles={[['처음.']]} />
      </HashRouter>,
    );
    expect(bubble()).toHaveTextContent('처음.'); // 처음 대본으로 돌아와도 안내 없음
  });

  it('두 번 못 알아들으면 "Buttons work too!"', async () => {
    const v = fakeVoice();
    window.location.hash = '#/b';
    render(<FakeFlow />);
    for (let i = 0; i < 2; i++) {
      expect(screen.queryByText(ui('en', 'buttonsWorkToo'))).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
      await act(async () => {
        v.listens[i].resolve({ kind: 'heard', texts: ['blah'] });
        await Promise.resolve();
      });
    }
    expect(screen.getByText(ui('en', 'buttonsWorkToo'))).toBeInTheDocument();
  });

  it('떠난 화면의 마이크 결과는 무시', async () => {
    const v = fakeVoice();
    const heard = vi.fn(() => true);
    window.location.hash = '#/b';
    const { unmount } = render(<FakeFlow onHeard={heard} />);
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    v.listens[0].resolve({ kind: 'heard', texts: ['two'] }); // 확정된 직후
    unmount(); // 콜백이 돌기 전에 떠남
    await act(async () => void (await Promise.resolve()));
    expect(heard).not.toHaveBeenCalled();
  });

  it('⋯ 메뉴: Tab·Shift+Tab이 패널 안에서 돌고, 밖으로 나간 초점은 되돌아옴', async () => {
    fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/hello';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'more') }));
    const dialog = screen.getByRole('dialog');
    const items = [...dialog.querySelectorAll('button')];
    items[items.length - 1].focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(items[items.length - 1]).toHaveFocus();
    act(() => screen.getByRole('button', { name: ui('en', 'next') }).focus());
    expect(items[0]).toHaveFocus();
  });
});
