import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { DomainError } from '../common/errors/domain.error';
import type { Principal } from './principal';

interface AccessClaims {
  sub: string;
  typ: 'access';
  email: string;
  pa: boolean;
}

/** 11.1: access JWT 15분 + refresh 14일(회전·family 재사용 탐지) */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  signAccess(user: { id: string; email: string; isPlatformAdmin: boolean }): string {
    const claims: AccessClaims = { sub: user.id, typ: 'access', email: user.email, pa: user.isPlatformAdmin };
    return this.jwt.sign(claims, { secret: this.env.JWT_ACCESS_SECRET, expiresIn: this.env.JWT_ACCESS_TTL as any });
  }

  verify(token: string): Principal | null {
    try {
      const c = this.jwt.verify<AccessClaims>(token, { secret: this.env.JWT_ACCESS_SECRET });
      if (c.typ !== 'access') return null;
      return { kind: 'user', userId: c.sub, email: c.email, isPlatformAdmin: !!c.pa };
    } catch {
      return null;
    }
  }

  private hash(t: string) {
    return createHash('sha256').update(t).digest('hex');
  }
  private refreshTtlMs() {
    const m = /^(\d+)([dhm])$/.exec(this.env.JWT_REFRESH_TTL);
    if (!m) return 14 * 86_400_000;
    const n = Number(m[1]);
    return m[2] === 'd' ? n * 86_400_000 : m[2] === 'h' ? n * 3_600_000 : n * 60_000;
  }

  async issueRefresh(userId: string, deviceLabel?: string, familyId?: string) {
    const raw = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + this.refreshTtlMs());
    const row = await this.prisma.refreshToken.create({
      data: { userId, tokenHash: this.hash(raw), familyId: familyId ?? randomUUID(), expiresAt, deviceLabel },
    });
    return { raw, expiresAt, id: row.id, familyId: row.familyId };
  }

  async rotateRefresh(raw: string) {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.hash(raw) }, include: { user: true } });
    if (!row) throw new DomainError('AUTH_REQUIRED', '다시 로그인해 주세요');
    if (row.revokedAt || row.replacedById) {
      // 재사용 탐지 → family 전체 폐기
      await this.prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new DomainError('AUTH_REQUIRED', '보안을 위해 다시 로그인해 주세요');
    }
    if (row.expiresAt < new Date() || row.user.deletedAt) throw new DomainError('AUTH_REQUIRED', '다시 로그인해 주세요');
    const next = await this.issueRefresh(row.userId, row.deviceLabel ?? undefined, row.familyId);
    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { replacedById: next.id, revokedAt: new Date() } });
    return { user: row.user, refresh: next };
  }

  async revokeRefresh(raw: string | undefined) {
    if (!raw) return;
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.hash(raw) } });
    if (row) await this.prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
