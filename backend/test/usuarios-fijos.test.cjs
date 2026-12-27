const { test } = require('node:test');
const assert = require('node:assert/strict');

// AuthController importa @nestjs/common y decoradores de rutas; para aislar la
// lógica del endpoint 'register' evitamos levantar Nest y probamos la clase
// compilada directamente con un contexto mínimo.
const { AuthController } = require('../dist/auth/auth.controller');

function buildController() {
  const authService = { register: () => { throw new Error('no debería llamarse'); } };
  return new AuthController(authService);
}

test('POST /auth/register está deshabilitado y responde 403', async () => {
  const controller = buildController();

  await assert.rejects(
    async () => controller.register({}, { user: { rol: 5 } }),
    (err) => {
      // ForbiddenException de Nest → status 403
      assert.equal(typeof err.getStatus === 'function' ? err.getStatus() : err.status, 403);
      return true;
    },
  );
});

test('el registro queda bloqueado incluso para un admin autenticado', async () => {
  const controller = buildController();
  let called = false;
  // Incluso con rol admin, el endpoint debe rechazar.
  await assert.rejects(
    async () => {
      called = true;
      await controller.register(
        { username: 'nuevo@x.com', nombreCompleto: 'Nuevo', password: 'abc12345' },
        { user: { rol: 5 } },
      );
    },
    /registro de usuarios está deshabilitado/i,
  );
  assert.equal(called, true);
});
