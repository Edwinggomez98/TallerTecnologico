import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Usuario } from '../entities/usuario.entity';
import { RolUsuario } from '../entities/enums';
import { BetterAuthService } from './better-auth.service';

/** Definición de una cuenta fija del sistema. */
interface CuentaFija {
  /** Rol que debe tener la cuenta. */
  rol: RolUsuario;
  /** Nombre de la variable de entorno (para logs claros). */
  envKey: string;
  /** Correo electrónico (username en public.usuarios / email en Better Auth). */
  username: string;
  /** Contraseña en claro (se aplica a Better Auth). */
  password: string;
  /** Nombre completo a mostrar. */
  nombreCompleto: string;
}

/**
 * Sincroniza al arranque las ÚNICAS dos cuentas del sistema (Admin y Vendedor)
 * definidas en variables de entorno, y desactiva/elimina cualquier otra.
 *
 * Autenticación: Better Auth self-hosted sobre PostgreSQL (schema
 * `better_auth`), sin Supabase ni servicios externos de auth.
 *
 * Flujo:
 *  1. Por cada cuenta fija: buscar el usuario por email en Better Auth.
 *     - Si existe → asegurar nombre/email verificado y contraseña.
 *     - Si no existe → crearlo con su cuenta `credential` y contraseña.
 *  2. Crear/actualizar el perfil de negocio en public.usuarios enlazado por
 *     `auth_user_id` (UUID de Better Auth).
 *  3. Cualquier otro usuario de Better Auth se elimina y su perfil en
 *     public.usuarios se desactiva.
 *
 * Es idempotente: se puede ejecutar en cada arranque sin efectos adversos.
 */
@Injectable()
export class UsuariosFijosService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UsuariosFijosService.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
    private readonly betterAuth: BetterAuthService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.sincronizar();
    } catch (error) {
      // No impedir el arranque del backend por un problema temporal de la BD:
      // se registra en logs para que el operador pueda corregir la configuración.
      this.logger.error(
        `No se pudieron sincronizar las cuentas fijas: ${(error as Error).message}`,
      );
    }
  }

  /** Ejecuta la sincronización completa (idempotente). */
  async sincronizar(): Promise<void> {
    const cuentas = this.leerCuentasFijas();
    if (cuentas.length === 0) {
      this.logger.warn(
        'No hay cuentas fijas configuradas (AUTH_ADMIN_* / AUTH_VENDEDOR_*). Se omite la sincronización.',
      );
      return;
    }

    for (const cuenta of cuentas) {
      await this.asegurarCuenta(cuenta);
    }

    await this.limpiarOtrasCuentas(cuentas);
  }

  /** Lee y valida las dos cuentas fijas desde `.env`. */
  private leerCuentasFijas(): CuentaFija[] {
    const definiciones: Array<{
      rol: RolUsuario;
      prefijo: string;
    }> = [
      { rol: RolUsuario.ADMIN, prefijo: 'AUTH_ADMIN' },
      { rol: RolUsuario.CAJERO, prefijo: 'AUTH_VENDEDOR' },
    ];

    const cuentas: CuentaFija[] = [];
    for (const { rol, prefijo } of definiciones) {
      const username = (this.configService.get<string>(`${prefijo}_USERNAME`) ?? '')
        .trim()
        .toLowerCase();
      const password = this.configService.get<string>(`${prefijo}_PASSWORD`) ?? '';
      const nombreCompleto =
        (this.configService.get<string>(`${prefijo}_NOMBRE`) ?? '').trim() ||
        (rol === RolUsuario.ADMIN ? 'Administrador' : 'Vendedor');

      if (!username || !password) {
        throw new Error(
          `Faltan credenciales para ${prefijo}: define ${prefijo}_USERNAME y ${prefijo}_PASSWORD en backend/.env`,
        );
      }

      cuentas.push({
        rol,
        envKey: prefijo,
        username,
        password,
        nombreCompleto,
      });
    }

    const emails = new Set(cuentas.map((c) => c.username));
    if (emails.size !== cuentas.length) {
      throw new Error(
        'AUTH_ADMIN_USERNAME y AUTH_VENDEDOR_USERNAME deben ser distintos.',
      );
    }

    return cuentas;
  }

  /** Crea o actualiza una cuenta fija en Better Auth + public.usuarios. */
  private async asegurarCuenta(cuenta: CuentaFija): Promise<void> {
    const email = cuenta.username;
    const ctx = await this.betterAuth.auth.$context;
    const passwordHash = await ctx.password.hash(cuenta.password);

    const existente = await ctx.internalAdapter.findUserByEmail(email, {
      includeAccounts: true,
    });

    let authUserId: string;

    if (existente) {
      authUserId = existente.user.id;

      await ctx.internalAdapter.updateUser(authUserId, {
        name: cuenta.nombreCompleto,
        emailVerified: true,
      });

      const credential = existente.accounts.find(
        (account) =>
          account.providerId === 'credential' && account.accountId === authUserId,
      );

      if (credential) {
        await ctx.internalAdapter.updateAccount(credential.id, {
          password: passwordHash,
        });
      } else {
        await ctx.internalAdapter.createAccount({
          userId: authUserId,
          providerId: 'credential',
          accountId: authUserId,
          password: passwordHash,
        });
      }
    } else {
      const creado = await ctx.internalAdapter.createUser(
        {
          email,
          name: cuenta.nombreCompleto,
          emailVerified: true,
        },
        { method: 'email-password' },
      );

      authUserId = creado.id;

      await ctx.internalAdapter.createAccount({
        userId: authUserId,
        providerId: 'credential',
        accountId: authUserId,
        password: passwordHash,
      });
    }

    await this.asegurarPerfil(cuenta, authUserId);
  }

  /** Asegura que exista/esté correcto el perfil en public.usuarios para la cuenta. */
  private async asegurarPerfil(cuenta: CuentaFija, authUserId: string): Promise<void> {
    // Buscar por auth_user_id y, como fallback, por username (perfil legacy).
    let usuario = await this.usuarioRepository.findOne({
      where: { authUserId },
    });

    if (!usuario) {
      usuario = await this.usuarioRepository.findOne({
        where: { username: cuenta.username },
      });
    }

    if (!usuario) {
      usuario = this.usuarioRepository.create({
        id: authUserId,
        authUserId,
        username: cuenta.username,
        nombreCompleto: cuenta.nombreCompleto,
        rol: cuenta.rol,
        activo: true,
      });
    } else {
      usuario.authUserId = authUserId;
      usuario.username = cuenta.username;
      usuario.nombreCompleto = cuenta.nombreCompleto;
      usuario.rol = cuenta.rol;
      usuario.activo = true;
    }

    await this.usuarioRepository.save(usuario);
    this.logger.log(
      `Cuenta fija ${cuenta.envKey} lista: ${cuenta.username} (rol=${cuenta.rol})`,
    );
  }

  /**
   * Desactiva cualquier perfil en `usuarios` que no sea una de las cuentas
   * fijas y elimina las cuentas de Better Auth que no correspondan.
   */
  private async limpiarOtrasCuentas(cuentas: CuentaFija[]): Promise<void> {
    const emailsPermitidos = new Set(cuentas.map((c) => c.username));
    const authIdsPermitidos = new Set<string>();
    const ctx = await this.betterAuth.auth.$context;

    // Recolectar los auth ids permitidos (ya asegurados en el paso anterior).
    for (const cuenta of cuentas) {
      const perfil = await this.usuarioRepository.findOne({
        where: { username: cuenta.username },
      });
      if (perfil?.authUserId) {
        authIdsPermitidos.add(perfil.authUserId);
      }
    }

    // 1) Perfiles en public.usuarios fuera de la lista → desactivar.
    const todos = await this.usuarioRepository.find();
    let desactivados = 0;
    for (const u of todos) {
      const esPermitido =
        emailsPermitidos.has((u.username ?? '').toLowerCase()) ||
        (u.authUserId ? authIdsPermitidos.has(u.authUserId) : false);
      if (!esPermitido && u.activo) {
        u.activo = false;
        await this.usuarioRepository.save(u);
        desactivados++;
      }
    }
    if (desactivados > 0) {
      this.logger.warn(
        `Se desactivaron ${desactivados} perfil(es) de usuarios no autorizados.`,
      );
    }

    // 2) Usuarios de Better Auth fuera de la lista → eliminar (sus cuentas y
    //    sesiones se borran en cascada).
    const pageSize = 1000;
    const usuariosAuth = await ctx.internalAdapter.listUsers(pageSize, 0);
    let eliminadas = 0;
    for (const u of usuariosAuth) {
      const email = (u.email ?? '').toLowerCase();
      if (!emailsPermitidos.has(email)) {
        try {
          await ctx.internalAdapter.deleteUser(u.id);
          eliminadas++;
        } catch (error) {
          this.logger.error(
            `No se pudo eliminar la cuenta de Better Auth ${email}: ${(error as Error).message}`,
          );
        }
      }
    }
    if (eliminadas > 0) {
      this.logger.warn(
        `Se eliminaron ${eliminadas} cuenta(s) de Better Auth no autorizadas.`,
      );
    }
  }
}
