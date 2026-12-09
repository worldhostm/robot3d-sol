import { Body, Controller, Inject, Post } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ZodValidationPipe } from 'nestjs-zod';
import { presignSchema, type PresignInput } from '@robolens/shared';
import { Auth } from '../auth/auth.guard';
import { CurrentPrincipal } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ENV, type Env } from '../config/env';
import { forbidden, validation } from '../common/errors/domain.error';
import { FILE_RULES, STORAGE, type StoragePort } from './storage.port';

@Auth('user')
@Controller('files')
export class FilesController {
  constructor(@Inject(STORAGE) private readonly storage: StoragePort, @Inject(ENV) private readonly env: Env) {}

  /** 업로드 presign. 키는 서버가 만든다(접두사·uuid·정리한 파일명). */
  @Post('presign')
  async presign(@CurrentPrincipal() p: Principal, @Body(new ZodValidationPipe(presignSchema)) body: PresignInput) {
    const rule = FILE_RULES[body.kind];
    if (rule.platformAdminOnly && !(p.kind === 'user' && p.isPlatformAdmin)) throw forbidden('플랫폼 관리자만 올릴 수 있어요');
    if (!rule.mimes.includes(body.contentType)) throw validation('허용되지 않는 파일 형식이에요', { allowed: rule.mimes });
    if (body.sizeBytes > rule.maxBytes) throw validation('파일이 너무 커요', { maxBytes: rule.maxBytes });
    const safeName = body.fileName.replace(/[^\w.\-가-힣]+/g, '_').slice(0, 120);
    const key = `${rule.prefix}/${randomUUID()}/${safeName}`;
    return this.storage.presignUpload({ key, contentType: body.contentType, maxBytes: rule.maxBytes, isPublic: rule.isPublic, expiresSec: this.env.SIGNED_URL_TTL_SEC });
  }
}
