import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    // Hide Nest fingerprint in production responses
    logger:
      process.env.NODE_ENV === 'production'
        ? ['error', 'warn', 'log']
        : ['error', 'warn', 'log', 'debug', 'verbose'],
  });

  const configService = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  const nodeEnv = configService.getOrThrow<string>('NODE_ENV');
  const host = configService.getOrThrow<string>('HOST');
  const port = configService.getOrThrow<number>('PORT');
  const apiPrefix = configService.getOrThrow<string>('API_PREFIX');
  const frontendUrl = configService.getOrThrow<string>('FRONTEND_URL');

  // Confiar en los headers X-Forwarded-* solo si la app corre detrás de un proxy
  // (nginx, Caddy, Render, etc.). Sin esto, el rate limiter ve la IP del proxy
  // y todas las peticiones comparten el mismo contador.
  const trustProxy = configService.get<string>('TRUST_PROXY');
  if (trustProxy === 'true') {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }

  // Security headers
  app.use(
    helmet({
      // API-only backend: disable CORP defaults that can break JSON clients
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: nodeEnv === 'production' ? undefined : false,
      // M-3: HSTS — fuerza HTTPS en el navegador (evita downgrade a HTTP)
      hsts: {
        maxAge: 31_536_000, // 1 año
        includeSubDomains: true,
        preload: true,
      },
    }),
  );

  // C-1: parsear cookies HttpOnly (access_token / refresh_token)
  app.use(cookieParser());

  // Hide framework fingerprint
  app.getHttpAdapter().getInstance().disable('x-powered-by');

  // Global API prefix from env (e.g. "api")
  app.setGlobalPrefix(apiPrefix);

  // Strict CORS — origins only from env (comma-separated allowed)
  // Trailing slashes are normalized: browsers send Origin without a trailing slash,
  // and the cors package compares exact strings.
  const allowedOrigins = frontendUrl
    .split(',')
    .map((url) => url.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (allowedOrigins.length === 0) {
    throw new Error('FRONTEND_URL must contain at least one origin.');
  }

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  });

  // Global input validation & DTO sanitization
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      // M-4: no filtrar estructura interna de DTOs fuera del entorno de desarrollo.
      // Comportamiento defensivo: si NODE_ENV no está seteado o es inválido,
      // el error genérico es seguro; solo development expone detalles.
      disableErrorMessages: nodeEnv !== 'development',
    }),
  );

  await app.listen(port, host);
  logger.log(`Backend running on http://${host}:${port}/${apiPrefix} [${nodeEnv}]`);
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  // eslint-disable-next-line no-console
  console.error(`Fatal bootstrap error: ${message}`);
  process.exit(1);
});
