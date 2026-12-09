import { ROLE_RANK, type OrgRole } from '@robolens/shared';

export type Principal =
  | { kind: 'user'; userId: string; email: string; isPlatformAdmin: boolean }
  | { kind: 'apiKey'; apiKeyId: string; orgId: string; scopes: string[] };

export type PrincipalKind = Principal['kind'];

export interface MemberContext {
  orgId: string;
  userId: string;
  role: OrgRole;
  /** 플랫폼 관리자가 지원 목적으로 읽는 경우 */
  viaPlatformAdmin: boolean;
}

export { ROLE_RANK };

/** 멱등 키 범위 */
export function principalScope(p: Principal, member?: MemberContext): string {
  if (member) return `org:${member.orgId}:user:${member.userId}`;
  return p.kind === 'user' ? `user:${p.userId}` : `apikey:${p.apiKeyId}`;
}
