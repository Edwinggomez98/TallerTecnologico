-- =============================================================================
-- Migración 002 — Fondo de Reserva de Caja
-- Proyecto: Taller Tecnológico
-- Ejecutar UNA sola vez contra la base existente (psql -f 002_fondo_reserva_caja.sql)
-- =============================================================================

-- 1) Tabla de configuración del fondo de reserva (singleton)
CREATE TABLE IF NOT EXISTS "public"."config_fondo_reserva" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "porcentaje_automatico" numeric(5,2) NOT NULL DEFAULT 10.00,
  "monto_fijo_manual_usd" numeric(12,2) NOT NULL DEFAULT 1.00,
  "activo" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_config_fondo_reserva" PRIMARY KEY ("id")
);

-- Insertar configuración por defecto si no existe
INSERT INTO "public"."config_fondo_reserva" ("porcentaje_automatico", "monto_fijo_manual_usd", "activo")
VALUES (10.00, 1.00, true)
ON CONFLICT DO NOTHING;

-- 2) Tabla del fondo de reserva por mes/año
CREATE TABLE IF NOT EXISTS "public"."fondo_reserva_caja" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "mes" integer NOT NULL,
  "anio" integer NOT NULL,
  "total_acumulado_usd" numeric(12,2) NOT NULL DEFAULT 0,
  "desglose_por_moneda" jsonb,
  "total_movimientos" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_fondo_reserva_caja" PRIMARY KEY ("id"),
  CONSTRAINT "uq_fondo_reserva_caja_mes_anio" UNIQUE ("mes", "anio")
);

-- Índices para consultas frecuentes
CREATE INDEX IF NOT EXISTS "idx_fondo_reserva_caja_anio_mes"
  ON "public"."fondo_reserva_caja" ("anio" DESC, "mes" DESC);

-- 3) Trigger para actualizar updated_at automáticamente
CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS "update_config_fondo_reserva_updated_at" ON "public"."config_fondo_reserva";
CREATE TRIGGER "update_config_fondo_reserva_updated_at"
BEFORE UPDATE ON "public"."config_fondo_reserva"
FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

DROP TRIGGER IF EXISTS "update_fondo_reserva_caja_updated_at" ON "public"."fondo_reserva_caja";
CREATE TRIGGER "update_fondo_reserva_caja_updated_at"
BEFORE UPDATE ON "public"."fondo_reserva_caja"
FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();