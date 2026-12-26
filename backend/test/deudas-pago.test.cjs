// Ejecutar tras npm run build: node --test test/deudas-pago.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DeudasService } = require('../dist/deudas/deudas.service');
const { Deuda } = require('../dist/entities/deuda.entity');
const { SesionCaja } = require('../dist/entities/sesion-caja.entity');
const { MovimientoCaja } = require('../dist/entities/movimiento-caja.entity');

function fixture({ tipo = 'ENTRANTE', abierta = true, fallaMovimiento = false } = {}) {
  let deuda = { id: 'deuda-1', saldada: false, monto: '25.50', moneda: 'USD', tipo, contraparte: 'Prueba' };
  let movimientos = [];
  const locks = [];
  // Serializa las transacciones como el bloqueo de fila; no sustituye una prueba PostgreSQL.
  let cola = Promise.resolve();
  const dataSource = {
    transaction(fn) {
      const tarea = cola.then(async () => {
        let copia = { ...deuda };
        const nuevos = [];
        const manager = { getRepository(entity) {
          if (entity === Deuda) return {
            findOne: async (q) => { locks.push(q.lock); return copia; },
            save: async (d) => { copia = { ...d }; return copia; },
          };
          if (entity === SesionCaja) return { findOne: async (q) => {
            // Caja única compartida: la búsqueda no se filtra por usuario.
            assert.deepEqual(q.where, { estado: 'ABIERTA' });
            assert.equal(q.lock.mode, 'pessimistic_write');
            return abierta ? { id: 'caja-1' } : null;
          } };
          if (entity === MovimientoCaja) return {
            create: (m) => m,
            save: async (m) => { if (fallaMovimiento) throw new Error('Fallo de persistencia'); nuevos.push(m); return m; },
          };
          throw new Error('Repositorio inesperado');
        } };
        const resultado = await fn(manager);
        deuda = copia;
        movimientos.push(...nuevos);
        return resultado;
      });
      cola = tarea.catch(() => {});
      return tarea;
    },
  };
  // Stub de CajaService: replica el movimiento con los parámetros que recibe.
  // El servicio real centraliza la creación del movimiento en CajaService, por
  // eso el constructor lo recibe como segundo argumento.
  const cajaService = {
    registrarMovimiento: async (params, manager) => {
      const repo = manager.getRepository(MovimientoCaja);
      const movimiento = repo.create({
        sesionCajaId: params.sesionCajaId,
        usuarioId: params.usuarioId,
        tipo: params.tipo === 'INGRESO' ? 'INGRESO_MANUAL' : 'EGRESO_MANUAL',
        direccion: params.tipo === 'INGRESO' ? 'entrada' : 'salida',
        monto: params.monto,
        moneda: params.moneda,
        metodoPago: params.metodoPago,
        referenciaId: params.referenciaId,
        concepto: params.concepto,
      });
      return repo.save(movimiento);
    },
  };
  return {
    service: new DeudasService({}, cajaService, dataSource),
    estado: () => ({ deuda, movimientos, locks }),
  };
}

test('sin registrar en caja: paga incluso sin sesión abierta', async () => {
  const f = fixture({ abierta: false });
  await f.service.marcarSaldada('deuda-1', 'usuario-1', { saldada: true, registrarEnCaja: false });
  assert.equal(f.estado().deuda.saldada, true);
  assert.equal(f.estado().movimientos.length, 0);
});
for (const [tipo, movimiento, direccion] of [['ENTRANTE', 'INGRESO_MANUAL', 'entrada'], ['SALIENTE', 'EGRESO_MANUAL', 'salida']]) {
  test(`${tipo}: crea el movimiento con importe, moneda, usuario, dirección y método correctos`, async () => {
    const f = fixture({ tipo });
    await f.service.marcarSaldada('deuda-1', 'usuario-1', { registrarEnCaja: true, metodoPago: 'TRANSFERENCIA' });
    assert.equal(f.estado().deuda.saldada, true);
    assert.deepEqual(f.estado().movimientos[0], {
      sesionCajaId: 'caja-1', usuarioId: 'usuario-1', tipo: movimiento,
      // Cobro de cliente = entrada; pago a proveedor = salida (campo explícito, punto 4).
      direccion, monto: 25.5,
      moneda: 'USD', metodoPago: 'TRANSFERENCIA', referenciaId: 'deuda-1',
      concepto: `${tipo === 'ENTRANTE' ? 'Cobro' : 'Pago'} de deuda: Prueba`,
    });
  });
}
test('sin caja abierta: no guarda ni estado ni movimiento', async () => {
  const f = fixture({ abierta: false });
  await assert.rejects(f.service.marcarSaldada('deuda-1', 'usuario-1', { registrarEnCaja: true }), /No hay caja abierta/);
  assert.equal(f.estado().deuda.saldada, false);
  assert.equal(f.estado().movimientos.length, 0);
});
test('fallo del movimiento: se conserva pendiente', async () => {
  const f = fixture({ fallaMovimiento: true });
  await assert.rejects(f.service.marcarSaldada('deuda-1', 'usuario-1', { registrarEnCaja: true }), /Fallo de persistencia/);
  assert.equal(f.estado().deuda.saldada, false);
});
test('reintentos concurrentes: un solo movimiento bajo bloqueo de fila', async () => {
  const f = fixture();
  await Promise.all([1, 2].map(() => f.service.marcarSaldada('deuda-1', 'usuario-1', { registrarEnCaja: true })));
  assert.equal(f.estado().movimientos.length, 1);
  assert.ok(f.estado().locks.every((l) => l.mode === 'pessimistic_write'));
});
test('reactivar no modifica caja ni permite crear un movimiento', async () => {
  const f = fixture();
  await f.service.marcarSaldada('deuda-1', 'usuario-1', { registrarEnCaja: true });
  await assert.rejects(f.service.marcarSaldada('deuda-1', 'usuario-1', { saldada: false, registrarEnCaja: true }), /Solo se puede/);
  await f.service.marcarSaldada('deuda-1', 'usuario-1', { saldada: false });
  assert.equal(f.estado().deuda.saldada, false);
  assert.equal(f.estado().movimientos.length, 1);
});
