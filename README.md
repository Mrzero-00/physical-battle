# 인간 장치 (가제, Human Contraption)

잡동사니와 자기 몸까지 부품으로 써서 '한 방' 연쇄 장치를 만들고, 작동 버튼을 누르는 순간을 함께 보는 3D 협동 물리 파티 게임 (1~4인 협동 + 혼자 하는 퍼즐 모드)

- 서비스 유형: custom
- 플랫폼: Steam(PC, Windows 우선·Steam Deck 대응 목표). 개발 중에는 웹 브라우저로 실행
- 스택: TypeScript + Vite + Three.js + Rapier 3D(결정론 빌드 검토) + Electron·Steam 연동
- 주요 사용자: 친구와 함께 웃고 싶은 캐주얼·파티 게이머, 스트리머, 연쇄 장치 퍼즐을 좋아하는 혼자 플레이어

## 실행

| 명령 | 하는 일 |
|---|---|
| `npm install` | 의존성 설치 |
| `npm run dev` | 개발 서버 (http://127.0.0.1:5188) |
| `npm run build` | 타입 검사 + 프로덕션 빌드 |
| `npm run verify:visual` | 화면 스모크 테스트 (처음 한 번 `npx playwright install chromium` 필요) |

## 문서

- 콘셉트 기획서: [docs/concept/human-contraption.md](docs/concept/human-contraption.md)

## AI 작업 방식
이 프로젝트는 AX AI 엔지니어링 킷으로 세팅되었습니다. 설정 한눈에 보기: `node .ax/bin/ax.cjs render --open` · 킷 설명: [.ax/README.md](.ax/README.md)

## 이전 버전

피지컬 배틀(미니게임 10종)은 `archive/v1` 태그에 보관되어 있습니다: `git checkout archive/v1`
