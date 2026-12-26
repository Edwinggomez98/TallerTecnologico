// Ejecutar tras npm run build: node --test test/caja-unica.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CajaService } = require('../dist/caja/caja.service');
const { TasasCambioService } = require('../dist/common/tasas-cambio.service');
const { SesionCaja } = require('../dist/entities/sesion-caja.entity');
const { MovimientoCaja } = require('../dist/entities/movimiento-caja.entity');

const tasas = new TasasCambioService({ get: () => undefined });

function buildService({ sesionAbierta = null, onMovimiento } = {}) {
  let ultimaBusquedaSesion;
  const sesionRepository = {
    findOne: async (opciones) => {
      ultimaBusquedaSesion = opciones;
      return sesionAbierta;
    },
    create: (value) => value,
    save: async (value) => ({ ...value, id: 'nueva-sesion' }),
  };
  const movimientoRepository = {
    create: (value) => value,
    save: async (value) => {
      onMovimiento?.(value);
      return value;
    },
  };
  const managerSesionRepo = {
    findOne: async (opciones) => {
      ultimaBusquedaSesion = opciones;
      return sesionAbierta;
    },
  };
  const managerMovimientoRepo = {
    create: (value) => value,
    save: async (value) => {
      onMovimiento?.(value);
      return value;
    },
  };
  const dataSource = {
    transaction: (callback) =>
      callback({
        getRepository(entity) {
          if (entity === SesionCaja) return managerSesionRepo;
          if (entity === MovimientoCaja) return managerMovimientoRepo;
          throw new Error('Repositorio inesperado');
        },
      }),
  };
  return {
    service: new CajaService(
      sesionRepository,
      movimientoRepository,
      {},
      {},
      dataSource,
      { get: () => undefined },
      tasas,
    ),
    ultimaBusqueda: () => ultimaBusquedaSesion,
  };
}

test('getSesionActiva busca la caja global, sin filtrar por usuario', async () => {
  const sesion = { id: 'caja-global', usuarioId: 'admin-1', estado: 'ABIERTA' };
  const f = buildService({ sesionAbierta: sesion });

  const activa = await f.service.getSesionActiva();

  assert.equal(activa.id, 'caja-global');
  assert.deepEqual(f.ultimaBusqueda().where, { estado: 'ABIERTA' });
});

test('abrir rechaza una segunda caja aunque la haya abierto otro usuario', async () => {
  const sesion = {
    id: 'caja-admin',
    usuarioId: 'admin-1',
    estado: 'ABIERTA',
    usuario: { nombreCompleto: 'Administrador' },
  };
  const f = buildService({ sesionAbierta: sesion });

  await assert.rejects(
    () => f.service.abrir('cajero-2', { saldoInicial: [{ moneda: 'USD', saldo: 10 }] }),
    /La caja ya está abierta por Administrador/,
  );
});

test('crearMovimiento sin sesionId usa la caja abierta global', async () => {
  let movimientoCreado;
  const sesion = { id: 'caja-global', estado: 'ABIERTA' };
  const f = buildService({
    sesionAbierta: sesion,
    onMovimiento: (m) => { movimientoCreado = m; },
  });

  const movimiento = await f.service.crearMovimiento('cajero-2', {
    tipo: 'EGRESO',
    concepto: 'Compra de insumos',
    monto: 5,
    moneda: 'USD',
    metodoPago: 'EFECTIVO',
  });

  assert.equal(movimiento.sesionCajaId, 'caja-global');
  assert.equal(movimientoCreado.usuarioId, 'cajero-2');
  assert.deepEqual(f.ultimaBusqueda().where, { estado: 'ABIERTA' });
});
