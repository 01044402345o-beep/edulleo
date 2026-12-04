import { NavLink, useLocation } from 'react-router-dom';
import { bundleOfPlace } from '../data';
import { useT, type MessageKey } from '../i18n';
import { PATHS, coursePath } from '../router/routes';
import { useAppStore } from '../store/useAppStore';
import type { IconName } from './Icon';
import { Icon } from './Icon';

type Tab = { to: string; label: MessageKey; icon: IconName };

/** 하단 탭 5개 (목업 .tabbar). Me 탭 = 설정 */
const TABS: readonly Tab[] = [
  { to: PATHS.home, label: 'nav.explore', icon: 'compass' },
  { to: PATHS.course, label: 'nav.course', icon: 'map' },
  { to: PATHS.phrases, label: 'nav.phrases', icon: 'chat' },
  { to: PATHS.saved, label: 'nav.saved', icon: 'bookmark' },
  { to: PATHS.settings, label: 'nav.me', icon: 'user' },
];

/**
 * 코스 탭이 갈 곳: 지금 코스 화면이면 그 코스 그대로(시장 코스에서 눌러도 원도심으로 바뀌지 않게),
 * 아니면 최근 주문 장소가 속한 코스, 그것도 없으면 기본 코스(원도심).
 */
function useCourseTabTarget(): string {
  const { pathname, search } = useLocation();
  const currentPlaceId = useAppStore((s) => s.currentPlaceId);
  if (pathname === PATHS.course) return `${PATHS.course}${search}`;
  return coursePath(currentPlaceId ? bundleOfPlace(currentPlaceId)?.course.id : undefined);
}

/** 하단 탭바. 앱 틀(AppLayout)이 라우트 표의 tabBar 값에 따라 붙입니다 — 화면에서 직접 넣지 마세요. */
export function TabBar() {
  const t = useT();
  const courseTo = useCourseTabTarget();
  return (
    <nav className="ui-tabbar">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to === PATHS.course ? courseTo : tab.to}
          end
          className="ui-tab"
        >
          <Icon name={tab.icon} size={22} />
          {t(tab.label)}
        </NavLink>
      ))}
    </nav>
  );
}
