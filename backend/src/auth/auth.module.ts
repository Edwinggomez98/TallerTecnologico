import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { PassportModule } from '@nestjs/passport';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Usuario } from '../entities/usuario.entity';
import { TokenBlacklist } from '../entities/token-blacklist.entity';
import { JwtStrategy } from './jwt.strategy';
import { UsuariosFijosService } from './usuarios-fijos.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Usuario, TokenBlacklist]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        // Flujo híbrido (Opción B): el access token se firma con el secret del
        // proyecto de Supabase. JwtStrategy valida con el mismo SUPABASE_JWT_SECRET.
        secret: configService.getOrThrow<string>('SUPABASE_JWT_SECRET'),
        signOptions: {
          expiresIn: configService.getOrThrow<string>('JWT_EXPIRES_IN') as any,
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    UsuariosFijosService,
    {
      provide: 'JWT_REFRESH_SECRET',
      useFactory: (configService: ConfigService) =>
        configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      inject: [ConfigService],
    },
  ],
  exports: [AuthService, JwtModule, PassportModule],
})
export class AuthModule {}
