-- ============================================================================
-- Taller Tecnológico — ESQUEMA DE BASE DE DATOS (PostgreSQL 13+ / Neon)
-- ============================================================================
-- Build inicial reproducible: crea todas las tablas, enums, índices y FKs
-- que esperan las entidades TypeORM del backend, además del schema
-- `better_auth` con las tablas de Better Auth (usuarios y contraseñas).
--
-- Uso:
--   - Base local (Docker): se ejecuta automáticamente al crear el contenedor
--     (ver docker-compose.yml -> /docker-entrypoint-initdb.d/01-schema.sql).
--   - Base existente/vacía:  node backend/scripts/db.cjs init
--     (equivale a aplicar este archivo + db/seed.sql).
--   - Neon: aplicar con `npm run db:init` o pegar en el SQL Editor.
--
-- NOTA: este archivo es destructivo sobre las tablas de negocio de `public`
-- (las elimina y recrea). No toca el schema `better_auth` ni otras tablas
-- del sistema. Para el reinicio semanal de datos usar db/seed.sql (no borra
-- el esquema ni las cuentas de Better Auth).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------------------
-- Limpieza previa (permite re-ejecutar el build inicial)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS
  "public"."token_blacklist",
  "public"."flujo_clientes",
  "public"."deudas",
  "public"."servicio_repuestos",
  "public"."ventas_detalles",
  "public"."ventas",
  "public"."movimientos_caja",
  "public"."ordenes_servicio",
  "public"."sesiones_caja",
  "public"."fondo_reserva_caja",
  "public"."config_fondo_reserva",
  "public"."productos_series",
  "public"."productos",
  "public"."categorias",
  "public"."usuarios",
  "public"."incidencias_diarias"
CASCADE;

DROP TYPE IF EXISTS
  "public"."movimientos_caja_tipo_enum",
  "public"."movimientos_caja_direccion_enum",
  "public"."movimientos_caja_moneda_enum",
  "public"."movimientos_caja_metodopago_enum",
  "public"."sesiones_caja_estado_enum",
  "public"."ventas_moneda_enum",
  "public"."ordenes_servicio_estado_enum",
  "public"."ordenes_servicio_monto_estimado_moneda_enum",
  "public"."ordenes_servicio_moneda_cobro_enum",
  "public"."ordenes_servicio_metodo_pago_cobro_enum",
  "public"."deudas_tipo_enum",
  "public"."deudas_moneda_enum",
  "public"."incidencias_diarias_prioridad_enum"
CASCADE;

-- ============================================================================
-- 1. TIPOS ENUMERADOS
-- ============================================================================
CREATE TYPE "public"."movimientos_caja_tipo_enum" AS ENUM (
  'INGRESO_VENTA', 'INGRESO_SERVICIO', 'EGRESO_MANUAL', 'INGRESO_MANUAL', 'EGRESO_VENTA'
);
CREATE TYPE "public"."movimientos_caja_direccion_enum" AS ENUM ('entrada', 'salida');
CREATE TYPE "public"."movimientos_caja_moneda_enum" AS ENUM ('USD', 'COP', 'Bs', 'USDT');
CREATE TYPE "public"."movimientos_caja_metodopago_enum" AS ENUM (
  'EFECTIVO', 'TRANSFERENCIA', 'PAGO_MOVIL', 'ZELLE', 'PUNTO', 'USDT'
);
CREATE TYPE "public"."sesiones_caja_estado_enum" AS ENUM ('ABIERTA', 'CERRADA');
CREATE TYPE "public"."ventas_moneda_enum" AS ENUM ('USD', 'COP', 'Bs', 'USDT');
CREATE TYPE "public"."ordenes_servicio_estado_enum" AS ENUM (
  'RECIBIDO', 'EN_REVISION', 'ESPERANDO_REPUESTO', 'REPARADO', 'ENTREGADO', 'CANCELADO'
);
CREATE TYPE "public"."ordenes_servicio_monto_estimado_moneda_enum" AS ENUM ('USD', 'COP', 'Bs', 'USDT');
CREATE TYPE "public"."ordenes_servicio_moneda_cobro_enum" AS ENUM ('USD', 'COP', 'Bs', 'USDT');
CREATE TYPE "public"."ordenes_servicio_metodo_pago_cobro_enum" AS ENUM (
  'EFECTIVO', 'TRANSFERENCIA', 'PAGO_MOVIL', 'ZELLE', 'PUNTO', 'USDT'
);
CREATE TYPE "public"."deudas_tipo_enum" AS ENUM ('ENTRANTE', 'SALIENTE');
CREATE TYPE "public"."deudas_moneda_enum" AS ENUM ('USD', 'COP', 'Bs', 'USDT');

-- ============================================================================
-- 2. TABLAS
-- ============================================================================

-- usuarios: perfil de negocio vinculado a Better Auth (better_auth.auth_users.id).
-- rol: 1=CAJERO, 2=TECNICO, 3=ADMIN_ALT, 5=ADMIN
CREATE TABLE "public"."usuarios" (
  "id"              uuid NOT NULL DEFAULT uuid_generate_v4(),
  "username"        character varying(255) NOT NULL,
  "password_hash"   character varying(255),
  "auth_user_id"    uuid,
  "nombre_completo" character varying(100) NOT NULL,
  "rol"             integer NOT NULL DEFAULT 1,
  "activo"          boolean NOT NULL DEFAULT true,
  "created_at"      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_d7281c63c176e152e4c531594a8" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_9f78cfde576fc28f279e2b7a9cb" UNIQUE ("username"),
  CONSTRAINT "UQ_ecb7912b6805e30803d5d68516e" UNIQUE ("auth_user_id")
);

CREATE TABLE "public"."categorias" (
  "id"     SERIAL NOT NULL,
  "nombre" character varying(50) NOT NULL,
  CONSTRAINT "PK_3886a26251605c571c6b4f861fe" PRIMARY KEY ("id")
);

CREATE TABLE "public"."productos" (
  "id"             uuid NOT NULL DEFAULT uuid_generate_v4(),
  "codigo_barras"  character varying(100),
  "nombre"         character varying(150) NOT NULL,
  "descripcion"    text,
  "categoria_id"   integer,
  "precio_costo"   numeric(12,2) NOT NULL,
  "precio_venta"   numeric(12,2) NOT NULL,
  "stock_actual"   integer NOT NULL DEFAULT 0,
  "stock_minimo"   integer NOT NULL DEFAULT 2,
  "requiere_serie" boolean NOT NULL DEFAULT false,
  "created_at"     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_04f604609a0949a7f3b43400766" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_1dca62fa7eaca3883f3492b351c" UNIQUE ("codigo_barras")
);
CREATE INDEX "idx_productos_codigo" ON "public"."productos" ("codigo_barras");

CREATE TABLE "public"."productos_series" (
  "id"           uuid NOT NULL DEFAULT uuid_generate_v4(),
  "producto_id"  uuid NOT NULL,
  "numero_serie" character varying(100) NOT NULL,
  "estado"       character varying(20) NOT NULL DEFAULT 'DISPONIBLE',
  "created_at"   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_e873c000ca707d80b980a6d84fc" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_479c1868816b8ca5d9d59172609" UNIQUE ("numero_serie")
);
CREATE INDEX "idx_productos_series_num" ON "public"."productos_series" ("numero_serie");
CREATE INDEX "idx_productos_series_producto_estado"
  ON "public"."productos_series" ("producto_id", "estado");

CREATE TABLE "public"."sesiones_caja" (
  "id"                        uuid NOT NULL DEFAULT uuid_generate_v4(),
  "usuario_id"                uuid NOT NULL,
  "monto_apertura"            numeric(12,2) NOT NULL,
  "monto_cierre_esperado"     numeric(12,2),
  "monto_cierre_real"         numeric(12,2),
  "saldo_inicial"             jsonb,
  "saldo_final"               jsonb,
  "saldo_esperado_por_moneda" jsonb,
  "saldo_declarado"           jsonb,
  "diferencia_apertura"       numeric(12,2) NOT NULL DEFAULT 0,
  "notas_apertura"            text,
  "diferencia_cierre"         numeric(12,2),
  "notas_cierre"              text,
  "estado"                    "public"."sesiones_caja_estado_enum" NOT NULL DEFAULT 'ABIERTA',
  "fecha_apertura"            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "fecha_cierre"              TIMESTAMP WITH TIME ZONE,
  CONSTRAINT "PK_2be32d7b54e0475de4659439f04" PRIMARY KEY ("id")
);
-- Caja única compartida: solo puede existir una sesión ABIERTA a la vez.
CREATE UNIQUE INDEX "idx_sesiones_caja_una_abierta"
  ON "public"."sesiones_caja" (("estado"))
  WHERE "estado" = 'ABIERTA';
CREATE INDEX "idx_sesiones_caja_fecha_apertura"
  ON "public"."sesiones_caja" ("fecha_apertura");
CREATE INDEX "idx_sesiones_caja_estado_apertura"
  ON "public"."sesiones_caja" ("estado", "fecha_apertura" DESC);
CREATE INDEX "idx_sesiones_caja_estado_cierre"
  ON "public"."sesiones_caja" ("estado", "fecha_cierre" DESC);

-- movimientos_caja: la columna de método de pago es "metodoPago" (camelCase)
-- porque así la mapea la entidad TypeORM (sin name explícito).
CREATE TABLE "public"."movimientos_caja" (
  "id"             uuid NOT NULL DEFAULT uuid_generate_v4(),
  "sesion_caja_id" uuid NOT NULL,
  "usuario_id"     uuid NOT NULL,
  "tipo"           "public"."movimientos_caja_tipo_enum" NOT NULL,
  "direccion"      "public"."movimientos_caja_direccion_enum",
  "monto"          numeric(12,2) NOT NULL,
  "moneda"         "public"."movimientos_caja_moneda_enum" NOT NULL DEFAULT 'USD',
  "metodoPago"     "public"."movimientos_caja_metodopago_enum" NOT NULL DEFAULT 'EFECTIVO',
  "concepto"       character varying(255) NOT NULL,
  "referencia_id"  uuid,
  "servicio_id"    uuid,
  "created_at"     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_a35825837a156d21e0b922fa627" PRIMARY KEY ("id")
);
CREATE INDEX "idx_movimientos_caja_sesion" ON "public"."movimientos_caja" ("sesion_caja_id");
CREATE INDEX "idx_movimientos_caja_created_at" ON "public"."movimientos_caja" ("created_at");
CREATE INDEX "idx_movimientos_caja_direccion" ON "public"."movimientos_caja" ("direccion");
CREATE INDEX "idx_movimientos_caja_sesion_created"
  ON "public"."movimientos_caja" ("sesion_caja_id", "created_at" DESC);
CREATE INDEX "idx_movimientos_caja_usuario_created"
  ON "public"."movimientos_caja" ("usuario_id", "created_at" DESC);
CREATE INDEX "idx_movimientos_caja_referencia"
  ON "public"."movimientos_caja" ("referencia_id", "created_at" DESC);

CREATE TABLE "public"."config_fondo_reserva" (
  "id"                     uuid NOT NULL DEFAULT uuid_generate_v4(),
  "porcentaje_automatico"  numeric(5,2) NOT NULL DEFAULT 10,
  "monto_fijo_manual_usd"  numeric(12,2) NOT NULL DEFAULT 1,
  "activo"                 boolean NOT NULL DEFAULT true,
  "created_at"             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updated_at"             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_139e4e13b26b31d06505a967d91" PRIMARY KEY ("id")
);

CREATE TABLE "public"."fondo_reserva_caja" (
  "id"                   uuid NOT NULL DEFAULT uuid_generate_v4(),
  "mes"                  integer NOT NULL,
  "anio"                 integer NOT NULL,
  "total_acumulado_usd"  numeric(12,2) NOT NULL DEFAULT 0,
  "desglose_por_moneda"  jsonb,
  "total_movimientos"    integer NOT NULL DEFAULT 0,
  "created_at"           TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updated_at"           TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_0ddc4f30d3d80898cd4adc742c5" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_096ee08a1a88db45d80ed8c4984" UNIQUE ("mes", "anio")
);
CREATE INDEX "idx_fondo_reserva_caja_mes" ON "public"."fondo_reserva_caja" ("mes");
CREATE INDEX "idx_fondo_reserva_caja_anio" ON "public"."fondo_reserva_caja" ("anio");

CREATE TABLE "public"."ventas" (
  "id"               uuid NOT NULL DEFAULT uuid_generate_v4(),
  "numero_ticket"    character varying(20) NOT NULL,
  "sesion_caja_id"   uuid NOT NULL,
  "usuario_id"       uuid NOT NULL,
  "cliente_nombre"   character varying(100) NOT NULL DEFAULT 'Cliente General',
  "cliente_cedula"   character varying(30),
  "cliente_telefono" character varying(30),
  "moneda"           "public"."ventas_moneda_enum" NOT NULL DEFAULT 'USD',
  "subtotal"         numeric(12,2) NOT NULL,
  "descuento"        numeric(12,2) NOT NULL DEFAULT 0,
  "total"            numeric(12,2) NOT NULL,
  "metodo_pago"      character varying(30) NOT NULL,
  "created_at"       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_b8b73abe8561829c019531d9a2e" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_d62ff954ee52dbc96326bbc85eb" UNIQUE ("numero_ticket")
);
CREATE INDEX "idx_ventas_created_at" ON "public"."ventas" ("created_at");
CREATE INDEX "idx_ventas_sesion_created" ON "public"."ventas" ("sesion_caja_id", "created_at" DESC);
CREATE INDEX "idx_ventas_usuario_created" ON "public"."ventas" ("usuario_id", "created_at" DESC);

CREATE TABLE "public"."ventas_detalles" (
  "id"              uuid NOT NULL DEFAULT uuid_generate_v4(),
  "venta_id"        uuid NOT NULL,
  "producto_id"     uuid NOT NULL,
  "cantidad"        integer NOT NULL,
  "precio_unitario" numeric(12,2) NOT NULL,
  "subtotal"        numeric(12,2) NOT NULL,
  CONSTRAINT "PK_9f0d45a2a28df1e30e0d4cd8b57" PRIMARY KEY ("id")
);
CREATE INDEX "idx_ventas_detalles_venta" ON "public"."ventas_detalles" ("venta_id");
CREATE INDEX "idx_ventas_detalles_producto" ON "public"."ventas_detalles" ("producto_id");

CREATE TABLE "public"."ordenes_servicio" (
  "id"                     uuid NOT NULL DEFAULT uuid_generate_v4(),
  "numero_orden"           character varying(20) NOT NULL,
  "cliente_nombre"         character varying(100) NOT NULL,
  "cliente_cedula"         character varying(30),
  "cliente_telefono"       character varying(30) NOT NULL,
  "tipo_equipo"            character varying(60) NOT NULL DEFAULT 'Otro',
  "marca_modelo"           character varying(100),
  "numero_serie"           character varying(100),
  "clave_patron"           character varying(100),
  "accesorios"             text,
  "falla_reportada"        text NOT NULL,
  "diagnostico_tecnico"    text,
  "nota_interna"           text,
  "estado"                 "public"."ordenes_servicio_estado_enum" NOT NULL DEFAULT 'RECIBIDO',
  "monto_estimado"         numeric(12,2) NOT NULL DEFAULT 0,
  "monto_estimado_moneda"  "public"."ordenes_servicio_monto_estimado_moneda_enum" NOT NULL DEFAULT 'USD',
  "tecnico_id"             uuid,
  "costo_mano_obra"        numeric(12,2) NOT NULL DEFAULT 0,
  "costo_repuestos"        numeric(12,2) NOT NULL DEFAULT 0,
  "total"                  numeric(12,2) NOT NULL DEFAULT 0,
  "costo_total"            numeric(12,2) NOT NULL DEFAULT 0,
  "monto_pagado"           numeric(12,2) NOT NULL DEFAULT 0,
  "moneda_cobro"           "public"."ordenes_servicio_moneda_cobro_enum",
  "metodo_pago_cobro"      "public"."ordenes_servicio_metodo_pago_cobro_enum",
  "abono_inicial"          numeric(12,2) NOT NULL DEFAULT 0,
  "created_at"             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updated_at"             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_949a2ee4e1ed008a7d89ef2a3c6" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_5cfcdcf3b6d856bf2c9236a8399" UNIQUE ("numero_orden")
);
CREATE INDEX "idx_ordenes_servicio_estado" ON "public"."ordenes_servicio" ("estado");
CREATE INDEX "idx_ordenes_servicio_created" ON "public"."ordenes_servicio" ("created_at" DESC);
CREATE INDEX "idx_ordenes_servicio_tecnico" ON "public"."ordenes_servicio" ("tecnico_id");

CREATE TABLE "public"."servicio_repuestos" (
  "id"                uuid NOT NULL DEFAULT uuid_generate_v4(),
  "orden_servicio_id" uuid NOT NULL,
  "producto_id"       uuid NOT NULL,
  "cantidad"          integer NOT NULL,
  "precio_unitario"   numeric(12,2) NOT NULL,
  CONSTRAINT "PK_9da458ea3e0cd74c58b22bab2de" PRIMARY KEY ("id")
);
CREATE INDEX "idx_servicio_repuestos_orden" ON "public"."servicio_repuestos" ("orden_servicio_id");
CREATE INDEX "idx_servicio_repuestos_producto" ON "public"."servicio_repuestos" ("producto_id");

CREATE TABLE "public"."deudas" (
  "id"          uuid NOT NULL DEFAULT uuid_generate_v4(),
  "fecha"       date NOT NULL DEFAULT ('now'::text)::date,
  "contraparte" character varying(150) NOT NULL,
  "tipo"        "public"."deudas_tipo_enum" NOT NULL,
  "monto"       numeric(12,2) NOT NULL,
  "moneda"      "public"."deudas_moneda_enum" NOT NULL DEFAULT 'USD',
  "notas"       text,
  "saldada"     boolean NOT NULL DEFAULT false,
  "usuario_id"  uuid NOT NULL,
  "created_at"  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_dfbf8029b3e07462ee9a4d57ab2" PRIMARY KEY ("id")
);
CREATE INDEX "idx_deudas_fecha" ON "public"."deudas" ("fecha");
CREATE INDEX "idx_deudas_fecha_created" ON "public"."deudas" ("fecha" DESC, "created_at" DESC);
CREATE INDEX "idx_deudas_saldada_fecha" ON "public"."deudas" ("saldada", "fecha" DESC);
CREATE INDEX "idx_deudas_usuario" ON "public"."deudas" ("usuario_id");

-- token_blacklist: refresh tokens revocados (se guarda solo el SHA-256).
CREATE TABLE "public"."token_blacklist" (
  "id"         uuid NOT NULL DEFAULT uuid_generate_v4(),
  "user_id"    uuid NOT NULL,
  "token_hash" character varying(64) NOT NULL,
  "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
  "reason"     character varying(20) NOT NULL DEFAULT 'rotation',
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "PK_3e37528d03f0bd5335874afa48d" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_fc93690d4ba3c359bfaaa99a7a3" UNIQUE ("token_hash")
);
CREATE INDEX "idx_token_blacklist_usuarios" ON "public"."token_blacklist" ("user_id");
CREATE INDEX "idx_token_blacklist_token" ON "public"."token_blacklist" ("token_hash");
CREATE INDEX "idx_token_blacklist_expires" ON "public"."token_blacklist" ("expires_at");

CREATE TABLE "public"."flujo_clientes" (
  "id"         uuid NOT NULL DEFAULT uuid_generate_v4(),
  "usuario_id" uuid NOT NULL,
  "consulta"   text NOT NULL,
  "compro"     boolean NOT NULL DEFAULT false,
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL,
  CONSTRAINT "PK_fd28464024fd2d43b8d67c5d0aa" PRIMARY KEY ("id")
);
CREATE INDEX "idx_flujo_clientes_usuario" ON "public"."flujo_clientes" ("usuario_id");
CREATE INDEX "idx_flujo_clientes_created_at" ON "public"."flujo_clientes" ("created_at");

-- ============================================================================
-- 3. RELACIONES (FOREIGN KEYS)
-- ============================================================================
ALTER TABLE "public"."productos_series"
  ADD CONSTRAINT "FK_d2c59cd7accfbca860b55d1250d"
  FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id")
  ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "public"."productos"
  ADD CONSTRAINT "FK_5aaee6054b643e7c778477193a3"
  FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias"("id")
  ON DELETE SET NULL ON UPDATE NO ACTION;

ALTER TABLE "public"."sesiones_caja"
  ADD CONSTRAINT "FK_6a5b55f6bd9de31dc7104871253"
  FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "public"."movimientos_caja"
  ADD CONSTRAINT "FK_7f036d1b7068e385909f914bb39"
  FOREIGN KEY ("sesion_caja_id") REFERENCES "public"."sesiones_caja"("id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "public"."movimientos_caja"
  ADD CONSTRAINT "FK_54e0399df650a63fc8896df47f8"
  FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "public"."ventas"
  ADD CONSTRAINT "FK_23ee1eb97b599979396f02779d8"
  FOREIGN KEY ("sesion_caja_id") REFERENCES "public"."sesiones_caja"("id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "public"."ventas"
  ADD CONSTRAINT "FK_5c564fe8d2b5182a37211405827"
  FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "public"."ventas_detalles"
  ADD CONSTRAINT "FK_fd69016534edf8af3cba53ecc5d"
  FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id")
  ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "public"."ventas_detalles"
  ADD CONSTRAINT "FK_ab5c10a1c324cfafa36bcb9857b"
  FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "public"."servicio_repuestos"
  ADD CONSTRAINT "FK_e52135ec52237b671be1a6b04ca"
  FOREIGN KEY ("orden_servicio_id") REFERENCES "public"."ordenes_servicio"("id")
  ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "public"."servicio_repuestos"
  ADD CONSTRAINT "FK_293d0aae5ff8e66d602591360c9"
  FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "public"."ordenes_servicio"
  ADD CONSTRAINT "FK_ebf297662c058b103c180ea7167"
  FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id")
  ON DELETE SET NULL ON UPDATE NO ACTION;

ALTER TABLE "public"."deudas"
  ADD CONSTRAINT "FK_c26c5e957eda8057c9f6dbb8b4d"
  FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "public"."token_blacklist"
  ADD CONSTRAINT "FK_4326ba2b08167d2edb39199a871"
  FOREIGN KEY ("user_id") REFERENCES "public"."usuarios"("id")
  ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "public"."flujo_clientes"
  ADD CONSTRAINT "FK_f4edc9ef38c9f722ab70de9d96a"
  FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

-- ============================================================================
-- 4. TRIGGER updated_at PARA TABLAS DEL FONDO DE RESERVA
-- ============================================================================
CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "update_config_fondo_reserva_updated_at" ON "public"."config_fondo_reserva";
CREATE TRIGGER "update_config_fondo_reserva_updated_at"
  BEFORE UPDATE ON "public"."config_fondo_reserva"
  FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

DROP TRIGGER IF EXISTS "update_fondo_reserva_caja_updated_at" ON "public"."fondo_reserva_caja";
CREATE TRIGGER "update_fondo_reserva_caja_updated_at"
  BEFORE UPDATE ON "public"."fondo_reserva_caja"
  FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

-- ============================================================================
-- 5. BETTER AUTH (schema separado `better_auth`)
-- ============================================================================
-- Tablas administradas por Better Auth (self-hosted). Se crean con
-- IF NOT EXISTS y NO se eliminan en los resets: las cuentas fijas se
-- sincronizan al arrancar el backend (UsuariosFijosService).
-- Los ids son UUID (advanced.database.generateId = 'uuid') para enlazar con
-- public.usuarios.auth_user_id.
CREATE SCHEMA IF NOT EXISTS "better_auth";

CREATE TABLE IF NOT EXISTS "better_auth"."auth_users" (
  "id"            uuid NOT NULL DEFAULT gen_random_uuid(),
  "name"          text NOT NULL,
  "email"         text NOT NULL,
  "emailVerified" boolean NOT NULL DEFAULT false,
  "image"         text,
  "createdAt"     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updatedAt"     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "auth_users_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "auth_users_email_unique" UNIQUE ("email")
);

CREATE TABLE IF NOT EXISTS "better_auth"."auth_sessions" (
  "id"        uuid NOT NULL DEFAULT gen_random_uuid(),
  "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
  "token"     text NOT NULL,
  "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "ipAddress" text,
  "userAgent" text,
  "userId"    uuid NOT NULL,
  CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "auth_sessions_token_unique" UNIQUE ("token"),
  CONSTRAINT "auth_sessions_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "better_auth"."auth_users"("id")
    ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "auth_sessions_userId_idx"
  ON "better_auth"."auth_sessions" ("userId");

CREATE TABLE IF NOT EXISTS "better_auth"."auth_accounts" (
  "id"                     uuid NOT NULL DEFAULT gen_random_uuid(),
  "accountId"              text NOT NULL,
  "providerId"             text NOT NULL,
  "userId"                 uuid NOT NULL,
  "accessToken"            text,
  "refreshToken"           text,
  "idToken"                text,
  "accessTokenExpiresAt"   TIMESTAMP WITH TIME ZONE,
  "refreshTokenExpiresAt"  TIMESTAMP WITH TIME ZONE,
  "scope"                  text,
  "password"               text,
  "createdAt"              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updatedAt"              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "auth_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "auth_accounts_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "better_auth"."auth_users"("id")
    ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "auth_accounts_userId_idx"
  ON "better_auth"."auth_accounts" ("userId");

CREATE TABLE IF NOT EXISTS "better_auth"."auth_verifications" (
  "id"         uuid NOT NULL DEFAULT gen_random_uuid(),
  "identifier" text NOT NULL,
  "value"      text NOT NULL,
  "expiresAt"  TIMESTAMP WITH TIME ZONE NOT NULL,
  "createdAt"  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updatedAt"  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT "auth_verifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "auth_verifications_identifier_idx"
  ON "better_auth"."auth_verifications" ("identifier");
