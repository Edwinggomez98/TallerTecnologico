import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { betterAuth } from 'better-auth';
import { Pool } from 'pg';
import { buildPostgresSsl } from '../config/database-ssl';

/**
 * Crea la instancia de Better Auth (self-hosted) sobre PostgreSQL/Neon.
 *
 * - Las tablas de autenticación viven en el schema `better_auth` (no en
 *   `public`), por lo que `db:init`/`db:reset` y el seed semanal nunca las
 *   tocan.
 * - `advanced.database.generateId: 'uuid'` genera IDs UUID compatibles con
 *   `public.usuarios.auth_user_id` (uuid).
 * - Solo se usa del lado del servidor (no se monta el handler HTTP de Better
 *   Auth): el backend sigue emitiendo sus propias cookies HttpOnly.
 */
export function createBetterAuth(config: ConfigService, pool: Pool) {
  return betterAuth({
    database: pool,
    secret: config.getOrThrow<string>('BETTER_AUTH_SECRET'),
    baseURL: config.getOrThrow<string>('BETTER_AUTH_URL'),
    basePath: '/api/auth',
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
    },
    user: { modelName: 'auth_users' },
    session: { modelName: 'auth_sessions' },
    account: { modelName: 'auth_accounts' },
    verification: { modelName: 'auth_verifications' },
    advanced: {
      database: {
        generateId: 'uuid',
      },
    },
    telemetry: { enabled: false },
  });
}

export type BetterAuthInstance = ReturnType<typeof createBetterAuth>;

@Injectable()
export class BetterAuthService implements OnModuleDestroy {
  readonly pool: Pool;
  readonly auth: BetterAuthInstance;

  constructor(private readonly configService: ConfigService) {
    const nodeEnv = this.configService.getOrThrow<string>('NODE_ENV');
    const ssl = buildPostgresSsl(this.configService, nodeEnv, { silent: true });

    this.pool = new Pool({
      host: this.configService.getOrThrow<string>('DB_HOST'),
      port: Number(this.configService.getOrThrow<string>('DB_PORT')),
      user: this.configService.getOrThrow<string>('DB_USERNAME'),
      password: this.configService.getOrThrow<string>('DB_PASSWORD'),
      database: this.configService.getOrThrow<string>('DB_DATABASE'),
      ssl,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      // Todas las consultas de Better Auth usan el schema `better_auth`.
      options: '-c search_path=better_auth',
    });

    this.auth = createBetterAuth(this.configService, this.pool);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end().catch(() => undefined);
  }
}
