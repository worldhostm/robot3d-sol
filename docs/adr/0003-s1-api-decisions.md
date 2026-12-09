# ADR-0003 1단계 S1 API 구현 결정

- 날짜: 2026-12-09 · 상태: 확정 · 결정자: 개발 책임자
- 관련: 개발 기획 및 구현 계획서 5장 데이터 모델, 6.9 권한, 7.1 엔드포인트, 11장 보안, 13.2 S1

## 결정 사항

| 항목 | 결정 | 이유 |
| --- | --- | --- |
| 비밀번호 해시 | 계획서의 argon2id 대신 Node 내장 `crypto.scrypt`(N=2^15, r=8, p=1, 16바이트 salt, 형식 `scrypt$N$r$p$salt$hash`) | 네이티브 애드온(`argon2`) 빌드 없이 Alpine 컨테이너·CI에서 동작. 파라미터를 문자열에 담아 뒤에 바꿀 수 있고, 추후 argon2id 전환 시 접두사로 구분해 재해시 가능. 로그인 실패 시에도 `DUMMY_HASH` 검증으로 시간 차이를 줄인다 |
| 토큰 | 액세스 JWT 15분(HS256) + 리프레시 쿠키 `rl_refresh` 14일, `httpOnly`·`SameSite=Lax`·경로 `/api/v1/auth`. 리프레시는 매번 회전하며 폐기된 토큰 재사용이 보이면 같은 family 전체 폐기 | 11.1 토큰 탈취 대응. 쿠키 경로를 좁혀 다른 API 호출에 쿠키가 실리지 않게 |
| 쿠키 변경 엔드포인트 | `refresh`·`logout`은 `Origin` 헤더가 있으면 `WEB_ORIGIN`과 일치해야 한다 | CSRF 보완(SameSite 만으로는 브라우저 편차) |
| 조직 권한 모델 | `OrgMemberGuard`가 `:orgId` 경로에서 소속·최소 역할을 검사. 비소속은 403이 아니라 **404** | 6.9 조직 존재 노출 방지 |
| 플랫폼 관리자의 조직 접근 | 조직 라우트는 `GET`만 허용하고 `platform_admin.read` 감사 로그 기록. 쓰기는 소속원이 아니면 404 | 지원 목적 열람은 필요하지만 고객 데이터 변경은 조직 관리자 책임 |
| API 키 | `rl_` 접두사 + 48바이트, sha256 해시만 저장, 생성 응답에 1회만 노출. 조직 라우트에서 MAINTAINER 이하 작업만 허용 | 사용량 적재(S4) 전용. 키로 멤버·설정을 바꾸지 못하게 |
| 공개 라우트의 principal | `@Public()` 라우트도 Bearer 가 있으면 principal 을 해석한다 | ORG 가시성 부품·로봇을 소속원에게는 보여 주되(`canSee`), 외부에는 404 |
| 입력 검증 | zod 4 스키마를 `packages/shared/api-schemas.ts` 에 두고 API(`nestjs-zod` ZodValidationPipe)와 웹 폼이 공유. 숫자 사양 키는 `SPEC_NUM_KEYS` 고정 enum | 범위 필터·정렬 인덱스를 위해 키를 자유 문자열로 두지 않음 |
| 오류 응답 | `{ error: { code, message, details?, retryable }, requestId }`. 코드·HTTP 상태 매핑은 shared `ERROR_CODES` | 웹·엑셀 임포트·워커가 같은 코드 표를 쓴다 |
| 부분 유니크 인덱스 | `part_unit(robot_unit_id, assembly_node_id) WHERE removed_at IS NULL` 을 마이그레이션 SQL 로 직접 추가 | Prisma 스키마가 부분 인덱스를 표현하지 못함. S4 `POSITION_OCCUPIED` 의 근거 |
| 분류 트리 | `path` 문자열("엔드이펙터 > 그리퍼 > 평행형")+`depth` 물리화, 이름 변경 시 자손 경로 갱신, **이동은 미지원** | 질의 단순화. 이동은 재부모화 비용 대비 요구가 없음 |
| 스토리지 | `STORAGE` 포트 뒤에 R2(S3 presign)와 `StubStorage`. `R2_BUCKET` 이 비면 스텁(로컬·테스트), production 에서는 env 검증이 거부 | 로컬·CI 에서 외부 의존 없이 presign 흐름을 테스트 |
| shared 패키지 빌드 | ESM(`dist/esm`) + CJS(`dist/cjs`) 이중 빌드, `exports` 조건부 | Nest/ts-node 가 CommonJS 라서 `require` 진입점이 필요 |
| 포트 | API 4100, Postgres 5435 | 4000·5432~5434는 같은 개발 환경의 다른 프로젝트가 사용 |
| 통합 테스트 | vitest `integration` 프로젝트. globalSetup 이 Testcontainers Postgres 를 띄우고 `prisma migrate deploy`; `TEST_DATABASE_URL` 이 있으면 그 DB 사용(CI 서비스 컨테이너). 파일 간 병렬 실행 끔 | 각 스펙이 `TRUNCATE` 로 시작하므로 DB 하나를 공유하면 순차 실행이어야 함 |

## S1 완료 기준 확인 (2026-12-09)

- 권한 테스트: `test/rbac.int.spec.ts`·`orgs.int.spec.ts` (비소속 404, 역할 사다리, 마지막 ORG_ADMIN 보호, /admin 403, 플랫폼 관리자 읽기 감사)
- 관리자 부품 60종 등록: `test/catalog.int.spec.ts` "S1 gate" (60건 생성 → 커서 페이지네이션 50+10, 검색, 분류 필터)
- 통합 26건·단위 6건 통과, 시드로 부품 26종·로봇 모델 1종(게시 v1, 노드 40)·실물 1대(부품 27) 적재

## 미룬 것

- 이메일 발송 실제 공급자(Resend) 연동 검증 — 어댑터만 작성, 스테이징에서 확인
- 레이트 리밋 세분화(로그인 IP 기준 등) — 전역 600/분만 적용
- 로봇 모델 버전·GLB·매니페스트 API — S2(워커)·S3(매핑)
