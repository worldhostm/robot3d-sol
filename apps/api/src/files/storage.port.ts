import type { FileKind } from '@robolens/shared';

export interface PresignResult {
  key: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: Date;
  /** 공개 파일만. private는 null */
  publicUrl: string | null;
}

export interface StoragePort {
  presignUpload(p: { key: string; contentType: string; maxBytes: number; isPublic: boolean; expiresSec: number }): Promise<PresignResult>;
  presignDownload(key: string, expiresSec: number): Promise<string>;
  publicUrl(key: string): string | null;
}
export const STORAGE = Symbol('STORAGE');

/** 8.4·11.2: 공개/비공개 접두사 분리, MIME·용량 제한. 누가 올릴 수 있는지는 컨트롤러가 정한다. */
export const FILE_RULES: Record<FileKind, { prefix: string; isPublic: boolean; mimes: string[]; maxBytes: number; platformAdminOnly: boolean }> = {
  PART_DOCUMENT: { prefix: 'docs', isPublic: false, mimes: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'], maxBytes: 50 * 1024 * 1024, platformAdminOnly: true },
  PART_THUMB: { prefix: 'thumbs', isPublic: true, mimes: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 5 * 1024 * 1024, platformAdminOnly: true },
  MODEL_SOURCE: { prefix: 'uploads', isPublic: false, mimes: ['model/gltf-binary', 'model/gltf+json', 'application/step', 'application/octet-stream', 'model/step', 'application/x-step'], maxBytes: 500 * 1024 * 1024, platformAdminOnly: true },
  MAINTENANCE_PHOTO: { prefix: 'maint', isPublic: false, mimes: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 10 * 1024 * 1024, platformAdminOnly: false },
  IMPORT_FILE: { prefix: 'imports', isPublic: false, mimes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv'], maxBytes: 10 * 1024 * 1024, platformAdminOnly: false },
};
