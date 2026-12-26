import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';

/**
 * Tokens de inyección para los clientes de Supabase (usados en providers
 * y en @Inject(...) de los servicios que los consumen).
 */
export const SUPABASE_ADMIN_CLIENT = 'SUPABASE_ADMIN_CLIENT';
export const SUPABASE_ANON_CLIENT = 'SUPABASE_ANON_CLIENT';

/**
 * Cliente ADMIN (service_role).
 *
 * Se usa SOLO del lado del servidor para tareas privilegiadas sobre
 * auth.users: admin.createUser, admin.updateUserById, admin.listUsers, etc.
 *
 * - persistSession:false  → el backend es stateless; no guardamos sesiones.
 * - autoRefreshToken:false → no mantenemos timers de refresh en el server.
 *
 * ⚠️ NUNCA exponer este cliente en el frontend (el service_role key es secret).
 */
export const createSupabaseAdminClient = (config: ConfigService): SupabaseClient => {
  const url = config.getOrThrow<string>('SUPABASE_URL');
  const serviceRoleKey = config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
};

/**
 * Cliente ANÓNIMO (anon key — clave pública).
 *
 * Es el cliente únicamente para verificar credenciales de usuario vía
 * `auth.signInWithPassword(...)` (la service role NO puede iniciar sesión
 * como un usuario final). Se usa en AuthService.login().
 *
 * Se mantiene server-side para que el flujo híbrido (Opción B) siga emitiendo
 * las cookies HttpOnly del backend; el frontend NO ve tokens de Supabase.
 */
export const createSupabaseAnonClient = (config: ConfigService): SupabaseClient => {
  const url = config.getOrThrow<string>('SUPABASE_URL');
  const anonKey = config.getOrThrow<string>('SUPABASE_ANON_KEY');

  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
};