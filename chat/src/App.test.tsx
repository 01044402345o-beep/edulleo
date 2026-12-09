import { render, screen } from '@testing-library/react';
import App from './App';
import { to } from './routes';
import { ui } from './script';
import { chatStore } from './store/chatStore';

describe('App 뼈대 · 단계 주소 (PRD 7.1)', () => {
  beforeEach(() => {
    window.location.hash = '';
    chatStore.getState().startOver();
  });

  it('주소가 없으면 C0(intro)', async () => {
    render(<App />);
    expect(await screen.findByRole('button', { name: '한국어' })).toBeInTheDocument();
  });

  it.each([to.hello(), to.near()])('언어를 고르기 전 %s → C0', async (path) => {
    window.location.hash = '#' + path;
    render(<App />);
    expect(await screen.findByRole('button', { name: '한국어' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/');
  });

  it('언어를 고른 뒤 /near → 위치 묻기', async () => {
    chatStore.getState().chooseLang('en');
    window.location.hash = '#' + to.near();
    render(<App />);
    expect(
      await screen.findByRole('button', { name: ui('en', 'useLocation') }),
    ).toBeInTheDocument();
  });

  it('모르는 주소는 C0으로', async () => {
    window.location.hash = '#/nope';
    render(<App />);
    expect(await screen.findByRole('button', { name: '한국어' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/');
  });
});
