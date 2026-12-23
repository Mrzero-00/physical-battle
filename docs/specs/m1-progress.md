# M1 진행 상황 (2026-12-23, 루프 run 20261223021932-d1bd4d, 반복 1 진행 중)

## 완료
- 명세 승인안: `docs/specs/m1-prototype.md`
- 시뮬레이션 코어 (`src/sim/`): 결정론 Rapier 로더, 15° 상수 회전표(`YAW_QUATS`), 해시, 배치 검증(정규 순서·높이 제한·validateLayout), 실행기 `run.ts`(장치, 원인 기반 연쇄, 판정 이유, 별, 끊긴 지점)
- 데이터 (`src/sim/data/`): 부품 11종, 포즈 2종, 가구 6그룹, 목표 3개
- 의존성: rapier3d-deterministic-compat 0.21.0, vitest 5.1.2 (rapier 버전은 아직 `^` → AC-1에 따라 고정 필요)

## 검증된 해법 (시뮬레이션으로 성공 확인)
| 목표 | 배치 (x, z, rot) | 결과 |
|---|---|---|
| candle_out | fan(2.5,-2,r4) 또는 fan(2.25,-2.25,r3) | ★1 wind ~7초 |
| candle_out | domino_set(-2.25,-2,r0) + domino_set(-0.5,-2,r0) + pillar 몸 P1(0.75,-2,r0) + fan(2.25,-2,r3) | ★3 wind 4단계 4.5초 |
| wake_grandpa | spring_pad(-0.25,0.75~1.0,r0) | ★1~2 (자동차가 날아가 착지) |
| tv_on | plank(-3.75,2.75,r23) 등 | ★1 button ~4초 |

## 남은 일
1. candle_out에 바람이 아닌 해법(tilt/flame) 찾기. 스프링 발사안은 실패. 공이 z=-2.0 줄을 따라 +x로 굴러감
2. wake_grandpa 두 번째 해법(plank r21 + 오리, 대각선 경로) 확인, judge 시나리오(touch·impact·squeak)
3. `tests/fixtures/m1-solutions.ts`, `tests/sim/*.test.ts`(AC-5~15), `vitest.config.ts`
4. 게임 레이어: 입력(키보드 2분할·패드), 빌드(고스트·놓기/집기·굳히기), 흐름·세션, 테스트 훅·진단
5. 렌더(디오라마 카메라·메시·이펙트), UI(DOM 화면), 오디오(합성 6종), 템플릿 제거
6. Playwright: 설정 정리, visual 갱신, play.spec.ts(AC-16~27), README, 하네스에 sim·play 등록
7. 검수(ax-verifier 역할) → `ax.cjs loop record`
