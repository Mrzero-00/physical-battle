# 그래픽 패스 명세 — 인간 장치

> 시작 화면 배치, 플레이어 색과 수에 관한 기준은 [m2-party.md](m2-party.md)가 대신합니다.
> 작동 중 캐릭터의 움직임과 부품 색의 수(12색)에 관한 기준은 [m2-intervention.md](m2-intervention.md)가 대신합니다.
> 클립을 녹화하는 동안의 카메라와 클립에 쓰는 글자색의 자리에 관한 기준은 [m2-clip.md](m2-clip.md)가 대신합니다.

- 작성: ax-planner(초안) → 승인: 메인(사용자 위임, 2026-12-23)
- 기준 커밋: `09e60c2` (M1 최종)
- 사용자 요청: 밝고 선명한 색감, 단순하고 깔끔한 형태, 귀엽고 웃긴 캐릭터. 툰 셰이딩과 외곽선은 고르지 않음.

## 승인 메모 (초안 대비 수정)

| 항목 | 초안 | 승인안 | 이유 |
|---|---|---|---|
| 비교 기준 커밋 | `4ffee89` | `09e60c2` | 초안 작성 중에 M1 마무리 커밋(`ae5df8c`, `09e60c2`)이 들어감. sim 코드는 두 커밋에서 바뀌지 않음 |
| 환경광 | 반구광 + 방향광 | 추가로 코드 생성 환경맵(`RoomEnvironment` + `PMREMGenerator`) 허용 | 룩 테스트에서 밝고 매끈한 느낌의 핵심. 이미지 파일이 아님 |
| 경사 몸 포즈 | 엎드린 자세 | 드러누운 자세(얼굴과 배가 위) | 얼굴이 카메라에 보이고, 물체가 얼굴 위로 굴러가는 게 더 웃김. 윗면이 경사면을 따라야 하는 조건은 같음 |
| 선풍기 경계 | 충돌 모양 기준 장식 초과 ≤ 0.06 | 선풍기는 바닥 스위치 센서 상자를 충돌 경계에 포함해서 잼 | 바닥 스위치가 몸체에서 약 0.3 m 뒤에 있음 |
| 결과 화면 카메라 | 카메라 시점과 맞춤 로직은 제외 | 결과 화면의 배율과 이동만 예외로 허용. 결과 카드 왼쪽의 빈 공간에 방 전체가 들어오게 맞춤(AP-11에 기준 추가) | 첫 목표를 성공한 순간에 촛불과 색종이가 결과 카드에 가려짐 |
| 캐릭터 소품 | 없음 | 두 캐릭터와 굳은 포즈에 노란 안전모 | 장치를 만드는 게임이라는 게 한눈에 보이고, 머리 모양이 달걀처럼 보이던 문제도 해결됨 |
| 시작 화면 | 캐릭터 없음 | 시작 카드 양옆에 두 캐릭터가 서 있음(mood idle) | 첫인상에서 캐릭터가 보여야 함. 카드 배치와 문구는 그대로 |
| 방향광 | 1개, 보조 역할 | 그림자용 해 1개 + 그림자 없는 보조광 1개. 해는 반구광과 비슷한 비중 | 해가 카메라 쪽에 있으면 그림자가 물체 뒤로 숨어 떠 보임. 해를 왼쪽 앞으로 옮기고 반대쪽 면을 보조광으로 밝힘. 밝기는 AP-4로 확인 |
| 구경 자리 | M1의 바닥 밖 자리(z 4.55) 그대로 | 방 안 앞쪽 자리. 작동을 시작할 때 부품·가구·굳은 몸과 겹치지 않는 곳을 고름(`src/game/spectators.ts`, 단위 테스트) | 바닥 밖은 허공에 떠 보임. 방 안에 고정하면 부품에 박힘 |
| 촛불 연기 | 따로 정하지 않음 | 먼지 풀을 같이 쓰고 색만 연기색 | InstancedMesh 두 개라는 상한을 지킴 |
| "작동!" 배너 | 배치 그대로, 불투명 바탕 | 노란 알약 바탕을 깔고 위치 18% → 16%, 3도 기울임 | 바탕 안쪽 여백만큼 올려 글자 높이를 맞춤. 기울임은 장난스러운 느낌 |
| 별 줄 간격 | HUD 배치 그대로 | 목표 칩의 별 칸 최소 폭 36 → 40px | M1에서 별 세 개가 옆 글자에 붙어 있던 결함 |
| 2인 모드 타이머 안내 | HUD 배치 그대로 | 안내 문구를 한 줄로 | M1에서 스타일이 안쪽 글자까지 적용돼 세 줄로 쪼개지던 버그 |
| M1 회전 검사(AC-19) | 그대로 | P2 회전값을 바로 읽지 않고 기다려서 읽음. 기대값은 같음 | P1만 기다린 뒤 P2를 읽어 한 프레임 어긋날 수 있었음. 60회 반복에서 입력이 빠진 적은 없고, 읽기가 빨랐던 것만 1회 |
| AP-4 임계값 | 시작값 | 유지 | 룩 테스트(게임 빌드 화면과 같은 구성)에서 roomSatMean 0.461, roomVividShare 0.611, canvasLumaMean 198.7로 여유 있게 통과 확인 |

## 목표

M1 화면을 세 특징에 맞게 다시 칠하고 다시 만듭니다.
- 참고 게임에서는 원리만 빌립니다. 캐릭터·그림체·로고·UI·에셋은 베끼지 않습니다. 캐릭터는 M1의 콩 모양 사람을 발전시킵니다.
- 시뮬레이션(`src/sim/**`)은 바꾸지 않습니다. 같은 배치는 같은 해시를 냅니다.
- 통과 기준: 아래 수용 기준을 충족하고, 사람이 플레이 리뷰에서 귀여움과 웃김을 판단할 수 있는 상태.

## 범위

**포함**
- 0단계: 렌더 변경 전에 화면 지표 기준선을 측정해 따로 커밋
- 색의 단일 출처 `src/render/palette.ts`. 렌더는 sim 데이터의 색 대신 이것을 씀
- 하이키 조명과 렌더러 설정
- 방·가구·부품·고정 소품의 둥근 실루엣(충돌 모양과 일치)
- 캐릭터의 새 모델·움직임·표정·상황 반응. 굳은 몸은 '그 자세를 한 캐릭터'
- 소품(할아버지·촛불·TV·선풍기·오리·미끄럼틀) 같은 톤, 상태 변화
- 새 연출: 성공 색종이, 충돌 먼지. 기존 연출은 새 색으로 유지
- UI 밝은 테마, 결과 제목 색 버그 수정, "작동!" 배너 가독성, theme-color
- 진단 `art`, 단위 테스트(`tests/render`), visual·play 보강, 고스트 바닥판 지오메트리 누수 제거

**제외**
- `src/sim/**`, `tests/sim/**`, `tests/fixtures/m1-solutions.ts` (sim 데이터에 남는 `color` 필드 정리 포함)
- 툰/셀 셰이딩, 외곽선, 후처리
- 텍스처·이미지·3D 모델 파일·웹 폰트, 유료 생성 API, 새 npm 의존성
- 카메라 시점과 맞춤 로직(결과 화면의 배율·이동은 예외), 사운드, 입력·빌드 규칙·단계 흐름
- HUD 배치·문구 변경, 이모지 아이콘 교체
- 스켈레탈 애니메이션, 래그돌, 그라데이션 하늘·배경 이미지, 모바일

## 동작 명세

### 1. 팔레트 (`src/render/palette.ts`)

- three를 import하지 않는 순수 데이터 모듈입니다.
- 색 값(hex)은 이 파일, `src/styles.css`, `index.html`의 theme-color에만 둡니다.
- 담는 것: 배경, 바닥, 러그, 벽, 걸레받이, 가구 그룹별 색, 부품 kind별 색, 고정 소품 색, 소품 색, 플레이어 2색, 얼굴(흰자·눈동자·하이라이트·볼터치), 상태색(집기·목표 발광용 노랑, 거부·끊김용 빨강), 연출(색종이·먼지).
- `Record<PartKind, …>`, `Record<FurnitureGroup, …>`로 데이터 키 전체를 요구해서, 색을 빠뜨리면 타입 오류가 납니다.
- 렌더와 게임은 sim 데이터의 `color`를 읽지 않습니다(PARTS, POSES, FURNITURE, fixtures, SimEntity, run.ts PLAYER_COLORS).

조건 (거리 = sRGB 0~255 유클리드 거리, S = (max−min)/max, V = max/255)

| 대상 | 조건 |
|---|---|
| 배경·바닥·벽 기본색 | V ≥ 0.85, S ≤ 0.45. 배경은 단색 |
| 부품 대표색 11개 | S ≥ 0.45, V ≥ 0.75. 서로의 거리 ≥ 60, 바닥과의 거리 ≥ 80 |
| 가구 그룹 대표색 6개 | S ≥ 0.30, V ≥ 0.70. 서로의 거리 ≥ 50, 바닥과의 거리 ≥ 50 |
| 러그 | S ≥ 0.45, V ≥ 0.75 |
| 플레이어 | P1 색상각 5~30°, P2 160~190°. S ≥ 0.68, V ≥ 0.85. 모든 부품 대표색과의 거리 ≥ 50 |
| 상태색(노랑·빨강) | 모든 부품 대표색과의 거리 ≥ 60. 거부 빨강과 P1·P2의 거리 ≥ 70 |
| 볼터치 | 색상각 330~360° 또는 0~15°, S ≥ 0.25 |

### 2. 조명·렌더러

- 배경은 팔레트 단색입니다.
- 하이키: 반구광 + 코드 생성 환경맵이 주광이고, 방향광은 보조입니다. 그림자는 부드럽고 옅게 합니다.
- `PCFSoftShadowMap`은 쓰지 않습니다(three 0.184 폐기 경고).
- 톤 매핑은 채도를 살리는 방식(`NeutralToneMapping`)을 검토하고, AP-4로 판정합니다.
- 재질은 단색이고, 금속성은 0에 가깝습니다. 정점색 병합 재질을 허용합니다.

### 3. 형태: 보이는 모양 = 충돌 모양

- **모서리:** 상자는 둥근 모서리(`RoundedBoxGeometry` 등), 쐐기는 베벨. 바깥 치수는 충돌 모양 그대로. 반경은 가장 짧은 변의 1/4 이하(도미노·판자·책 0.02~0.03).
- **몸체 메시**(`userData.solid`) 경계 = 충돌 경계 ±0.02. 장식을 포함해 충돌 경계 밖으로 나오는 폭 ≤ 0.06. 선풍기는 바닥 스위치 센서 상자를 충돌 경계에 포함합니다.
- **쐐기 윗면**(경사로·경사 몸·미끄럼틀): 충돌 경사면 높이 ±0.03.
- **가구:** `surface: true` 상자의 윗면은 충돌 윗면 −0.02~+0.01. 바닥에서 0.08 위부터 옆면이 막혀 있음. 디테일은 이음매·짧은 다리·손잡이 정도.
- **소품:** 할아버지·촛불은 장식 포함 충돌 경계 +0.2 안.
- **방:** 바닥·벽·장식 전체 경계가 `ROOM_POINTS` 경계 +0.05 안.
- 메시 생성 함수는 DOM·WebGL 없이 Node에서 import되는 모듈(`meshes.ts`, `room.ts`, `character.ts`, `effects.ts`)에 둡니다. 장식은 role·kind를 키로 하는 조회표(Record)로 고릅니다(부품 id 문자열 비교 금지, M1 AC-7).

### 4. 캐릭터 (`src/render/character.ts`)

- 노드 이름: `body`, `eyeL`, `eyeR`, `pupilL`, `pupilR`, `cheekL`, `cheekR`, `armL`, `armR`, `legL`, `legR`. 발밑 플레이어 고리는 유지합니다.
- 전체 높이 0.95~1.15, 몸 폭 ≤ 0.60(팔 포함 ≤ 0.75), 흰자 반지름 ≥ 0.07, 눈동자/흰자 비 0.4~0.6.

| mood | 언제 | 모습 |
|---|---|---|
| idle | goal·build·repair에서 멈춤 | 숨쉬기(±2%). 0.8초 뒤부터 0.3초에 걸쳐 카메라 쪽을 봄 |
| walk | 이동 중 | 걸음마다 통통 튐, 스쿼시 0.9~1.1, 팔다리 엇갈림, 이동 방향을 빠르게 봄 |
| watch | action·replay | 구경 자리에서 들썩임, 눈동자가 연쇄 초점을 따라감 |
| cheer | 성공한 result | 팔 들고 반복 점프(lift 최고 ≥ 0.15), 웃는 눈 |
| slump | 실패한 result | 낮아짐(squash ≤ 0.92), 팔 처짐, 반쯤 감은 눈 |

- 깜빡임: 플레이어마다 2~5초 간격, 0.1~0.15초.
- 표시 방향은 렌더만 바꾸며, 고스트를 계산하는 게임의 `fx/fz`는 그대로입니다. 입력이 들어오면 표시 방향을 곧바로 `fx/fz`로 돌립니다.
- cheer·slump는 result 내내 유지하고, 떠나면 idle로 돌아갑니다. 결과 화면에서 구경 캐릭터 머리는 캔버스 안에 있고 결과 카드와 겹치지 않습니다.

### 5. 몸 굳히기 포즈

- 기둥: 차렷 자세로 뻣뻣하게 굳은 캐릭터. 충돌 상자 0.44×1.2×0.36에 맞춤, 굳은 표정.
- 경사: 경사를 따라 드러누운 캐릭터. 높은 쪽(−x)에 얼굴(위를 봄), 낮은 쪽(+x)에 발. 윗면이 충돌 경사면을 따름.
- 배치기: 팔다리를 네 모서리로 쫙 편 날다람쥐. 충돌 상자 0.28×1.1×1.2를 판이 빈틈없이 채우고, 쳐 낼 때 배를 내밉니다([m2-poses.md](m2-poses.md)).
- 공: 손발을 모은 동그란 몸. 반지름 0.34, 장식은 표면에서 0.06 안.
- 모두 얼굴 노드 6개가 있고, `bodyGroup`에서 만들어 빌드와 작동에서 같은 모습입니다. 고스트는 장식 없는 반투명 실루엣입니다.

### 6. 소품

| 소품 | 평소 | 상태 변화 (노드) |
|---|---|---|
| 할아버지 | 졸고 있는 둥근 할아버지, 잠옷 모자, 흰 수염 | 깨면 `eyesClosed` → `eyesOpen`, 깜짝 튐 |
| 촛불 | 둥근 초, 물방울 불꽃 `flame` | 꺼지면 불꽃 숨김 + 연기 |
| TV | 둥근 TV, 빨간 버튼 | 켜지면 `screenOn` 발광 |
| 선풍기 | 둥근 머리·받침 | 켜지면 `blades` 회전 |
| 미끄럼틀 | 베벨 쐐기 | – |

목표 발광·끊긴 지점 마커·+1 팝업은 색만 상태색으로 바꿉니다.

### 7. 연출 (`src/render/effects.ts`)

- 색종이: `goal` 위치에서 80~150조각. 2.5초 이상 흩날린 뒤 바닥에 남아 result 단계가 끝날 때까지 유지. 리플레이 성공 때도 터짐.
- 먼지: `impact`(strength ≥ 0.3)마다 퍼프 3~6개, 0.4~0.7초. 같은 엔티티는 0.15초에 한 번.
- 각각 InstancedMesh 하나(색종이 ≤ 160, 먼지 ≤ 64, 가득 차면 오래된 것부터 재사용), 그림자 없음, 시드 RNG.
- 작동·리플레이 시작과 result 이탈 때 비웁니다. 실제 프레임 dt를 씁니다.

### 8. UI

- 배치·문구는 그대로 두고 색·모서리·그림자·굵기만 바꿉니다. `--bg`는 팔레트 배경과 같습니다.
- 패널은 흰 계열, 버튼은 캔디색. 어두운 보라 덮개는 밝게.
- 결과 제목은 성공 `--ok`, 실패 `--danger`. "작동!" 배너는 불투명 바탕이나 진한 글자로.
- `src/styles.css` 1행은 한 줄 타이틀 주석.

### 9. 측정 (`tests/helpers/art-metrics.ts`)

지표: 휘도 Y = 0.2126R + 0.7152G + 0.0722B. 배경색 = 최다 RGB. 방 픽셀 = 한 채널이라도 배경과 6 넘게 다른 픽셀. 선명 픽셀 = S ≥ 0.45 이고 V ≥ 0.60.
- 캔버스: `canvasLumaMean`, `canvasLumaP5`
- 방 픽셀: `roomLumaMean`, `roomSatMean`, `roomVividShare`

측정: 1280×720, 1인 모드에서 실제 키로 build 진입 → 1.2초 뒤 `setReducedMotion(true)`, `setPausedForScreenshot(true)` → `#app > :not(canvas)` 숨김 CSS → 두 프레임 뒤 `#game-canvas` 캡처. `titleLumaMean`은 시작 화면 전체 페이지 스크린샷의 평균 휘도입니다.

0단계 기준선: 렌더 변경 전 `09e60c2` 상태에서 측정해 `tests/fixtures/art-baseline.json`(`commit`, 지표 5개, `titleLumaMean`)에 저장하고 따로 커밋합니다.

### 10. 진단 `art`

```ts
art: {
  background: string;
  characters: { visible: boolean; frozen: boolean; mood: 'idle' | 'walk' | 'watch' | 'cheer' | 'slump'; squash: number; lift: number; blinks: number; eyesOpen: boolean; faceCamera: number; faceMove: number; head: { x: number; y: number } | null }[];
  props: { grandpa: 'sleep' | 'awake'; candle: 'lit' | 'out'; tv: 'off' | 'on' };
  fx: { confettiBursts: number; dustPuffs: number; active: number; capacity: number };
}
```

값은 렌더가 실제로 그린 상태에서 읽습니다. squash = 몸 세로 배율, lift = 바닥에서 띄운 높이(m), faceCamera = 표시 방향·카메라 쪽 내적, faceMove = 표시 방향·(fx, fz) 내적, head = 머리 화면 좌표. characters는 항상 2개. 굳은 플레이어는 squash 1, lift 0.

### 예외

- 줄인 움직임: 애니메이션 없이 즉시 반영, 눈 뜬 채, 색종이·먼지 없음, squash 1, lift 0.
- 스크린샷 멈춤: 연출 시계도 멈춤.
- 1인 모드: P2 `visible: false`. 굳은 플레이어: 캐릭터 숨김, `frozen: true`. 시작 화면은 모드를 고르기 전이라 둘 다 보임.
- 리플레이 건너뛰기: 이벤트를 처리하지 않아 새 연출이 생기지 않음(촛불 연기·할아버지 깜짝 튐 포함).
- result를 떠날 때: 연출 비움, mood idle.

## 수용 기준

새 테스트의 이름이나 expect 메시지에는 AP 번호를 넣습니다. 수치는 시작값입니다(확인 필요 1).

- [x] AP-1 하네스 4개(build, verify:visual, test:sim, test:play)가 모두 통과하고 console error·pageerror가 0입니다. M1 기존 검사가 그대로 통과합니다. `artifacts/m1/` 11장과 `artifacts/art/`의 `canvas-build`, `faces`, `poses`, `cheer`, `slump` 5장이 생깁니다.
- [x] AP-2 시뮬레이션이 바뀌지 않았습니다.
  - `git diff --quiet 09e60c2 -- src/sim tests/sim tests/fixtures/m1-solutions.ts` 종료 코드 0
  - `git status --porcelain -- src/sim tests/sim` 출력 없음
  - test:sim의 AC-5·7·9와 play의 AC-24 통과
  - 다음 출력 없음: `grep -rnE "\.(setTranslation|setRotation|setLinvel|setAngvel|applyImpulse|applyTorqueImpulse|addForce|addTorque|wakeUp)\(" src --include="*.ts" | grep -v "^src/sim/"`
- [x] AP-3 기준선을 렌더 변경 전에 측정했습니다. `tests/fixtures/art-baseline.json`에 `"commit": "09e60c2"`, 지표 5개, `titleLumaMean`이 있고, 이 파일을 추가한 커밋의 `git show --stat`에 `src/` 변경이 없습니다.
- [x] AP-4 장면이 밝고 선명합니다(visual). `ART_METRICS {...}` 로그와 `artifacts/art/canvas-build.png`가 있고,
  - canvasLumaMean ≥ 170, canvasLumaP5 ≥ 80
  - roomSatMean ≥ 기준선 + 0.08, roomVividShare ≥ 기준선 + 0.10, roomLumaMean ≥ 기준선 − 5
- [x] AP-5 색의 출처가 하나입니다. 다음 세 명령의 출력이 비어 있습니다.
  - `grep -rnE "#[0-9a-fA-F]{3}\b|#[0-9a-fA-F]{6}\b|0x[0-9a-fA-F]{6}\b" src --include="*.ts" | grep -vE "^src/(sim/|render/palette\.ts)"`
  - `grep -rnE "\b(def|e|f|fx|tvDef)\.color\b" src/render src/game src/ui`
  - `grep -rniE "2b2233|6b5a7a|rgba\(30, ?22, ?38" src index.html`
  - CSS 변수 `--bg`, `--p1`, `--p2`가 `art.background`, 팔레트 P1색, P2색과 같습니다(테스트).
- [x] AP-6 팔레트가 1절 조건표를 모두 충족합니다(`tests/render`).
- [x] AP-7 형태가 둥급니다. `grep -rn "new THREE.BoxGeometry(" src/render` 출력 없음. 부품·포즈(지금은 12종·4종)와 가구 항목·미끄럼틀의 몸체 메시마다 서로 다른 법선 방향(소수 첫째 자리 반올림)이 20개 이상(단위 테스트).
- [x] AP-8 보이는 모양이 충돌 모양과 같습니다(`tests/render`, 3절 수치).
  - (a) 부품과 포즈의 각 바디(배치기의 빈틈과 공의 장식은 [m2-poses.md](m2-poses.md)의 PO-11): 몸체 경계 면마다 ±0.02, 장식 포함 초과 폭 ≤ 0.06(선풍기는 스위치 센서 상자를 충돌 경계에 포함)
  - (b) 경사로·경사 몸·미끄럼틀: 길이 25·50·75% × 폭 −W/2·0·+W/2(가장자리는 안쪽 0.01)에서 아래로 쏜 광선 높이가 충돌 경사면 ±0.03
  - (c) `surface: true` 가구: 윗면 중심과 가장자리 25% 안쪽 네 점의 광선 높이가 윗면 −0.02~+0.01 (그 항목 메시만)
  - (d) 가구 그룹: y 0.15에서 네 방향 바깥에서 중심으로 쏜 수평 광선의 첫 교점이 충돌 면 ±0.06 (그 그룹 메시만)
  - (e) 할아버지·촛불 전체 경계가 충돌 경계 +0.2 안
  - (f) 방 메시 전체 경계가 `ROOM_POINTS` 경계 +0.05 안
- [x] AP-9 캐릭터와 포즈의 구성(단위 테스트 + 이미지)
  - `characterGroup`: 이름 붙은 노드 11개, 높이 0.95~1.15, body 폭 ≤ 0.60, 팔 포함 ≤ 0.75, 흰자 반지름 ≥ 0.07, 눈동자/흰자 비 0.4~0.6, body 색 = 팔레트 플레이어색, cheek 색 = 팔레트 볼터치색
  - 네 포즈의 `bodyGroup`에 얼굴 노드 6개. `artifacts/art/poses.png`에서 포즈가 얼굴 있는 캐릭터로 보임(이미지 확인)
- [x] AP-10 캐릭터가 움직입니다(진단 표본).
  - 걷기(build에서 D 1초, 50 ms 표본): P1 mood walk, squash 최대−최소 ≥ 0.06, lift 최대 ≥ 0.04, 0.4초 뒤부터 faceMove ≥ 0.9
  - 멈춤: 키를 뗀 직후와 1.5초 뒤 mood idle, 1.5초 뒤 faceCamera ≥ 0.7, 두 시점의 ghost gx·gz 같음
  - 깜빡임: build 8초 뒤 보이는 캐릭터마다 blinks ≥ 1
  - 줄인 움직임(visual): 1초 걷는 동안 squash 1, lift 0, blinks 증가 없음
  - `artifacts/art/faces.png`(멈춘 지 1.5초 뒤 머리 주변)에서 눈과 볼이 보임(이미지 확인)
- [x] AP-11 상황 반응(play)
  - 작동 중 tick > 20인 표본에서 보이는 구경 캐릭터 mood watch
  - 첫 성공(촛불 ★3 해법, P1 기둥)의 result: characters[0] frozen·cheer, characters[1] cheer이고 1초 동안 lift 최대 ≥ 0.15
  - 실패 result: 보이는 캐릭터 mood slump, squash ≤ 0.92
  - 두 result 모두 보이는 구경 캐릭터 head가 1280×720 안이고 `#screen-result .result-card`와 겹치지 않음
  - 두 result 모두 카메라가 멈춘 뒤 `camera.roomBounds`가 화면 안이고, 오른쪽 끝이 `.result-card` 왼쪽 끝보다 왼쪽임
  - 다음 goal·repair에서 mood가 idle 또는 walk
  - `cheer.png`·`slump.png`와 `07-result-success`·`10-result-fail`에서 반응이 보임(이미지 확인)
- [x] AP-12 소품 상태
  - 단위: 할아버지 깨움 → eyesClosed/eyesOpen 전환, 촛불 끔 → flame 숨김, TV 켬 → screenOn 표시, 선풍기에 blades 노드
  - play: build 중 art.props = sleep·lit·off, 각 목표 성공 result에서 candle out / grandpa awake / tv on, 다음 목표 build에서 초기화
- [x] AP-13 연출
  - play: 첫 성공 뒤 confettiBursts ≥ 1이고 07 촬영 시점 active > 0, 촛불 작동 뒤 dustPuffs ≥ 1, 다음 목표의 goal·build에서 active 0
  - 단위: InstancedMesh 2개, 상한 160·64, 넘치게 터뜨려도 active ≤ capacity, 줄인 움직임이면 active 0
  - `grep -rn "Math.random" src` 출력 없음. `07-result-success`에서 색종이가 보임(이미지 확인)
- [x] AP-14 성능 예산
  - play: 모든 작동의 표본(tick > 20, 성공 직후, result 직후)에서 calls 최대 ≤ 300
  - visual 스트레스: `tests/fixtures/art-stress.ts`(촛불 목표 예산 15개 + 2인 몸 2개, loadLayout ok), 작동 1.5초 100 ms 표본에서 calls ≤ 280, triangles ≤ 750,000, 로그 `ART_STRESS calls=<최대> triangles=<최대>`
  - visual 지오메트리: build에서 놓기·집기를 한 번 한 뒤를 기준으로, 이동하며 놓기·집기 10회 후 `renderer.geometries` 증가 ≤ 3
- [x] AP-15 UI 밝은 테마
  - titleLumaMean ≥ 180
  - 결과 제목 계산 색: 성공 `--ok`, 실패 `--danger`, 서로 다름
  - WCAG 대비 ≥ 4.5: `.controls td`, `.timer-box strong`, `.player-card .part`, `#screen-result .reason`, `.summary-table td`. ≥ 3.0: 결과 제목, `.banner`(바탕이 불투명하면 바탕, 아니면 팔레트 배경과 비교)
  - `index.html` theme-color = 팔레트 배경
- [x] AP-16 금지된 것을 쓰지 않았습니다(다음 출력 없음).
  - `grep -rnE "TextureLoader|CanvasTexture|DataTexture|VideoTexture|CubeTexture|GLTFLoader|OBJLoader|FBXLoader|EffectComposer|OutlinePass|OutlineEffect|MeshToonMaterial|gradientMap|@font-face|url\(" src index.html`
  - `grep -rniE "meccha|chameleon|멧차|카멜레온" src index.html tests`
  - `git diff --name-only --diff-filter=A 09e60c2 | grep -iE "\.(png|jpe?g|gif|webp|svg|glb|gltf|fbx|obj|ttf|otf|woff2?|mp3|wav|ogg)$"`
  - `git diff --quiet 09e60c2 -- package.json package-lock.json` 종료 코드 0
- [x] AP-17 주석 규칙: `git diff --name-only 09e60c2 -- src tests vitest.config.ts`의 .ts·.css 파일마다 `grep -nE "//|/\*"`가 1행 타이틀, 문자열 안의 URL·정규식, `src/vite-env.d.ts`의 `/// <reference`만 냅니다. 새 파일과 `src/styles.css` 1행은 타이틀 주석입니다.

## 변경 파일

| 묶음 | 파일 |
|---|---|
| 새 렌더 모듈 | `src/render/palette.ts`, `src/render/character.ts`, `src/render/room.ts`, `src/render/effects.ts` |
| 새 게임 모듈 | `src/game/spectators.ts` |
| 수정 | `src/render/meshes.ts`, `src/render/Stage.ts`, `src/core/Renderer.ts`, `src/game/Game.ts`, `src/vite-env.d.ts`, `src/styles.css`, `index.html`, `src/ui/Screens.ts`(필요할 때만) |
| 테스트 | `tests/helpers/art-metrics.ts`, `tests/art-baseline.spec.ts`, `tests/fixtures/art-baseline.json`(0단계 커밋), `tests/helpers/game.ts`(공통 브라우저 도우미), `tests/helpers/ui-contrast.ts`(글자 대비), `tests/fixtures/art-stress.ts`, `tests/render/*.test.ts`, `tests/visual.spec.ts`, `tests/play.spec.ts`, `vitest.config.ts` |
| 바꾸지 않음 | `src/sim/**`, `tests/sim/**`, `tests/fixtures/m1-solutions.ts`, `src/audio/**`, `src/input/**`, `src/game/{build,characters,session}.ts`, `package.json`, `package-lock.json`, `playwright.config.ts`, `.ax/**` |

## 확인 필요

1. 임계값은 시작값입니다. 기준선이 이미 임계값을 넘거나, 결과는 좋은데 임계값을 못 넘으면 구현이 임의로 바꾸지 않고 사용자 결정으로 올립니다.
2. 귀여움·웃김·색 취향은 플레이 리뷰에서 사람이 판단합니다.
3. 참고 게임과 닮았는지는 사용자 판단입니다. 이 명세는 참고 게임의 구체적인 아트를 근거로 삼지 않았습니다.
4. 헤드리스 Chromium은 소프트웨어 렌더일 수 있어 프레임 시간 대신 draw call과 삼각형 수를 봅니다.
5. 색각 접근성(P1 코랄과 거부 빨강 등)은 이후 작업입니다.
