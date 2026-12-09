/**
 * 통합 테스트 전역 셋업: Postgres 컨테이너 1개를 띄우고 마이그레이션을 적용한다.
 * 여기서 설정한 환경 변수는 워커 프로세스로 전달된다 (vitest globalSetup).
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

let container: StartedPostgreSqlContainer | undefined;

export async function setup() {
  if (process.env.TEST_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  } else {
    container = await new PostgreSqlContainer('postgres:16-alpine').withDatabase('robolens_test').start();
    process.env.DATABASE_URL = container.getConnectionUri();
  }
  execSync('pnpm exec prisma migrate deploy', { cwd: path.resolve(__dirname, '..'), stdio: 'inherit', env: { ...process.env } });

  process.env.APP_ENV = 'test';
  process.env.NODE_ENV = 'test';
  process.env.PORT = '0';
  process.env.JWT_ACCESS_SECRET = 'test-access-secret-test-access-secret';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-test-refresh-secret';
  process.env.WEB_ORIGIN = 'http://localhost:3100';
  process.env.WEB_BASE_URL = 'http://localhost:3100';
  process.env.MAIL_PROVIDER = 'console';
  process.env.SIGNED_URL_TTL_SEC = '900';
  delete process.env.R2_BUCKET;
}

export async function teardown() {
  await container?.stop();
}
