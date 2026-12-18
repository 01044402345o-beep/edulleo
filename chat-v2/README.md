# Edulleo 대화형 앱 (`chat/`)

핀냥이 말과 자막으로 안내하는 대전 원도심 걷기 앱입니다. 기존 앱(`app/`)과 같은 사이트의 `/edulleo/chat/`에서 열립니다.
제품 기준은 [`prd.md`](prd.md), 작업 목록은 [`task.md`](task.md), 화면·움직임 기준은 [`DESIGN.md`](DESIGN.md)에 있습니다.

- 언어: 한국어·English·日本語·中文 (C0에서 고름)
- 흐름: C0 언어 → C1 인사 → C2 위치·코스 → C3 코스 설명 → C4 지도 → C5 네이버 지도로 길찾기 → C6 돌아와 도착 확인 → C7 주문 / C7b 장소 이야기 → C8 다음 행선지·완주
- 음성: 기기 내장 음성(`speechSynthesis`), 말로 고르기는 보조(버튼으로 다 됨). 소리를 꺼도 자막만으로 완주할 수 있습니다.

## 준비

- Node.js 26 (CI와 같은 버전)
- E2E 시험: 이 컴퓨터에 설치된 Microsoft Edge를 씁니다(Playwright 브라우저를 따로 내려받지 않음).
- 공유 코드는 `../app/src`를 별칭 `@shared`로 읽습니다. `chat`은 `app/node_modules` 없이 혼자 설치·빌드됩니다.

```bash
cd chat
npm ci
```

`npm run e2e:sw`(서비스 워커 시험)는 기존 앱도 함께 빌드하므로, 먼저 `app`에서도 설치해 둡니다.

```bash
cd app
npm ci
```

## 실행

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버. 주소는 `http://localhost:5173/edulleo/chat/` |
| `npm run build` | 타입 검사 + 빌드(`dist/`, base `/edulleo/chat/`) |
| `npm run preview` | 빌드 결과 미리 보기 |

화면 주소는 해시 방식입니다: `#/`(C0), `#/hello`, `#/near`, `#/course/:id/intro`, `#/course/:id/map`, `#/go/:placeId`, `#/arrive/:placeId`, `#/order/:placeId`, `#/place/:placeId`, `#/next/:placeId`, `#/staff/:placeId`.

저장은 브라우저 localStorage의 `edulleo-chat` 하나입니다(좌표는 저장하지 않음, 30일 지나면 버림). ⋯ 메뉴의 [Start over]가 모두 지웁니다.

## 시험

| 명령 | 내용 |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | vitest 단위·화면 시험(jsdom) |
| `npm run e2e` | Playwright E2E. 390×844·360×640 두 크기, 빌드 후 `vite preview`(포트 4174)에서. 위치·음성·음성 인식·지도 타일·바깥 요청은 가짜로 바꿈 |
| `npm run e2e:sw` | 기존 앱 서비스 워커와 함께 시험(새 설치·옛 워커 업그레이드). `app`과 `chat`을 함께 빌드해 포트 4175에서 |
| `npm run check:dupes` | 빌드에 react·leaflet 등이 `chat/node_modules` 한 벌만 들어갔는지 |

E2E 파일:

- `e2e/journeys.spec.ts`: PRD 12장 여정 ①~⑬·⑮ (완주, 위치 거절, 음성 실패, 말로 고르기, 돌아옴, 새로고침, 키보드만 완주, 360×640 겹침, 움직임 줄이기, 타일 실패 약도 등)
- `e2e/screens.spec.ts`: 화면별(C2~C8) 동작
- `e2e/frame.spec.ts`: 대화 틀, 글자 200%, ⋯ 메뉴 키보드
- `e2e/a11y.spec.ts` + `e2e/a11y-audit.ts`: 접근성 자동 측정(누르는 영역, 대비, 이름, `lang`, 200%, 소리 끄기 완주). 결과 정리는 `reviews/CH4.2_a11y.md`
- `e2e-sw/sw.spec.ts`: 여정 ⑭(서비스 워커)

## 3D 핀냥 (CV3)

- 핀냥은 먼저 2D SVG로 그리고, 3D 조각(`three` 0.170.0, `src/pinyang/three/`)을 동적 import로 따로 불러 첫 3D 그림이 준비되면 같은 상자에서 3D로 바꿉니다. props(표정·입·행동·효과·actKey·reduce·paused)는 그대로이고, 효과(반짝·?·하트·땀·소리)는 2D SVG의 효과 층을 캔버스 위에 겹쳐 보입니다.
- 2D 그대로(대체): WebGL 없음, 3D 초기화·첫 그리기 실패, WebGL 연결 끊김(이후 이번 방문 동안 계속 2D), 시험 환경(jsdom), 저사양(`hardwareConcurrency ≤ 2` 또는 `deviceMemory ≤ 2`). 판단·관리는 `src/pinyang/three/host.ts`.
- 셰이더 연결 실패(`renderer.debug.onShaderError`)와 화면에서 떼어 둔 동안의 연결 끊김도 실패로 보고 2D로 고정합니다. 만드는 중에 화면이 바뀌어도 그리기는 하나만 만듭니다.
- 그리기(WebGLRenderer)는 앱에 하나만: 화면이 바뀌면 떼었다가 2.5초 안에 다음 화면이 다시 붙여 씀(셰이더를 다시 만들지 않음), 아무도 안 쓰면 해제. 화면 숨김·paused면 멈추고, 움직임 줄이기면 바뀐 것이 있을 때만 그림. 픽셀 비율 최대 2, 220px 미만이면 실시간 그림자 끔.
- 크기(`npm run build`, 2026-12-18, 검토 r1 반영 후): 3D 조각 `scene-*.js` 530.08 kB (gzip 137.00 kB) — 3D를 쓸 때만 받음. 첫 화면 JS 758.78 → 763.07 kB (gzip 241.98 → 243.68 kB, +1.70 kB), CSS 45.43 → 45.91 kB (gzip 12.95 → 13.04 kB).
- 스크린샷(390×844·360×640): `game/pinyang3d/shots/cv3_*.png`.

## 폴더

| 폴더 | 내용 |
|---|---|
| `src/screens/` | 화면(C0~C8, 직원 화면) |
| `src/ui/` | 대화 틀(`Stage`), 마이크 버튼, ⋯ 메뉴 |
| `src/pinyang/` | 핀냥 SVG·표정·행동·입모양, `three/` = 3D 핀냥(별도 조각) |
| `src/flow/` | 대화 진행(`useTalk`)·음성 연결 |
| `src/voice/` | 음성 읽기·듣기, 말 맞추기 |
| `src/domain/` | 위치(권한·측정·가까운 코스), 돌아옴·도착 판단 |
| `src/map/` | 코스 지도·약도(공유 지도 부품을 씀) |
| `src/script/` | 네 언어 대본·화면 문구(`en`·`ko`·`ja`·`zh`) |
| `src/shared/` | 기존 앱에서 가져오는 것의 입구(데이터·순수 함수·언어) |
| `src/store/` | 저장 상태(zustand) |

공유 규칙: `@shared/`로 가져와도 되는 파일은 시험으로 정해져 있습니다(`src/shared/boundary.test.ts`). 기존 앱의 화면·스토어·번역은 가져오지 않습니다. 기존 앱 코드는 서비스 워커 예외 한 줄(`app/src/sw/sw.ts`) 말고는 고치지 않습니다.

## 배포

GitHub Pages 한 사이트에 두 앱을 함께 올립니다(`.github/workflows/deploy.yml`).

1. `app` 빌드
2. `chat` 설치·빌드(base `/edulleo/chat/`)
3. `chat/dist`를 `app/dist/chat`으로 복사해 함께 올림

CI(`.github/workflows/ci.yml`)에는 `chat` 작업(lint·typecheck·test·build)이 따로 있습니다.

배포 순서: `dev`에 push → `main`을 fast-forward → `main` push. 배포 뒤 확인할 것은 배포 주소가 200으로 열리는지, 콘솔 오류가 없는지, `/edulleo/chat/` 자산과 기존 앱이 정상인지입니다.

이 휴대폰에서 예전에 기존 앱을 쓴 적이 있으면, 처음 `/edulleo/chat/`을 열 때 한 번은 기존 앱과 업데이트 안내가 보일 수 있습니다(옛 서비스 워커). 업데이트를 누르면 그다음부터 대화형 앱이 열립니다. 시연 기기는 미리 기존 앱을 열어 업데이트를 마쳐 둡니다.
