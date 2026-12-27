-- ============================================================================
-- Taller Tecnológico — SEED DE DEMOSTRACIÓN / RESET DE DATOS
-- ============================================================================
-- Deja la base con un conjunto de datos inicial coherente y listo para la demo:
--   * 4 categorías y 9 productos (algunos con series y stock bajo)
--   * 1 sesión de caja CERRADA (ayer) y 1 sesión ABIERTA (hoy)
--   * Ventas con detalle y sus movimientos de caja
--   * Órdenes de servicio en distintos estados (con repuestos y abonos)
--   * Deudas entrantes/salientes, flujo de clientes y fondo de reserva
--
-- IMPORTANTE:
--   * NO elimina la tabla `usuarios` para no romper el vínculo con Supabase
--     Auth (auth_user_id) ni las cuentas fijas admin/vendedor. Si la tabla está
--     vacía (primer arranque local) crea dos perfiles placeholder que el
--     backend enlaza al iniciar (UsuariosFijosService).
--   * Es idempotente: se puede ejecutar tantas veces como se quiera; trunca
--     todas las tablas de negocio y vuelve a insertar el seed.
--   * Las fechas son relativas a NOW() para que la demo siempre se vea "de hoy".
--
-- Uso:
--   node backend/scripts/db.cjs reset     (o npm run db:reset en backend)
--   En Supabase: ejecutar este archivo en SQL Editor o vía psql.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Limpieza de datos de negocio (RESTART IDENTITY reinicia categorias.id)
-- ----------------------------------------------------------------------------
TRUNCATE TABLE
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
  "public"."categorias"
RESTART IDENTITY CASCADE;

-- ----------------------------------------------------------------------------
-- 2. Contexto del seed: usuario admin y cajero
--    Se reutilizan los perfiles activos existentes; si no hay (BD nueva), se
--    crean placeholders con ids fijos que el arranque del backend enlazará.
-- ----------------------------------------------------------------------------
CREATE TEMP TABLE seed_ids (
  clave text PRIMARY KEY,
  id    uuid NOT NULL
) ON COMMIT DROP;

DO $$
DECLARE
  v_admin  uuid;
  v_cajero uuid;
BEGIN
  -- Admin: primer usuario activo con rol ADMIN (5).
  SELECT id INTO v_admin
  FROM public.usuarios
  WHERE rol = 5 AND activo = true
  ORDER BY created_at ASC, id ASC
  LIMIT 1;

  IF v_admin IS NULL THEN
    -- BD nueva: crear perfil placeholder (se enlaza con Supabase al arrancar).
    INSERT INTO public.usuarios (id, username, nombre_completo, rol, activo)
    VALUES ('00000000-0000-4000-8000-000000000001'::uuid,
            'admin@tudominio.com', 'Administrador', 5, true)
    ON CONFLICT (username) DO UPDATE
      SET activo = true, rol = EXCLUDED.rol, nombre_completo = EXCLUDED.nombre_completo
    RETURNING id INTO v_admin;
  END IF;

  -- Cajero: primer usuario activo con rol CAJERO (1).
  SELECT id INTO v_cajero
  FROM public.usuarios
  WHERE rol = 1 AND activo = true
  ORDER BY created_at ASC, id ASC
  LIMIT 1;

  IF v_cajero IS NULL THEN
    INSERT INTO public.usuarios (id, username, nombre_completo, rol, activo)
    VALUES ('00000000-0000-4000-8000-000000000002'::uuid,
            'vendedor@tudominio.com', 'Vendedor', 1, true)
    ON CONFLICT (username) DO UPDATE
      SET activo = true, rol = EXCLUDED.rol, nombre_completo = EXCLUDED.nombre_completo
    RETURNING id INTO v_cajero;
  END IF;

  -- Si no se pudo obtener un cajero distinto, se usa el admin para el seed.
  IF v_cajero IS NULL THEN
    v_cajero := v_admin;
  END IF;

  INSERT INTO seed_ids (clave, id) VALUES
    ('admin', v_admin),
    ('cajero', v_cajero);
END $$;

-- ----------------------------------------------------------------------------
-- 3. Categorías
-- ----------------------------------------------------------------------------
INSERT INTO public.categorias (nombre) VALUES
  ('Computación'),
  ('Repuestos'),
  ('Accesorios'),
  ('Redes');

-- ----------------------------------------------------------------------------
-- 4. Productos
-- ----------------------------------------------------------------------------
INSERT INTO public.productos
  (id, codigo_barras, nombre, descripcion, categoria_id, precio_costo, precio_venta, stock_actual, stock_minimo, requiere_serie)
VALUES
  (gen_random_uuid(), '7500000000011', 'Laptop HP 240 G7',
   'Laptop 14" Intel Core i3, 8GB RAM, 256GB SSD', 1, 210.00, 290.00, 5, 2, true),
  (gen_random_uuid(), '7500000000028', 'SSD Kingston A400 480GB',
   'Unidad de estado sólido SATA III 2.5"', 1, 24.00, 38.00, 17, 5, false),
  (gen_random_uuid(), '7500000000035', 'Memoria RAM DDR4 8GB',
   'Módulo SO-DIMM 2666MHz para laptop', 2, 14.00, 24.00, 11, 5, false),
  (gen_random_uuid(), '7500000000042', 'Cargador universal laptop 65W',
   'Cargador con adaptadores múltiples', 3, 7.00, 15.00, 3, 5, false),
  (gen_random_uuid(), '7500000000059', 'Mouse inalámbrico Logitech M185',
   'Mouse inalámbrico 2.4GHz con receptor USB', 3, 6.00, 12.00, 23, 8, false),
  (gen_random_uuid(), '7500000000066', 'Router TP-Link Archer C6',
   'Router inalámbrico dual band AC1200', 4, 28.00, 45.00, 3, 4, true),
  (gen_random_uuid(), '7500000000073', 'Pasta térmica Arctic MX-4',
   'Jeringa 4g de compuesto térmico', 2, 3.50, 8.00, 10, 3, false),
  (gen_random_uuid(), '7500000000080', 'Kit destornilladores de precisión',
   'Set de 24 puntas para reparación de equipos', 3, 9.00, 18.00, 2, 3, false),
  (gen_random_uuid(), '7500000000097', 'Pantalla LCD 15.6" 30 pines',
   'Repuesto de pantalla LED Full HD', 2, 35.00, 65.00, 4, 2, false);

-- Guardar ids de productos que se referencian entre tablas
INSERT INTO seed_ids (clave, id)
SELECT 'prod_laptop', id FROM public.productos WHERE codigo_barras = '7500000000011';
INSERT INTO seed_ids (clave, id)
SELECT 'prod_ssd', id FROM public.productos WHERE codigo_barras = '7500000000028';
INSERT INTO seed_ids (clave, id)
SELECT 'prod_ram', id FROM public.productos WHERE codigo_barras = '7500000000035';
INSERT INTO seed_ids (clave, id)
SELECT 'prod_charger', id FROM public.productos WHERE codigo_barras = '7500000000042';
INSERT INTO seed_ids (clave, id)
SELECT 'prod_mouse', id FROM public.productos WHERE codigo_barras = '7500000000059';
INSERT INTO seed_ids (clave, id)
SELECT 'prod_router', id FROM public.productos WHERE codigo_barras = '7500000000066';
INSERT INTO seed_ids (clave, id)
SELECT 'prod_paste', id FROM public.productos WHERE codigo_barras = '7500000000073';

-- Series para productos que requieren número de serie (coherentes con stock_actual)
INSERT INTO public.productos_series (producto_id, numero_serie, estado, created_at)
SELECT p.id, serie, 'DISPONIBLE', now() - interval '10 days'
FROM (
  VALUES
    ('7500000000011', 'LAP-HP-2026-0001'),
    ('7500000000011', 'LAP-HP-2026-0002'),
    ('7500000000011', 'LAP-HP-2026-0003'),
    ('7500000000011', 'LAP-HP-2026-0004'),
    ('7500000000011', 'LAP-HP-2026-0005'),
    ('7500000000066', 'RTR-TPL-2026-0001'),
    ('7500000000066', 'RTR-TPL-2026-0002'),
    ('7500000000066', 'RTR-TPL-2026-0003')
) AS s(codigo, serie)
JOIN public.productos p ON p.codigo_barras = s.codigo;

-- ----------------------------------------------------------------------------
-- 5. Configuración y fondo de reserva (mes actual)
-- ----------------------------------------------------------------------------
INSERT INTO public.config_fondo_reserva (porcentaje_automatico, monto_fijo_manual_usd, activo)
VALUES (10.00, 1.00, true);

INSERT INTO public.fondo_reserva_caja
  (mes, anio, total_acumulado_usd, desglose_por_moneda, total_movimientos)
VALUES
  (EXTRACT(MONTH FROM CURRENT_DATE)::int,
   EXTRACT(YEAR FROM CURRENT_DATE)::int,
   4.80,
   '{"USD": 4.80}'::jsonb,
   1);

-- ----------------------------------------------------------------------------
-- 6. Sesiones de caja: una CERRADA (ayer) y una ABIERTA (hoy)
-- ----------------------------------------------------------------------------
INSERT INTO seed_ids (clave, id) VALUES
  ('sesion_ayer', gen_random_uuid()),
  ('sesion_hoy',  gen_random_uuid());

-- Sesión cerrada de ayer:
--   Apertura: 100 USD + 155.000 COP (= 50 USD) = 150 USD
--   Ingresos: 62 USD + 37.200 COP (12 USD) + 14.250 Bs (15 USD) = 89 USD
--   Egresos:  20 USD (operativo) + 30 USD (retiro Propietario) = 50 USD
--   Cierre esperado/real: 150 + 89 - 50 = 189 USD
INSERT INTO public.sesiones_caja
  (id, usuario_id, monto_apertura, monto_cierre_esperado, monto_cierre_real,
   saldo_inicial, saldo_final, saldo_esperado_por_moneda, saldo_declarado,
   diferencia_apertura, notas_apertura, diferencia_cierre, notas_cierre,
   estado, fecha_apertura, fecha_cierre)
VALUES
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_ayer'),
   (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   150.00, 189.00, 189.00,
   '[{"moneda":"USD","saldo":100},{"moneda":"COP","saldo":155000},{"moneda":"Bs","saldo":0},{"moneda":"USDT","saldo":0}]'::jsonb,
   '[{"moneda":"USD","saldo":112},{"moneda":"COP","saldo":192200},{"moneda":"Bs","saldo":14250},{"moneda":"USDT","saldo":0}]'::jsonb,
   '[{"moneda":"USD","saldo":112},{"moneda":"COP","saldo":192200},{"moneda":"Bs","saldo":14250},{"moneda":"USDT","saldo":0}]'::jsonb,
   '[{"moneda":"USD","saldo":100},{"moneda":"COP","saldo":155000},{"moneda":"Bs","saldo":0},{"moneda":"USDT","saldo":0}]'::jsonb,
   0.00, 'Apertura de caja con fondo de 100 USD y 155.000 COP',
   0.00, 'Cierre cuadrado sin diferencias',
   'CERRADA',
   date_trunc('day', now()) - interval '1 day' + interval '8 hours',
   date_trunc('day', now()) - interval '1 day' + interval '20 hours');

-- Sesión abierta de hoy (caja única compartida):
INSERT INTO public.sesiones_caja
  (id, usuario_id, monto_apertura, saldo_inicial, saldo_declarado,
   diferencia_apertura, notas_apertura, estado, fecha_apertura)
VALUES
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'),
   (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   189.00,
   '[{"moneda":"USD","saldo":112},{"moneda":"COP","saldo":192200},{"moneda":"Bs","saldo":14250},{"moneda":"USDT","saldo":0}]'::jsonb,
   '[{"moneda":"USD","saldo":112},{"moneda":"COP","saldo":192200},{"moneda":"Bs","saldo":14250},{"moneda":"USDT","saldo":0}]'::jsonb,
   0.00, 'Apertura de hoy con el saldo de cierre de ayer',
   'ABIERTA',
   now() - interval '6 hours');

-- ----------------------------------------------------------------------------
-- 7. Ventas (ayer en sesión cerrada; hoy en sesión abierta)
-- ----------------------------------------------------------------------------
INSERT INTO seed_ids (clave, id) VALUES
  ('venta1', gen_random_uuid()),
  ('venta2', gen_random_uuid()),
  ('venta3', gen_random_uuid()),
  ('venta4', gen_random_uuid()),
  ('venta5', gen_random_uuid());

-- Ayer
INSERT INTO public.ventas
  (id, numero_ticket, sesion_caja_id, usuario_id, cliente_nombre, cliente_cedula,
   cliente_telefono, moneda, subtotal, descuento, total, metodo_pago, created_at)
VALUES
  ((SELECT id FROM seed_ids WHERE clave = 'venta1'), 'V-000001',
   (SELECT id FROM seed_ids WHERE clave = 'sesion_ayer'),
   (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   'María Pérez', 'V-12345678', '0414-5550101', 'USD', 62.00, 0.00, 62.00, 'EFECTIVO',
   date_trunc('day', now()) - interval '1 day' + interval '10 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'venta2'), 'V-000002',
   (SELECT id FROM seed_ids WHERE clave = 'sesion_ayer'),
   (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   'Cliente General', NULL, NULL, 'COP', 37200.00, 0.00, 37200.00, 'TRANSFERENCIA',
   date_trunc('day', now()) - interval '1 day' + interval '12 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'venta3'), 'V-000003',
   (SELECT id FROM seed_ids WHERE clave = 'sesion_ayer'),
   (SELECT id FROM seed_ids WHERE clave = 'admin'),
   'Andrés Salazar', 'V-20111222', '0424-5550202', 'Bs', 14250.00, 0.00, 14250.00, 'PUNTO',
   date_trunc('day', now()) - interval '1 day' + interval '15 hours');

-- Hoy (sesión abierta)
INSERT INTO public.ventas
  (id, numero_ticket, sesion_caja_id, usuario_id, cliente_nombre, cliente_cedula,
   cliente_telefono, moneda, subtotal, descuento, total, metodo_pago, created_at)
VALUES
  ((SELECT id FROM seed_ids WHERE clave = 'venta4'), 'V-000004',
   (SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'),
   (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   'Carlos Ruiz', 'V-19876543', '0412-5550303', 'USD', 50.00, 2.00, 48.00, 'EFECTIVO',
   now() - interval '2 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'venta5'), 'V-000005',
   (SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'),
   (SELECT id FROM seed_ids WHERE clave = 'admin'),
   'Cliente General', NULL, NULL, 'USD', 16.00, 0.00, 16.00, 'TRANSFERENCIA',
   now() - interval '1 hour');

INSERT INTO public.ventas_detalles
  (venta_id, producto_id, cantidad, precio_unitario, subtotal)
VALUES
  -- V-000001: SSD + RAM
  ((SELECT id FROM seed_ids WHERE clave = 'venta1'), (SELECT id FROM seed_ids WHERE clave = 'prod_ssd'), 1, 38.00, 38.00),
  ((SELECT id FROM seed_ids WHERE clave = 'venta1'), (SELECT id FROM seed_ids WHERE clave = 'prod_ram'), 1, 24.00, 24.00),
  -- V-000002: 2 mouse a 18.600 COP
  ((SELECT id FROM seed_ids WHERE clave = 'venta2'), (SELECT id FROM seed_ids WHERE clave = 'prod_mouse'), 2, 18600.00, 37200.00),
  -- V-000003: 1 cargador a 14.250 Bs
  ((SELECT id FROM seed_ids WHERE clave = 'venta3'), (SELECT id FROM seed_ids WHERE clave = 'prod_charger'), 1, 14250.00, 14250.00),
  -- V-000004: SSD + mouse con 2 USD de descuento
  ((SELECT id FROM seed_ids WHERE clave = 'venta4'), (SELECT id FROM seed_ids WHERE clave = 'prod_ssd'), 1, 38.00, 38.00),
  ((SELECT id FROM seed_ids WHERE clave = 'venta4'), (SELECT id FROM seed_ids WHERE clave = 'prod_mouse'), 1, 12.00, 12.00),
  -- V-000005: 2 pasta térmica
  ((SELECT id FROM seed_ids WHERE clave = 'venta5'), (SELECT id FROM seed_ids WHERE clave = 'prod_paste'), 2, 8.00, 16.00);

-- ----------------------------------------------------------------------------
-- 8. Órdenes de servicio
-- ----------------------------------------------------------------------------
INSERT INTO seed_ids (clave, id) VALUES
  ('orden1', gen_random_uuid()),
  ('orden2', gen_random_uuid()),
  ('orden3', gen_random_uuid()),
  ('orden4', gen_random_uuid()),
  ('orden5', gen_random_uuid());

INSERT INTO public.ordenes_servicio
  (id, numero_orden, cliente_nombre, cliente_cedula, cliente_telefono, tipo_equipo,
   marca_modelo, numero_serie, accesorios, falla_reportada, diagnostico_tecnico,
   nota_interna, estado, monto_estimado, monto_estimado_moneda, tecnico_id,
   costo_mano_obra, costo_repuestos, total, costo_total, monto_pagado,
   moneda_cobro, metodo_pago_cobro, abono_inicial, created_at, updated_at)
VALUES
  -- En revisión, con abono inicial de 20 USD (movimiento en caja de hoy)
  ((SELECT id FROM seed_ids WHERE clave = 'orden1'), 'OS-DEMO-0001',
   'Laura Gómez', 'V-17654321', '0414-5550404', 'Laptop', 'HP 240 G7', 'LAP-HP-2026-0001',
   'Cargador original, funda', 'No enciende y se calienta demasiado',
   'Se revisa placa madre y fuente de poder', 'Cliente autoriza presupuesto hasta 50 USD',
   'EN_REVISION', 45.00, 'USD', (SELECT id FROM seed_ids WHERE clave = 'admin'),
   45.00, 0.00, 45.00, 45.00, 20.00, NULL, NULL, 20.00,
   now() - interval '3 hours', now() - interval '2 hours'),
  -- Esperando repuesto (SSD), abono 30 USD
  ((SELECT id FROM seed_ids WHERE clave = 'orden2'), 'OS-DEMO-0002',
   'Pedro Díaz', 'V-14567890', '0424-5550505', 'PC de escritorio', 'Lenovo ThinkCentre', NULL,
   'Cable de poder', 'Pantalla azul al iniciar Windows',
   'Disco dañado; se requiere reemplazo por SSD', 'Instalar SSD y clonar sistema',
   'ESPERANDO_REPUESTO', 80.00, 'USD', (SELECT id FROM seed_ids WHERE clave = 'admin'),
   42.00, 38.00, 80.00, 80.00, 30.00, NULL, NULL, 30.00,
   now() - interval '2 days', now() - interval '1 day'),
  -- Reparado, pendiente de entrega (sin abono)
  ((SELECT id FROM seed_ids WHERE clave = 'orden3'), 'OS-DEMO-0003',
   'Ana Torres', 'V-13245678', '0416-5550606', 'Impresora', 'Epson L3110', NULL,
   'Cable USB', 'Atasca papel y no imprime a color',
   'Limpieza de cabezales y ajuste de rodillos', NULL,
   'REPARADO', 35.00, 'USD', (SELECT id FROM seed_ids WHERE clave = 'admin'),
   35.00, 0.00, 35.00, 35.00, 0.00, 'USD', 'EFECTIVO', 0.00,
   now() - interval '1 day', now() - interval '4 hours'),
  -- Entregado y pagado
  ((SELECT id FROM seed_ids WHERE clave = 'orden4'), 'OS-DEMO-0004',
   'José Ramírez', 'V-11999888', '0412-5550707', 'Smartphone', 'Samsung Galaxy A54', 'IMEI-356789012345678',
   NULL, 'Pantalla rota', 'Cambio de pantalla LCD', NULL,
   'ENTREGADO', 50.00, 'USD', (SELECT id FROM seed_ids WHERE clave = 'admin'),
   50.00, 0.00, 50.00, 50.00, 50.00, 'USD', 'EFECTIVO', 25.00,
   now() - interval '4 days', now() - interval '3 days'),
  -- Recién recibido
  ((SELECT id FROM seed_ids WHERE clave = 'orden5'), 'OS-DEMO-0005',
   'Daniela Castillo', 'V-18900900', '0414-5550808', 'Laptop', 'Lenovo IdeaPad 3', 'LAP-LEN-2026-0007',
   'Cargador', 'Teclado con teclas que no responden', NULL, NULL,
   'RECIBIDO', 40.00, 'USD', NULL,
   0.00, 0.00, 0.00, 0.00, 0.00, NULL, NULL, 0.00,
   now() - interval '30 minutes', now() - interval '30 minutes');

-- Repuesto usado en la orden 2 (SSD)
INSERT INTO public.servicio_repuestos
  (orden_servicio_id, producto_id, cantidad, precio_unitario)
VALUES
  ((SELECT id FROM seed_ids WHERE clave = 'orden2'),
   (SELECT id FROM seed_ids WHERE clave = 'prod_ssd'),
   1, 38.00);

-- ----------------------------------------------------------------------------
-- 9. Movimientos de caja
-- ----------------------------------------------------------------------------
-- 9.1 Sesión cerrada de ayer
--   Ingresos por ventas
INSERT INTO public.movimientos_caja
  (sesion_caja_id, usuario_id, tipo, direccion, monto, moneda, "metodoPago", concepto, referencia_id, created_at)
VALUES
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_ayer'), (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   'INGRESO_VENTA', 'entrada', 62.00, 'USD', 'EFECTIVO', 'Venta V-000001',
   (SELECT id FROM seed_ids WHERE clave = 'venta1'),
   date_trunc('day', now()) - interval '1 day' + interval '10 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_ayer'), (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   'INGRESO_VENTA', 'entrada', 37200.00, 'COP', 'TRANSFERENCIA', 'Venta V-000002',
   (SELECT id FROM seed_ids WHERE clave = 'venta2'),
   date_trunc('day', now()) - interval '1 day' + interval '12 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_ayer'), (SELECT id FROM seed_ids WHERE clave = 'admin'),
   'INGRESO_VENTA', 'entrada', 14250.00, 'Bs', 'PUNTO', 'Venta V-000003',
   (SELECT id FROM seed_ids WHERE clave = 'venta3'),
   date_trunc('day', now()) - interval '1 day' + interval '15 hours'),
  -- Egresos de ayer: compra operativa y retiro del propietario
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_ayer'), (SELECT id FROM seed_ids WHERE clave = 'admin'),
   'EGRESO_MANUAL', 'salida', 20.00, 'USD', 'EFECTIVO', 'Compra de repuestos a proveedor',
   NULL,
   date_trunc('day', now()) - interval '1 day' + interval '13 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_ayer'), (SELECT id FROM seed_ids WHERE clave = 'admin'),
   'EGRESO_MANUAL', 'salida', 30.00, 'USD', 'EFECTIVO', 'Retiro Propietario (thony)',
   NULL,
   date_trunc('day', now()) - interval '1 day' + interval '18 hours');

-- 9.2 Sesión abierta de hoy
--   Ingresos por ventas de hoy
INSERT INTO public.movimientos_caja
  (sesion_caja_id, usuario_id, tipo, direccion, monto, moneda, "metodoPago", concepto, referencia_id, created_at)
VALUES
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'), (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   'INGRESO_VENTA', 'entrada', 48.00, 'USD', 'EFECTIVO', 'Venta V-000004',
   (SELECT id FROM seed_ids WHERE clave = 'venta4'), now() - interval '2 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'), (SELECT id FROM seed_ids WHERE clave = 'admin'),
   'INGRESO_VENTA', 'entrada', 16.00, 'USD', 'TRANSFERENCIA', 'Venta V-000005',
   (SELECT id FROM seed_ids WHERE clave = 'venta5'), now() - interval '1 hour'),
  -- Abonos iniciales de órdenes de servicio
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'), (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   'INGRESO_SERVICIO', 'entrada', 20.00, 'USD', 'EFECTIVO', 'Abono inicial orden OS-DEMO-0001',
   (SELECT id FROM seed_ids WHERE clave = 'orden1'), now() - interval '3 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'), (SELECT id FROM seed_ids WHERE clave = 'admin'),
   'INGRESO_SERVICIO', 'entrada', 30.00, 'USD', 'EFECTIVO', 'Abono inicial orden OS-DEMO-0002',
   (SELECT id FROM seed_ids WHERE clave = 'orden2'), now() - interval '2 hours 30 minutes'),
  -- Egreso operativo
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'), (SELECT id FROM seed_ids WHERE clave = 'cajero'),
   'EGRESO_MANUAL', 'salida', 5.00, 'USD', 'EFECTIVO', 'Compra de insumos de limpieza',
   NULL, now() - interval '45 minutes'),
  -- Distribución de utilidad: aporte al fondo de reserva (10%) y retiro Propietario
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'), (SELECT id FROM seed_ids WHERE clave = 'admin'),
   'EGRESO_MANUAL', 'salida', 4.80, 'USD', 'EFECTIVO', 'Aporte fondo reserva 10%',
   NULL, now() - interval '40 minutes'),
  ((SELECT id FROM seed_ids WHERE clave = 'sesion_hoy'), (SELECT id FROM seed_ids WHERE clave = 'admin'),
   'EGRESO_MANUAL', 'salida', 10.00, 'USD', 'EFECTIVO', 'Retiro Propietario (thony)',
   NULL, now() - interval '20 minutes');

-- El abono de la orden 2 (30 USD) se registró en la sesión abierta de hoy;
-- vincular también servicio_id para los enlaces entre módulos.
UPDATE public.movimientos_caja
SET servicio_id = referencia_id
WHERE tipo IN ('INGRESO_SERVICIO', 'EGRESO_MANUAL')
  AND referencia_id IN ((SELECT id FROM seed_ids WHERE clave = 'orden1'),
                        (SELECT id FROM seed_ids WHERE clave = 'orden2'));

-- ----------------------------------------------------------------------------
-- 10. Deudas (entrantes = le deben a la tienda; salientes = la tienda debe)
-- ----------------------------------------------------------------------------
INSERT INTO public.deudas
  (fecha, contraparte, tipo, monto, moneda, notas, saldada, usuario_id, created_at)
VALUES
  (CURRENT_DATE - 2, 'Taller Vecino C.A.', 'ENTRANTE', 120.00, 'USD',
   'Repuestos electrónicos entregados en consignación', false,
   (SELECT id FROM seed_ids WHERE clave = 'admin'), now() - interval '2 days'),
  (CURRENT_DATE - 5, 'Luis Martínez', 'ENTRANTE', 45.00, 'USD',
   'Reparación de laptop pendiente de cobro', false,
   (SELECT id FROM seed_ids WHERE clave = 'cajero'), now() - interval '5 days'),
  (CURRENT_DATE - 7, 'Distribuidora TecnoAndes', 'SALIENTE', 210.00, 'USD',
   'Factura #A-1042 por lote de repuestos', false,
   (SELECT id FROM seed_ids WHERE clave = 'admin'), now() - interval '7 days'),
  (CURRENT_DATE - 15, 'Servicios Eléctricos del Este', 'SALIENTE', 35.00, 'USD',
   'Pago de electricidad del taller', true,
   (SELECT id FROM seed_ids WHERE clave = 'admin'), now() - interval '15 days'),
  (CURRENT_DATE - 10, 'María Pérez', 'ENTRANTE', 25.00, 'USD',
   'Saldo de venta cobrado en caja', true,
   (SELECT id FROM seed_ids WHERE clave = 'cajero'), now() - interval '10 days');

-- ----------------------------------------------------------------------------
-- 11. Flujo de clientes (registro diario)
-- ----------------------------------------------------------------------------
INSERT INTO public.flujo_clientes (usuario_id, consulta, compro, created_at)
VALUES
  ((SELECT id FROM seed_ids WHERE clave = 'cajero'), 'Consulta sobre cambio de pantalla de laptop', false, now() - interval '5 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'cajero'), 'Compró SSD de 480GB', true, now() - interval '2 hours 10 minutes'),
  ((SELECT id FROM seed_ids WHERE clave = 'admin'), 'Preguntó por routers inalámbricos', false, now() - interval '1 day 3 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'cajero'), 'Reparación de impresora Epson', true, now() - interval '1 day 5 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'admin'), 'Cotización de mantenimiento para PC de oficina', false, now() - interval '2 days 4 hours'),
  ((SELECT id FROM seed_ids WHERE clave = 'cajero'), 'Compró cargador para laptop', true, now() - interval '2 days 6 hours');

COMMIT;
