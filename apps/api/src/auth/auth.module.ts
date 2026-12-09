import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';
import { ApiKeyService } from './api-key.service';
import { AuthGuard } from './auth.guard';
import { OrgMemberGuard } from './org-member.guard';

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, TokenService, ApiKeyService, AuthGuard, OrgMemberGuard],
  exports: [TokenService, ApiKeyService, AuthGuard, OrgMemberGuard],
})
export class AuthModule {}
