import 'dotenv/config';
import { inspectionBody } from './repair-job/inspection-body.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ValidationPipe } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';
import { MetricsService } from './monitoring/metrics.service.js';
import { createHttpMetricsMiddleware } from './monitoring/monitoring.middleware.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const metricsService = app.get(MetricsService);
  app.use(createHttpMetricsMiddleware(metricsService));

  const allowedOrigins = (
    process.env.CORS_ORIGINS ||
    'http://localhost:3000,http://127.0.0.1:3000'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (
        !origin ||
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(origin)
      ) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
  });

  app.use('/repair-jobs/:id/inspection-report', inspectionBody);
  app.use('/repair-jobs/:id/quality-inspections/:attemptId', inspectionBody);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  if (process.env.NODE_ENV !== 'production') {
    const specPath = fileURLToPath(
      new URL('../../shopflow-openapi.yaml', import.meta.url),
    );
    const openApiSpec = parse(readFileSync(specPath, 'utf8')) as Record<
      string,
      unknown
    >;

    app.use(
      '/docs',
      swaggerUi.serve,
      swaggerUi.setup(openApiSpec, {
        swaggerOptions: {
          deepLinking: true,
          docExpansion: 'list',
          filter: true,
          displayRequestDuration: true,
          tryItOutEnabled: true,
        },
      }),
    );
  }

  await app.listen(process.env.PORT ?? 3001, '0.0.0.0');
}
bootstrap().catch((error: unknown) => {
  console.error('ShopFlow API failed to start:', error);
  process.exitCode = 1;
});
