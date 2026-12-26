const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CajaService } = require('../dist/caja/caja.service');
const { TasasCambioService } = require('../dist/common/tasas-cambio.service');
const { SesionCaja } = require('../dist/entities/sesion-caja.entity');
const { MovimientoCaja } = require('../dist/entities/movimiento-caja.entity');
const { FondoReservaCaja } = require('../dist/entities/fondo-reserva-caja.entity');

const tasas = new TasasCambioService({ get: () => undefined });

function fixture({ fondo, sesion = { id: 'sesion-1', usuarioId: 'usuario-1', estado: 'ABIERTA' } } = {}) {
  const movimientosCreados = [];
  let fondoActual = fondo ? { ...fondo } : null;

  // getSesionActiva usa el repositorio externo (fuera de la transacción).
  const sesionExternoRepo = { findOne: async () => sesion };

  const sesionManagerRepo = { findOne: async () => sesion };
  const movimientoManagerRepo = {
    create: (data) => ({ ...data }),
    save: async (m) => {
      movimientosCreados.push(m);
      return { ...m, id: `mov-${movimientosCreados.length}` };
    },
  };
  const fondoManagerRepo = {
    findOne: async () => (fondoActual ? { ...fondoActual } : null),
    create: (data) => ({ ...data }),
    save: async (f) => {
      fondoActual = { ...f };
      return fondoActual;
    },
  };

  const manager = {
    getRepository(entity) {
      if (entity === SesionCaja) return sesionManagerRepo;
      if (entity === MovimientoCaja) return movimientoManagerRepo;
      if (entity === FondoReservaCaja) return fondoManagerRepo;
      throw new Error(`Repositorio no esperado: ${entity && entity.name}`);
    },
  };
  const dataSource = { transaction: (cb) => cb(manager) };

  const service = new CajaService(
    sesionExternoRepo,
    movimientoManagerRepo,
    fondoManagerRepo,
    {},
    dataSource,
    { get: () => undefined },
    tasas,
  );

  return { service, movimientosCreados, getFondo: () => fondoActual };
}

test('aporte manual suma al fondo del mes y registra un egreso de caja', async () => {
  const f = fixture({
    fondo: {
      mes: 10,
      anio: 2026,
      totalAcumuladoUSD: 100,
      desglosePorMoneda: { USD: 100 },
      totalMovimientos: 3,
    },
  });

  const fondo = await f.service.ajustarFondoReserva(
    { tipo: 'APORTE', monto: 50, moneda: 'USD', sesionCajaId: 'sesion-1' },
    'usuario-1',
  );

  assert.equal(fondo.totalAcumuladoUSD, 150);
  assert.equal(fondo.totalMovimientos, 4);
  assert.equal(fondo.desglosePorMoneda.USD, 150);
  assert.equal(f.movimientosCreados.length, 1);
  assert.equal(f.movimientosCreados[0].tipo, 'EGRESO_MANUAL');
  assert.equal(f.movimientosCreados[0].direccion, 'salida');
  assert.equal(f.movimientosCreados[0].monto, 50);
  assert.match(f.movimientosCreados[0].concepto, /Fondo Reserva/);
});

test('retiro manual resta del fondo del mes y registra un ingreso de caja', async () => {
  const f = fixture({
    fondo: {
      totalAcumuladoUSD: 100,
      desglosePorMoneda: { USD: 100 },
      totalMovimientos: 3,
    },
  });

  const fondo = await f.service.ajustarFondoReserva(
    { tipo: 'RETIRO', monto: 40, moneda: 'USD', sesionCajaId: 'sesion-1', concepto: 'compra repuesto' },
    'usuario-1',
  );

  assert.equal(fondo.totalAcumuladoUSD, 60);
  assert.equal(fondo.desglosePorMoneda.USD, 60);
  assert.equal(f.movimientosCreados.length, 1);
  assert.equal(f.movimientosCreados[0].tipo, 'INGRESO_MANUAL');
  assert.equal(f.movimientosCreados[0].direccion, 'entrada');
  assert.match(f.movimientosCreados[0].concepto, /compra repuesto/);
});

test('no permite retirar más de lo acumulado en el mes', async () => {
  const f = fixture({
    fondo: { totalAcumuladoUSD: 30, desglosePorMoneda: { USD: 30 }, totalMovimientos: 1 },
  });

  await assert.rejects(
    () =>
      f.service.ajustarFondoReserva(
        { tipo: 'RETIRO', monto: 50, moneda: 'USD', sesionCajaId: 'sesion-1' },
        'usuario-1',
      ),
    /No puedes retirar más de lo acumulado/,
  );
  assert.equal(f.movimientosCreados.length, 0);
});

test('un retiro en COP no puede consumir el saldo acumulado en USD', async () => {
  const f = fixture({
    fondo: {
      totalAcumuladoUSD: 100,
      desglosePorMoneda: { USD: 100, COP: 0 },
      totalMovimientos: 1,
    },
  });

  await assert.rejects(
    () =>
      f.service.ajustarFondoReserva(
        { tipo: 'RETIRO', monto: 310000, moneda: 'COP', sesionCajaId: 'sesion-1' },
        'usuario-1',
      ),
    /No puedes retirar más de lo acumulado en COP/,
  );
  assert.equal(f.getFondo().totalAcumuladoUSD, 100);
  assert.equal(f.getFondo().desglosePorMoneda.USD, 100);
  assert.equal(f.getFondo().desglosePorMoneda.COP, 0);
  assert.equal(f.movimientosCreados.length, 0);
});

test('un retiro en COP reduce únicamente el saldo acumulado en COP', async () => {
  const f = fixture({
    fondo: {
      totalAcumuladoUSD: 102,
      desglosePorMoneda: { USD: 100, COP: 6200 },
      totalMovimientos: 2,
    },
  });

  const fondo = await f.service.ajustarFondoReserva(
    { tipo: 'RETIRO', monto: 3100, moneda: 'COP', sesionCajaId: 'sesion-1' },
    'usuario-1',
  );

  assert.equal(fondo.totalAcumuladoUSD, 101);
  assert.equal(fondo.desglosePorMoneda.USD, 100);
  assert.equal(fondo.desglosePorMoneda.COP, 3100);
  assert.equal(f.movimientosCreados[0].moneda, 'COP');
});

test('exige una sesión de caja abierta cuando no se indica sesionCajaId', async () => {
  const f = fixture({ fondo: { totalAcumuladoUSD: 100, desglosePorMoneda: {}, totalMovimientos: 0 }, sesion: null });

  await assert.rejects(
    () => f.service.ajustarFondoReserva({ tipo: 'APORTE', monto: 10, moneda: 'USD' }, 'usuario-1'),
    /No hay caja abierta/,
  );
  assert.equal(f.movimientosCreados.length, 0);
});
