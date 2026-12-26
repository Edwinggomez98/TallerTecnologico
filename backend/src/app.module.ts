import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { readFileSync } from 'fs';
import * as path from 'path';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { validateEnv } from './config/env.validation';
import { SupabaseModule } from './supabase/supabase.module';
import { AuthModule } from './auth/auth.module';
import { ProductosModule } from './productos/productos.module';
import { CategoriasModule } from './categorias/categorias.module';
import { UsersModule } from './users/users.module';
import { ServiciosModule } from './servicios/servicios.module';
import { CajaModule } from './caja/caja.module';
import { DeudasModule } from './deudas/deudas.module';
import { VentasModule } from './ventas/ventas.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { BusquedaModule } from './busqueda/busqueda.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { ThrottlerIgnoreOptionsGuard } from './common';
import {
  Usuario,
  Categoria,
  Producto,
  ProductoSerie,
  SesionCaja,
  MovimientoCaja,
  FondoReservaCaja,
  ConfigFondoReserva,
  Venta,
  VentaDetalle,
  OrdenServicio,
  ServicioRepuesto,
  Deuda,
  TokenBlacklist,
  FlujoCliente,
  // CONGELADO (MVP): IncidenciaDiaria — módulo de incidencias/bitácora inactivo.
  // Se conserva el archivo en src/incidencias/ para futuro pero no se registra.
} from './entities';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,  // 1 minute
        limit: 100,   // 100 requests per minute (global)
      },
      {
        name: 'strict',
        ttl: 60_000,  // 1 minute
        limit: 5,     // 5 requests per minute (login)
      },
    ]),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const nodeEnv = configService.getOrThrow<string>('NODE_ENV');
        const synchronize =
          configService.getOrThrow<string>('DB_SYNCHRONIZE').toLowerCase() === 'true';

        // Hard safety: never allow synchronize outside non-production
        if (nodeEnv === 'production' && synchronize) {
          throw new Error('Refusing to start: DB_SYNCHRONIZE=true is forbidden in production.');
        }

        // H-2: en producción la conexión a la BD DEBE ir cifrada (SSL)
        const sslEnabled = configService.get<string>('DB_SSL') === 'true';
        if (nodeEnv === 'production' && !sslEnabled) {
          throw new Error(
            'Refusing to start: DB_SSL must be true in production (mitm protection).',
          );
        }

        return {
          type: 'postgres' as const,
          host: configService.getOrThrow<string>('DB_HOST'),
          port: configService.getOrThrow<number>('DB_PORT'),
          username: configService.getOrThrow<string>('DB_USERNAME'),
          password: configService.getOrThrow<string>('DB_PASSWORD'),
          database: configService.getOrThrow<string>('DB_DATABASE'),
          entities: [
            Usuario,
            Categoria,
            Producto,
            ProductoSerie,
            SesionCaja,
            MovimientoCaja,
            FondoReservaCaja,
            ConfigFondoReserva,
            Venta,
            VentaDetalle,
            OrdenServicio,
            ServicioRepuesto,
            Deuda,
            TokenBlacklist,
            FlujoCliente,
            // IncidenciaDiaria — congelada (fuera de las entities mapeadas por TypeORM)
          ],
          synchronize,
          // H-1: connection pooling — min 2 / max 10 conexiones a PostgreSQL.
          // Sin pool, cada request abre una conexión y se agotan los max_connections
          // del pooler de Supabase/Render en producción.
          extra: {
            max: 10,
            min: 2,
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 10_000,
          },
          // Extra hardening
          logging: nodeEnv === 'development',
          ssl: sslEnabled
            ? (() => {
                // H-2 (seguro): con la CA raíz de Supabase (verify-full) se conecta
                // cifrado Y verificando que el servidor es realmente Supabase.
                //
                // Orden de resolución de la CA:
                //  1. DB_SSL_CA        → contenido PEM directo (env var multilinea).
                //                      Este es el camino RECOMENDADO en Render: no
                //                      depende de rutas de archivo en el container.
                //  2. DB_SSL_CA_FILE   → ruta a un archivo .pem/.crt. Se intenta la
                //                      ruta tal cual y variantes relativas comunes
                //                      (CWD del proceso, backend/, ../database/, etc.).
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

                // eslint-disable-next-line no-console
                console.log(
                  `[SSL] rejectUnauthorized=${rejectUnauthorized}` +
                    (ca ? ` | CA cargada desde: ${caSource}` : ' | CA no cargada'),
                );

                return ca ? { ca, rejectUnauthorized } : { rejectUnauthorized };
              })()
            : false,
        };
      },
    }),
    SupabaseModule,
    AuthModule,
    ProductosModule,
    CategoriasModule,
    UsersModule,
    ServiciosModule,
    CajaModule,
    VentasModule,
    DeudasModule,
    DashboardModule,
    BusquedaModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerIgnoreOptionsGuard,
    },
  ],
})
export class AppModule {}
