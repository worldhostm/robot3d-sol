import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import { FilesController } from './files.controller';
import { R2Storage, StubStorage } from './r2.storage';
import { STORAGE } from './storage.port';

@Global()
@Module({
  controllers: [FilesController],
  providers: [
    {
      provide: STORAGE,
      inject: [ENV],
      useFactory: (env: Env) =>
        env.R2_BUCKET
          ? new R2Storage({ accountId: env.R2_ACCOUNT_ID!, accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY!, bucket: env.R2_BUCKET, cdnBaseUrl: env.CDN_BASE_URL })
          : new StubStorage(`http://localhost:${env.PORT}`),
    },
  ],
  exports: [STORAGE],
})
export class FilesModule {}
