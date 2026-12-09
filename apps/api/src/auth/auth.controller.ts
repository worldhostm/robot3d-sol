import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from 'nestjs-zod';
import { z } from 'zod';
import { loginSchema, signupSchema, updateMeSchema, type LoginInput, type SignupInput } from '@robolens/shared';
import { AuthService, publicUser } from './auth.service';
import { Auth, Public } from './auth.guard';
import { CurrentUserId } from './decorators';
import { PrismaService } from '../prisma/prisma.service';
import { DomainError, notFound } from '../common/errors/domain.error';

export const REFRESH_COOKIE = 'rl_refresh';

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly prisma: PrismaService) {}

  @Public()
  @Post('auth/signup')
  async signup(@Body(new ZodValidationPipe(signupSchema)) body: SignupInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.signup(body, req.header('user-agent')?.slice(0, 120));
    res.cookie(REFRESH_COOKIE, r.refresh.raw, this.auth.cookieOptions(r.refresh.expiresAt));
    return { accessToken: r.accessToken, user: r.user };
  }

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  async login(@Body(new ZodValidationPipe(loginSchema)) body: LoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.login(body, req.header('user-agent')?.slice(0, 120));
    res.cookie(REFRESH_COOKIE, r.refresh.raw, this.auth.cookieOptions(r.refresh.expiresAt));
    return { accessToken: r.accessToken, user: r.user };
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertOrigin(req);
    const raw = readCookie(req, REFRESH_COOKIE);
    if (!raw) throw new DomainError('AUTH_REQUIRED', '다시 로그인해 주세요');
    const r = await this.auth.refresh(raw);
    res.cookie(REFRESH_COOKIE, r.refresh.raw, this.auth.cookieOptions(r.refresh.expiresAt));
    return { accessToken: r.accessToken, user: r.user };
  }

  @Public()
  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertOrigin(req);
    await this.auth.logout(readCookie(req, REFRESH_COOKIE));
    res.clearCookie(REFRESH_COOKIE, { ...this.auth.cookieOptions(new Date(0)), expires: undefined });
  }

  @Auth('user')
  @Get('me')
  async me(@CurrentUserId() userId: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { memberships: { include: { org: { select: { id: true, name: true, slug: true } } } } },
    });
    if (!u || u.deletedAt) throw notFound('사용자');
    return { ...publicUser(u), memberships: u.memberships.map((m) => ({ role: m.role, org: m.org })) };
  }

  @Auth('user')
  @Patch('me')
  async patchMe(@CurrentUserId() userId: string, @Body(new ZodValidationPipe(updateMeSchema)) body: z.infer<typeof updateMeSchema>) {
    const u = await this.prisma.user.update({ where: { id: userId }, data: { ...(body.name !== undefined ? { name: body.name } : {}) } });
    return publicUser(u);
  }

  /** 11.1: 쿠키 변경 엔드포인트는 Origin 검증 */
  private assertOrigin(req: Request) {
    const origin = req.header('origin');
    if (!origin) return;
    if (!this.auth.allowedOrigins().includes(origin)) throw new DomainError('FORBIDDEN', '허용되지 않은 출처예요');
  }
}

export function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}
