import { Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import { OrgsController } from './orgs.controller';
import { OrgsService } from './orgs.service';
import { ConsoleMail, MAIL, ResendMail } from './mail.port';

@Module({
  controllers: [OrgsController],
  providers: [
    OrgsService,
    {
      provide: MAIL,
      inject: [ENV],
      useFactory: (env: Env) => (env.MAIL_PROVIDER === 'resend' ? new ResendMail(env.RESEND_API_KEY!, env.MAIL_FROM) : new ConsoleMail()),
    },
  ],
  exports: [OrgsService, MAIL],
})
export class OrgsModule {}
