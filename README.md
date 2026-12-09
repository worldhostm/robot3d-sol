# RoboLens (코드명 robolens)

로봇·부품을 브라우저에서 3D로 탐색하고, 부품을 누르면 카탈로그 정보와 실물(시리얼) 상태를 보여주는 서비스.

- 기준 문서: `docs/로봇·부품 3D 탐색 서비스 기획서.md`, `docs/로봇·부품 3D 탐색 서비스 개발 기획 및 구현 계획서.md`
- 결정 기록: `docs/adr/`

## 구조

```
apps/web          Next.js 15.5 사용자 웹 (+ /proto 0단계 데모)
packages/shared   매니페스트 스키마 · 선택 드릴다운 · 분해 변환 · 잔여 수명 · URL 상태 코덱 (순수 함수)
packages/viewer   R3F 3D 뷰어 (<RobotViewer/>)
packages/config   tsconfig · eslint 공유 설정
fixtures          샘플 로봇 GLB·매니페스트·상태 JSON 생성기
infra             docker-compose (PostgreSQL 5435)
```

## 시작

```bash
pnpm install --frozen-lockfile
pnpm fixtures                 # fixtures/sample-arm/{low.glb,manifest.json,status.json} 생성
pnpm turbo lint typecheck test build
pnpm --filter @robolens/web dev   # http://localhost:3100/proto
pnpm --filter @robolens/web test:e2e
```
