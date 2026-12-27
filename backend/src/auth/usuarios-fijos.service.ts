import { Injectable, Logger, OnApplicationBootstrap, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SupabaseClient } from '@supabase/supabase-js';
import { Usuario } from '../entities/usuario.entity';
import { RolUsuario } from '../entities/enums';
import { SUPABASE_ADMIN_CLIENT } from '../supabase/supabase.client';

/** Definición de una cuenta fija del sistema. */
interface CuentaFija {
  /** Rol que debe tener la cuenta. */
  rol: RolUsuario;
  /** Nombre de la variable de entorno (para logs claros). */
  envKey: string;
  /** Correo electrónico (username en public.usuarios / email en auth.users). */
  username: string;
  /** Contraseña en claro (se aplica a Supabase Auth). */
  password: string;
  /** Nombre completo a mostrar. */
  nombreCompleto: string;
}

/**
 * Sincroniza al arranque las ÚNICAS dos cuentas del sistema (Admin y Vendedor)
 * definidas en variables de entorno, y elimina/desactiva cualquier otra.
 *
 * Por qué existe:
 *  - El sistema se ha reducido a 2 usuarios fijos (admin + vendedor).
 *  - Sus credenciales viven en `.env` (AUTH_ADMIN_* / AUTH_VENDEDOR_*), no en
 *    la BD, de modo que un redeploy con la misma config recrea las cuentas.
 *
 * Flujo en Supabase Auth (Opción B del proyecto):
 *  1. Por cada cuenta fija: buscar la cuenta por email en auth.users.
 *     - Si existe → asegurar contraseña/email_confirm/metadata.
 *     - Si no existe → crearla con admin.createUser({ email_confirm: true }).
 *  2. El trigger handle_new_user crea el perfil en public.usuarios; si no está
 *     instalado, se crea/víncula aquí como fallback.
 *  3. Se fuerza username/nombreCompleto/rol/activo correctos en la BD.
 *  4. Cualquier otra cuenta (perfil o auth.users) queda desactivada/eliminada.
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
    @Inject(SUPABASE_ADMIN_CLIENT)
    private readonly supabaseAdmin: SupabaseClient,
  ) { }

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.sincronizar();
    } catch (error) {
      // No impedir el arranque del backend por un problema temporal de Supabase:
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

  /** Crea o actualiza una cuenta fija en Supabase Auth + public.usuarios. */
  private async asegurarCuenta(cuenta: CuentaFija): Promise<void> {
    const email = cuenta.username;

    // 1) Buscar la cuenta en auth.users por email.
    const authUserId = await this.buscarAuthUserIdPorEmail(email);

    let userId: string;

    if (authUserId) {
      // 2a) Existe: asegurar contraseña, confirmación y metadata.
      const { error: updateError } = await this.supabaseAdmin.auth.admin.updateUserById(
        authUserId,
        {
          password: cuenta.password,
          email_confirm: true,
          user_metadata: { full_name: cuenta.nombreCompleto },
        },
      );
      if (updateError) {
        this.logger.error(
          `No se pudo actualizar auth.users para ${email}: ${updateError.message}`,
        );
        throw updateError;
      }
      userId = authUserId;
    } else {
      // 2b) No existe: crearla.
      const { data, error } = await this.supabaseAdmin.auth.admin.createUser({
        email,
        password: cuenta.password,
        email_confirm: true,
        user_metadata: { full_name: cuenta.nombreCompleto },
      });
      if (error || !data?.user) {
        this.logger.error(
          `No se pudo crear auth.users para ${email}: ${error?.message ?? 'error desconocido'}`,
        );
        throw error ?? new Error(`No se pudo crear auth.users para ${email}`);
      }
      userId = data.user.id;
    }

    // 3) Perfil en public.usuarios (trigger o fallback) con datos/rol correctos.
    await this.asegurarPerfil(cuenta, userId);
  }

  /** Devuelve el id de auth.users para un email, o null si no existe. */
  private async buscarAuthUserIdPorEmail(email: string): Promise<string | null> {
    const perPage = 200;
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await this.supabaseAdmin.auth.admin.listUsers({
        page,
        perPage,
      });
      if (error) {
        throw new Error(`listUsers falló: ${error.message}`);
      }
      const users = data?.users ?? [];
      const encontrado = users.find((u) => (u.email ?? '').toLowerCase() === email);
      if (encontrado) {
        return encontrado.id;
      }
      if (users.length < perPage) {
        break;
      }
    }
    return null;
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
   * fijas y elimina las cuentas de auth.users que no correspondan.
   */
  private async limpiarOtrasCuentas(cuentas: CuentaFija[]): Promise<void> {
    const emailsPermitidos = new Set(cuentas.map((c) => c.username));
    const authIdsPermitidos = new Set<string>();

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

    // 2) Cuentas en auth.users fuera de la lista → eliminar.
    //    Eliminar mientras se pagina desplaza las páginas, por lo que se
    //    revisa página por página y, si hubo borrados en una página llena,
    //    se vuelve a empezar desde la página 1. El tope de pasadas evita
    //    cualquier bucle infinito si Supabase no refleja los borrados.
    const perPage = 200;
    let eliminadas = 0;
    for (let pasada = 0; pasada < 50; pasada++) {
      let borradosEnPasada = 0;
      let hayPaginasRestantes = false;

      for (let page = 1; page <= 50; page++) {
        const { data, error } = await this.supabaseAdmin.auth.admin.listUsers({
          page,
          perPage,
        });
        if (error) {
          this.logger.error(`No se pudo listar auth.users para limpieza: ${error.message}`);
          return;
        }
        const users = data?.users ?? [];
        if (users.length >= perPage) {
          hayPaginasRestantes = true;
        }
        for (const u of users) {
          const email = (u.email ?? '').toLowerCase();
          if (!emailsPermitidos.has(email)) {
            const { error: delError } = await this.supabaseAdmin.auth.admin.deleteUser(u.id);
            if (delError) {
              this.logger.error(
                `No se pudo eliminar la cuenta de auth.users ${email}: ${delError.message}`,
              );
            } else {
              eliminadas++;
              borradosEnPasada++;
            }
          }
        }
        if (users.length < perPage) {
          break;
        }
      }

      // Solo repetir si hubo borrados y aún podrían quedar páginas ocultas.
      if (borradosEnPasada === 0 || !hayPaginasRestantes) {
        break;
      }
    }
    if (eliminadas > 0) {
      this.logger.warn(
        `Se eliminaron ${eliminadas} cuenta(s) de auth.users no autorizadas.`,
      );
    }
  }
}
