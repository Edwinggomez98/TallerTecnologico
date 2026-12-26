-- =============================================================================
-- Migración 004 — Índices de rendimiento para consultas frecuentes
-- Proyecto: Taller Tecnológico
-- Ejecutar UNA sola vez contra la base existente:
--   psql -f 004_indices_rendimiento.sql
--
-- Notas:
-- - Todos los índices son aditivos (CREATE INDEX IF NOT EXISTS) y NO alteran
--   datos ni el esquema lógico de la aplicación.
-- - Cubren los filtros y joins más usados por la API:
--     * movimientos de caja por sesión/fecha/usuario (reportes y cierre de caja)
--     * sesiones abiertas/cerradas más recientes (dashboard y apertura)
--     * joins de detalle (ventas_detalles, servicio_repuestos, productos_series)
--     * listados de órdenes de servicio y de deudas.
-- =============================================================================

-- Movimientos de caja ---------------------------------------------------------
-- Reportes por fecha/sesión y "última transacción" del dashboard.
CREATE INDEX IF NOT EXISTS idx_movimientos_caja_sesion_created
  ON public.movimientos_caja (sesion_caja_id, created_at DESC);

-- Reportes filtrados por usuario (cajero).
CREATE INDEX IF NOT EXISTS idx_movimientos_caja_usuario_created
  ON public.movimientos_caja (usuario_id, created_at DESC);

-- Sesiones de caja ------------------------------------------------------------
-- getSesionActiva + apertura (sesión abierta más reciente).
CREATE INDEX IF NOT EXISTS idx_sesiones_caja_estado_apertura
  ON public.sesiones_caja (estado, fecha_apertura DESC);

-- Última sesión cerrada (dashboard y apertura de caja).
CREATE INDEX IF NOT EXISTS idx_sesiones_caja_estado_cierre
  ON public.sesiones_caja (estado, fecha_cierre DESC);

-- Ventas ----------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_ventas_sesion_created
  ON public.ventas (sesion_caja_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ventas_usuario_created
  ON public.ventas (usuario_id, created_at DESC);

-- FK de detalle: sin este índice el JOIN de ventas -> detalles hace seq scan.
CREATE INDEX IF NOT EXISTS idx_ventas_detalles_venta
  ON public.ventas_detalles (venta_id);

CREATE INDEX IF NOT EXISTS idx_ventas_detalles_producto
  ON public.ventas_detalles (producto_id);

-- Servicios / taller ----------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_servicio_repuestos_orden
  ON public.servicio_repuestos (orden_servicio_id);

CREATE INDEX IF NOT EXISTS idx_servicio_repuestos_producto
  ON public.servicio_repuestos (producto_id);

-- Listado del taller y equipos pendientes del dashboard (ORDER BY created_at).
CREATE INDEX IF NOT EXISTS idx_ordenes_servicio_created
  ON public.ordenes_servicio (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ordenes_servicio_tecnico
  ON public.ordenes_servicio (tecnico_id);

-- Series de producto (validación/venta de series por producto + estado) --------
CREATE INDEX IF NOT EXISTS idx_productos_series_producto_estado
  ON public.productos_series (producto_id, estado);

-- Deudas ----------------------------------------------------------------------
-- `deudas` se crea vía synchronize/entidad (no aparece en schema.sql), así que
-- se protege con to_regclass para no romper la migración en bases parciales.
DO $$
BEGIN
  IF to_regclass('public.deudas') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_deudas_fecha_created
               ON public.deudas (fecha DESC, created_at DESC)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_deudas_saldada_fecha
               ON public.deudas (saldada, fecha DESC)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_deudas_usuario
               ON public.deudas (usuario_id)';
  END IF;
END
$$;
