import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { PresignResult, StoragePort } from './storage.port';

/** Cloudflare R2 (S3 호환). 공개 키는 CDN URL, 비공개는 서명 URL(기본 15분) */
export class R2Storage implements StoragePort {
  private readonly client: S3Client;
  constructor(private readonly cfg: { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string; cdnBaseUrl?: string }) {
    this.client = new S3Client({ region: 'auto', endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`, credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey } });
  }
  async presignUpload(p: { key: string; contentType: string; maxBytes: number; isPublic: boolean; expiresSec: number }): Promise<PresignResult> {
    const cmd = new PutObjectCommand({ Bucket: this.cfg.bucket, Key: p.key, ContentType: p.contentType });
    const uploadUrl = await getSignedUrl(this.client, cmd, { expiresIn: p.expiresSec });
    return { key: p.key, uploadUrl, method: 'PUT', headers: { 'Content-Type': p.contentType }, expiresAt: new Date(Date.now() + p.expiresSec * 1000), publicUrl: p.isPublic ? this.publicUrl(p.key) : null };
  }
  async presignDownload(key: string, expiresSec: number) {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.cfg.bucket, Key: key }), { expiresIn: expiresSec });
  }
  publicUrl(key: string) {
    return this.cfg.cdnBaseUrl ? `${this.cfg.cdnBaseUrl}/${key}` : null;
  }
}

/** local/test: 실제 저장소 없이 흐름만 검증 */
export class StubStorage implements StoragePort {
  constructor(private readonly base = 'http://localhost:4100') {}
  async presignUpload(p: { key: string; contentType: string; isPublic: boolean; expiresSec: number }): Promise<PresignResult> {
    return { key: p.key, uploadUrl: `${this.base}/__stub-upload/${encodeURIComponent(p.key)}`, method: 'PUT', headers: { 'Content-Type': p.contentType }, expiresAt: new Date(Date.now() + p.expiresSec * 1000), publicUrl: p.isPublic ? this.publicUrl(p.key) : null };
  }
  async presignDownload(key: string) {
    return `${this.base}/__stub-download/${encodeURIComponent(key)}`;
  }
  publicUrl(key: string) {
    return `${this.base}/__stub/${key}`;
  }
}
