import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { validateEnv } from './config/env.validation';
import { buildPostgresSsl } from './config/database-ssl';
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
        const ssl = buildPostgresSsl(configService, nodeEnv);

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
          // del pooler de Neon/Render en producción.
          extra: {
            max: 10,
            min: 2,
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 10_000,
          },
          // Extra hardening
          logging: nodeEnv === 'development',
          ssl,
        };
      },
    }),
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
