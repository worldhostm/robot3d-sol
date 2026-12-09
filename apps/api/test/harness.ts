import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/main';
import { PrismaService } from '../src/prisma/prisma.service';
import { hashPassword } from '../src/auth/password';

export interface Session {
  token: string;
  cookie: string;
  user: { id: string; email: string; name: string; isPlatformAdmin: boolean };
}

export class Harness {
  app!: INestApplication;
  prisma!: PrismaService;
  private seq = 0;

  async start() {
    const { app } = await createApp();
    await app.init();
    this.app = app;
    this.prisma = app.get(PrismaService);
    return this;
  }

  async stop() {
    await this.app.close();
  }

  get http() {
    return request(this.app.getHttpServer());
  }

  /** 테이블 비우기 (FK 순서 무관, TRUNCATE CASCADE) */
  async reset() {
    const tables = await this.prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    if (tables.length) await this.prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
  }

  uniqueEmail(prefix = 'u') {
    return `${prefix}${++this.seq}-${Date.now()}@test.local`;
  }

  async signup(overrides: { email?: string; password?: string; name?: string } = {}): Promise<Session> {
    const body = { email: overrides.email ?? this.uniqueEmail(), password: overrides.password ?? 'password-1234!', name: overrides.name ?? '테스터' };
    const res = await this.http.post('/api/v1/auth/signup').send(body).expect(201);
    return { token: res.body.accessToken, cookie: cookieOf(res), user: res.body.user };
  }

  async login(email: string, password = 'password-1234!'): Promise<Session> {
    const res = await this.http.post('/api/v1/auth/login').send({ email, password }).expect(200);
    return { token: res.body.accessToken, cookie: cookieOf(res), user: res.body.user };
  }

  /** 플랫폼 관리자: DB 플래그를 직접 켠 뒤 로그인 */
  async platformAdmin(): Promise<Session> {
    const email = this.uniqueEmail('pa');
    await this.prisma.user.create({ data: { email, name: '플랫폼 관리자', passwordHash: await hashPassword('password-1234!'), isPlatformAdmin: true } });
    return this.login(email);
  }

  async createOrg(s: Session, slug = `org-${Date.now()}-${++this.seq}`) {
    const res = await this.http.post('/api/v1/orgs').set(auth(s)).send({ name: `조직 ${slug}`, slug }).expect(201);
    return res.body as { id: string; slug: string; name: string };
  }

  /** 초대 → 수락으로 역할 부여 */
  async addMember(admin: Session, orgId: string, member: Session, role: 'VIEWER' | 'MAINTAINER' | 'ORG_ADMIN') {
    const inv = await this.http.post(`/api/v1/orgs/${orgId}/invites`).set(auth(admin)).send({ email: member.user.email, role }).expect(201);
    const token = String(inv.body.inviteUrl).split('/invite/')[1];
    await this.http.post(`/api/v1/invites/${token}/accept`).set(auth(member)).expect(200);
  }
}

export const auth = (s: Session) => ({ Authorization: `Bearer ${s.token}` });

export function cookieOf(res: request.Response, name = 'rl_refresh'): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const hit = list.find((c) => c.startsWith(`${name}=`));
  return hit ? hit.split(';')[0] : '';
}
