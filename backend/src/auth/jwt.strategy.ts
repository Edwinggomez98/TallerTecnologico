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
 * Estrategia JWT.
 *
 * El access token es un JWT emitido por el backend firmado con
 * BETTER_AUTH_SECRET (ver AuthService.generateTokens y AuthModule).
 *
 * El claim `sub` del payload es el UUID del usuario de Better Auth; por eso el
 * perfil de negocio se busca en `usuarios` por su columna `auth_user_id`.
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
      secretOrKey: configService.getOrThrow<string>('BETTER_AUTH_SECRET'),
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
