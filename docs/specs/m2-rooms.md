# M2 5a단계 명세: 방 데이터 분리 — 인간 장치

- 초안은 ax-planner가 쓰고, 사용자의 위임에 따라 구현 담당 AI가 정해 승인했습니다(2026-12-24). 기준 커밋 `<기준>`은 `87eb230`입니다(4.5단계 검수가 끝나고 테스트의 빈틈을 채운 커밋). 줄 번호는 `ee1ab5c` 기준입니다.
- 바탕: [M2 계획](m2-plan.md), [M1 명세](m1-prototype.md) 4·6절, [그래픽 패스](art-pass.md) 10절, [콘셉트](../concept/human-contraption.md)

## 목표
거실 하나가 코드 곳곳에 박혀 있습니다. 거실을 방 데이터 하나로 떼어 내서 주방(6단계)과 생일 파티(7단계)를 데이터로 더할 수 있게 합니다. 플레이하는 사람에게는 화면도 결과도 하나도 달라지지 않습니다.

## 범위
- **포함**: 방 데이터의 형식과 거실 데이터, 배치·물리·판정·걷기·구경 자리·화면이 목표의 방을 읽게 하기, 방이 달라지면 `Stage`가 방을 바꾸기, 가짜 방 테스트
- **제외**: 새 방·목표·부품·소품 종류, 몸 포즈(5b단계), 방마다 다른 벽과 바닥 색, 방을 고르는 화면, 방이 바뀔 때의 연출, 결과 문구, 새 npm 패키지, 유료 API

## 방 데이터의 모양
형식과 모든 방에 같은 것(`NOISE_RADIUS`, 가구 그룹)은 `src/sim/data/room.ts`에 남깁니다. 거실의 값은 새 파일 `src/sim/data/livingRoom.ts`의 `LIVING_ROOM`(`satisfies RoomDef`)으로 옮기고, `GoalDef.room`이 이 객체를 가리킵니다.

```ts
interface RoomDef {
  minX: number; maxX: number; minZ: number; maxZ: number;
  wallHeight: number; ceiling: number; maxBase: number; maxTop: number;
  furniture: FurnitureDef[];
  keepOut: Box3[];
  props: Record<string, PropDef>;
  decor: { look: 'rug' | 'window' | 'star'; at: Vec3 }[];
  spawns: Vec3[]; titleSpots: Vec3[]; spectatorHomes: Vec3[];
}
interface FurnitureDef { id: string; group: FurnitureGroup; label: string; box: Box3; surface: boolean; look: 'shelf' | 'drawer' | 'table' | 'soft' | 'tvStand' | 'tv' }
interface PropBase { label: string; mark: Vec3; view: Vec3[] }
interface FlameDef extends PropBase { kind: 'flame'; look: 'candle'; base: Vec3; radius: number; halfHeight: number }
interface SleeperDef extends PropBase { kind: 'sleeper'; look: 'grandpa'; center: Vec3; head: Vec3; radius: number; halfHeight: number; rot: number }
interface ButtonDef extends PropBase { kind: 'button'; look: 'tv'; button: Box3; sensor: Box3 }
type PropDef = FlameDef | SleeperDef | ButtonDef;
```

- `props`의 key는 `candle`, `grandpa`, `tv_button` 그대로이고, 적힌 순서가 만드는 순서입니다. `GoalDef.target`은 이 key입니다.
- `mark`는 목표 표시가 놓일 자리이고, `view`는 클립 화면에 들어가야 할 점입니다. `view`의 첫 점은 진단의 `targetPoint()`가 쓰는 대표 점입니다. `rot`은 15° 단위 정수이고 할아버지는 16입니다.

| `kind` | 판정 이유 | 진단 낱말 | 화면 |
|---|---|---|---|
| `flame` | `wind` `tilt` `flame` | `lit` → `out` | 물리를 따라 움직임, 꺼질 때 연기 |
| `sleeper` | `squeak` `impact` `touch` | `sleep` → `awake` | 숨쉬기, 깰 때 깜짝 뛰기, `Zzz` |
| `button` | `button` | `off` → `on` | 켜진 그림 |

## 정한 것과 이유
| 항목 | 결정 | 이유 |
|---|---|---|
| 화면에만 쓰는 값 | `mark` `view` `decor` `look`도 방 데이터에 둠 | 가구와 함께 움직이는 좌표라서, 방을 더할 때 한 파일만 고치면 됨 |
| 겉모습 고르기 | 데이터에는 모양 이름(`look`)만 두고, `src/render/room.ts`의 표(`Record`)가 만드는 함수를 고름. 가구도 id 대신 `look`으로 | id로 나누지 않음. 함수를 빠뜨리면 `tsc`가 실패함 |
| 판정과 연출 | `kind`로만 나눔. 한 틱 안의 검사 순서는 그대로 두고, 검사마다 그 종류의 소품을 적힌 순서로 돎. 바람을 받은 틱과 "닿았음"은 소품마다 셈 | 소품마다 모든 검사를 돌게 바꾸면, 한 틱에 이유가 겹칠 때 `reason`이 달라짐. hash에는 이유가 없어서 해시 비교로는 놓침 |
| 소품 상태 | `PropState = Record<string, boolean>`. 처음 값은 `freshProps(room)`이 만듦. `TargetProp`은 없애고 `string` | 방마다 이름이 다름. 지금은 세 이름이 `run.ts:174`, `Game.ts:144·495`, `Stage.ts:420`에 박혀 있음 |
| 진단 이름 | `art.props`와 `buildPropNodes(room)`는 `look`으로, `sim.props`는 key로 부름. 값은 지금처럼 실제로 그린 것을 읽음 | `art.props.candle/grandpa/tv`가 그대로라서 브라우저 테스트의 기댓값을 고치지 않음 |
| `Zzz` 글자 | 방의 `sleeper` 머리 위. 없으면 `null`. `ClipView.grandpa`와 `setGrandpa`의 이름은 그대로 | 둘 다 이미 `null`을 받음(`clipOverlay.ts:60`, `Screens.ts:458`) |
| 방 바꾸기 | 첫 방은 `new Stage(canvas, room)`. `setGoal`에서 방이 달라졌을 때만 앞 방을 빼서 해제하고, 새 방을 처음 모습으로 만들고, `Effects`의 방을 바꾸고, 입자와 깜짝 뛰기를 지우고, `resize()` | 생성자의 카메라 맞춤이 방의 크기를 씀(`Stage.ts:212`). `Effects`를 빠뜨리면 주방의 색종이가 거실 가구 높이에 앉음(`effects.ts:40`) |
| 해제 | 그 방이 새로 만든 지오메트리와 재질만. 가르는 일은 캐시를 가진 `meshes.ts`의 함수 하나가 함 | `cachedGeometry` `solidMaterial` `paintedMaterial`에서 온 것은 부품과 캐릭터도 씀 |
| 새 인자 | `room`을 맨 뒤에 더함(`spawnCharacter` `moveCharacter` `landingHeight` `Effects` `Stage`). 모양을 만드는 함수는 방이나 소품 정의를 받음. `goal`을 받는 함수는 그대로 | 기존 테스트는 인자만 늘어남 |
| 옮기지 않는 값 | 가구와 소품의 `color`, 소품의 `icon`. 소품 엔티티의 `kind`는 이름 대신 판정 종류(`flame` 등) | 소품의 셋을 읽는 곳이 없고, 색은 `palette.ts`에만 둠 |
| 방의 규칙 | 바닥 한가운데가 원점이고 10×8 m 이하. 한 방에 같은 `look`의 소품은 하나, `sleeper`도 하나. 고정 소품은 id가 같으면 모양도 같음 | 카메라 중심과 그림자(`Stage.ts:67·233`), 구경하는 사람의 눈길(`Game.ts:306`), 진단 이름, `Zzz`, 모양 캐시(`meshes.ts:363`)가 여기에 기대고 있음 |
| 방의 크기 | 주방과 생일 파티도 10×8 m 안에 만듦 | 방이 커지면 네 명의 캐릭터가 작아져 찾기 어려워짐. 카메라와 그림자를 방마다 정하지 않아도 됨 |
| 비교 스크립트 | 바꾸기 전과 뒤를 견주는 스크립트는 저장소에 넣지 않고, 검수할 때 함께 넘김 | 한 번만 씀. 뒤의 단계에서도 지켜야 하는 것은 `sim-golden.json`, `judge.test.ts`, 가짜 방 테스트가 봄 |
| 뒤의 방 | 토스터 손잡이는 `button`, 케이크 촛불은 `flame`에 새 `look`을 더함. 계란 바구니는 새 `kind`(6단계). 촛불 여럿이나 조건 둘("촛불을 끄고 폭죽까지")은 7단계에서 정함 | 지금 쓰지 않는 설정은 만들지 않음 |

## 코드에 박혀 있는 거실
`data/room`을 import하는 곳 말고도 아래가 거실을 전제로 합니다.

| 곳 | 박힌 것 | 이번에 |
|---|---|---|
| `Stage.ts:107–117` | TV 자리, 할아버지의 0.46·2.2, 촛불의 1.15 | `mark`와 `view`로 |
| `run.ts:187·856·886`, `Stage.ts:417·536` | 방에 불꽃과 잠든 사람이 꼭 있다는 전제 | 없어도 되게. 소품이 단추 하나뿐인 방으로 RD-9·10·13이 검사 |
| `Game.ts:253–255` | 목표를 바꾸기 전에 `stopRun()`과 `clearProps()` | 상태는 새 목표의 방으로 만듦. 순서를 그대로 두면 앞 방의 이름으로 만듦 |
| `render/room.ts:121·262` | "윗면이 없는 가구 = TV" | `look: 'tv'`로 |
| `render/room.ts:153–154` | 할아버지가 보는 쪽과 앉은 높이 | `rot`으로 돌리고 `center.y − 1.05`만큼 올림(거실은 0) |
| `render/room.ts:67·84–85·97–98·128–134` | 책장·TV 받침·서랍·쿠션의 무늬 높이 | 그대로. 높이가 다른 가구를 만드는 단계에서 |
| `Stage.ts:67·233`, `Game.ts:306`, `meshes.ts:363` | 원점이 방 한가운데, 그림자 ±9, id로 찾는 모양 캐시 | 그대로. "방의 규칙"을 RD-7이 검사 |
| `Screens.ts:15–23` | 결과 문구 7개에 촛불·할아버지·TV 버튼 | 그대로. 6단계에서 소품 데이터로 옮김 |

## 바뀌는 기존 기준
| 기존 기준 | 지금 | 이 명세 |
|---|---|---|
| [m1-prototype.md](m1-prototype.md) AC-7 | 부품·목표 id로 분기 금지 | 소품 이름(`candle` `grandpa` `tv_button`)으로도 금지 |
| [art-pass.md](art-pass.md) 10절 `art.props` | 세 이름이 형식에 박힘 | 이름 → 낱말. 거실의 이름과 값은 그대로 |

## 가짜 방과 전후 비교
- **가짜 방** `tests/helpers/tiny-room.ts`: 6×5 m(x ±3, z ±2.5), 거실보다 낮은 벽과 높이 제한, 장식 없음. 소품은 단추 `bell` → 잠든 사람 `guard` → 불꽃 `lamp`라서 이름도 순서도 거실과 다릅니다. 거실의 이름이나 좌표가 코드에 남아 있으면 여기서 실패합니다. 뒤의 방에는 불꽃이나 잠든 사람이 없을 수 있으므로, 소품이 `bell` 하나뿐인 변형도 둡니다.
- **보는 곳**: 데이터 규칙·배치·벽·판정은 `tests/sim/room.test.ts`(새), 걷기·구경 자리·색종이·해제는 `tests/render/room.test.ts`(새), 실제 `Stage`와 `Game`은 `tests/visual.spec.ts`입니다. 하네스는 `visual.spec.ts`와 `play.spec.ts`만 돌리므로 새 spec 파일은 만들지 않습니다.
- **전후 비교**: 새 방 파일을 import하지 않게 쓴 스크립트 둘(작동 결과, 그림)을 `<기준>`의 사본과 바꾼 코드에서 똑같이 돌립니다. 그림은 각자의 폴더에서 띄운 서버로 찍습니다. 켜져 있는 다른 폴더의 서버를 쓰면 같은 코드를 두 번 찍고 통과합니다.

## 수용 기준 (테스트 이름이나 expect 메시지에 번호를 넣음)
- [ ] RD-1 하네스 4개(`npm run build`, `npm run verify:visual`, `npm run test:sim`, `npm run test:play`)가 통과하고 console error·pageerror가 0입니다.
- [ ] RD-2 결과 그대로: `git diff --quiet <기준> -- tests/fixtures`의 종료 코드가 0입니다. `tests/fixtures`의 배치(해법, 개입, 끊긴 연쇄, 약한 배치)를 모두 돌려 hash, 이유, 성공 틱, 끝 틱, 단계 수를 적은 파일이 `<기준>`에서 만든 것과 `cmp`로 같습니다. 이유 7가지가 모두 들어 있어야 하고, 빠진 것은 비교 스크립트에 배치를 더해 채웁니다.
- [ ] RD-3 기존 테스트 그대로: `git diff <기준> -- tests`에서 기존 테스트의 바뀐 줄은 맨 위 제목 주석, import와 거기서 값을 꺼내는 줄, 늘어난 인자, `balance.test.ts:20`의 형식 표시, `purity.test.ts`의 금지 목록뿐이고 기댓값은 그대로입니다. 새 검사를 더하는 것은 괜찮습니다.
- [ ] RD-4 화면 그대로: 따로 만든 `Stage`로 목표마다 처음 모습(목표 표시를 켠 채), 소품을 모두 켠 모습, 클립 화면을 찍은 그림 9장과 목표물의 화면 좌표가 `<기준>`의 것과 `cmp`로 같습니다. `<기준>`에서 두 번 찍은 그림부터 다르면, 그 차이(`tests/helpers/clip.ts`의 `changedShare`)를 넘지 않아야 합니다.
- [ ] RD-5 거실 값은 한 곳에만: `livingRoom`을 import하는 `src` 파일은 `src/sim/data/goals.ts`뿐입니다(`tests/sim/purity.test.ts`가 확인).
- [ ] RD-6 이름으로 나누지 않기(`tests/sim/purity.test.ts`): `ID_BRANCH`에 `candle`, `grandpa`, `tv_button`이 들어 있고 걸리는 줄이 0입니다. `ID_BRANCH`는 비교문만 잡으므로, `src`에서 `props.grandpa`나 `nodes.tv`처럼 이름으로 꺼내는 줄과 `run.ts`·`Stage.ts`에 남은 세 낱말도 0입니다.
- [ ] RD-7 방 데이터 규칙: 모든 목표의 방과 가짜 방에서 `target`이 방에 있고, "방의 규칙"을 지키고, `mark`와 `view`가 방 안이고, 시작·시작 화면·구경 자리가 넷씩 방 안에서 가구·금지 구역·서로와 겹치지 않고, `tv` 모양 소품이 있으면 `tv` 모양 가구가 하나 있습니다.
- [ ] RD-8 가짜 방의 배치·벽·걷기: 방 밖, 겹침, 금지 구역, 높이 초과가 거부됩니다. 탁자 위에는 탁자 높이로, 거실의 커피 테이블이 있던 자리에는 바닥에 놓입니다. 네 벽으로 던진 공이 방을 나가지 않습니다. 걷는 사람은 가짜 방의 벽과 가구에서 멈추고, 구경 자리 넷은 방 안에서 겹치지 않고, 앉은 색종이는 모두 가짜 방의 바닥이나 가구 위에 있습니다.
- [ ] RD-9 가짜 방의 판정: 이유 7가지가 모두 나오고, 이벤트의 `prop`이 가짜 방의 이름이고, 같은 작동을 두 번 돌린 hash가 같습니다. 소품이 단추 하나뿐인 방에서는 선풍기와 오리가 작동해도 오류 없이 끝나고 `button`으로 성공합니다.
- [ ] RD-10 가짜 방의 `Stage`(`tests/visual.spec.ts`): 소품이 가짜 방에 적힌 자리와 방향으로 그려집니다(`tests/render/room.test.ts`). 거실의 소품을 모두 켠 채 가짜 방으로 바꾸면 소품 셋이 모두 처음 낱말이고 입자가 0입니다. 소품마다 `targetPoint()`가 가짜 방의 `view[0]`을 `project()`한 점과 같고, `roomBounds()`가 캔버스 안에서 높이의 80% 넘게 차지하고, `setProps`를 따라 낱말이 바뀌고, 터뜨린 색종이가 가짜 방 안에 앉습니다. 거실로 돌아오면 장면의 `flame` 노드가 하나이고, 같은 방의 다른 목표로 바꿔도 그 노드가 그대로입니다. 소품이 단추 하나뿐인 방으로 바꾼 뒤 `update`·`setProps`·`stopRun`을 불러도 오류가 없고 `art.props`에는 `tv`만 있습니다.
- [ ] RD-11 쌓이지 않음(`tests/visual.spec.ts`): 두 방을 오가며 방마다 소품을 모두 끈 그림과 켠 그림을 그린 뒤 `renderer.info.memory`를 읽습니다(지오메트리는 처음 그려질 때 세어짐). 처음 두 번 왕복은 버리고, 그 뒤 다섯 번 왕복하는 동안 방마다 geometries와 textures가 그대로입니다. 해제를 빼면 실패합니다. 재질은 여기에 세어지지 않으므로 `tests/render/room.test.ts`에서 봅니다. 방을 두 번 만들어 둘에 똑같이 든 객체(공유)는 `dispose`가 불리지 않고, 나머지는 모두 불립니다.
- [ ] RD-12 지킨 것: `git diff --quiet <기준> -- src/input src/core package.json package-lock.json`의 종료 코드가 0입니다. 코드 파일의 주석은 맨 위 한 줄뿐이고, `src/sim`은 three·DOM·`Math.random`·삼각함수를 쓰지 않고, 새 색이 없습니다.
- [ ] RD-13 가짜 방의 `Game`(`tests/visual.spec.ts`): 시작 화면이 뜬 뒤 페이지 안에서 `GOALS[0]`을 단추 하나뿐인 가짜 방의 목표로 바꾸고 `1`을 눌러 시작합니다. P1이 그 방의 `spawns[0]`에 서고, 걸어가면 그 방의 벽에서 멈추고, `roomBounds`가 화면 안이고, 작동하면 결과 화면까지 가서 성공하고, 그동안 `Zzz`가 보이지 않고, console error·pageerror가 0입니다. 소품의 처음 상태는 새 목표의 방으로 만듭니다(코드 확인).

## 변경 예상 파일
- 새로: `src/sim/data/livingRoom.ts`, `tests/helpers/tiny-room.ts`, `tests/sim/room.test.ts`, `tests/render/room.test.ts`
- 수정: `src/sim/data/{room,goals}.ts`, `src/sim/{layout,run}.ts`, `src/game/{characters,spectators,Game}.ts`, `src/render/{room,Stage,effects,meshes}.ts`, `tests/visual.spec.ts`
- RD-3의 범위에서만: `tests/render/{props,shapes,spectators,spots}.test.ts`, `tests/sim/{purity,cat,balance,rescue}.test.ts`, `tests/game/guide.test.ts`, `tests/helpers/clip.ts`
- 문서: `m2-plan.md`(5단계를 5a·5b로), `m2-progress.md`, `README.md`의 문서 목록

## 구현하면서 확인한 것
- 같은 커밋에서 두 번 찍은 그림은 바이트까지 같습니다(그림 21장과 좌표 파일).
- 테스트 페이지 안에서 `import('/src/render/Stage.ts')`가 됩니다. 게임이 쓰는 것과 같은 `goals.ts`는, 브라우저가 내려받은 주소 그대로 import하면 얻을 수 있습니다(RD-13).

## 확인 필요
- 가구 무늬의 높이가 가짜 방의 가구에서 어색하지 않은지. 테스트에는 상관없고, 주방 가구를 그릴 때 봅니다.
