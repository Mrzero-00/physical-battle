# 그래픽 패스 진행 상황

- 명세: `docs/specs/art-pass.md` (AP-1~17), 루프 실행: `20261223045139-5c06ed`

## 끝난 것

- `src/render/`: `palette`, `meshes`, `room`, `character`, `effects` 새 모듈과 `Stage` 재작성
- 캐릭터: 젤리빈 몸, 안전모, 기분 5가지, 깜빡임, 굳은 포즈 2종의 얼굴
- 조명: 해를 왼쪽 앞으로 옮기고 보조광 추가
- 연출: 성공 색종이, 충돌 먼지, 촛불 연기
- 화면: 밝은 테마, 결과 카드 옆에 방 전체가 들어오는 카메라, 시작 화면의 두 캐릭터
- 구경 자리: 작동을 시작할 때 부품과 겹치지 않는 곳을 고름
- 테스트: `tests/render`(단위), `verify:visual`(지표·예산), `test:play`(반응·소품·연출·대비)

## 남은 것

1. `ax-verifier` 검수와 루프 기록
2. 사용자 플레이 리뷰: 귀여움·웃김·색 취향은 사람이 판단

비교용 이전 화면은 로컬 `artifacts/before-art/`에 있음(git 제외). 새 화면은 `artifacts/m1/`과 `artifacts/art/`.
