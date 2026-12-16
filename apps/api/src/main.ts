import 'reflect-metadata';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { DbErrorFilter } from './common/db-error.filter';
import { assertSafeToStart } from './config/machine';

// A library that rejects a promise nobody awaits (the old pdf.js inside pdf-parse does this on some PDFs)
// must not take the whole API down: log it and carry on. Programming errors still surface in the log.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason instanceof Error ? `${reason.name}: ${reason.message}` : reason);
});

async function bootstrap() {
  try {
    process.loadEnvFile('.env');
  } catch {
    // No .env file: variables come from the environment (ECS task definition in AWS).
  }
  // Test switches (one-click sign-in, made-up CoC rules) only on a machine marked as development.
  assertSafeToStart();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // The load balancer sends /api/* here and everything else to the web app (as AGCSCM).
  app.setGlobalPrefix('api');
  // Creditor registers arrive as CSV text in JSON (up to 2 MB).
  app.useBodyParser('json', { limit: '3mb' });
  app.set('trust proxy', 1);
  app.useGlobalFilters(new DbErrorFilter(app.get(HttpAdapterHost).httpAdapter));
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 4100);
  await app.listen(port);
  console.log(`AG Insolvency API listening on http://localhost:${port}`);
}

bootstrap();
