import { render, screen } from '@testing-library/react';
import App from './App';
import { to } from './routes';
import { ui } from './script';
import { chatStore } from './store/chatStore';

describe('App 뼈대 · 단계 주소 (chat-v2/prd.md 4장)', () => {
  beforeEach(() => {
    window.location.hash = '';
    chatStore.getState().startOver();
  });

  it('주소가 없으면 V0(intro)', async () => {
    render(<App />);
    expect(await screen.findByRole('button', { name: '한국어' })).toBeInTheDocument();
  });

  it.each([to.line(), to.station('jungangno'), to.near('jungangno', 'jungangno-1')])(
    '언어를 고르기 전 %s → V0',
    async (path) => {
      window.location.hash = '#' + path;
      render(<App />);
      expect(await screen.findByRole('button', { name: '한국어' })).toBeInTheDocument();
      expect(window.location.hash).toBe('#/');
    },
  );

  it('언어를 고른 뒤 /line → 노선도', async () => {
    chatStore.getState().chooseLang('en');
    window.location.hash = '#' + to.line();
    render(<App />);
    expect(
      await screen.findByRole('navigation', { name: ui('en', 'lineTitle') }),
    ).toBeInTheDocument();
  });

  it('모르는 주소는 V0으로', async () => {
    window.location.hash = '#/nope';
    render(<App />);
    expect(await screen.findByRole('button', { name: '한국어' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/');
  });
});
