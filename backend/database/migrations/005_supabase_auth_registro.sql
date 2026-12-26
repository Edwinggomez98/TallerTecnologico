-- =============================================================================
-- Taller Tecnológico — Supabase Auth: alta de usuarios desde la API
-- =============================================================================
-- Ejecutar COMPLETO en Supabase → SQL Editor.
-- Es idempotente: puedes ejecutarlo varias veces sin efectos secundarios.
--
-- Deja listo el flujo:
--   1. El backend crea la cuenta con auth.admin.createUser() (service_role).
--   2. El trigger handle_new_user crea (o vincula) el perfil en public.usuarios.
--   3. El usuario puede iniciar sesión de inmediato (email_confirm = true).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Vinculación con auth.users
-- -----------------------------------------------------------------------------
ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS auth_user_id UUID;

-- FK a auth.users (solo si no existe ya una FK sobre auth_user_id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid
     AND a.attnum = ANY (c.conkey)
    WHERE c.conrelid = 'public.usuarios'::regclass
      AND c.contype = 'f'
      AND a.attname = 'auth_user_id'
  ) THEN
    ALTER TABLE public.usuarios
      ADD CONSTRAINT fk_usuarios_auth_user
      FOREIGN KEY (auth_user_id) REFERENCES auth.users (id);
  END IF;
END $$;

-- Unicidad de la vinculación (solo si no existe ya un índice único)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_attribute a
      ON a.attrelid = i.indrelid
     AND a.attnum = ANY (i.indkey)
    WHERE i.indrelid = 'public.usuarios'::regclass
      AND i.indisunique
      AND a.attname = 'auth_user_id'
  ) THEN
    CREATE UNIQUE INDEX uq_usuarios_auth_user_id
      ON public.usuarios (auth_user_id);
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2) La contraseña vive en auth.users: password_hash es legacy y opcional
-- -----------------------------------------------------------------------------
ALTER TABLE public.usuarios
  ALTER COLUMN password_hash DROP NOT NULL;

-- -----------------------------------------------------------------------------
-- 3) username = email de auth.users → 255 caracteres
-- -----------------------------------------------------------------------------
ALTER TABLE public.usuarios
  ALTER COLUMN username TYPE VARCHAR(255);

-- -----------------------------------------------------------------------------
-- 4) Función que crea/vincula el perfil al nacer una cuenta en auth.users
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email     TEXT;
  v_nombre    TEXT;
  v_perfil_id UUID;
BEGIN
  v_email  := lower(COALESCE(NEW.email, 'usuario_' || NEW.id || '@local'));
  v_nombre := COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''), 'Usuario Nuevo');

  -- Si existe un perfil legacy (creado antes de Supabase Auth) con el mismo
  -- correo y aún sin vincular, se reutiliza en lugar de duplicarlo. Esto
  -- conserva su id y por tanto todas las FKs (ventas, caja, etc.).
  SELECT id INTO v_perfil_id
  FROM public.usuarios
  WHERE lower(username) = v_email
    AND auth_user_id IS NULL
  LIMIT 1;

  IF v_perfil_id IS NOT NULL THEN
    UPDATE public.usuarios
       SET auth_user_id    = NEW.id,
           nombre_completo = v_nombre,
           activo          = TRUE
     WHERE id = v_perfil_id;

    RETURN NEW;
  END IF;

  INSERT INTO public.usuarios (
    id,
    auth_user_id,
    username,
    nombre_completo,
    rol,
    activo,
    created_at
  )
  VALUES (
    NEW.id,        -- mismo UUID que auth.users.id
    NEW.id,
    v_email,       -- política: username = email
    v_nombre,      -- nombre completo enviado en user_metadata.full_name
    1,             -- CAJERO (RolUsuario)
    TRUE,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE
    SET auth_user_id    = EXCLUDED.auth_user_id,
        nombre_completo = EXCLUDED.nombre_completo;

  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5) Trigger (se recrea para evitar duplicados)
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 6) Vincular cuentas que YA existen en auth.users con perfiles legacy
--    (p. ej. usuarios creados desde el dashboard antes de este flujo)
-- -----------------------------------------------------------------------------
UPDATE public.usuarios u
   SET auth_user_id = au.id
  FROM auth.users au
 WHERE u.id = (
         SELECT u2.id
         FROM public.usuarios u2
         WHERE u2.auth_user_id IS NULL
           AND lower(u2.username) = lower(au.email)
         ORDER BY u2.created_at
         LIMIT 1
       )
   AND NOT EXISTS (
         SELECT 1
         FROM public.usuarios u3
         WHERE u3.auth_user_id = au.id
       );

-- -----------------------------------------------------------------------------
-- 7) Verificación
--    - perfiles_sin_vincular: usuarios legacy que no pudieron enlazarse
--      (su username no coincide con ningún email de auth.users)
--    - cuentas_sin_perfil: cuentas de Auth sin fila en public.usuarios
--    - trigger_instalado: debe ser 1
-- -----------------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM public.usuarios WHERE auth_user_id IS NULL)
    AS perfiles_sin_vincular,
  (SELECT count(*)
     FROM auth.users au
     LEFT JOIN public.usuarios u ON u.auth_user_id = au.id
    WHERE u.id IS NULL)
    AS cuentas_sin_perfil,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'on_auth_user_created')
    AS trigger_instalado;
