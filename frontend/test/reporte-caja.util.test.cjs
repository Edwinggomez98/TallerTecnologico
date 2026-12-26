// Ejecutar: node --test test/reporte-caja.util.test.cjs
// Cubre formatMoney y la normalización/agrupación de deudas del reporte.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const ts = require(path.join(__dirname, '..', 'node_modules', 'typescript'));

// Transpila el util TS a CommonJS en memoria (sin depender de un browser/karma).
const srcPath = path.join(
  __dirname,
  '..',
  'src',
  'app',
  'core',
  'utils',
  'reporte-caja.util.ts',
);
const source = fs.readFileSync(srcPath, 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

const moduleObj = { exports: {} };
// eslint-disable-next-line no-new-func
new Function('exports', 'require', 'module', js)(
  moduleObj.exports,
  require,
  moduleObj,
);
const {
  formatMoney,
  formatMoneySigned,
  formatTasaCambio,
  agruparDeudas,
  normalizarContraparte,
  esMovimientoEntrada,
  esSalidaDistribucionUtilidad,
} = moduleObj.exports;

test('formatMoney usa coma de miles y punto decimal en todas las monedas', () => {
  assert.equal(formatMoney(1181, 'USD'), '1,181.00');
  assert.equal(formatMoney(1027400, 'COP'), '1,027,400');
  assert.equal(formatMoney(950, 'Bs'), '950');
  assert.equal(formatMoney(1234567.5, 'USDT'), '1,234,567.50');
});

test('formatMoneySigned marca el signo del neto', () => {
  assert.equal(formatMoneySigned(500, 'USD'), '+500.00');
  assert.equal(formatMoneySigned(-320, 'USD'), '-320.00');
  assert.equal(formatMoneySigned(-50000, 'COP'), '-50,000');
});

test('formatTasaCambio conserva decimales necesarios y miles con coma', () => {
  assert.equal(formatTasaCambio(3100), '3,100');
  assert.equal(formatTasaCambio(950), '950');
  assert.equal(formatTasaCambio(36.5), '36.5');
  assert.equal(formatTasaCambio(36.125), '36.125');
  assert.equal(formatTasaCambio(1), '1');
});

test('esMovimientoEntrada y esSalidaDistribucionUtilidad siguen la regla del backend', () => {
  // Dirección explícita manda sobre el tipo.
  assert.equal(
    esMovimientoEntrada({ tipo: 'INGRESO_MANUAL', direccion: 'salida' }),
    false,
  );
  assert.equal(
    esMovimientoEntrada({ tipo: 'EGRESO_MANUAL', direccion: 'entrada' }),
    true,
  );
  // Fallback histórico por tipo.
  assert.equal(esMovimientoEntrada({ tipo: 'INGRESO_VENTA' }), true);
  assert.equal(esMovimientoEntrada({ tipo: 'EGRESO_VENTA' }), false);

  // Propietario y aportes al fondo de reserva son distribución de utilidad...
  for (const concepto of [
    'Retiro Propietario',
    'Aporte Fondo Reserva (10%) - Venta',
    'Aporte manual Fondo Reserva',
  ]) {
    assert.equal(
      esSalidaDistribucionUtilidad({
        tipo: 'EGRESO_MANUAL',
        direccion: 'salida',
        concepto,
      }),
      true,
      concepto,
    );
  }
  // ...pero un egreso operativo normal no.
  assert.equal(
    esSalidaDistribucionUtilidad({
      tipo: 'EGRESO_MANUAL',
      direccion: 'salida',
      concepto: 'Compra de bolsas',
    }),
    false,
  );
  // Una entrada (aunque mencione fondo reserva) no es salida de distribución.
  assert.equal(
    esSalidaDistribucionUtilidad({
      tipo: 'INGRESO_MANUAL',
      direccion: 'entrada',
      concepto: 'Retiro Fondo Reserva',
    }),
    false,
  );
});

test('normalizarContraparte aplica trim, case-insensitive y alias', () => {
  assert.equal(normalizarContraparte('  Cliente A '), 'Cliente A');
  assert.equal(normalizarContraparte('cliente ae'), 'Cliente A');
  assert.equal(normalizarContraparte('proveedor a'), 'Proveedor A');
  assert.equal(normalizarContraparte('Propietario'), 'Propietario');
});

test('agruparDeudas suma por persona y moneda sin mezclar monedas', () => {
  const deudas = [
    { contraparte: 'cliente a', tipo: 'ENTRANTE', monto: 100, moneda: 'USD' },
    { contraparte: 'Cliente A', tipo: 'ENTRANTE', monto: 50000, moneda: 'COP' },
    { contraparte: 'Cliente A', tipo: 'ENTRANTE', monto: 50, moneda: 'USD' },
    { contraparte: 'comisiones propietario agosto', tipo: 'SALIENTE', monto: 30, moneda: 'USD' },
    { contraparte: 'sueldo propietario', tipo: 'SALIENTE', monto: 200, moneda: 'USD' },
  ];
  const r = agruparDeudas(deudas);

  // Una sola persona única (Cliente A), ignorando las entradas internas.
  assert.equal(r.personasUnicas, 1);
  assert.equal(r.totalRegistros, 5);

  // Totales por moneda, sin sumar USD + COP.
  assert.equal(r.totalEntrantePorMoneda.USD, 150);
  assert.equal(r.totalEntrantePorMoneda.COP, 50000);

  // Comisiones/sueldos van a la categoría interna.
  assert.equal(r.otrosInternosPorMoneda.USD, 230);

  // El monto de Cliente A en cada moneda queda separado en la fila agrupada.
  const cliente a = r.filas.find((f) => f.contraparte === 'Cliente A');
  assert.equal(cliente a.montosPorMoneda.USD, 150);
  assert.equal(cliente a.montosPorMoneda.COP, 50000);
  assert.equal(cliente a.esPersona, true);
});
