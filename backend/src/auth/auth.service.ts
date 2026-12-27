import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Response } from 'express';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { Usuario } from '../entities/usuario.entity';
import { TokenBlacklist } from '../entities/token-blacklist.entity';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { BetterAuthService } from './better-auth.service';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  authCookieOptions,
  clearCookieOptions,
} from './cookie.constants';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly refreshTtlSeconds = 7 * 24 * 60 * 60; // 7 días

  constructor(
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
    @InjectRepository(TokenBlacklist)
    private readonly blacklistRepository: Repository<TokenBlacklist>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject('JWT_REFRESH_SECRET')
    private readonly jwtRefreshSecret: string,
    private readonly betterAuth: BetterAuthService,
  ) {}

  /** Las cookies solo se marcan secure en producción (HTTPS). */
  private get cookiesSecure(): boolean {
    return this.configService.get<string>('NODE_ENV') === 'production';
  }

  private get accessTtlSeconds(): number {
    return this.parseExpiresIn(this.configService.get<string>('JWT_EXPIRES_IN') ?? '1d');
  }

  /**
   * Login con Better Auth (self-hosted):
   *  1. Se buscan el usuario y su cuenta `credential` en Better Auth y se
   *     verifica la contraseña con el hasher de Better Auth.
   *  2. El perfil de negocio se resuelve en public.usuarios por `auth_user_id`
   *     (con fallback por username para perfiles legacy).
   *  3. Se emiten los JWT de sesión + cookies HttpOnly como siempre.
   *
   * El campo `username` del form acepta el correo electrónico de la cuenta.
   */
  async login(loginDto: LoginDto, res: Response, ip: string) {
    const email = loginDto.username.trim().toLowerCase();
    const ctx = await this.betterAuth.auth.$context;

    const registro = await ctx.internalAdapter.findUserByEmail(email, {
      includeAccounts: true,
    });
    const credential = registro?.accounts.find(
      (account) =>
        account.providerId === 'credential' &&
        account.accountId === registro.user.id,
    );

    const passwordOk =
      registro && credential?.password
        ? await ctx.password.verify({
            hash: credential.password,
            password: loginDto.password,
          })
        : false;

    if (!registro || !passwordOk) {
      // M-5: auditoría de intentos de login fallidos
      this.logger.warn(
        `Login fallido email=${email} ip=${ip} at=${new Date().toISOString()}`,
      );
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const authUserId = registro.user.id;

    // Resolver el perfil de negocio en public.usuarios (auth_user_id == Better Auth user id)
    let usuario = await this.usuarioRepository.findOne({
      where: { authUserId },
    });

    if (!usuario) {
      // Fallback: perfil legacy con el mismo username y aún sin vincular.
      usuario = await this.usuarioRepository.findOne({
        where: { username: email },
      });
      if (usuario && !usuario.authUserId) {
        usuario.authUserId = authUserId;
        await this.usuarioRepository.save(usuario);
      }
    }

    if (!usuario) {
      this.logger.warn(`Usuario autenticado en Better Auth sin perfil: ${authUserId}`);
      throw new UnauthorizedException('Usuario no encontrado en el sistema');
    }

    if (!usuario.activo) {
      throw new UnauthorizedException('Usuario inactivo');
    }

    this.logger.log(`Login OK id=${usuario.id} email=${email} ip=${ip}`);

    return this.generateTokens(usuario, res);
  }

  /**
   * Login rápido de demostración para una de las dos cuentas fijas.
   * Las credenciales viven SOLO en el backend (AUTH_*); el frontend únicamente
   * envía el rol. El endpoint está gateado por DEMO_LOGIN_ENABLED en el
   * controller.
   */
  async demoLogin(dto: { role: 'admin' | 'vendedor' }, res: Response, ip: string) {
    const envPrefix = dto.role === 'admin' ? 'AUTH_ADMIN' : 'AUTH_VENDEDOR';
    const username = (this.configService.get<string>(`${envPrefix}_USERNAME`) ?? '')
      .trim()
      .toLowerCase();
    const password = this.configService.get<string>(`${envPrefix}_PASSWORD`) ?? '';

    if (!username || !password) {
      throw new UnauthorizedException('Cuenta de demostración no configurada');
    }

    return this.login({ username, password }, res, ip);
  }

  /**
   * C-1 + C-2: el refresh token llega SOLO vía cookie HttpOnly.
   * Rotación: cada uso revoca el token anterior e emite uno nuevo.
   * Si un token ya revocado se reutiliza → posible robo → se cierra la sesión.
   */
  async refreshToken(refreshToken: string | undefined, res: Response) {
    if (!refreshToken) {
      throw new UnauthorizedException('Sesión expirada');
    }

    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(refreshToken, this.jwtRefreshSecret) as jwt.JwtPayload;
    } catch {
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Sesión expirada');
    }

    const tokenHash = this.hashToken(refreshToken);
    const blacklisted = await this.blacklistRepository.findOne({ where: { tokenHash } });
    if (blacklisted) {
      // Token reutilizado → probable robo: invalidar TODA la sesión
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Sesión expirada');
    }

    const usuario = await this.usuarioRepository.findOneBy({ id: payload.sub });
    if (!usuario || !usuario.activo) {
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Sesión expirada');
    }

    // Rotación: revocar el refresh token actual antes de emitir el nuevo
    await this.revokeRefreshToken(refreshToken, payload.sub ?? '', payload.exp, 'rotation');

    return this.generateTokens(usuario, res);
  }

  /** H-3: logout server-side — revoca el refresh token y borra las cookies. */
  async logout(req: any, res: Response) {
    const refreshToken: string | undefined = req?.cookies?.[REFRESH_TOKEN_COOKIE];

    if (refreshToken) {
      // Revocar aunque esté expirado (decode sin verificar firma basta para el hash)
      const decoded = this.decodeToken(refreshToken);
      if (decoded?.sub) {
        await this.revokeRefreshToken(
          refreshToken,
          String(decoded.sub),
          decoded.exp,
          'logout',
        );
      }
    }

    this.clearAuthCookies(res);
    return { message: 'Sesión cerrada correctamente' };
  }

  async getCurrentUser(userId: string) {
    const usuario = await this.usuarioRepository.findOne({
      where: { id: userId },
      select: ['id', 'username', 'nombreCompleto', 'rol', 'activo', 'createdAt'],
    });

    if (!usuario) {
      throw new UnauthorizedException('Usuario no encontrado');
    }

    return {
      id: usuario.id,
      username: usuario.username,
      nombreCompleto: usuario.nombreCompleto,
      rol: usuario.rol,
      activo: usuario.activo,
      createdAt: usuario.createdAt,
    };
  }

  /**
   * Cambio de contraseña con Better Auth:
   *  - La contraseña actual se verifica contra la cuenta `credential`.
   *  - La nueva se hashea con el hasher de Better Auth y se guarda en la
   *    cuenta `credential` del usuario.
   */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const usuario = await this.usuarioRepository.findOne({
      where: { id: userId },
    });

    if (!usuario) {
      throw new UnauthorizedException('Usuario no encontrado');
    }

    if (!usuario.authUserId) {
      throw new BadRequestException('El usuario no está vinculado a Better Auth');
    }

    // Las contraseñas nueva y confirmación deben coincidir
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Las contraseñas no coinciden');
    }

    // No permitir repetir la misma contraseña
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException('La nueva contraseña debe ser diferente a la actual');
    }

    const ctx = await this.betterAuth.auth.$context;
    const account = await ctx.internalAdapter.findCredentialAccount(usuario.authUserId);

    if (!account?.password) {
      throw new BadRequestException('El usuario no tiene una contraseña configurada');
    }

    const passwordOk = await ctx.password.verify({
      hash: account.password,
      password: dto.currentPassword,
    });

    if (!passwordOk) {
      throw new BadRequestException('La contraseña actual es incorrecta');
    }

    try {
      const passwordHash = await ctx.password.hash(dto.newPassword);
      await ctx.internalAdapter.updateAccount(account.id, { password: passwordHash });
    } catch (error) {
      this.logger.error(
        `No se pudo actualizar la contraseña de ${usuario.id}: ${(error as Error).message}`,
      );
      throw new BadRequestException('No se pudo actualizar la contraseña');
    }

    return {
      message: 'Contraseña actualizada exitosamente',
    };
  }

  // ---------------------------------------------------------------------------
  // Tokens & cookies
  // ---------------------------------------------------------------------------

  private generateTokens(usuario: Usuario, res: Response) {
    // Access token: `sub` = UUID del usuario en Better Auth (authUserId) →
    // JwtStrategy lo resuelve con `payload.sub` contra `auth_user_id`.
    const accessPayload = {
      sub: usuario.authUserId,
      username: usuario.username,
      rol: usuario.rol,
    };

    // Refresh token: `sub` = id interno de public.usuarios → refreshToken()
    // lo resuelve con usuarioRepository.findOneBy({ id: payload.sub }).
    const refreshPayload = {
      sub: usuario.id,
      username: usuario.username,
      rol: usuario.rol,
    };

    const access_token = this.jwtService.sign(accessPayload);
    const refresh_token = jwt.sign(refreshPayload, this.jwtRefreshSecret, {
      expiresIn: '7d',
    });

    const secure = this.cookiesSecure;
    res.cookie(
      ACCESS_TOKEN_COOKIE,
      access_token,
      authCookieOptions(secure, this.accessTtlSeconds),
    );
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      refresh_token,
      authCookieOptions(secure, this.refreshTtlSeconds),
    );

    return {
      // Los tokens se entregan SOLO como HttpOnly cookies — nunca en el body.
      user: {
        id: usuario.id,
        username: usuario.username,
        nombreCompleto: usuario.nombreCompleto,
        rol: usuario.rol,
      },
      message: 'Autenticación exitosa',
    };
  }

  private async revokeRefreshToken(
    refreshToken: string,
    userId: string,
    expiresAtSec: number | undefined,
    reason: 'logout' | 'rotation',
  ): Promise<void> {
    const tokenHash = this.hashToken(refreshToken);
    const expiresAt = expiresAtSec
      ? new Date(expiresAtSec * 1000)
      : new Date(Date.now() + this.refreshTtlSeconds * 1000);

    try {
      await this.blacklistRepository
        .createQueryBuilder()
        .insert()
        .into(TokenBlacklist)
        .values({ userId, tokenHash, expiresAt, reason })
        .orIgnore() // unique(token_hash): si ya está, no es error
        .execute();
    } catch (error) {
      // Fallo de blacklist NO debe romper el logout; se loguea y continúa
      this.logger.error(`No se pudo revocar refresh token: ${(error as Error).message}`);
    }
  }

  private clearAuthCookies(res: Response): void {
    res.clearCookie(ACCESS_TOKEN_COOKIE, clearCookieOptions);
    res.clearCookie(REFRESH_TOKEN_COOKIE, clearCookieOptions);
  }

  /** SHA-256 del token: la blacklist jamás guarda el token en claro. */
  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /** Decodifica SIN verificar firma (útil para logout de tokens expirados). */
  private decodeToken(token: string): jwt.JwtPayload | null {
    try {
      return jwt.decode(token) as jwt.JwtPayload;
    } catch {
      return null;
    }
  }

  /** Convierte '1d' | '30m' | '2h' | '45s' a segundos. */
  private parseExpiresIn(value: string): number {
    const match = value.match(/^(\d+)([smhd])$/i);
    if (!match) return 86400;
    const n = Number(match[1]);
    const unit = match[2].toLowerCase();
    const seconds: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    return n * (seconds[unit] ?? 86400);
  }
}
