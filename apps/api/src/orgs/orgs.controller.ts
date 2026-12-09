import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { z } from 'zod';
import { apiKeyCreateSchema, inviteCreateSchema, memberRoleSchema, orgCreateSchema, orgSettingsSchema, type InviteCreateInput, type OrgCreateInput, type OrgSettingsInput } from '@robolens/shared';
import { Auth } from '../auth/auth.guard';
import { OrgMember } from '../auth/org-member.guard';
import { CurrentMember, CurrentUserId } from '../auth/decorators';
import type { MemberContext } from '../auth/principal';
import { OrgsService } from './orgs.service';

@Auth('user')
@Controller()
export class OrgsController {
  constructor(private readonly orgs: OrgsService) {}

  @Post('orgs')
  create(@CurrentUserId() userId: string, @Body(new ZodValidationPipe(orgCreateSchema)) body: OrgCreateInput) {
    return this.orgs.create(userId, body);
  }

  @Get('orgs/me')
  mine(@CurrentUserId() userId: string) {
    return this.orgs.myOrgs(userId);
  }

  @Post('invites/:token/accept')
  @HttpCode(200)
  accept(@CurrentUserId() userId: string, @Param('token') token: string) {
    return this.orgs.acceptInvite(userId, token);
  }

  // ---- 조직 범위 (:orgId) ----
  @Get('orgs/:orgId')
  @OrgMember('VIEWER')
  get(@CurrentMember() m: MemberContext) {
    return this.orgs.get(m.orgId);
  }

  @Get('orgs/:orgId/settings')
  @OrgMember('VIEWER')
  settings(@CurrentMember() m: MemberContext) {
    return this.orgs.get(m.orgId);
  }

  @Patch('orgs/:orgId/settings')
  @OrgMember('ORG_ADMIN')
  patchSettings(@CurrentMember() m: MemberContext, @Body(new ZodValidationPipe(orgSettingsSchema)) body: OrgSettingsInput) {
    return this.orgs.updateSettings(m, body);
  }

  @Post('orgs/:orgId/invites')
  @OrgMember('ORG_ADMIN')
  invite(@CurrentMember() m: MemberContext, @Body(new ZodValidationPipe(inviteCreateSchema)) body: InviteCreateInput) {
    return this.orgs.createInvite(m, body);
  }

  @Get('orgs/:orgId/invites')
  @OrgMember('ORG_ADMIN')
  invites(@CurrentMember() m: MemberContext) {
    return this.orgs.listInvites(m.orgId);
  }

  @Delete('orgs/:orgId/invites/:inviteId')
  @OrgMember('ORG_ADMIN')
  @HttpCode(204)
  revokeInvite(@CurrentMember() m: MemberContext, @Param('inviteId') inviteId: string) {
    return this.orgs.revokeInvite(m, inviteId);
  }

  @Get('orgs/:orgId/members')
  @OrgMember('VIEWER')
  members(@CurrentMember() m: MemberContext) {
    return this.orgs.listMembers(m.orgId);
  }

  @Patch('orgs/:orgId/members/:userId')
  @OrgMember('ORG_ADMIN')
  setRole(@CurrentMember() m: MemberContext, @Param('userId') userId: string, @Body(new ZodValidationPipe(memberRoleSchema)) body: z.infer<typeof memberRoleSchema>) {
    return this.orgs.setRole(m, userId, body.role);
  }

  @Delete('orgs/:orgId/members/:userId')
  @OrgMember('ORG_ADMIN')
  @HttpCode(204)
  remove(@CurrentMember() m: MemberContext, @Param('userId') userId: string) {
    return this.orgs.removeMember(m, userId);
  }

  @Post('orgs/:orgId/api-keys')
  @OrgMember('ORG_ADMIN')
  createKey(@CurrentMember() m: MemberContext, @Body(new ZodValidationPipe(apiKeyCreateSchema)) body: z.infer<typeof apiKeyCreateSchema>) {
    return this.orgs.createApiKey(m, body.label, body.scopes);
  }

  @Get('orgs/:orgId/api-keys')
  @OrgMember('ORG_ADMIN')
  keys(@CurrentMember() m: MemberContext) {
    return this.orgs.listApiKeys(m.orgId);
  }

  @Delete('orgs/:orgId/api-keys/:id')
  @OrgMember('ORG_ADMIN')
  @HttpCode(204)
  revokeKey(@CurrentMember() m: MemberContext, @Param('id') id: string) {
    return this.orgs.revokeApiKey(m, id);
  }
}
