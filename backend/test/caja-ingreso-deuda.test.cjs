const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CajaService } = require('../dist/caja/caja.service');
const { Deuda } = require('../dist/entities/deuda.entity');
const { FondoReservaCaja } = require('../dist/entities/fondo-reserva-caja.entity');
const { MovimientoCaja } = require('../dist/entities/movimiento-caja.entity');
const { SesionCaja } = require('../dist/entities/sesion-caja.entity');

function fixture(config = { activo: false, porcentajeAutomatico: 10 }) {
  const movimientos = [];
  const deudas = [];
  const fondos = [];
  const sesion = { id: 'caja-1', estado: 'ABIERTA' };
  const fondoRepository = {
    findOne: async ({ where }) =>
      fondos.find((fondo) => fondo.mes === where.mes && fondo.anio === where.anio) ?? null,
    create: (fondo) => fondo,
    save: async (fondo) => {
      if (!fondos.includes(fondo)) fondos.push(fondo);
      return fondo;
    },
    // Simula el INSERT ... ON CONFLICT DO NOTHING usado al crear el mes.
    createQueryBuilder: () => ({
      insert: () => ({
        into: () => ({
          values: (value) => ({
            orIgnore: () => ({
              execute: async () => {
                const existe = fondos.some(
                  (fondo) => fondo.mes === value.mes && fondo.anio === value.anio,
                );
                if (!existe) fondos.push({ ...value });
              },
            }),
          }),
        }),
      }),
    }),
  };
  const dataSource = {
    transaction: async (work) => {
      const nuevosMovimientos = [];
      const nuevasDeudas = [];
      const manager = {
        getRepository(entity) {
          if (entity === SesionCaja) {
            return { findOne: async () => sesion };
          }
          if (entity === MovimientoCaja) {
            return {
              create: (movimiento) => movimiento,
              save: async (movimiento) => {
                nuevosMovimientos.push(movimiento);
                return movimiento;
              },
            };
          }
          if (entity === Deuda) {
            return {
              create: (deuda) => deuda,
              save: async (deuda) => {
                nuevasDeudas.push(deuda);
                return deuda;
              },
            };
          }
          if (entity === FondoReservaCaja) {
            return fondoRepository;
          }
          throw new Error('Repositorio inesperado');
        },
      };
      const result = await work(manager);
      movimientos.push(...nuevosMovimientos);
      deudas.push(...nuevasDeudas);
      return result;
    },
  };
  const configRepository = {
    findOne: async () => config,
    create: (value) => value,
    save: async (value) => value,
  };
  const tasasCambioService = {
    toUSD: (moneda, monto) => {
      if (moneda === 'COP') return monto / 4200;
      if (moneda === 'Bs') return monto / 950;
      return monto;
    },
    fromUSD: (moneda, monto) => {
      if (moneda === 'COP') return monto * 4200;
      if (moneda === 'Bs') return monto * 950;
      return monto;
    },
  };
  return {
    service: new CajaService(
      {},
      {},
      fondoRepository,
      configRepository,
      dataSource,
      {},
      tasasCambioService,
    ),
    movimientos,
    deudas,
    fondos,
  };
}

test('ingreso manual con deuda crea el saldo acreedor calculado en la misma moneda', async () => {
  const f = fixture();
  const movimiento = await f.service.crearMovimiento('usuario-1', {
    tipo: 'INGRESO',
    monto: 80,
    concepto: 'Ingreso de prueba',
    moneda: 'USD',
    metodoPago: 'EFECTIVO',
    deuda: { acreedor: 'Propietario', porcentaje: 12.5 },
  });

  assert.equal(movimiento.tipo, 'INGRESO_MANUAL');
  assert.equal(f.movimientos.length, 1);
  assert.deepEqual(f.deudas, [{
    contraparte: 'Propietario',
    tipo: 'SALIENTE',
    monto: 10,
    moneda: 'USD',
    notas: 'Generada por ingreso manual: Ingreso de prueba (12.5%)',
    usuarioId: 'usuario-1',
    saldada: false,
  }]);
});

test('reserva el porcentaje configurado del ingreso manual en la moneda original', async () => {
  const f = fixture({ activo: true, porcentajeAutomatico: 10 });
  await f.service.crearMovimiento('usuario-1', {
    tipo: 'INGRESO',
    monto: 10000,
    concepto: 'Asesoria',
    moneda: 'COP',
    metodoPago: 'EFECTIVO',
    deuda: { acreedor: 'Propietario', porcentaje: 20 },
  });

  assert.equal(f.fondos.length, 1);
  assert.equal(f.fondos[0].totalAcumuladoUSD, 0.24);
  assert.equal(f.fondos[0].desglosePorMoneda.COP, 1000);
  assert.equal(f.fondos[0].totalMovimientos, 1);
  assert.equal(f.deudas[0].monto, 2000);

  f.fondos[0].totalAcumuladoUSD = String(f.fondos[0].totalAcumuladoUSD);
  await f.service.crearMovimiento('usuario-1', {
    tipo: 'INGRESO',
    monto: 10000,
    concepto: 'Asesoria',
    moneda: 'COP',
    metodoPago: 'EFECTIVO',
  });
  assert.equal(f.fondos[0].totalAcumuladoUSD, 0.48);
  assert.equal(f.fondos[0].desglosePorMoneda.COP, 2000);
});

test('mantiene los aportes separados cuando ingresan en Bs y USD', async () => {
  const f = fixture({ activo: true, porcentajeAutomatico: 10 });
  for (const [monto, moneda] of [[45000, 'Bs'], [10, 'USD']]) {
    await f.service.crearMovimiento('usuario-1', {
      tipo: 'INGRESO',
      monto,
      concepto: 'Asesoria',
      moneda,
      metodoPago: 'EFECTIVO',
    });
  }

  assert.equal(f.fondos[0].desglosePorMoneda.Bs, 4500);
  assert.equal(f.fondos[0].desglosePorMoneda.USD, 1);
  assert.equal(f.fondos[0].totalAcumuladoUSD, 5.74);
});

test('rechaza acumular si el saldo previo del fondo no es numérico', async () => {
  const f = fixture({ activo: true, porcentajeAutomatico: 10 });
  f.fondos.push({
    mes: new Date().getMonth() + 1,
    anio: new Date().getFullYear(),
    totalAcumuladoUSD: 'NaN',
    desglosePorMoneda: {},
    totalMovimientos: 1,
  });

  await assert.rejects(
    f.service.crearMovimiento('usuario-1', {
      tipo: 'INGRESO',
      monto: 10000,
      concepto: 'Asesoria',
      moneda: 'COP',
      metodoPago: 'EFECTIVO',
    }),
    /total acumulado del fondo de reserva no es válido/,
  );
  assert.equal(f.movimientos.length, 0);
});

test('no permite asociar deudas a egresos manuales', async () => {
  const f = fixture();
  await assert.rejects(
    f.service.crearMovimiento('usuario-1', {
      tipo: 'EGRESO',
      monto: 80,
      concepto: 'Egreso de prueba',
      moneda: 'USD',
      metodoPago: 'EFECTIVO',
      deuda: { acreedor: 'cliente a', porcentaje: 10 },
    }),
    /Solo se puede asociar una deuda a un ingreso/,
  );
  assert.equal(f.movimientos.length, 0);
  assert.equal(f.deudas.length, 0);
});

test('rechaza una deuda cuyo porcentaje redondea a cero', async () => {
  const f = fixture();
  await assert.rejects(
    f.service.crearMovimiento('usuario-1', {
      tipo: 'INGRESO',
      monto: 0.01,
      concepto: 'Ingreso pequeño',
      moneda: 'USD',
      metodoPago: 'EFECTIVO',
      deuda: { acreedor: 'cliente a', porcentaje: 1 },
    }),
    /monto de deuda menor a 0.01/,
  );
  assert.equal(f.movimientos.length, 0);
  assert.equal(f.deudas.length, 0);
});
