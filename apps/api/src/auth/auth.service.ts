import { Inject, Injectable } from '@nestjs/common';
import type { CookieOptions } from 'express';
import type { User } from '@prisma/client';
import type { LoginInput, SignupInput } from '@robolens/shared';
import { ENV, type Env } from '../config/env';
import { PrismaService, isUniqueViolation } from '../prisma/prisma.service';
import { DomainError } from '../common/errors/domain.error';
import { TokenService } from './token.service';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password';

export function publicUser(u: User) {
  return { id: u.id, email: u.email, name: u.name, isPlatformAdmin: u.isPlatformAdmin, createdAt: u.createdAt };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async signup(input: SignupInput, deviceLabel?: string) {
    const passwordHash = await hashPassword(input.password);
    let user: User;
    try {
      user = await this.prisma.user.create({ data: { email: input.email, passwordHash, name: input.name } });
    } catch (e) {
      if (isUniqueViolation(e)) throw new DomainError('EMAIL_TAKEN', '이미 가입된 이메일이에요');
      throw e;
    }
    return this.session(user, deviceLabel);
  }

  async login(input: LoginInput, deviceLabel?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    // 계정 유무와 무관하게 같은 시간이 걸리게 한다
    const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok || user.deletedAt) throw new DomainError('INVALID_CREDENTIALS', '이메일 또는 비밀번호가 맞지 않아요');
    return this.session(user, deviceLabel);
  }

  private async session(user: User, deviceLabel?: string) {
    const refresh = await this.tokens.issueRefresh(user.id, deviceLabel);
    return { accessToken: this.tokens.signAccess(user), refresh, user: publicUser(user) };
  }

  async refresh(raw: string) {
    const r = await this.tokens.rotateRefresh(raw);
    return { accessToken: this.tokens.signAccess(r.user), refresh: r.refresh, user: publicUser(r.user) };
  }

  async logout(raw: string | undefined) {
    await this.tokens.revokeRefresh(raw);
  }

  cookieOptions(expires: Date): CookieOptions {
    const secure = this.env.APP_ENV !== 'local' && this.env.APP_ENV !== 'test';
    return { httpOnly: true, sameSite: 'lax', secure, path: '/api/v1/auth', expires };
  }

  allowedOrigins(): string[] {
    return [this.env.WEB_ORIGIN].filter(Boolean);
  }
}
