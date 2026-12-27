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
import { BetterAuthModule } from './better-auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Usuario, TokenBlacklist]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    BetterAuthModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        // El access token se firma con BETTER_AUTH_SECRET y JwtStrategy lo
        // valida con el mismo secreto.
        secret: configService.getOrThrow<string>('BETTER_AUTH_SECRET'),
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
