import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  SUPABASE_ADMIN_CLIENT,
  SUPABASE_ANON_CLIENT,
  createSupabaseAdminClient,
  createSupabaseAnonClient,
} from "./supabase.client";

/**
 * @Global SupabaseModule
 *
 * Registra los dos clientes de Supabase como providers globales:
 *
 * | Provider token       | Cliente       | Service key        | Uso |
 * |----------------------|---------------|--------------------|-----|
 * | SUPABASE_ADMIN_CLIENT| admin         | service_role       | CRUD sobre auth.users (invocaciones privilegiadas) |
 * | SUPABASE_ANON_CLIENT | anon (pública)| anon               | signInWithPassword / verificación de credenciales |
 *
 * Por ser @Global, cualquier módulo puede inyectarlos con:
 *     @Inject(SUPABASE_ANON_CLIENT) private supabaseAnon: SupabaseClient
 *
 * sin necesidad de re-importar el módulo.
 */
@Global()
@Module({
  providers: [
    {
      provide: SUPABASE_ADMIN_CLIENT,
      useFactory: createSupabaseAdminClient,
      inject: [ConfigService],
    },
    {
      provide: SUPABASE_ANON_CLIENT,
      useFactory: createSupabaseAnonClient,
      inject: [ConfigService],
    },
  ],
  exports: [SUPABASE_ADMIN_CLIENT, SUPABASE_ANON_CLIENT],
})
export class SupabaseModule {}
