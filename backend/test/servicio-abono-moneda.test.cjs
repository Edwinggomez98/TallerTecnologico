const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ServiciosService } = require('../dist/servicios/servicios.service');
const { OrdenServicio } = require('../dist/entities/orden-servicio.entity');
const { SesionCaja } = require('../dist/entities/sesion-caja.entity');

test('initial service deposit enters cash in the currency of the estimate', async () => {
  let createdOrder;
  let movement;
  const ordenRepository = {
    create: (order) => order,
    createQueryBuilder() {
      const qb = {
        select() { return qb; },
        where() { return qb; },
        orderBy() { return qb; },
        limit() { return qb; },
        getRawOne: async () => null,
      };
      return qb;
    },
    findOne: async () => createdOrder,
  };
  const dataSource = {
    transaction: async (work) =>
      work({
        getRepository(entity) {
          if (entity === OrdenServicio) {
            return {
              create: (order) => order,
              save: async (order) => {
                createdOrder = { ...order, id: 'orden-1' };
                return createdOrder;
              },
            };
          }
          if (entity === SesionCaja) {
            return { findOne: async () => ({ id: 'caja-1' }) };
          }
          throw new Error('Repositorio inesperado');
        },
      }),
  };
  const cajaService = {
    registrarMovimiento: async (params) => {
      movement = params;
      return params;
    },
  };
  const service = new ServiciosService(
    ordenRepository,
    {},
    {},
    cajaService,
    dataSource,
  );

  await service.create(
    {
      clienteNombre: 'Cliente',
      clienteTelefono: '000',
      tipoEquipo: 'Laptop',
      fallaReportada: 'Prueba',
      montoEstimado: 50000,
      montoEstimadoMoneda: 'COP',
      abonoInicial: 10000,
    },
    'usuario-1',
  );

  assert.equal(movement.monto, 10000);
  assert.equal(movement.moneda, 'COP');
  assert.equal(movement.tipo, 'INGRESO');
});

function serviceForOrder(order) {
  let transactions = 0;
  const service = new ServiciosService(
    { findOne: async () => order },
    {},
    {},
    {},
    {
      transaction: async () => {
        transactions += 1;
      },
    },
  );
  return { service, transactions: () => transactions };
}

test('service abonos must use the order currency', async () => {
  const f = serviceForOrder({
    id: 'orden-1',
    estado: 'RECIBIDO',
    total: 100,
    abonoInicial: 0,
    montoPagado: 0,
    montoEstimadoMoneda: 'USD',
    monedaCobro: null,
  });

  await assert.rejects(
    f.service.registrarAbono('orden-1', 'usuario-1', {
      monto: 10000,
      moneda: 'COP',
      metodoPago: 'EFECTIVO',
    }),
    /La orden está cotizada en USD/,
  );
  assert.equal(f.transactions(), 0);
});

test('delivery cannot use a different currency from the order', async () => {
  const f = serviceForOrder({
    id: 'orden-1',
    estado: 'REPARADO',
    total: 100,
    abonoInicial: 0,
    montoPagado: 0,
    montoEstimadoMoneda: 'USD',
    monedaCobro: null,
  });

  await assert.rejects(
    f.service.entregar('orden-1', 'usuario-1', {
      montoCobrado: 10,
      moneda: 'COP',
    }),
    /La orden está cotizada en USD/,
  );
  assert.equal(f.transactions(), 0);
});

test('service currency cannot change after a payment has been recorded', async () => {
  const order = {
    id: 'orden-1',
    estado: 'RECIBIDO',
    montoPagado: 10,
    montoEstimadoMoneda: 'USD',
    monedaCobro: null,
  };
  const f = serviceForOrder(order);

  await assert.rejects(
    f.service.update('orden-1', { monedaCobro: 'COP' }),
    /No se puede cambiar la moneda de la orden/,
  );
  assert.equal(order.monedaCobro, null);
});

test('service orders cannot be closed through the general update endpoint', async () => {
  const f = serviceForOrder({
    id: 'orden-1',
    estado: 'RECIBIDO',
    montoPagado: 0,
    abonoInicial: 0,
    montoEstimadoMoneda: 'USD',
    monedaCobro: null,
  });

  await assert.rejects(
    f.service.update('orden-1', { estado: 'ENTREGADO' }),
    /Usa la acción de entrega o cancelación/,
  );
  assert.equal(f.transactions(), 0);
});

test('cancelling a paid service keeps the received amount and creates no refund', async () => {
  const order = {
    id: 'orden-1',
    estado: 'RECIBIDO',
    montoPagado: 50,
    abonoInicial: 50,
    montoEstimadoMoneda: 'COP',
    monedaCobro: null,
  };
  let refunds = 0;
  const service = new ServiciosService(
    { findOne: async () => order, save: async (value) => value },
    {},
    {},
    { registrarMovimiento: async () => { refunds += 1; } },
    {},
  );

  const cancelled = await service.cancelar('orden-1');

  assert.equal(cancelled.estado, 'CANCELADO');
  assert.equal(cancelled.montoPagado, 50);
  assert.equal(refunds, 0);
});
