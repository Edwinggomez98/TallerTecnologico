const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TasasCambioService } = require('../dist/common/tasas-cambio.service');

test('uses the environment rates and supports both Bolivar variable spellings', () => {
  const values = {
    CAJA_TASA_USD: '1',
    CAJA_TASA_USDT: '1.02',
    CAJA_TASA_COP: '4000',
    CAJA_TASA_Bs: '50',
  };
  const service = new TasasCambioService({ get: (key) => values[key] });
  assert.deepEqual(service.getTasas(), {
    USD: 1,
    USDT: 1.02,
    COP: 4000,
    Bs: 50,
  });
  assert.equal(service.toUSD('COP', 8000), 2);
  assert.equal(service.fromUSD('Bs', 2), 100);
});

test('uses the safe fallback only when a rate is not configured', () => {
  const service = new TasasCambioService({ get: () => undefined });
  assert.deepEqual(service.getTasas(), {
    USD: 1,
    USDT: 1,
    COP: 3100,
    Bs: 950,
  });
});

test('rejects a configured zero, negative, or non-numeric rate', () => {
  for (const value of ['0', '-1', 'invalid']) {
    const service = new TasasCambioService({
      get: (key) => key === 'CAJA_TASA_COP' ? value : undefined,
    });
    assert.throws(() => service.getTasa('COP'), /CAJA_TASA_COP/);
  }
});
