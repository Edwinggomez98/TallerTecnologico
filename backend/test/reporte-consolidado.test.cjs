// Ejecutar tras npm run build: node --test test/reporte-consolidado.test.cjs
// Valida las invariantes del reporte consolidado (punto 9 del requerimiento).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CajaService } = require('../dist/caja/caja.service');
const { TasasCambioService } = require('../dist/common/tasas-cambio.service');
const {
  CONCEPTOS_DISTRIBUCION_UTILIDAD,
} = require('../dist/common/utils/movimientos-query.util');

/** Tasas fijas con las que el servicio convierte a USD (defaults de enums/env). */
const TASAS = { USD: 1, USDT: 1, COP: 3100, Bs: 950 };

/** Misma regla de negocio compartida por el servicio y el SQL de reportes. */
function esDistribucionMovimiento(m) {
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

/** Replica en JS la agregación que el servicio ejecuta en SQL (GROUP BY). */
function aggregateRows(movs) {
  const map = new Map();
  for (const m of movs) {
    const direccion =
      m.direccion ??
      (String(m.tipo).startsWith('INGRESO') ? 'entrada' : 'salida');
    const esPropietario = esDistribucionMovimiento(m);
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

/** Misma regla de negocio que usa el servicio para el detalle de distribución. */
function esPropietarioMovimiento(m) {
  return esDistribucionMovimiento(m);
}

/** Retiro del fondo de reserva: entrada de caja con concepto "fondo reserva". */
function esRetiroFondoReserva(m) {
  const direccion =
    m.direccion ??
    (String(m.tipo).startsWith('INGRESO') ? 'entrada' : 'salida');
  return (
    direccion === 'entrada' &&
    String(m.concepto ?? '').toLowerCase().includes('fondo reserva')
  );
}

/**
 * Construye un CajaService con un repositorio de movimientos simulado.
 * `query()` simula la agregación SQL; `getMany()` decide qué detalle devolver
 * según la condición WHERE de cada consulta (distribución vs. retiros fondo);
 * `fechaPrimerMovimiento` usa el MIN simulado.
 */
function fixture(movs, { minCreatedAt = '2024-01-01T00:00:00.000Z' } = {}) {
  const movimientoRepository = {
    async query() {
      return aggregateRows(movs);
    },
    createQueryBuilder() {
      const condiciones = [];
      const qb = {
        leftJoinAndSelect() { return qb; },
        where() { return qb; },
        andWhere(sql) {
          if (typeof sql === 'string') condiciones.push(sql);
          return qb;
        },
        orderBy() { return qb; },
        select() { return qb; },
        async getMany() {
          const esConsultaRetirosFondo = condiciones.some((sql) =>
            sql.includes("= 'entrada'"),
          );
          return movs.filter(
            esConsultaRetirosFondo ? esRetiroFondoReserva : esPropietarioMovimiento,
          );
        },
        async getRawOne() { return { min: minCreatedAt }; },
      };
      return qb;
    },
  };
  const configService = { get: () => undefined }; // usa los defaults (COP 3100, Bs 950)
  return new CajaService(
    {},
    movimientoRepository,
    {},
    {},
    {},
    configService,
    new TasasCambioService(configService),
  );
}

const ingreso = (moneda, monto, extra = {}) => ({
  id: `i-${moneda}-${monto}`,
  tipo: 'INGRESO_MANUAL',
  direccion: 'entrada',
  moneda,
  monto,
  concepto: 'Ingreso',
  createdAt: '2024-02-01T10:00:00.000Z',
  ...extra,
});
const egreso = (moneda, monto, extra = {}) => ({
  id: `e-${moneda}-${monto}`,
  tipo: 'EGRESO_MANUAL',
  direccion: 'salida',
  moneda,
  monto,
  concepto: 'Gasto',
  createdAt: '2024-02-02T10:00:00.000Z',
  ...extra,
});

test('suma de netos por moneda convertidos a USD = ganancia neta del negocio', async () => {
  const svc = fixture([
    ingreso('USD', 1181),
    ingreso('COP', 1027400),
    ingreso('Bs', 95000),
    ingreso('USDT', 50),
    egreso('USD', 300),
    egreso('COP', 310000),
  ]);
  const r = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-12-31',
  });

  const sumaNetosUSD = Object.values(r.netoPorMonedaUSD).reduce(
    (a, b) => a + b,
    0,
  );
  assert.ok(
    Math.abs(sumaNetosUSD - r.gananciaNetaNegocioUSD) < 0.01,
    `netos(${sumaNetosUSD}) != ganancia(${r.gananciaNetaNegocioUSD})`,
  );
});

test('ingresos totales en USD = suma de ingresos por moneda convertidos', async () => {
  const svc = fixture([
    ingreso('USD', 1181),
    ingreso('COP', 1027400), // /3100 = 331.42
    ingreso('Bs', 95000), // /950 = 100
    ingreso('USDT', 50),
  ]);
  const r = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-12-31',
  });

  const sumaUSD = Object.values(r.ingresosPorMonedaUSD).reduce(
    (a, b) => a + b,
    0,
  );
  assert.ok(
    Math.abs(sumaUSD - r.totalIngresosUSD) < 0.01,
    `suma ingresos USD(${sumaUSD}) != total(${r.totalIngresosUSD})`,
  );
});

test('neto por moneda NO resta salidas Propietario; Propietario va aparte', async () => {
  const svc = fixture([
    ingreso('USD', 1000),
    egreso('USD', 200, { concepto: 'Propietario retiro' }),
    ingreso('COP', 310000),
    egreso('COP', 62000),
  ]);
  const r = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-12-31',
  });

  // Neto USD = 1000 - 0 egresos operativos (la salida Propietario NO es operativa).
  assert.equal(r.netoPorMonedaOriginal.USD, 1000);
  // Propietario registrado aparte en su moneda original.
  assert.equal(r.salidasPropietario.totalPorMonedaOriginal.USD, 200);
});

test('salidas Propietario por moneda suman el total de Propietario (USD)', async () => {
  const svc = fixture([
    ingreso('USD', 1000),
    egreso('USD', 100, { concepto: 'Propietario a' }),
    egreso('COP', 310000, { concepto: 'Propietario b' }), // 100 USD
    egreso('Bs', 95000, { concepto: 'thony c' }), // 100 USD
  ]);
  const r = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-12-31',
  });

  const sumaPropietarioUSD = Object.entries(r.salidasPropietario.totalPorMonedaOriginal)
    .reduce((acc, [mon, monto]) => acc + monto / TASAS[mon], 0);
  assert.ok(
    Math.abs(sumaPropietarioUSD - r.totalSalidasPropietarioUSD) < 0.01,
    `thony por moneda(${sumaPropietarioUSD}) != total(${r.totalSalidasPropietarioUSD})`,
  );
});

test('el aporte al fondo de reserva es distribución de utilidad, no gasto operativo', async () => {
  const svc = fixture([
    ingreso('USD', 1000),
    egreso('USD', 100, { concepto: 'Aporte Fondo Reserva (10%) - Venta' }),
    egreso('USD', 50, { concepto: 'Compra de bolsas' }),
  ]);
  const r = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-12-31',
  });

  assert.equal(r.totalEgresosOperativosUSD, 50);
  assert.equal(r.totalSalidasPropietarioUSD, 100);
  assert.equal(r.saldoNetoUSD, 850);
  assert.equal(r.gananciaNetaNegocioUSD, 950);
  assert.equal(r.salidasPropietario.totalPorMonedaOriginal.USD, 100);
  assert.equal(r.salidasPropietario.movimientos.length, 1);
  assert.equal(
    r.salidasPropietario.movimientos[0].concepto,
    'Aporte Fondo Reserva (10%) - Venta',
  );
});

test('separa los retiros de Propietario de los aportes al Fondo de Reserva', async () => {
  const svc = fixture([
    ingreso('USD', 1000),
    egreso('USD', 100, { concepto: 'Retiro THONY' }),
    egreso('USD', 80, { concepto: 'Aporte Fondo Reserva (10%) - Venta' }),
    egreso('COP', 310000, { concepto: 'Retiro Propietario en bolívares' }), // 100 USD
  ]);
  const r = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-12-31',
  });

  // Propietario solo suma sus retiros; el fondo de reserva va por separado.
  assert.equal(r.totalPropietarioUSD, 200);
  assert.equal(r.totalFondoReservaAportesUSD, 80);
  assert.equal(r.totalSalidasPropietarioUSD, 280);
  assert.equal(r.salidasPropietario.thony.totalUSD, 200);
  assert.equal(r.salidasPropietario.thony.totalPorMonedaOriginal.USD, 100);
  assert.equal(r.salidasPropietario.thony.totalPorMonedaOriginal.COP, 310000);
  assert.equal(r.salidasPropietario.fondoReserva.totalUSD, 80);
  assert.equal(r.salidasPropietario.fondoReserva.totalPorMonedaOriginal.USD, 80);
  assert.equal(r.salidasPropietario.fondoReservaRetiros.totalUSD, 0);

  // La distribución no es gasto operativo: la ganancia no se reduce.
  assert.equal(r.totalEgresosOperativosUSD, 0);
  assert.equal(r.gananciaNetaNegocioUSD, 1000);
  // El saldo de caja sí descuenta Propietario y el aporte al fondo.
  assert.equal(r.saldoNetoUSD, 720);

  // El detalle de distribución incluye ambos conceptos, con su categoría.
  const categorias = r.salidasPropietario.movimientos.map((m) => m.categoriaDistribucion);
  assert.deepEqual(categorias.sort(), ['fondoReserva', 'thony', 'thony']);
});

test('un retiro del Fondo de Reserva vuelve a la caja pero no es ingreso operativo', async () => {
  const svc = fixture([
    ingreso('USD', 500),
    egreso('USD', 50, { concepto: 'Aporte Fondo Reserva (10%) - Venta' }),
    ingreso('USD', 200, { concepto: 'Retiro Fondo Reserva - ajuste' }),
    egreso('USD', 30, { concepto: 'Compra de bolsas' }),
  ]);
  const r = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-12-31',
  });

  // Ingresos: operativos vs. caja (incluye el retiro del fondo).
  assert.equal(r.totalIngresosOperativosUSD, 500);
  assert.equal(r.totalIngresosUSD, 500);
  assert.equal(r.totalIngresosCajaUSD, 700);
  assert.equal(r.totalFondoReservaRetirosUSD, 200);

  // La ganancia del negocio no se infla con el retiro del fondo.
  assert.equal(r.gananciaNetaNegocioUSD, 470);
  assert.equal(r.totalEgresosOperativosUSD, 30);

  // El retiro del fondo no es una salida de distribución.
  assert.equal(r.totalPropietarioUSD, 0);
  assert.equal(r.totalFondoReservaAportesUSD, 50);
  assert.equal(r.totalSalidasPropietarioUSD, 50);
  assert.equal(r.salidasPropietario.movimientos.length, 1);

  // Detalle del retiro del fondo (entrada), separado de la distribución.
  assert.equal(r.salidasPropietario.fondoReservaRetiros.movimientos.length, 1);
  assert.equal(r.salidasPropietario.fondoReservaRetiros.movimientos[0].montoUSD, 200);
  assert.equal(
    r.salidasPropietario.fondoReservaRetiros.movimientos[0].categoriaDistribucion,
    'fondoReserva',
  );

  // Saldo de caja = 500 - 30 - 50 + 200 = 620.
  assert.equal(r.saldoNetoUSD, 620);
});

test('falla con error si una transacción no tiene monto válido', async () => {
  const svc = fixture([ingreso('USD', NaN)]);
  await assert.rejects(
    svc.getReporteConsolidado({ desde: '2024-01-01', hasta: '2024-12-31' }),
    /sin monto válido/,
  );
});

test('falla con error si una transacción no tiene moneda', async () => {
  const svc = fixture([ingreso(undefined, 100)]);
  await assert.rejects(
    svc.getReporteConsolidado({ desde: '2024-01-01', hasta: '2024-12-31' }),
    /sin moneda válida/,
  );
});

test('período COMPLETO deriva el inicio desde la primera transacción real', async () => {
  const svc = fixture([ingreso('USD', 100)], {
    minCreatedAt: '2023-09-04T00:00:00.000Z',
  });
  const r = await svc.getReporteConsolidado({ periodo: 'COMPLETO' });
  assert.equal(r.desde, '2023-09-04');
});

test('expone las tasas usadas por moneda', async () => {
  const svc = fixture([ingreso('USD', 100)]);
  const r = await svc.getReporteConsolidado({
    desde: '2024-01-01',
    hasta: '2024-12-31',
  });
  const cop = r.tasasUsadas.find((t) => t.moneda === 'COP');
  const bs = r.tasasUsadas.find((t) => t.moneda === 'Bs');
  assert.equal(cop.tasaPorUSD, 3100);
  assert.equal(bs.tasaPorUSD, 950);
});
