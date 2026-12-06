import 'dotenv/config';
import helmet from 'helmet';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(
    helmet({
      crossOriginResourcePolicy: {
        policy: 'cross-origin',
      },
    }),
  );

  const isProduction = process.env.NODE_ENV === 'production';

  // Keep the three KUHRSA web applications independently configurable.
  const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
  const portalUrl = process.env.PORTAL_URL;
  const electionPortalUrl = process.env.ELECTION_PORTAL_URL;

  const allowedOrigins = isProduction
    ? [frontendUrl, portalUrl, electionPortalUrl].filter(
        (origin): origin is string => Boolean(origin),
      )
    : [
        'http://localhost:3000',
        'http://localhost:3001',
      ];

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const port = Number(process.env.PORT ?? 3001);

  await app.listen(port);
}

void bootstrap();
