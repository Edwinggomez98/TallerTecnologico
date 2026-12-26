import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { BadRequestException, ConflictException, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Response } from 'express';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { SupabaseClient } from '@supabase/supabase-js';
import { Usuario } from '../entities/usuario.entity';
import { TokenBlacklist } from '../entities/token-blacklist.entity';
import { RolUsuario } from '../entities/enums';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { SUPABASE_ADMIN_CLIENT, SUPABASE_ANON_CLIENT } from '../supabase/supabase.client';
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
    @Inject(SUPABASE_ANON_CLIENT)
    private readonly supabaseAnon: SupabaseClient,
    @Inject(SUPABASE_ADMIN_CLIENT)
    private readonly supabaseAdmin: SupabaseClient,
  ) {}

  /** Las cookies solo se marcan secure en producción (HTTPS). */
  private get cookiesSecure(): boolean {
    return this.configService.get<string>('NODE_ENV') === 'production';
  }

  private get accessTtlSeconds(): number {
    return this.parseExpiresIn(this.configService.get<string>('JWT_EXPIRES_IN') ?? '1d');
  }

  /**
   * Login (flujo híbrido — Opción B):
   *  1. Las credenciales se verifican contra Supabase Auth (auth.users) usando
   *     el cliente ANON (la service role NO puede iniciar sesión de usuario).
   *  2. En éxito, el perfil de negocio se resuelve en public.usuarios por
   *     `auth_user_id` (poblado por el trigger handle_new_user).
   *  3. Se continúa emitiendo tokens de sesión + cookies HttpOnly EXACTAMENTE
   *     como antes, pero el access token se firma con SUPABASE_JWT_SECRET
   *     (JwtModule), por lo que JwtStrategy lo valida sin cambios.
   *
   * El campo `username` del form acepta email o username histórico: el trigger
   * handle_new_user establece username = email en auth.users, por lo que basta
   * normalizar a minúsculas y usarlo como email de Supabase Auth.
   */
  async login(loginDto: LoginDto, res: Response, ip: string) {
    const email = loginDto.username.trim().toLowerCase();

    const { data, error } = await this.supabaseAnon.auth.signInWithPassword({
      email,
      password: loginDto.password,
    });

    if (error || !data?.user) {
      // M-5: auditoría de intentos de login fallidos
      this.logger.warn(
        `Login fallido email=${email} ip=${ip} at=${new Date().toISOString()}`,
      );
      throw new UnauthorizedException('Credenciales inválidas');
    }

    // Resolver el perfil de negocio en public.usuarios (auth_user_id == auth.users.id)
    const usuario = await this.usuarioRepository.findOne({
      where: { authUserId: data.user.id },
    });

    if (!usuario) {
      this.logger.warn(`Usuario autenticado en Supabase sin perfil: ${data.user.id}`);
      throw new UnauthorizedException('Usuario no encontrado en el sistema');
    }

    if (!usuario.activo) {
      throw new UnauthorizedException('Usuario inactivo');
    }

    this.logger.log(`Login OK id=${usuario.id} email=${email} ip=${ip}`);

    return this.generateTokens(usuario, res);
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
   * Cambio de contraseña (flujo híbrido — Opción B).
   *
   * La contraseña ya NO vive en public.usuarios.password_hash (legacy bcrypt):
   * se actualiza directamente en auth.users de Supabase Auth.
   *   - La contraseña ACTUAL se verifica con signInWithPassword (cliente anon).
   *   - La NUEVA se aplica con la API de administración (service_role):
   *     supabaseAdmin.auth.admin.updateUserById(authUserId, { password }).
   */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const usuario = await this.usuarioRepository.findOne({
      where: { id: userId },
    });

    if (!usuario) {
      throw new UnauthorizedException('Usuario no encontrado');
    }

    if (!usuario.authUserId) {
      throw new BadRequestException('El usuario no está vinculado a Supabase Auth');
    }

    // Las contraseñas nueva y confirmación deben coincidir
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Las contraseñas no coinciden');
    }

    // No permitir repetir la misma contraseña
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException('La nueva contraseña debe ser diferente a la actual');
    }

    // Verificar la contraseña actual contra auth.users (username == email por el trigger)
    const { error: verifyError } = await this.supabaseAnon.auth.signInWithPassword({
      email: usuario.username,
      password: dto.currentPassword,
    });

    if (verifyError) {
      throw new BadRequestException('La contraseña actual es incorrecta');
    }

    // Actualizar la contraseña en Supabase Auth con la API de administración
    const { error: updateError } = await this.supabaseAdmin.auth.admin.updateUserById(
      usuario.authUserId,
      { password: dto.newPassword },
    );

    if (updateError) {
      this.logger.error(
        `No se pudo actualizar la contraseña de ${usuario.id}: ${updateError.message}`,
      );
      throw new BadRequestException('No se pudo actualizar la contraseña');
    }

    return {
      message: 'Contraseña actualizada exitosamente',
    };
  }

  /**
   * Alta de usuario desde el panel de administración (flujo híbrido).
   *
   *  1. La cuenta se crea en Supabase Auth con la API de administración
   *     (service_role): auth.admin.createUser({ email, password, ... }).
   *  2. El trigger handle_new_user crea el perfil en public.usuarios con rol
   *     CAJERO (id = auth.users.id, username = email).
   *  3. Si el trigger no está instalado, se crea el perfil aquí como fallback.
   *
   * H-5: el DTO no trae `rol`; todo usuario nuevo nace CAJERO y solo un admin
   * puede cambiarlo vía PATCH /users/:id.
   */
  async register(registerDto: RegisterDto) {
    // El campo `username` del formulario es el correo electrónico.
    const email = registerDto.username.trim().toLowerCase();

    // Evitar duplicados en el perfil de negocio antes de llamar a Supabase.
    // Si el perfil existe pero NO está vinculado a Supabase Auth (usuario legacy
    // con password_hash bcrypt), se permite continuar: el trigger lo vinculará
    // al nuevo auth.users en lugar de crear un perfil duplicado.
    const existingUser = await this.usuarioRepository.findOne({
      where: { username: email },
    });

    if (existingUser?.authUserId) {
      throw new ConflictException('El correo ya está registrado');
    }

    // 1) Crear la cuenta en auth.users.
    //    email_confirm: true → el usuario puede iniciar sesión de inmediato,
    //    sin correo de confirmación (la cuenta la crea un administrador).
    const { data, error } = await this.supabaseAdmin.auth.admin.createUser({
      email,
      password: registerDto.password,
      email_confirm: true,
      user_metadata: { full_name: registerDto.nombreCompleto },
    });

    if (error || !data?.user) {
      this.logger.error(
        `No se pudo crear el usuario en Supabase Auth (${email}): ${error?.message}`,
      );

      // Supabase devuelve 422 cuando el email ya existe en auth.users.
      if (error?.status === 422 || error?.code === 'email_exists') {
        throw new ConflictException('El correo ya está registrado');
      }

      throw new BadRequestException('No se pudo crear el usuario');
    }

    // 2) El trigger ya debería haber creado el perfil; resolverlo por auth_user_id.
    let usuario = await this.usuarioRepository.findOne({
      where: { authUserId: data.user.id },
    });

    // Fallback: trigger ausente o no aplicado → crear/vincular el perfil aquí.
    if (!usuario) {
      // Usuario legacy con el mismo correo y sin vincular: reutilizar su fila
      // para no romper las FKs existentes (ventas, caja, etc.).
      const legacyUser = await this.usuarioRepository.findOne({
        where: { username: email },
      });

      if (legacyUser && !legacyUser.authUserId) {
        legacyUser.authUserId = data.user.id;
        legacyUser.nombreCompleto = registerDto.nombreCompleto;
        legacyUser.activo = true;
        usuario = legacyUser;
      } else {
        usuario = this.usuarioRepository.create({
          id: data.user.id,
          authUserId: data.user.id,
          username: email,
          nombreCompleto: registerDto.nombreCompleto,
          rol: RolUsuario.CAJERO,
          activo: true,
        });
      }

      try {
        await this.usuarioRepository.save(usuario);
      } catch (profileError) {
        // Revertir la cuenta de Auth para no dejar usuarios huérfanos.
        await this.supabaseAdmin.auth.admin.deleteUser(data.user.id).catch(() => undefined);
        this.logger.error(
          `No se pudo crear el perfil de ${email}: ${(profileError as Error).message}`,
        );
        throw new BadRequestException('No se pudo crear el perfil del usuario');
      }
    } else {
      // Mantener sincronizados nombre y correo con lo que capturó el admin.
      if (
        usuario.nombreCompleto !== registerDto.nombreCompleto ||
        usuario.username !== email
      ) {
        usuario.nombreCompleto = registerDto.nombreCompleto;
        usuario.username = email;
        await this.usuarioRepository.save(usuario);
      }
    }

    return {
      id: usuario.id,
      username: usuario.username,
      nombreCompleto: usuario.nombreCompleto,
      rol: usuario.rol,
      message: 'Usuario registrado exitosamente',
    };
  }

  // ---------------------------------------------------------------------------
  // Tokens & cookies
  // ---------------------------------------------------------------------------

  private generateTokens(usuario: Usuario, res: Response) {
    // Access token: `sub` = UUID de auth.users (authUserId) → JwtStrategy lo
    // resuelve con `payload.sub` contra la columna auth_user_id.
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
