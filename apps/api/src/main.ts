import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json } from 'express';
import { AppModule } from './app.module';
import { ENV, type Env } from './config/env';
import { requestIdMiddleware } from './common/http/request-id.middleware';

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: false, bodyParser: false });
  const env = app.get<Env>(ENV);
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  app.use(json({ limit: '2mb' }));
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: [env.WEB_ORIGIN].filter(Boolean),
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id', 'If-None-Match'],
    exposedHeaders: ['X-Request-Id', 'ETag'],
  });
  app.enableShutdownHooks();

  if (env.APP_ENV !== 'production') {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('RoboLens API').setVersion('v1').addBearerAuth().build());
    SwaggerModule.setup('api/docs', app, doc, { jsonDocumentUrl: 'api/openapi.json' });
  }
  return { app, env };
}

async function bootstrap() {
  const { app, env } = await createApp();
  await app.listen(env.PORT);
  new Logger('Bootstrap').log(`API listening on :${env.PORT} (${env.APP_ENV}, storage=${env.R2_BUCKET ? 'r2' : 'stub'}, mail=${env.MAIL_PROVIDER})`);
}

if (require.main === module) {
  bootstrap().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
