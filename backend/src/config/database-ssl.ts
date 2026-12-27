import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'fs';
import * as path from 'path';

export interface PostgresSslConfig {
  ca?: string;
  rejectUnauthorized: boolean;
}

/**
 * Construye la configuración TLS de PostgreSQL a partir de las variables de
 * entorno del backend (compartida por TypeORM y por Better Auth):
 *   - DB_SSL=true activa TLS (obligatorio en producción).
 *   - DB_SSL_CA (contenido PEM) o DB_SSL_CA_FILE (ruta) añaden la CA raíz.
 *   - DB_SSL_REJECT_UNAUTHORIZED=false permite TLS sin verificar la CA
 *     (útil con Neon en Render si no se inyecta la CA).
 */
export function buildPostgresSsl(
  configService: ConfigService,
  nodeEnv: string,
  options: { silent?: boolean } = {},
): false | PostgresSslConfig {
  const sslEnabled = configService.get<string>('DB_SSL') === 'true';

  // H-2: en producción la conexión a la BD DEBE ir cifrada (SSL)
  if (nodeEnv === 'production' && !sslEnabled) {
    throw new Error(
      'Refusing to start: DB_SSL must be true in production (mitm protection).',
    );
  }

  if (!sslEnabled) {
    return false;
  }

  const caFromEnv = configService.get<string>('DB_SSL_CA');
  const caFile = configService.get<string>('DB_SSL_CA_FILE');

  let ca: string | undefined = caFromEnv;
  let caSource = caFromEnv ? 'env DB_SSL_CA' : undefined;
  if (!ca && caFile) {
    const candidatePaths = [
      caFile,
      path.resolve(process.cwd(), caFile),
      path.resolve(process.cwd(), '..', caFile),
      path.resolve(process.cwd(), 'backend', caFile),
      path.resolve(process.cwd(), 'database', caFile),
    ];
    for (const p of candidatePaths) {
      try {
        ca = readFileSync(p, 'utf8');
        caSource = `file ${p}`;
        break;
      } catch {
        // probar siguiente candidato
      }
    }
  }

  const rejectUnauthorized =
    configService.get<string>('DB_SSL_REJECT_UNAUTHORIZED') !== 'false';

  if (!ca && nodeEnv === 'production' && rejectUnauthorized) {
    // Fallo claro y accionable en lugar del críptico
    // 'self-signed certificate in certificate chain' de Node.
    throw new Error(
      '[SSL] DB_SSL=true pero NO se encontró el certificado CA. ' +
        'Fijá DB_SSL_CA (contenido PEM) o DB_SSL_CA_FILE con una ruta ' +
        'válida, o seteá DB_SSL_REJECT_UNAUTHORIZED=false si aceptás ' +
        'TLS sin verificación de identidad (no recomendado).',
    );
  }

  if (!options.silent) {
    // eslint-disable-next-line no-console
    console.log(
      `[SSL] rejectUnauthorized=${rejectUnauthorized}` +
        (ca ? ` | CA cargada desde: ${caSource}` : ' | CA no cargada'),
    );
  }

  return ca ? { ca, rejectUnauthorized } : { rejectUnauthorized };
}
