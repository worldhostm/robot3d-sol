import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { Principal } from './principal';

/** 11.1: `rl_` 접두 + 32바이트, 해시 저장, 조직 범위·스코프 */
@Injectable()
export class ApiKeyService {
  constructor(private readonly prisma: PrismaService) {}

  private hash(raw: string) {
    return createHash('sha256').update(raw).digest('hex');
  }

  generate(): { raw: string; prefix: string; hash: string } {
    const raw = `rl_${randomBytes(32).toString('base64url')}`;
    return { raw, prefix: raw.slice(0, 11), hash: this.hash(raw) };
  }

  async verify(raw: string): Promise<Principal | null> {
    const row = await this.prisma.apiKey.findUnique({ where: { keyHash: this.hash(raw) } });
    if (!row || row.revokedAt) return null;
    // last_used_at은 분 단위로만 갱신 (쓰기 폭주 방지)
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
      await this.prisma.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
    }
    return { kind: 'apiKey', apiKeyId: row.id, orgId: row.orgId, scopes: row.scopes };
  }
}
