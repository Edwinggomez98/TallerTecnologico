-- =============================================================================
-- MIGRACIÓN 002 — SUPABASE AUTH (flujo híbrido — Opción B)
-- =============================================================================
-- Conecta la autenticación del sistema con Supabase Auth (auth.users):
--
--   1. Nueva columna `usuarios.auth_user_id` → FK a auth.users.id.
--   2. Trigger `handle_new_user`: al crearse un usuario en auth.users (registro
--      en Supabase), se crea automáticamente su perfil de negocio en
--      public.usuarios con rol por defecto CAJERO.
--
-- Ejecutar en Supabase → SQL Editor (o psql contra la BD del proyecto).
-- NO requiere la service role: el trigger corre con la misma conexión SQL.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Columna de vinculación con auth.users
-- -----------------------------------------------------------------------------
ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE REFERENCES auth.users(id);

-- Índice de soporte (búsquedas JWT: WHERE auth_user_id = :sub)
CREATE INDEX IF NOT EXISTS idx_usuarios_auth_user_id ON public.usuarios(auth_user_id);

-- -----------------------------------------------------------------------------
-- 2) Función + trigger para crear el perfil en public.usuarios
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.usuarios (
    id,              -- mismo UUID que auth.users.id → todas las FKs existentes
    auth_user_id,
    username,        -- política: username = email de auth.users
    nombre_completo, -- se alimenta de raw_user_meta_data.full_name si existe
    rol,             -- 1 = CAJERO (RolUsuario enum de la entidad TipoORM)
    activo,
    created_at
  )
  VALUES (
    NEW.id,
    NEW.id,
    COALESCE(NEW.email, 'usuario_' || NEW.id),
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'Usuario Nuevo'),
    1,
    TRUE,
    NOW()
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 3) Migración de datos (usuarios históricos existentes)
-- -----------------------------------------------------------------------------
-- Los usuarios creados ANTES de Supabase Auth no existen en auth.users y por
-- tanto no tienen auth_user_id (columna NULL) → no pueden iniciar sesión.
--
-- Para migrarlos, crear su cuenta en Supabase Auth con la service role desde el
-- backend o dashboard, y luego enlazar:
--
--   UPDATE public.usuarios u
--   SET auth_user_id = au.id
--   FROM auth.users au
--   WHERE au.email = u.username AND u.auth_user_id IS NULL;
--
-- ⚠️ La contraseña NO se puede migrar (Supabase Auth la hashea con su propio
-- algoritmo). El usuario deberá usar 'reset password' la primera vez, o el
-- admin podrá restablecerla vía admin API.

-- -----------------------------------------------------------------------------
-- NOTA DE RLS (opcional)
-- -----------------------------------------------------------------------------
-- Si más adelante se habilita Row Level Security en public.usuarios, el trigger
-- sigue funcionando gracias a SECURITY DEFINER, pero habrá que:
--   ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
--   CREATE POLICY "usuarios_select_own_or_admin" ON public.usuarios FOR SELECT
--     USING (auth.uid() = auth_user_id OR auth.jwt() ->> 'role' = 'service_role');
-- No se aplica aquí para no cambiar el modelo de acceso actual (API NestJS).