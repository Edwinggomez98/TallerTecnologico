// Ejecutar tras npm run build: node --test test/caja-reportes-historial.test.cjs
// Cubre saldo inicial histórico, rango COMPLETO en reportesPorFecha y
// períodos predefinidos (MENSUAL) en el reporte consolidado.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CajaService } = require('../dist/caja/caja.service');
const { TasasCambioService } = require('../dist/common/tasas-cambio.service');

const tasas = new TasasCambioService({ get: () => undefined });

/**
 * Construye un CajaService simulado.
 * - `queryRows`: filas que devuelve la agregación SQL (usada por saldoAntesDe
 *   y por el consolidado).
 * - `diaMovimientos`: movimientos que devuelve el QueryBuilder de reportesPorFecha.
 * - `minCreatedAt`: valor simulado de MIN(created_at) para fechaPrimerMovimiento.
 */
function buildService({
  sesion = null,
  queryRows = [],
  diaMovimientos = [],
  minCreatedAt = '2024-02-01T00:00:00.000Z',
} = {}) {
  const sesionRepository = {
    findOne: async () => sesion,
  };
  const movimientoRepository = {
    query: async () => queryRows,
    createQueryBuilder() {
      const qb = {
        leftJoinAndSelect() { return qb; },
        where() { return qb; },
        andWhere() { return qb; },
        orderBy() { return qb; },
        select() { return qb; },
        async getMany() { return diaMovimientos; },
        async getRawOne() { return { min: minCreatedAt }; },
      };
      return qb;
    },
  };
  return new CajaService(
    sesionRepository,
    movimientoRepository,
    {},
    {},
    {},
    { get: () => undefined },
    tasas,
  );
}

const sesionAbiertaAbril = {
  id: 'sesion-historica',
  estado: 'CERRADA',
  fechaApertura: '2026-03-01T12:00:00.000Z',
  fechaCierre: '2026-03-15T12:00:00.000Z',
  saldoInicial: [{ moneda: 'USD', saldo: 100 }],
  saldoFinal: [{ moneda: 'USD', saldo: 999 }],
};

test('saldo inicial histórico usa la sesión vigente en la fecha aunque se haya cerrado después', async () => {
  const svc = buildService({
    sesion: sesionAbiertaAbril,
    queryRows: [
      { moneda: 'USD', direccion: 'entrada', es_thony: false, cantidad: 1, total: '50' },
    ],
    diaMovimientos: [
      {
        id: 'm-dia',
        tipo: 'INGRESO_MANUAL',
        direccion: 'entrada',
        monto: 20,
        moneda: 'USD',
        concepto: 'Venta del día',
        createdAt: '2026-03-10T10:00:00.000Z',
      },
    ],
  });

  const r = await svc.reportesPorFecha({
    desde: '2026-03-10',
    hasta: '2026-03-10',
  });

  assert.equal(r.porDia.length, 1);
  assert.equal(r.porDia[0].fecha, '2026-03-10');
  // 100 (saldo inicial) + 50 (movimientos entre apertura y el día) = 150
  assert.equal(r.porDia[0].saldoInicio.USD, 150);
  assert.equal(r.porDia[0].ingresos.USD, 20);
  assert.equal(r.porDia[0].saldoCierre.USD, 170);
});

test('saldo inicial histórico usa saldoFinal cuando la última sesión ya estaba cerrada', async () => {
  const sesionCerradaAntes = {
    id: 'sesion-cerrada',
    estado: 'CERRADA',
    fechaApertura: '2026-02-01T12:00:00.000Z',
    fechaCierre: '2026-03-05T12:00:00.000Z',
    saldoInicial: [{ moneda: 'USD', saldo: 100 }],
    saldoFinal: [{ moneda: 'USD', saldo: 220 }],
  };
  const svc = buildService({
    sesion: sesionCerradaAntes,
    queryRows: [],
    diaMovimientos: [],
  });

  const r = await svc.reportesPorFecha({
    desde: '2026-03-10',
    hasta: '2026-03-10',
  });

  // Sin movimientos en el rango, porDia queda vacío; verificamos vía el saldo
  // inicial que usa reportesPorFecha cuando sí hay un movimiento simulado.
  assert.equal(r.porDia.length, 0);

  const svcConMov = buildService({
    sesion: sesionCerradaAntes,
    queryRows: [],
    diaMovimientos: [
      {
        id: 'm-dia-2',
        tipo: 'INGRESO_MANUAL',
        direccion: 'entrada',
        monto: 10,
        moneda: 'USD',
        concepto: 'Venta',
        createdAt: '2026-03-10T10:00:00.000Z',
      },
    ],
  });
  const r2 = await svcConMov.reportesPorFecha({
    desde: '2026-03-10',
    hasta: '2026-03-10',
  });
  assert.equal(r2.porDia[0].saldoInicio.USD, 220);
  assert.equal(r2.porDia[0].saldoCierre.USD, 230);
});

test('reportesPorFecha con período COMPLETO deriva el desde desde el primer movimiento', async () => {
  const svc = buildService({
    sesion: null,
    diaMovimientos: [
      {
        id: 'm1',
        tipo: 'INGRESO_MANUAL',
        direccion: 'entrada',
        monto: 100,
        moneda: 'USD',
        concepto: 'Venta histórica',
        createdAt: '2024-02-01T10:00:00.000Z',
      },
    ],
    minCreatedAt: '2023-09-04T15:00:00.000Z',
  });

  const r = await svc.reportesPorFecha({ periodo: 'COMPLETO' });
  assert.equal(r.desde, '2023-09-04');
  assert.equal(r.totalMovimientos, 1);
});

test('reporte consolidado con período MENSUAL respeta el mes y no usa la primera transacción histórica', async () => {
  const svc = buildService({
    queryRows: [],
    diaMovimientos: [],
    minCreatedAt: '2023-01-01T00:00:00.000Z',
  });

  const r = await svc.getReporteConsolidado({
    periodo: 'MENSUAL',
    mes: '2024-02',
  });

  assert.equal(r.desde, '2024-02-01');
  assert.equal(r.hasta, '2024-02-29');
  assert.equal(r.diffDays, 29);
});

test('reporte consolidado calcula diffDays inclusivo sin contar un día extra', async () => {
  const svc = buildService({ queryRows: [], diaMovimientos: [] });

  const mismoDia = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-01-01',
  });
  assert.equal(mismoDia.diffDays, 1);

  const rango = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-01-31',
  });
  assert.equal(rango.diffDays, 31);
});
