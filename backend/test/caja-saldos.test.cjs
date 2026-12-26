const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CajaService } = require('../dist/caja/caja.service');
const { TasasCambioService } = require('../dist/common/tasas-cambio.service');
const {
  CONCEPTOS_DISTRIBUCION_UTILIDAD,
} = require('../dist/common/utils/movimientos-query.util');
const { SesionCaja } = require('../dist/entities/sesion-caja.entity');
const { MovimientoCaja } = require('../dist/entities/movimiento-caja.entity');
const { DashboardService } = require('../dist/dashboard/dashboard.service');

const tasas = new TasasCambioService({ get: () => undefined });
const movimientos = [
  { id: 'income', tipo: 'INGRESO_MANUAL', direccion: 'entrada', monto: 100, moneda: 'USD', concepto: 'Venta' },
  { id: 'thony', tipo: 'EGRESO_MANUAL', direccion: 'salida', monto: 31000, moneda: 'COP', concepto: 'Retiro THONY' },
  { id: 'void', tipo: 'EGRESO_VENTA', direccion: 'salida', monto: 9500, moneda: 'Bs', concepto: 'Anulación venta' },
  { id: 'explicit-direction', tipo: 'INGRESO_MANUAL', direccion: 'salida', monto: 5, moneda: 'USD', concepto: 'Ajuste de caja' },
];

/** Misma regla de negocio compartida por el servicio y el SQL de reportes. */
function esDistribucion(m) {
  const direccion =
    m.direccion ??
    (String(m.tipo).startsWith('INGRESO') ? 'entrada' : 'salida');
  return (
    direccion === 'salida' &&
    m.tipo === 'EGRESO_MANUAL' &&
    CONCEPTOS_DISTRIBUCION_UTILIDAD.some((concepto) =>
      String(m.concepto ?? '').toLowerCase().includes(concepto),
    )
  );
}

/** Replica en JS la agregación SQL que usa el dashboard (GROUP BY). */
function aggregateRows(movs) {
  const map = new Map();
  for (const m of movs) {
    const direccion =
      m.direccion ??
      (String(m.tipo).startsWith('INGRESO') ? 'entrada' : 'salida');
    const esPropietario = esDistribucion(m);
    const esFondoReserva = String(m.concepto ?? '')
      .toLowerCase()
      .includes('fondo reserva');
    const key = `${String(m.moneda)}|${direccion}|${esPropietario}|${esFondoReserva}`;
    const row = map.get(key) ?? {
      moneda: m.moneda,
      direccion,
      es_thony: esPropietario,
      es_fondo_reserva: esFondoReserva,
      cantidad: 0,
      total: 0,
    };
    row.cantidad += 1;
    row.total += Number(m.monto);
    map.set(key, row);
  }
  return [...map.values()].map((row) => ({ ...row, total: String(row.total) }));
}

/** Construye un DashboardService con los repositorios simulados. */
function buildDashboard(sesion, movs) {
  const qb = {
    leftJoinAndSelect() { return qb; },
    where() { return qb; },
    orderBy() { return qb; },
    take() { return qb; },
    getMany: async () => [],
  };
  return new DashboardService(
    { createQueryBuilder: () => qb },
    { findOne: async () => sesion },
    {
      query: async () => aggregateRows(movs),
      findOne: async () => movs[0],
    },
    {},
    tasas,
  );
}

function fixture(movimientosSesion = movimientos) {
  const sesion = {
    id: 'sesion-1',
    usuarioId: 'usuario-1',
    estado: 'ABIERTA',
    saldoInicial: [{ moneda: 'USD', saldo: 0 }],
    saldoFinal: null,
    movimientos: movimientosSesion,
  };
  const sesionRepository = {
    findOne: async () => sesion,
    createQueryBuilder() {
      const qb = {
        setLock() { return qb; },
        where() { return qb; },
        getOne: async () => sesion,
      };
      return qb;
    },
    save: async (value) => value,
  };
  const movimientoRepository = {
    find: async () => movimientosSesion,
    query: async () => aggregateRows(movimientosSesion),
    createQueryBuilder() {
      const qb = {
        leftJoinAndSelect() { return qb; },
        where() { return qb; },
        andWhere() { return qb; },
        orderBy() { return qb; },
        getMany: async () => movimientosSesion,
      };
      return qb;
    },
  };
  const dataSource = {
    transaction: (callback) => callback({
      getRepository(entity) {
        if (entity === SesionCaja) return sesionRepository;
        if (entity === MovimientoCaja) return movimientoRepository;
        throw new Error('Unexpected repository');
      },
    }),
  };
  return {
    sesion,
    service: new CajaService(
      sesionRepository,
      movimientoRepository,
      {},
      {},
      dataSource,
      { get: () => undefined },
      tasas,
    ),
  };
}

test('session summary and date report use direction, normalize totals, and add Propietario back to profit', async () => {
  const f = fixture();
  const resumen = await f.service.getResumen('sesion-1');
  const reporte = await f.service.reportesPorFecha({
    desde: '2026-01-01',
    hasta: '2026-12-31',
  });
  const detalle = await f.service.detallesCompleto('sesion-1');

  for (const result of [resumen, reporte, detalle]) {
    assert.equal(result.totalIngresos, 100);
    assert.equal(result.totalEgresos, 25);
    assert.equal(result.totalEgresosOperativosUSD, 15);
    assert.equal(result.totalSalidasPropietarioUSD, 10);
    assert.equal(result.gananciaNetaNegocioUSD, 85);
    assert.equal(result.saldoEsperado ?? result.saldoNetoUSD, 75);
    assert.equal(result.salidasPropietario.equivalentes.COP, 31000);
    assert.equal(result.salidasPropietario.equivalentes.Bs, 9500);
    assert.equal(result.salidasPropietario.equivalentes.USDT, 10);
    assert.equal(result.salidasPropietario.aviso, 'Distribución utilidad: 10.00 USD, 9500.00 Bs, 31000.00 COP, 10.00 USDT');
  }
  assert.equal(reporte.porTipo.INGRESO_MANUAL, 105);
});

test('cash close subtracts both manual and sale-reversal outflows using USD equivalents', async () => {
  const f = fixture();
  await f.service.cerrar('sesion-1', 'usuario-1', {
    saldoFinal: [{ moneda: 'USD', saldo: 75 }],
  });
  assert.equal(f.sesion.montoCierreEsperado, 75);
  assert.equal(f.sesion.montoCierreReal, 75);
  assert.equal(f.sesion.diferenciaCierre, 0);
});

test('cash close keeps expected balances isolated by currency', async () => {
  const f = fixture([
    { id: 'cop-expense', tipo: 'EGRESO_MANUAL', direccion: 'salida', monto: 3100, moneda: 'COP', concepto: 'Gasto COP' },
  ]);
  f.sesion.saldoInicial = [{ moneda: 'USD', saldo: 1 }];

  await f.service.cerrar('sesion-1', 'usuario-1', {
    saldoFinal: [{ moneda: 'USD', saldo: 0 }, { moneda: 'COP', saldo: 0 }],
  });

  assert.deepEqual(f.sesion.saldoEsperadoPorMoneda, [
    { moneda: 'USD', saldo: 1 },
    { moneda: 'COP', saldo: -3100 },
  ]);
  assert.equal(f.sesion.montoCierreEsperado, 0);
});

test('dashboard reports physical outflows separately from business profit', async () => {
  const f = fixture();
  const dashboard = buildDashboard(f.sesion, movimientos);

  const summary = await dashboard.getSummary();
  assert.equal(summary.resumenCaja.egresosHoy, 25);
  assert.equal(summary.resumenCaja.egresosOperativosHoy, 15);
  assert.equal(summary.resumenCaja.salidasPropietarioUSD, 10);
  assert.equal(summary.resumenCaja.gananciaNetaNegocioUSD, 85);
  assert.equal(summary.resumenCaja.saldoEsperado, 75);
  assert.match(summary.resumenCaja.avisoSalidasPropietario, /10\.00 USD, 9500\.00 Bs, 31000\.00 COP, 10\.00 USDT/);
});

test('Propietario outflows above business profit reduce cash below zero without reducing profit', async () => {
  const movimientosExtremos = [
    { id: 'income', tipo: 'INGRESO_MANUAL', direccion: 'entrada', monto: 100, moneda: 'USD', concepto: 'Venta' },
    { id: 'operating-expense', tipo: 'EGRESO_MANUAL', direccion: 'salida', monto: 20, moneda: 'USD', concepto: 'Gasto operativo' },
    { id: 'thony', tipo: 'EGRESO_MANUAL', direccion: 'salida', monto: 120, moneda: 'USD', concepto: 'Retiro Propietario' },
  ];
  const f = fixture(movimientosExtremos);
  const resumen = await f.service.getResumen('sesion-1');
  const reporte = await f.service.reportesPorFecha({
    desde: '2026-01-01',
    hasta: '2026-12-31',
  });

  assert.equal(resumen.gananciaNetaNegocioUSD, 80);
  assert.equal(reporte.gananciaNetaNegocioUSD, 80);
  assert.equal(resumen.totalEgresosOperativosUSD, 20);
  assert.equal(resumen.totalSalidasPropietarioUSD, 120);
  assert.equal(resumen.saldoEsperado, -40);
  assert.equal(
    resumen.saldoEsperado,
    resumen.totalIngresos - resumen.totalEgresosOperativosUSD - resumen.totalSalidasPropietarioUSD,
  );
});

test('un retiro del Fondo de Reserva no infla la ganancia ni los ingresos operativos', async () => {
  const movs = [
    { id: 'income', tipo: 'INGRESO_MANUAL', direccion: 'entrada', monto: 100, moneda: 'USD', concepto: 'Venta' },
    { id: 'fondo', tipo: 'EGRESO_MANUAL', direccion: 'salida', monto: 10, moneda: 'USD', concepto: 'Aporte Fondo Reserva (10%) - Venta' },
    { id: 'fondo-retiro', tipo: 'INGRESO_MANUAL', direccion: 'entrada', monto: 30, moneda: 'USD', concepto: 'Retiro Fondo Reserva - ajuste' },
    { id: 'gasto', tipo: 'EGRESO_MANUAL', direccion: 'salida', monto: 20, moneda: 'USD', concepto: 'Compra de bolsas' },
  ];
  const f = fixture(movs);

  const resumen = await f.service.getResumen('sesion-1');
  assert.equal(resumen.totalIngresosOperativosUSD, 100);
  assert.equal(resumen.totalIngresosCajaUSD, 130);
  assert.equal(resumen.totalFondoReservaRetirosUSD, 30);
  assert.equal(resumen.totalPropietarioUSD, 0);
  assert.equal(resumen.totalFondoReservaAportesUSD, 10);
  assert.equal(resumen.gananciaNetaNegocioUSD, 80);
  assert.equal(resumen.saldoEsperado, 100);
  assert.equal(resumen.salidasPropietario.fondoReservaRetiros.movimientos.length, 1);

  const reporte = await f.service.reportesPorFecha({ desde: '2026-01-01', hasta: '2026-12-31' });
  assert.equal(reporte.totalIngresosOperativosUSD, 100);
  assert.equal(reporte.totalIngresosCajaUSD, 130);
  assert.equal(reporte.totalFondoReservaRetirosUSD, 30);
  assert.equal(reporte.totalPropietarioUSD, 0);
  assert.equal(reporte.totalFondoReservaAportesUSD, 10);
  assert.equal(reporte.gananciaNetaNegocioUSD, 80);
  assert.equal(reporte.saldoNetoUSD, 100);

  const detalle = await f.service.detallesCompleto('sesion-1');
  assert.equal(detalle.totalIngresosOperativosUSD, 100);
  assert.equal(detalle.totalIngresosCajaUSD, 130);
  assert.equal(detalle.totalFondoReservaRetirosUSD, 30);
  assert.equal(detalle.gananciaNetaNegocioUSD, 80);

  const summary = await buildDashboard(f.sesion, movs).getSummary();
  assert.equal(summary.resumenCaja.ingresosHoy, 100);
  assert.equal(summary.resumenCaja.egresosHoy, 30);
  assert.equal(summary.resumenCaja.egresosOperativosHoy, 20);
  assert.equal(summary.resumenCaja.gananciaNetaNegocioUSD, 80);
  // El retiro del fondo sí entra al efectivo disponible.
  assert.equal(summary.resumenCaja.saldoEsperado, 100);
});

test('el aporte al fondo de reserva se clasifica como distribución en resumen, reporte, detalle y dashboard', async () => {
  const movs = [
    { id: 'income', tipo: 'INGRESO_MANUAL', direccion: 'entrada', monto: 100, moneda: 'USD', concepto: 'Venta' },
    { id: 'fondo', tipo: 'EGRESO_MANUAL', direccion: 'salida', monto: 10, moneda: 'USD', concepto: 'Aporte Fondo Reserva (10%) - Venta' },
    { id: 'gasto', tipo: 'EGRESO_MANUAL', direccion: 'salida', monto: 20, moneda: 'USD', concepto: 'Compra de bolsas' },
  ];
  const f = fixture(movs);

  const resultados = [
    await f.service.getResumen('sesion-1'),
    await f.service.reportesPorFecha({ desde: '2026-01-01', hasta: '2026-12-31' }),
    await f.service.detallesCompleto('sesion-1'),
  ];
  for (const r of resultados) {
    assert.equal(r.totalEgresosOperativosUSD, 20);
    assert.equal(r.totalSalidasPropietarioUSD, 10);
    assert.equal(r.gananciaNetaNegocioUSD, 80);
    assert.equal(r.totalEgresos, 30);
  }

  const summary = await buildDashboard(f.sesion, movs).getSummary();
  assert.equal(summary.resumenCaja.egresosOperativosHoy, 20);
  assert.equal(summary.resumenCaja.salidasPropietarioUSD, 10);
  assert.equal(summary.resumenCaja.gananciaNetaNegocioUSD, 80);
  assert.equal(summary.resumenCaja.egresosHoy, 30);
});
