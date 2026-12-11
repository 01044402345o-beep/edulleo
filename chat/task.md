# Edulleo 핀냥 대화형 앱 (chat) — task.md

| 항목 | 내용 |
|---|---|
| 문서 버전 | v0.3 (2026-12-10) · 변경 내용은 맨 끝 '변경 이력' 참고 |
| 기준 문서 | `chat/prd.md` v0.8 · 목업 `chat/mockup/index.html`(화면 흐름·문구), `chat/mockup/pinyang3d.html`(3D 시안, 아직 기준 아님) · 디자인 토큰 `DESIGN.md`·`app/src/styles/tokens.css` |
| 승인 | 사용자 "진행해줘" (2026-12-09, PRD v0.7·목업 기준) |
| 폴더 | `chat/` (같은 저장소, 독립 Vite 앱) |
| 배포 주소 | `https://01044402345o-beep.github.io/edulleo/chat/` — **배포는 사용자가 요청할 때만** |

## 0. 이 문서 쓰는 법

- **체크박스가 사용자와 작업자 사이의 의사소통 수단입니다.** task가 끝나면 `- [ ]`를 `- [x]`로 바꾸고 끝에 완료일과 마지막 검토 파일을 적습니다.
  예: `- [x] CH2.1 대본·원고 — 2026-12-10 · reviews/CH2.1_r2.md (미해결 0)`
- **완료(체크) 조건:** ① task의 "완료 조건"을 모두 충족, ② 0.1 검토 루프가 미해결 0건. 둘 중 하나라도 아니면 체크하지 않습니다.
- 진행 중 task는 제목 끝에 `(진행 중)`, 막힌 task는 `(보류: 사유)`. 사용자가 해야 하는 일은 **[사용자]**.
- **PRD 우선:** PRD와 목업이 다르면 PRD를 따릅니다. 목업은 배치·문구·움직임 참고용입니다(목업의 지도 그림은 실제 앱 지도가 아님).
- **핀냥 그리기 방식:** PRD 9장(방법 A, SVG)을 기준으로 만듭니다. 3D 시안은 사용자가 모양을 정하면 Phase C-5(보류)에서 진행합니다. 핀냥 부품은 표정·입·행동 API(`setFace`·`setMouth`·`act`·`talking`)를 3D 시안과 같게 두어, 나중에 그리는 방식만 바꿀 수 있게 합니다.

### 0.1 검토 루프 (task마다)
```
Claude 작성 → Codex 검토(High/Medium/Low) → Claude 판정(코드 수정 금지)
→ 타당·부분 타당 항목만 수정 → Codex 재검토 → 미해결 0건이면 체크
```
- Codex는 묻지 않고 바로 돌립니다. 명령: `codex exec -s read-only --skip-git-repo-check -C "<저장소>" -o reviews/<TaskID>_r<회차>.md "<요청>" </dev/null`
- 판정 파일 `reviews/<TaskID>_r<회차>_verdict.md`. '부당' 판정은 근거를 남기고 다음 재검토에서 Codex가 동의하면 닫습니다. 같은 항목에서 2회 연속 이견이면 사용자에게 결정을 요청합니다.
- **task 단위 검증:** `npm run typecheck`·`npm run lint`·해당 모듈 단위 시험(Vitest). 화면 task는 Playwright 스크린샷으로 390×844·360×640을 눈으로 확인합니다.
- **phase 단위 검증:** phase의 task가 모두 끝나면 그 phase까지의 E2E(Playwright, Edge)를 한 번 돌립니다. 위치·음성·인식은 가짜로 주입합니다.
- prettier는 **바꾼 파일에만** 돌립니다(폴더 전체 금지).

### 0.2 동시 진행 규칙
- 같은 "병렬 묶음"의 task는 동시에 진행할 수 있습니다. 동시에 도는 task는 **소유 파일이 겹치지 않아야** 합니다. 소유 파일 밖은 읽기만 합니다.
- 소유 파일과 같은 이름의 `*.test.ts(x)`는 그 task 소유입니다.
- 공용 파일(`chat/package.json`, `chat/src/App.tsx`, `chat/src/routes.ts`, `chat/src/shared/**`)을 바꿔야 하면 coordinator(메인 세션)가 바꿉니다.
- **`app/`(기존 앱)는 읽기 전용**입니다. 예외는 CH0.3의 서비스 워커 한 줄뿐입니다(PRD 7.3). 기존 앱 시험 파일도 새로 만들지 않습니다.
- task.md 체크·커밋·push는 coordinator만 합니다.

### 0.3 Git·배포 규칙
- 작업 브랜치 `dev`. 커밋 메시지 `CH1.1: 핀냥 SVG 몸·표정` 형식, 소유 파일만 `git add <경로>`.
- **커밋·push·배포는 사용자가 요청할 때만** 합니다. 배포 = `dev` push → `main` fast-forward → `main` push(기존과 같음).
- `.gitignore` 허용 목록에 `/chat/`을 추가합니다(CH0.4). `chat/` 안에서도 `node_modules/`·`dist/`·`test-results/`·`playwright-report/`는 기존 규칙으로 제외됩니다.
- 올리지 않는 것: **새로 만든 검토 파일(`reviews/`)은 커밋하지 않음**(사용자 규칙. 이미 추적 중인 옛 검토 파일과 `.gitignore`의 `!/reviews/`는 건드리지 않음), 특허·개인 자료, 핀냥 도면 PDF.

---

## Phase C-0 — 기반 (순차: CH0.1 → CH0.2 → CH0.3·CH0.4·CH0.5)

- [x] **CH0.1 chat 앱 뼈대** — 2026-12-09 · reviews/CH0.1_r2.md (미해결 0)
  - 내용: `chat/package.json`(기존 앱과 같은 버전의 react·react-dom·react-router-dom·zustand·leaflet 1.9.4, vite·vitest·eslint·prettier·typescript·@playwright/test), `vite.config.ts`(base `/edulleo/chat/`, 별칭 `@shared` → `../app/src`, `server.fs.allow`에 **chat 루트와 `../app/src` 둘 다**, 공유 파일이 가져오는 패키지를 chat 쪽으로 고정: `resolve.dedupe: ['react','react-dom','leaflet']` + `resolve.alias`로 `react`·`react-dom`·`react/jsx-runtime`·`leaflet`·`leaflet/dist/leaflet.css`를 `chat/node_modules`로), `tsconfig.json`(`@shared/*` 경로, 같은 패키지의 타입도 `paths`로 `chat/node_modules`를 가리킴), `eslint.config.js`, `.prettierrc`, `index.html`(lang 기본 `ko`), `src/main.tsx`, `src/App.tsx`(HashRouter + 빈 단계 라우트), `src/styles/global.css`(`app/src/styles/tokens.css` 가져오기, 언어별 `--sans`·`--num`, `.num`, `[lang="ko"] { word-break: keep-all; overflow-wrap: anywhere }`).
  - 소유: `chat/package.json`, `chat/package-lock.json`, `chat/vite.config.ts`, `chat/tsconfig*.json`, `chat/eslint.config.js`, `chat/.prettierrc`, `chat/index.html`, `chat/src/main.tsx`, `chat/src/App.tsx`, `chat/src/routes.ts`, `chat/src/styles/**`
  - 완료 조건: `chat/`에서 `npm ci && npm run lint && npm run typecheck && npm run test && npm run build` 성공 — **두 환경 모두**: ① `app/node_modules`가 없는 깨끗한 복제(CI와 같음, 임시 폴더에 `git worktree`로 확인) ② 두 앱 모두 설치된 상태. 빌드에 들어간 모듈 목록(빌드 플러그인이 모은 모듈 id)에서 `react`·`react-dom`·`leaflet` 경로가 모두 `chat/node_modules` 아래 한 벌뿐(`app/node_modules` 경로 0). `npm run dev`에서 진입 화면과 공유 TSX·CSS를 불러올 때 403·해석 오류 없음(시험용으로 공유 `LeafletMap`을 한 번 import하는 임시 화면, 확인 뒤 삭제). 빈 화면이 `/edulleo/chat/` 기준으로 뜸(`vite preview`).

- [x] **CH0.2 공유 코드 경계와 언어 타입** — 2026-12-09 · reviews/CH0.2_r3.md (미해결 0)
  - 내용: `src/shared/`에 공유 파일 재수출(PRD 7.1 목록: 데이터 JSON·`guides.ts`·`domain/orderSentence`·`domain/numerals`·`externalMap.naverWalkUrl`·`data/route.ts`·`types.ts`·`ui/map/` 6개 파일·`map.css`·`styles/tokens.css`를 **개별 경로로**). `ChatLang = 'ko' | Lang`, `CHAT_LANGS`, `textFor(lang, l10n, koFallback)`(PRD 7.1).
  - 시험: ① `chat/src`의 모든 `@shared/` import가 허용 목록 안(목록 밖이면 실패) ② `textFor`가 네 언어에서 빈 문자열을 내지 않음.
  - 소유: `chat/src/shared/**`
  - 완료 조건: 시험 통과, 기존 앱 파일 변경 0.

- [x] **CH0.3 기존 앱 서비스 워커 예외** — 2026-12-09 · reviews/CH0.3_r2.md (미해결 0) (PRD 7.3)
  - 내용: `app/src/sw/sw.ts` NavigationRoute에 `denylist: [/^\/edulleo\/chat(?:\/|\?|$)/]` 한 줄(Workbox는 경로+쿼리에 맞춰 봄). 기존 앱 시험 파일은 만들지 않고, `chat/src/shared/swDenylist.test.ts`가 `sw.ts` 글을 읽어 정규식을 꺼낸 뒤 `/edulleo/chat`·`/edulleo/chat?demo=1`·`/edulleo/chat/`·`/edulleo/chat/#/c3`은 제외, `/edulleo/`·`/edulleo/course/x`·`/edulleo/chatbot`은 제외 안 됨을 확인.
  - 소유: `app/src/sw/sw.ts`(한 줄), `chat/src/shared/swDenylist.test.ts`
  - 완료 조건: `app/`에서 lint·typecheck·test·build 통과, chat 시험 통과. 실제 동작은 E2E ⑭(CH4.1). 이미 설치된 기기에서 첫 1회는 옛 셸이 보일 수 있음을 PRD 7.3대로 정보 화면 문구(CH2.5)에 반영.

- [x] **CH0.5 E2E 기반** — 2026-12-09 · reviews/CH0.5_r4.md (미해결 0) — `chat/playwright.config.ts`(Edge, 390×844·360×640, `vite preview` 자동 시작), `chat/e2e/fixtures.ts`(가짜 위치·`speechSynthesis`·음성 인식·권한 상태 주입, 시간 앞당기기). 이후 phase E2E가 이것을 씁니다.
  - 소유: `chat/playwright.config.ts`, `chat/e2e/fixtures.ts`, `chat/e2e/smoke.spec.ts`
  - 완료 조건: 빈 화면 smoke 1건이 두 크기에서 통과, 가짜 주입이 페이지 안에서 보이는지 확인 1건.

- [x] **CH0.4 CI·배포 설정과 Git 허용 목록** — 2026-12-09 · reviews/CH0.4_r1.md (미해결 0)
  - 내용: `.gitignore`에 `!/chat/`. `ci.yml`에 `chat` 작업(working-directory `chat`, cache `chat/package-lock.json`, lint·typecheck·test·build). `deploy.yml`에서 `app` 빌드 뒤 `chat` 빌드 → `app/dist/chat/`로 복사 후 한 번에 Pages 업로드.
  - 소유: `.gitignore`, `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`
  - 완료 조건: 로컬에서 두 앱을 빌드해 `app/dist/chat/index.html`이 생기고 `vite preview`(base `/edulleo/`)에서 `/edulleo/chat/`이 열림. 실제 push·배포는 사용자 요청 시.

---

## Phase C-1·C-2 — 핀냥과 대화 틀 (C-0 후, 병렬 묶음 A: CH1.1·CH2.1·CH2.2·CH2.3·CH2.4 동시, 이어서 CH1.2·CH2.5)

- [x] **CH1.1 핀냥 SVG 몸·표정·입** — 2026-12-09 · reviews/CH1.1_r2.md (미해결 0) (PRD 9.1~9.4)
  - 내용: 목업 `pinyangSVG()` v2를 React 부품으로. 부위 그룹(whole·bodyg·ears·eyes·brows·mouth·cheek·paw-l/r·tail·foot-l/r·fx·shadow), 그라데이션은 핀냥 안에서만(id 충돌 방지용 `useId`), 표정 7가지, 입모양 7가지, 눈 깜빡임, `aria-hidden`.
  - 소유: `chat/src/pinyang/Pinyang.tsx`, `chat/src/pinyang/parts.ts`, `chat/src/pinyang/faces.ts`, `chat/src/pinyang/pinyang.css`의 **기본 움직임 부분**(숨쉬기·꼬리·눈 깜빡임·효과 숨김·움직임 줄이기 정지 — CH1.2가 이어서 씀)
  - 완료 조건: 표정·입 전부 스냅샷 시험, 한 화면에 핀냥 두 개를 그려도 그라데이션 id가 겹치지 않음.

- [x] **CH1.2 핀냥 행동·자리·움직임 줄이기** — 2026-12-09 · reviews/CH1.2_r3.md (미해결 0) (PRD 9.3·9.5·9.6, CH1.1 후)
  - 내용: 새 행동이 오면 이전 행동·효과를 취소하고 시작. 행동 12가지(손 흔들기·점프·환호·가리키기·끄덕이기·갸웃·걷기·듣기·걱정·냠·등장·말하기)와 효과(반짝·물음표·하트·땀·소리 물결), 자리 4가지(intro·full·dock·mini) 전환, `talking(on)`(말하는 동안 입 순서), 화면이 숨겨지면 멈춤, `prefers-reduced-motion`·앱 설정에서 반복 없음·최종 자세만·**입 움직임도 멈춤**·자리 바뀔 때 0.2초 흐려짐만. 자막만 모드의 입 움직임 시간 = 글자 수×60ms(최대 6초, PRD 9.6).
  - 시험: 손 경로의 모든 중간 프레임에서 손과 얼굴 원 사이 간격(핀냥 몸 기준 좌표, 숨쉬기 포함)이 쉬는 자세보다 줄지 않음 — 손이 얼굴을 가리지 않음(목업 검증과 같은 기준), 움직임 줄이기에서 `animation-iteration-count`가 무한인 요소 0 **그리고 가짜 시계로 입 타이머가 입모양을 바꾸지 않음**, 자막만 모드 입 시간 계산, 행동 연속 호출 시 이전 효과가 남지 않음.
  - 소유: `chat/src/pinyang/actions.ts`, `chat/src/pinyang/pinyang.css`(CH1.1이 넣은 기본 움직임을 이어받아 행동·효과·자리 추가), `chat/src/pinyang/usePinyang.ts`, `chat/src/pinyang/Pinyang.tsx`의 `actKey`·`reduce`·`paused` 속성(행동 재시작·움직임 줄이기·멈춤 — CH1.1 파일에 이 셋만 더함)

- [x] **CH2.1 대본·원고·문구 표 (4개 언어)** — 2026-12-09 · reviews/CH2.1_r2.md (미해결 0) (PRD 4.4·5·10)
  - 내용: `script/{ko,en,ja,zh}.ts`(인사·질문·확인·칭찬·오류·정보 화면 문구, 버튼 문구), `script/guides.ko.ts`(목업 `GUIDE_KO`를 출발점으로 코스 2개 + 주문 없는 장소 2개, 사실 추가 금지), 기존 원고 교체 표(PRD 10장), 문장 나누기·2문장 묶기(`. ! ?`·`。！？`, 소수점 보호), 코스 한국어 이름.
  - 시험: 네 언어 키 집합이 같음·빈 값 없음, EN/JA/ZH 대본·원고에 한글 0, 한국어 원고의 숫자(거리·시간·연도·번호)가 영어 원고와 같음, 교체 표 밖 문장에 tap/button/screen·タップ/ボタン/画面·点/按钮/屏幕·누르/버튼/화면 없음, 두 코스 원고 전체 2문장 나누기.
  - 소유: `chat/src/script/**`

- [x] **CH2.2 기기 내장 음성** — 2026-12-09 · reviews/CH2.2_r2.md (미해결 0) (PRD 7.4·9.6)
  - 내용: `speak(lines, lang)` → `done | fail | cancel`, 문장 단위 읽기, `localService` 우선, `voiceschanged` 처리, 첫 음성은 사용자 동작 안에서 바로, 3초 안에 `onstart` 없으면 실패, 취소 토큰, 목소리 없는 언어 → 자막만 모드 신호, 한국어 주문 문장용 ko-KR.
  - 소유: `chat/src/voice/speech.ts`
  - 완료 조건: 가짜 `speechSynthesis`로 완료·실패·취소·늦은 이벤트 무시 시험.

- [x] **CH2.3 말로 고르기** — 2026-12-09 · reviews/CH2.3_r9.md (미해결 0) (PRD 8장)
  - 내용: 인식 감싸개(지원 확인, 언어 ko-KR·en-US·ja-JP·zh-CN, 한 번 듣기, 8초, 인식 번호로 늦은 결과 버림, 오류별 처리, 세션 중 실패 시 숨김), 알아듣기 표(번호·이름·예/아니오, 4개 언어), 문맥별 결과(C2·C4·C6).
  - 소유: `chat/src/voice/listen.ts`, `chat/src/voice/match.ts`
  - 완료 조건: 알아듣기 표 시험(언어마다 번호 1~4·장소 이름·코스 이름·예/아니오), 오류·늦은 결과 시험.

- [x] **CH2.4 상태 저장** — 2026-12-09 · reviews/CH2.4_r4.md (미해결 0) (PRD 7.2)
  - 내용: zustand 스토어 `{ lang, courseId, visited, pending, cart, soundOn, savedAt }`, localStorage `edulleo-chat`(없으면 메모리), 읽을 때 값 검사(`lang`이 `CHAT_LANGS` 밖·모르는 id·범위 밖 수량·이상한 시간 버림), 30일·가는 중 기록 6시간, [Start over] 전부 삭제. 좌표 저장 안 함.
  - 소유: `chat/src/store/**`
  - 완료 조건: 값 검사·만료 시험.

- [x] **CH2.5 대화 틀 화면** — 2026-12-09 · reviews/CH2.5_r4.md (미해결 0) (PRD 4장 공통 요소·11장, CH1.2·CH2.1~2.4 후)
  - 내용: 단계마다 주소 하나(PRD 7.1: `#/`·`#/hello`·`#/near`·`#/course/:courseId/intro`·`#/course/:courseId/map`·`#/go/:placeId`·`#/arrive/:placeId`·`#/order/:placeId`·`#/place/:placeId`·`#/next/:placeId`·`#/staff/:placeId`, `src/routes.ts`), 공통 배치(핀냥 아래·말풍선·답 버튼), 말풍선 `aria-live="polite"`·단계 바뀌면 초점 이동, 자막 2문장 + 진행 점 + 제어 줄(멈춤·다시·다음·건너뛰기), 음성 실패 시 '걱정' + [다시 듣기][다음](자동 진행 없음), "Text only" 알약, ⋯ 메뉴(언어 바꾸기·소리·처음부터·정보), C0의 작은 소리 끄기, `<html lang>` 바꾸기, 뒤로 가기 = 직전 단계. **음성 부품 연결 책임**: 말로 고르기 시작 전 핀냥 음성 멈춤, 처음 마이크를 누를 때 개인정보 안내 한 번(PRD 8장), 다른 앱에서 돌아온 뒤 첫 말은 자동 재생하지 않고 자막 + [▶ Play] 대기(PRD 7.4).
  - 소유: `chat/src/ui/**`, `chat/src/flow/**`
  - 완료 조건: 가짜 단계 2개로 진행·실패·뒤로 가기 시험, 통합 시험(듣기 시작 시 `speechSynthesis.cancel` 호출, 첫 마이크에서만 안내, 복귀 후 첫 말이 [▶ Play]를 기다림), 글자 200%에서 버튼·자막 잘림 없음(스크린샷).

---

## Phase C-3 — 화면 (C-1·C-2 후, 병렬 묶음 B: 5개 동시)

- [x] **CH3.1 C0 언어 · C1 인사 · C2 위치·코스 묻기** — 2026-12-09 · reviews/CH3.1_r2.md (미해결 0) (PRD C0~C2, 4.3, 6장)
  - 내용: C0 2×2 언어 버튼 + 네 언어 말풍선 + "지난번" 표시, C1 전체 화면 핀냥 등장·인사(버튼 누른 순간 음성 시작), C2 위치 허락·거절·대전 밖·정확도, 가까운 코스 수 문장, 시연용 위치("대전에 있다고 치기", `?demo=1`), 코스 카드.
  - 소유: `chat/src/screens/Intro/**`, `chat/src/screens/Greet/**`, `chat/src/screens/AskCourse/**`, `chat/src/domain/location.ts`
  - 완료 조건: 거리·가까움 판정 시험, 네 언어 C0~C2 스크린샷(390·360). 실제 브라우저에서 핀냥 행동 재시작 확인(같은 행동 두 번 → `getAnimations()`의 currentTime이 처음부터 — CH1.2 R1에서 넘겨받음, CH2.5 빈 자리 화면에는 행동을 다시 부르는 동작이 없어 실제 화면에서 검사).

- [x] **CH3.2 C3 코스 설명** — 2026-12-09 · reviews/CH3.2_r2.md (미해결 0)
  - 내용: 코스 노선 그림 + 지금 정류장 강조, 2문장씩 자막·음성, 정상 완료일 때만 자동 다음, 진행 점, 끝나면 '환호' + C4.
  - 소유: `chat/src/screens/CourseTalk/**`
  - 완료 조건: 두 코스 × 네 언어 묶음 수가 원고와 맞음, 음성 실패 시 멈춤 시험.

- [x] **CH3.3 C4 지도 · C5 확인 → 네이버 지도** — 2026-12-09 · reviews/CH3.3_r2.md (미해결 0) (PRD C4·C5·3.1)
  - 내용: 기존 앱 `LeafletMap` 그대로 + 약도 대체(`SketchMap`·`CourseMap`을 `chat/src/map/`에 옮기되 도형·투영·칩은 공유 모듈 import, 문구는 props로 4개 언어), 전환 조건(진입 시 오프라인·`offline` 이벤트·타일 실패·8초), 그 화면에선 약도 유지, 중립 안내 1회. 번호 핀(✓는 버튼에만), 버튼에 도보 분, 핀·버튼·말로 고르기 → C5. C5 확인 후 네이버 도보 길찾기(`naverWalkUrl`, 새 탭) + 가는 중 기록.
  - 시험: 옮긴 약도가 같은 입력에서 원본과 같은 핀·경로 좌표, 네이버 주소 형식, 지도 화면에서 쓰는 CSS 변수가 모두 정의됨(PRD 7.1).
  - 소유: `chat/src/map/**`, `chat/src/screens/Map/**`, `chat/src/screens/Confirm/**`

- [x] **CH3.4 C6 돌아옴 · 도착 확인** — 2026-12-09 · reviews/CH3.4_r4.md (미해결 0) (PRD C6)
  - 내용: `handleReturn` 한 곳(visibilitychange·pageshow·첫 실행), 5초~6시간·`handledAt` 검사·완료 시 기록 소비, [I'm back] 수동, 도착용 위치는 권한이 지금 `granted`일 때만 요청(Permissions API 미지원이면 건너뜀, 권한 창을 새로 띄우지 않음)·`maximumAge: 0`·고정밀·8초, 새 위치 정확도 ≤50m·거리 ≤150m일 때만 자동 도착(그 화면에도 [Not here yet?]), 늦은 위치 응답 버림, 아니면 질문 화면.
  - 소유: `chat/src/screens/Arrive/**`, `chat/src/domain/return.ts`
  - 완료 조건: 중복 이벤트 → C6 한 번, 5초 미만·6시간 초과 무시, 정확도 낮음 → 질문, 권한 `prompt`·`denied`·미지원이면 위치 요청 0회, [Not here yet?] → 질문 시험.

- [x] **CH3.5 C7 주문 · 직원 화면 · C7b 장소 이야기 · C8 다음 행선지** — 2026-12-09 · reviews/CH3.5_r2.md (미해결 0) (PRD C7·C7b·C8·4.4)
  - 내용: 메뉴 카드(가격 없음 "직원에게 문의", 알레르기 미확인 표시), 수량 1~9, 포장은 `takeout`일 때만, 주문 카드(`buildOrderSentence` 그대로; 한국어 사용자는 문장만, 듣기 버튼 없음), 직원 화면 별도 주소(큰 글씨, 문장만 스크롤, 닫기 고정, 초점 복귀), C7b 장소 원고, C8 완주 카드·다른 코스·다음 장소.
  - 소유: `chat/src/screens/Order/**`, `chat/src/screens/Staff/**`, `chat/src/screens/PlaceStory/**`, `chat/src/screens/Next/**`
  - 완료 조건: 수량·포장 불가 가게·한국어 주문 카드 시험, 직원 화면 키보드 시험.

---

## Phase C-4 — 전체 시험·문서 (C-3 후. 순서: CH4.1 → CH4.2 → CH4.3 → (사용자 배포 요청 대기) → CH4.5 배포 → CH4.4 실기기)

- [x] **CH4.1 E2E ①~⑮** — 2026-12-09 · reviews/CH4.1_r3.md (미해결 0) · `npm run e2e`(158건)·`npm run e2e:sw`(⑭ 2건) (PRD 12장, coordinator) — `chat/e2e/`, Edge, 390×844·360×640. 위치·음성·인식 가짜 주입, 가짜 타일 서버(⑮). ⑭는 `app` + `chat`을 함께 빌드한 `vite preview`에서.
- [x] **CH4.2 접근성 점검** — 2026-12-09 · reviews/CH4.2_r4.md (미해결 0) · `e2e/a11y.spec.ts`(78건, 전체 E2E 236건) · 200%에서 핀냥이 페이지를 가로로 밀던 결함 수정(pinyang.css) — 키보드만 완주, 글자 200%, 움직임 줄이기, 스크린리더 이름(버튼·핀), `lang` 속성, 누르는 영역 44px 이상·답 버튼 56px 이상, 글자 대비 4.5:1 이상(PRD 11장). 결과를 `reviews/CH4.2_a11y.md`에.
- [x] **CH4.3 문서** — 2026-12-09 · reviews/CH4.3_r3.md (미해결 0) · 정보 화면에 마이크 음성 처리 안내·옛 앱 업데이트 안내 추가(4개 언어) — `chat/README.md`(실행·시험·배포 방법), `chat/DESIGN.md`(PRD 9장 애니메이션 표·핀냥 안 그라데이션 예외·4개 언어 글꼴·크기 기준), 정보 화면 문구 최종 확인(예시 정보·출처·개인정보·음성 처리 안내).
- [ ] **CH4.4 [사용자] 실기기 점검** (CH4.5 배포 뒤) — PRD 12장 실기기 목록(iOS Safari·Android Chrome). 사용자가 확인하고 결과를 알려 주면 기록.
- [x] **CH4.5 배포** — 2026-12-09 · af87985 + 3add159(CI 타입 검사 수정) · CI·Pages 성공, /edulleo/·/edulleo/chat/ 200·콘솔 오류 0·자산 200·sw.js 예외 포함 — 사용자가 요청하면 `dev` push → `main` fast-forward → push, 배포 주소 smoke(200·콘솔 오류 0·`/edulleo/chat/` 자산·기존 앱 정상).

---

## Phase C-5 — 3D 핀냥 (보류: 사용자가 3D 시안 모양을 정하면)
- [ ] **CH5.1 3D 핀냥 부품** — `chat/mockup/pinyang3d.html`을 부품으로(three를 앱에 포함, 같은 API), 느린 기기·WebGL 없음·움직임 줄이기에서는 CH1의 SVG 핀냥, PRD 9장 개정 먼저.

---

## Phase C-6 — 추가 요청 (사용자 2026-12-10)
- [x] **CH6.1 직원 응답 버튼 4개** — 2026-12-10 · reviews/CH6.1_r4.md (미해결 0) · vitest 357·E2E 248·e2e:sw 2 · 200% 크기에서 응답 버튼이 주문 문장을 0으로 누르던 결함 수정(낮은 화면 전체 스크롤) — PRD v0.8 C7 "직원 응답". 소유: `src/screens/Staff/**`, `src/screens/Order/**`, `src/script/{en,ko,ja,zh}.ts`·`script.test.ts`, 관련 E2E(`e2e/screens.spec.ts`·`journeys.spec.ts`·`a11y.spec.ts`).
  - 직원 화면 아래 줄: "직원분 응답" + [네][품절이에요][잠시만요][계산대에서 결제해 주세요](한국어 고정) + [Close].
  - 누르면 주문 화면 응답 단계로 replace, 응답별 핀냥 말·행동·버튼(PRD 표), 응답 단계에서 다시 보여 주기 → [Close] 후 초점 복귀.
  - 4개 언어 대본·문구, 단위 시험(응답 4개 각각 다음 단계), E2E(네 언어 응답 화면·뒤로 가기·직접 주소), 접근성(크기·대비·lang·200%·360×640 겹침 없음).
  - 완료 조건: lint·typecheck·vitest·E2E 전부 통과, 0.1 검토 루프 미해결 0.

- [x] **CH6.2 직원 대화 1·2순위 (PRD v0.9 C7c)** — 사용자 2026-12-11 "1순위와 2순위까지 챗봇형만, Codex 교차검증". 시안 `chat/mockup/staff_dialog.html`. 소유: `src/domain/talk.ts`(+시험), `src/store/talkStore.ts`, `src/shared/order.ts`(quantityPhrase 내보내기), `src/screens/Staff/**`, `src/screens/Order/**`, `src/script/{en,ko,ja,zh}.ts`·`script.test.ts`, 관련 E2E(`e2e/screens.spec.ts`·`journeys.spec.ts`·`a11y.spec.ts`).
  - 순수 대화 모델: 주문 버전(스냅숏)·직원 응답(가능·품절[권함]·대기[분]·계산대[원]·수량 질문·포장 질문)·손님 행동(빼기·바꾸기·메뉴 변경·답), 버전 비교(추가·뺌·수량·포장), 응답 고치기(마지막 응답만), 품절 목록.
  - 직원 화면: 줄 단위 목록·바뀐 점·손님 답·하위 단계(품절 대상·안내 방식·권할 메뉴·대기 분·금액·확인 질문)·[← 뒤로]·접힌 대화 기록, 열린 순간의 주문을 고정.
  - 응답 단계: 교대 띠·[응답 고치기]·응답 카드·직원이 본 주문·응답별 버튼·옛 응답은 [Back to my order]; 주문 카드: 바뀐 점·[Show the staff again]·답·대화 기록; 메뉴: 품절 잠금.
  - 4개 언어 문구, 단위 시험(모델·저장 검사·화면 흐름), E2E(네 언어 응답·품절 왕복·뒤로 가기·직접 주소·새로고침·키보드), 접근성(lang·44/56px·200%·360×640).
  - 완료 조건: lint·typecheck·vitest·E2E 전부 통과, 0.1 검토 루프 미해결 0.

---

## 진행 현황 요약
| Phase | task 수 | 완료 |
|---|---|---|
| C-0 기반 | 5 | 5 |
| C-1·C-2 핀냥·대화 틀 | 7 | 7 |
| C-3 화면 | 5 | 5 |
| C-4 시험·문서 | 5 | 4 |
| C-5 3D (보류) | 1 | 0 |
| C-6 추가 요청 | 2 | 2 |

## 변경 이력
- v0.4 (2026-12-11): 사용자 요청으로 CH6.2(직원 대화 1·2순위, PRD v0.9 C7c) 추가·완료 (검토 `reviews/CH6.2_r1~r2.md`, 판정 `_r1_verdict.md`)
- v0.3 (2026-12-10): 사용자 요청으로 Phase C-6·CH6.1(직원 응답 버튼 4개, PRD v0.8) 추가
- v0.2 (2026-12-09): Codex 검토 R1(`reviews/chat_task_r1.md`, 판정 `_verdict.md`) 반영 — 공유 패키지 해석·두 환경 검증, fs.allow·dev 확인, SW 정규식 쿼리 경계, C-4 순서, CH0.5 E2E 기반, 음성 연결 책임, 도착 위치 권한 조건, 입 움직임·행동 취소, 접근성 크기·대비, reviews 문구, 기존 앱 시험 파일 금지, DESIGN.md
- v0.1 (2026-12-09): 첫 작성 (PRD v0.7 기준, 사용자 "진행해줘")
