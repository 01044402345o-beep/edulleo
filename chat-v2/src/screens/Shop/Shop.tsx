/**
 * V7 가게 — 길안내 묻기 (chat-v2/prd.md V7, task CV1.5).
 * - 위: 가게 상세 — 이름(내 언어 + 한글), 종류, 주변 설명, 대표 메뉴 2~3개·가격, 가격 기준 시점, 예시 정보·번역 초안 안내.
 * - 핀냥: "{가게}까지 걸어서 길안내할까요?"
 * - [네, 길안내해 줘요] = 네이버 도보 길찾기 링크(여는 순간 가는 중 기록, 대상 shop) → 돌아오면 V8.
 *   [이미 와 있어요] → 도착 처리 후 V9 주문. [다른 가게] → V6(마지막 정류장) 또는 V3.
 */
import { useEffect, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { manualBack } from '../../domain/return';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { chatStore, useChat } from '../../store/chatStore';
import { getShop, type Shop as ShopData } from '../../subway/data';
import { walkUrl } from '../../subway/naver';
import { shopKey } from '../../subway/target';
import { Stage } from '../../ui/Stage';
import { PriceAsOf } from '../PriceAsOf';
import '../screens.css';
import { pendingLinkProps } from '../pendingLink';
import { backToNear, menuName, shopKindText, shopName } from '../subwayText';
import '../Near/near.css';
import './shop.css';

export function Shop() {
  const lang = useChat((s) => s.lang);
  const { placeId } = useParams();
  const shop = placeId ? getShop(placeId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!shop) return <Navigate to={to.line()} replace />;
  return <ShopView key={shop.id} lang={lang} shop={shop} />;
}

function ShopView({ lang, shop }: { lang: ChatLang; shop: ShopData }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const lastStop = useChat((s) => s.lastStop);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  const name = shopName(lang, shop);
  const key = shopKey(shop.id);

  const bubbles = useMemo(() => [line(lang, 'shopAsk', { place: name })], [lang, name]);
  const talk = useTalk({ lang, bubbles, soundOn, py });
  useEffect(() => {
    play('point', { keepTalking: true });
  }, [play]);

  const opened = useChat((s) => s.pending?.target === key && s.pending.handledAt === undefined);
  const here = () => {
    chatStore.getState().markVisited(key);
    navigate(to.order(shop.id));
  };

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      top={
        <article className="shop-detail">
          <h1 className="shop-title">
            <span className="shop-icon" aria-hidden="true">
              {shop.kind === 'cafe' ? '☕' : '🍽'}
            </span>
            <span>
              {name}
              {lang !== 'ko' && (
                <span className="shop-ko" lang="ko">
                  {' '}
                  {shop.nameKo}
                </span>
              )}
            </span>
          </h1>
          <p className="shop-sub">
            {shopKindText(lang, shop)}
            {lang === 'ko' && shop.nearKo && ` · ${shop.nearKo}`}
          </p>
          <ul className="shop-menus">
            {shop.menus.map((m) => (
              <li key={m.ko}>
                <span className="shop-menu-name">
                  {menuName(lang, m)}
                  {lang !== 'ko' && (
                    <span className="shop-ko" lang="ko">
                      {' '}
                      {m.ko}
                    </span>
                  )}
                </span>
                <span className="shop-menu-price" lang="ko">
                  {m.priceKo}
                </span>
              </li>
            ))}
          </ul>
          <p className="near-note">
            {ui(lang, 'sampleInfo')}
            <PriceAsOf lang={lang} dates={shop.priceDate ? [shop.priceDate] : []} />
            {lang !== 'ko' && ` · ${ui(lang, 'menuDraft')}`}
          </p>
          {/* 휴무·영업 메모는 모든 언어에서 (한국어 원문) — CV1 r1 #6 */}
          {shop.noteKo && (
            <p className="near-note">
              {lang === 'ko' ? (
                ui(lang, 'shopNote', { text: shop.noteKo })
              ) : (
                <>
                  {ui(lang, 'shopNote', { text: '' })}
                  <span lang="ko">{shop.noteKo}</span>
                </>
              )}
            </p>
          )}
        </article>
      }
      answers={
        <>
          <a
            className="ans primary link-ans"
            href={walkUrl({ nameKo: shop.nameKo, lat: shop.lat, lng: shop.lng })}
            {...pendingLinkProps(key)}
          >
            {ui(lang, 'yesGuide')}
          </a>
          {opened && (
            <button
              type="button"
              className="ans"
              onClick={() => manualBack(key, { go: (p) => navigate(p) })}
            >
              {ui(lang, 'imBack')}
            </button>
          )}
          <button type="button" className="ans" onClick={here}>
            {ui(lang, 'alreadyHere')}
          </button>
          <button
            type="button"
            className="ans"
            onClick={() => navigate(backToNear(shop, lastStop))}
          >
            {ui(lang, 'otherShop')}
          </button>
        </>
      }
    />
  );
}
