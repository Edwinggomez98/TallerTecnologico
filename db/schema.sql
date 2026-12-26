-- ============================================================================
-- Taller Tecnológico — ESQUEMA DE BASE DE DATOS (PostgreSQL / Supabase)
-- ============================================================================
-- Generado a partir de las entidades TypeORM del backend (backend/src/entities)
-- usando el propio SchemaBuilder de TypeORM (v0.3.20) contra la instancia
-- de producción.  Estructura ÚNICAMENTE (sin datos).
--
-- Requiere: PostgreSQL 13+ (Supabase)
--
-- Para aplicarlo:
--   psql "$DATABASE_URL" -f db/schema.sql
--   (donde $DATABASE_URL es la variable de entorno con la connection string
--    de Supabase/Render: postgresql://usuario:password@host:puerto/postgres)
-- O desde el dashboard SQL Editor de Supabase (pegar el contenido).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. EXTENSIONES
--    TypeORM genera UUIDs con uuid_generate_v4() -> requiere uuid-ossp.
--    En Supabase la extensión está disponible en la carpeta "Database > Extensions".
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- 1. TIPOS ENUM
-- ============================================================================
-- Estado de una sesión de caja
CREATE TYPE "public"."sesiones_caja_estado_enum" AS ENUM ('ABIERTA', 'CERRADA');

-- Tipo de movimiento de caja
CREATE TYPE "public"."movimientos_caja_tipo_enum" AS ENUM (
  'INGRESO_VENTA', 'INGRESO_SERVICIO', 'EGRESO_MANUAL', 'INGRESO_MANUAL'
);

-- Monedas soportadas
CREATE TYPE "public"."movimientos_caja_moneda_enum" AS ENUM ('USD', 'COP', 'Bs', 'USDT');

-- Métodos de pago
CREATE TYPE "public"."movimientos_caja_metodopago_enum" AS ENUM (
  'EFECTIVO', 'TRANSFERENCIA', 'PAGO_MOVIL', 'ZELLE', 'PUNTO', 'USDT'
);

-- Estado de una orden de servicio
CREATE TYPE "public"."ordenes_servicio_estado_enum" AS ENUM (
  'RECIBIDO', 'EN_REVISION', 'ESPERANDO_REPUESTO', 'REPARADO', 'ENTREGADO', 'CANCELADO'
);

-- NOTA: IncidenciaDiaria está CONGELADA (MVP) — no registrada en app.module.ts.
-- Si se reactiva el módulo, descomentar:
-- CREATE TYPE "public"."incidencias_diarias_prioridad_enum" AS ENUM ('BAJA', 'NORMAL', 'ALTA', 'CRITICA');

-- ============================================================================
-- 2. TABLAS
-- ============================================================================

-- ----------------------------------------------------------------------------
-- categorias: catálogo de categorías de productos
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."categorias" (
  "id"    SERIAL NOT NULL,
  "nombre" character varying(50) NOT NULL,
  CONSTRAINT "PK_categorias" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
-- usuarios: usuarios del sistema (cajeros, técnicos, administradores)
--   rol: 1=CAJERO, 2=TECNICO, 3=ADMIN_ALT, 5=ADMIN
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."usuarios" (
  "id"              uuid NOT NULL DEFAULT uuid_generate_v4(),
  "username"        character varying(255) NOT NULL,
  "password_hash"   character varying(255),
  "nombre_completo" character varying(100) NOT NULL,
  "rol"             integer NOT NULL DEFAULT 1,
  "activo"          boolean NOT NULL DEFAULT true,
  "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "UQ_usuarios_username" UNIQUE ("username"),
  CONSTRAINT "PK_usuarios" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
-- productos: inventario de productos
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."productos" (
  "id"              uuid NOT NULL DEFAULT uuid_generate_v4(),
  "codigo_barras"   character varying(100),
  "nombre"          character varying(150) NOT NULL,
  "descripcion"     text,
  "categoria_id"    integer,
  "precio_costo"    numeric(12,2) NOT NULL,
  "precio_venta"    numeric(12,2) NOT NULL,
  "stock_actual"    integer NOT NULL DEFAULT 0,
  "stock_minimo"    integer NOT NULL DEFAULT 2,
  "requiere_serie"  boolean NOT NULL DEFAULT false,
  "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "UQ_productos_codigo_barras" UNIQUE ("codigo_barras"),
  CONSTRAINT "PK_productos" PRIMARY KEY ("id")
);
-- Índice de búsqueda por código de barras
CREATE INDEX "idx_productos_codigo" ON "public"."productos" ("codigo_barras");

-- ----------------------------------------------------------------------------
-- token_blacklist: refresh tokens revocados (logout o rotación) — SEGURIDAD C-2
--   Guarda el SHA-256 del token (token_hash), nunca el token en claro.
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."token_blacklist" (
  "id"         uuid NOT NULL DEFAULT uuid_generate_v4(),
  "user_id"    uuid NOT NULL,
  "token_hash" character varying(64) NOT NULL,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "reason"     character varying(20) NOT NULL DEFAULT 'rotation',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "UQ_token_blacklist_token_hash" UNIQUE ("token_hash"),
  CONSTRAINT "PK_token_blacklist" PRIMARY KEY ("id")
);
CREATE INDEX "idx_token_blacklist_token" ON "public"."token_blacklist" ("token_hash");
CREATE INDEX "idx_token_blacklist_usuarios" ON "public"."token_blacklist" ("user_id");
CREATE INDEX "idx_token_blacklist_expires" ON "public"."token_blacklist" ("expires_at");

-- ----------------------------------------------------------------------------
-- productos_series: series individuales para productos que lo requieren
--   estado: DISPONIBLE (por definir; ver producto-serie.entity.ts)
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."productos_series" (
  "id"           uuid NOT NULL DEFAULT uuid_generate_v4(),
  "producto_id"  uuid NOT NULL,
  "numero_serie" character varying(100) NOT NULL,
  "estado"       character varying(20) NOT NULL DEFAULT 'DISPONIBLE',
  "created_at"   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "UQ_productos_series_numero" UNIQUE ("numero_serie"),
  CONSTRAINT "PK_productos_series" PRIMARY KEY ("id")
);
CREATE INDEX "idx_productos_series_num" ON "public"."productos_series" ("numero_serie");

-- ----------------------------------------------------------------------------
-- sesiones_caja: apertura/cierre de caja por usuario
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."sesiones_caja" (
  "id"                     uuid NOT NULL DEFAULT uuid_generate_v4(),
  "usuario_id"             uuid NOT NULL,
  "monto_apertura"         numeric(12,2) NOT NULL,
  "monto_cierre_esperado"  numeric(12,2),
  "monto_cierre_real"      numeric(12,2),
  "saldo_inicial"          jsonb,
  "saldo_final"            jsonb,
  "saldo_esperado_por_moneda" jsonb,
  -- Saldo efectivamente contado por el cajero al abrir (por moneda)
  "saldo_declarado"        jsonb,
  -- (saldo_declarado - saldo_final(sesión anterior)) normalizado a USD: auditoría de apertura
  "diferencia_apertura"    numeric(12,2) NOT NULL DEFAULT 0,
  "notas_apertura"         text,
  -- (saldo_final - monto_cierre_esperado) normalizado a USD: auditoría de cierre
  "diferencia_cierre"      numeric(12,2),
  "notas_cierre"           text,
  "estado"                 "public"."sesiones_caja_estado_enum" NOT NULL DEFAULT 'ABIERTA',
  "fecha_apertura"         TIMESTAMPTZ NOT NULL DEFAULT now(),
  "fecha_cierre"           TIMESTAMPTZ,
  CONSTRAINT "PK_sesiones_caja" PRIMARY KEY ("id")
);

-- Caja única compartida: solo puede existir una sesión ABIERTA a la vez.
CREATE UNIQUE INDEX "idx_sesiones_caja_una_abierta"
  ON "public"."sesiones_caja" (("estado"))
  WHERE "estado" = 'ABIERTA';

-- ----------------------------------------------------------------------------
-- movimientos_caja: movimientos (ingresos/egresos) dentro de una sesión
--   ATENCIÓN: la columna de método de pago se llama "metodoPago" (camelCase)
--   porque así lo define la entidad TypeORM (sin name explícito).
--   referencia_id / servicio_id: uuid genéricos de referencia al origen.
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."movimientos_caja" (
  "id"              uuid NOT NULL DEFAULT uuid_generate_v4(),
  "sesion_caja_id"  uuid NOT NULL,
  "usuario_id"      uuid NOT NULL,
  "tipo"            "public"."movimientos_caja_tipo_enum" NOT NULL,
  "monto"           numeric(12,2) NOT NULL,
  "moneda"          "public"."movimientos_caja_moneda_enum" NOT NULL DEFAULT 'USD',
  "metodoPago"      "public"."movimientos_caja_metodopago_enum" NOT NULL DEFAULT 'EFECTIVO',
  "concepto"        character varying(255) NOT NULL,
  "referencia_id"   uuid,
  "servicio_id"     uuid,
  "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "PK_movimientos_caja" PRIMARY KEY ("id")
);
CREATE INDEX "idx_movimientos_caja_sesion" ON "public"."movimientos_caja" ("sesion_caja_id");

-- ----------------------------------------------------------------------------
-- ordenes_servicio: órdenes de servicio técnico
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."ordenes_servicio" (
  "id"                    uuid NOT NULL DEFAULT uuid_generate_v4(),
  "numero_orden"          character varying(20) NOT NULL,
  "cliente_nombre"        character varying(100) NOT NULL,
  "cliente_cedula"        character varying(30),
  "cliente_telefono"      character varying(30) NOT NULL,
  "tipo_equipo"           character varying(60) NOT NULL DEFAULT 'Otro',
  "marca_modelo"          character varying(100),
  "numero_serie"          character varying(100),
  "clave_patron"          character varying(100),
  "accesorios"            text,
  "falla_reportada"       text NOT NULL,
  "diagnostico_tecnico"   text,
  "estado"                "public"."ordenes_servicio_estado_enum" NOT NULL DEFAULT 'RECIBIDO',
  "monto_estimado"        numeric(12,2) NOT NULL DEFAULT 0,
  "monto_estimado_moneda" "public"."movimientos_caja_moneda_enum" NOT NULL DEFAULT 'USD',
  "tecnico_id"            uuid,
  "costo_mano_obra"       numeric(12,2) NOT NULL DEFAULT 0,
  "costo_repuestos"       numeric(12,2) NOT NULL DEFAULT 0,
  "total"                 numeric(12,2) NOT NULL DEFAULT 0,
  "costo_total"           numeric(12,2) NOT NULL DEFAULT 0,
  "monto_pagado"          numeric(12,2) NOT NULL DEFAULT 0,
  "abono_inicial"         numeric(12,2) NOT NULL DEFAULT 0,
  "created_at"            TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at"            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "UQ_ordenes_numero" UNIQUE ("numero_orden"),
  CONSTRAINT "PK_ordenes_servicio" PRIMARY KEY ("id")
);
CREATE INDEX "idx_ordenes_servicio_estado" ON "public"."ordenes_servicio" ("estado");

-- ----------------------------------------------------------------------------
-- servicio_repuestos: repuestos utilizados en una orden de servicio
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."servicio_repuestos" (
  "id"                uuid NOT NULL DEFAULT uuid_generate_v4(),
  "orden_servicio_id" uuid NOT NULL,
  "producto_id"       uuid NOT NULL,
  "cantidad"          integer NOT NULL,
  "precio_unitario"   numeric(12,2) NOT NULL,
  CONSTRAINT "PK_servicio_repuestos" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
-- ventas: ventas realizadas en una sesión de caja
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."ventas" (
  "id"              uuid NOT NULL DEFAULT uuid_generate_v4(),
  "numero_ticket"   character varying(20) NOT NULL,
  "sesion_caja_id"  uuid NOT NULL,
  "usuario_id"      uuid NOT NULL,
  "cliente_nombre"  character varying(100) NOT NULL DEFAULT 'Cliente General',
  "subtotal"        numeric(12,2) NOT NULL,
  "descuento"       numeric(12,2) NOT NULL DEFAULT 0,
  "total"           numeric(12,2) NOT NULL,
  "metodo_pago"     character varying(30) NOT NULL,
  "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "UQ_ventas_ticket" UNIQUE ("numero_ticket"),
  CONSTRAINT "PK_ventas" PRIMARY KEY ("id")
);
CREATE INDEX "idx_ventas_created_at" ON "public"."ventas" ("created_at");

-- ----------------------------------------------------------------------------
-- ventas_detalles: líneas de detalle de cada venta
-- ----------------------------------------------------------------------------
CREATE TABLE "public"."ventas_detalles" (
  "id"              uuid NOT NULL DEFAULT uuid_generate_v4(),
  "venta_id"        uuid NOT NULL,
  "producto_id"     uuid NOT NULL,
  "cantidad"        integer NOT NULL,
  "precio_unitario" numeric(12,2) NOT NULL,
  "subtotal"        numeric(12,2) NOT NULL,
  CONSTRAINT "PK_ventas_detalles" PRIMARY KEY ("id")
);

-- (Opcional / congelado) incidencias_diarias
-- CREATE TABLE "public"."incidencias_diarias" (
--   "id"             uuid NOT NULL DEFAULT uuid_generate_v4(),
--   "usuario_id"     uuid NOT NULL,
--   "sesion_caja_id" uuid,
--   "titulo"         character varying(150),
--   "descripcion"    text NOT NULL,
--   "prioridad"      "public"."incidencias_diarias_prioridad_enum" NOT NULL DEFAULT 'NORMAL',
--   "created_at"     TIMESTAMPTZ NOT NULL DEFAULT now(),
--   CONSTRAINT "PK_incidencias" PRIMARY KEY ("id")
-- );
-- CREATE INDEX "idx_incidencias_created_at" ON "public"."incidencias_diarias" ("created_at");

-- ============================================================================
-- 3. RELACIONES (FOREIGN KEYS)
-- ============================================================================
-- productos_series -> productos (CASCADE: si se borra el producto, se borran sus series)
ALTER TABLE "public"."productos_series"
  ADD CONSTRAINT "FK_productos_series_producto"
  FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id")
  ON DELETE CASCADE;

-- productos -> categorias (SET NULL: si se borra la categoría, producto queda sin categoría)
ALTER TABLE "public"."productos"
  ADD CONSTRAINT "FK_productos_categoria"
  FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias"("id")
  ON DELETE SET NULL;

-- sesiones_caja -> usuarios
ALTER TABLE "public"."sesiones_caja"
  ADD CONSTRAINT "FK_sesiones_caja_usuario"
  FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id");

-- movimientos_caja -> sesiones_caja
ALTER TABLE "public"."movimientos_caja"
  ADD CONSTRAINT "FK_movimientos_caja_sesion"
  FOREIGN KEY ("sesion_caja_id") REFERENCES "public"."sesiones_caja"("id");

-- movimientos_caja -> usuarios
ALTER TABLE "public"."movimientos_caja"
  ADD CONSTRAINT "FK_movimientos_caja_usuario"
  FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id");

-- servicio_repuestos -> ordenes_servicio (CASCADE)
ALTER TABLE "public"."servicio_repuestos"
  ADD CONSTRAINT "FK_servicio_repuestos_orden"
  FOREIGN KEY ("orden_servicio_id") REFERENCES "public"."ordenes_servicio"("id")
  ON DELETE CASCADE;

-- servicio_repuestos -> productos
ALTER TABLE "public"."servicio_repuestos"
  ADD CONSTRAINT "FK_servicio_repuestos_producto"
  FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id");

-- ordenes_servicio -> usuarios (tecnico, SET NULL)
ALTER TABLE "public"."ordenes_servicio"
  ADD CONSTRAINT "FK_ordenes_servicio_tecnico"
  FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id")
  ON DELETE SET NULL;

-- token_blacklist -> usuarios
ALTER TABLE "public"."token_blacklist"
  ADD CONSTRAINT "FK_token_blacklist_usuario"
  FOREIGN KEY ("user_id") REFERENCES "public"."usuarios"("id")
  ON DELETE CASCADE;

-- ventas -> sesiones_caja
ALTER TABLE "public"."ventas"
  ADD CONSTRAINT "FK_ventas_sesion"
  FOREIGN KEY ("sesion_caja_id") REFERENCES "public"."sesiones_caja"("id");

-- ventas -> usuarios
ALTER TABLE "public"."ventas"
  ADD CONSTRAINT "FK_ventas_usuario"
  FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id");

-- ventas_detalles -> ventas (CASCADE)
ALTER TABLE "public"."ventas_detalles"
  ADD CONSTRAINT "FK_ventas_detalles_venta"
  FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id")
  ON DELETE CASCADE;

-- ventas_detalles -> productos
ALTER TABLE "public"."ventas_detalles"
  ADD CONSTRAINT "FK_ventas_detalles_producto"
  FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id");