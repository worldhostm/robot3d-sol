# RoboLens (코드명 robolens)

로봇·부품을 브라우저에서 3D로 탐색하고, 부품을 누르면 카탈로그 정보와 실물(시리얼) 상태를 보여주는 서비스.

- 기준 문서: `docs/로봇·부품 3D 탐색 서비스 기획서.md`, `docs/로봇·부품 3D 탐색 서비스 개발 기획 및 구현 계획서.md`
- 결정 기록: `docs/adr/`

## 구조

```
apps/web          Next.js 15.5 사용자 웹 (+ /proto 0단계 데모)
apps/api          NestJS 11 API (Prisma 6 · PostgreSQL) — Auth·조직·초대·RBAC·카탈로그·파일 presign
packages/shared   매니페스트 스키마 · 선택 드릴다운 · 분해 변환 · 잔여 수명 · URL 상태 코덱 · API 요청 스키마·enum·오류 코드 (순수 함수, ESM+CJS)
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

### API (1단계 S1)

```bash
pnpm db:up                                   # PostgreSQL (localhost:5435)
cp apps/api/.env.example apps/api/.env       # JWT 시크릿 등 채우기
pnpm --filter @robolens/api prisma:generate
pnpm db:migrate                              # prisma migrate dev
pnpm db:seed                                 # 플랫폼 관리자·데모 조직·부품 26종·로봇 모델·실물 1대 (fixtures 필요)
pnpm --filter @robolens/api dev              # http://localhost:4100/api/v1 · Swagger http://localhost:4100/api/docs
pnpm --filter @robolens/api test:integration # Testcontainers Postgres (Docker 필요) 또는 TEST_DATABASE_URL
```

시드 계정 (비밀번호는 `.env.example` 참고): 플랫폼 관리자 `admin@robolens.local`, 데모 조직 `demo-factory` 의 `admin@demo.local`(ORG_ADMIN) · `maint@demo.local`(MAINTAINER) · `viewer@demo.local`(VIEWER).

| 영역 | 경로 | 권한 |
| --- | --- | --- |
| 인증 | `POST /auth/signup` `/auth/login` `/auth/refresh` `/auth/logout`, `GET/PATCH /me` | 공개 / 사용자 |
| 조직 | `POST /orgs`, `GET /orgs/me`, `GET/PATCH /orgs/:orgId/settings`, `…/invites`, `…/members`, `…/api-keys`, `POST /invites/:token/accept` | 조직 역할 (VIEWER < MAINTAINER < ORG_ADMIN) |
| 카탈로그 관리 | `/admin/categories` `/admin/parts` (+ `/documents` `/compat`) `/admin/models` | 플랫폼 관리자 |
| 공개 카탈로그 | `GET /categories`, `/parts/:partNumber`, `/parts/:partNumber/robots`, `/robot-models`, `/robot-models/:slug`, `/documents/:id/url` | 공개 (ORG 가시성은 소속원·플랫폼 관리자) |
| 파일 | `POST /files/presign` | 사용자 (문서는 플랫폼 관리자) |
