import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Request } from 'express';
import { ACCESS_TOKEN_COOKIE } from './cookie.constants';
import { Usuario } from '../entities/usuario.entity';

/**
 * C-1: lee el access token de la cookie HttpOnly (SPA) y, como fallback,
 * del header Authorization (scripts/curl/tests).
 */
const cookieExtractor = (req: Request): string | null => {
  const token: string | undefined = req?.cookies?.[ACCESS_TOKEN_COOKIE];
  return token ?? null;
};

/**
 * Estrategia JWT (flujo híbrido — Opción B).
 *
 * El access token es un JWT emitido por el backend firmado con
 * SUPABASE_JWT_SECRET (ver AuthService.generateTokens y AuthModule).
 * Al validarlo con el secret del proyecto de Supabase garantizamos que:
 *  - el token fue emitido por nuestra API (mismo secret que Supabase Auth) y
 *  - es intercambiable con los tokens que emite Supabase Auth (HS256).
 *
 * El claim `sub` del payload es el UUID de `auth.users`; por eso el perfil
 * de negocio se busca en `usuarios` por su columna `auth_user_id`.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        cookieExtractor,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('SUPABASE_JWT_SECRET'),
    });
  }

  async validate(payload: any) {
    const authUserId: string | undefined = payload?.sub;

    if (!authUserId) {
      throw new UnauthorizedException('Token inválido');
    }

    const usuario = await this.usuarioRepository.findOne({
      where: { authUserId },
      select: ['id', 'username', 'nombreCompleto', 'rol', 'activo'],
    });

    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException('Usuario no encontrado');
    }

    // La API interna sigue usando el id de `usuarios` (FK de todas las tablas).
    return { userId: usuario.id, username: usuario.username, rol: usuario.rol };
  }
}
