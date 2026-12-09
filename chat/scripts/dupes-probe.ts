/**
 * check:dupes 전용 진입점 (task CH0.1): 앱 진입점 + 공유 지도(LeafletMap)를 함께 묶어
 * 공유 파일이 가져오는 react·leaflet이 chat/node_modules 한 벌인지 봅니다. 앱 빌드에는 들어가지 않습니다.
 */
import '../src/main';
import { LeafletMap } from '@shared/ui/map/LeafletMap';

console.debug(LeafletMap);
