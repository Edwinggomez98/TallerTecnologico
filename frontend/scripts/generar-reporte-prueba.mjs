/**
 * Genera un PDF de PRUEBA del reporte de flujo de caja (período COMPLETO) sin
 * necesidad de base de datos ni navegador.
 *
 * Transpila en memoria `pdf.service.ts` + `reporte-caja.util.ts`, instancia el
 * PdfService real y renderiza un `ReporteConsolidado` de ejemplo (con las cifras
 * del requerimiento: USD 1,181.00 / COP 1,027,400) más un vlog de deudas.
 *
 * Uso: node scripts/generar-reporte-prueba.mjs
 * Salida: ./Reporte-Caja-Consolidado-completo-PRUEBA.pdf
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import ts from "typescript";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const root = path.join(__dirname, "..");

/** Transpila un .ts a CommonJS y lo evalúa con dependencias inyectadas. */
function loadTsModule(file, deps = {}) {
  const source = fs.readFileSync(file, "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      experimentalDecorators: true,
    },
  }).outputText;

  const moduleObj = { exports: {} };
  const localRequire = (id) => {
    if (deps[id]) return deps[id];
    try {
      return require(id);
    } catch {
      throw new Error(`No se pudo resolver '${id}' al transpolar ${file}`);
    }
  };
  new Function("exports", "require", "module", "__dirname", js)(
    moduleObj.exports,
    localRequire,
    moduleObj,
    path.dirname(file),
  );
  return moduleObj.exports;
}

// 1) Util puro (formatMoney + agruparDeudas).
const util = loadTsModule(
  path.join(root, "src", "app", "core", "utils", "reporte-caja.util.ts"),
);

// 2) jsPDF + autotable reales.
const jsPDFMod = require("jspdf");
const jsPDF = jsPDFMod.jsPDF ?? jsPDFMod.default ?? jsPDFMod;
const autoTableMod = require("jspdf-autotable");
const autoTable = autoTableMod.default ?? autoTableMod;

// 3) Stub del barrel '../../shared' con lo que el pdf.service realmente usa.
const sharedStub = {
  MONEDAS: ["USD", "COP", "Bs", "USDT"],
  METODO_PAGO_LABEL: {
    EFECTIVO: "Efectivo",
    PAGO_MOVIL: "Pago Móvil",
    ZELLE: "Zelle",
    PUNTO: "Punto",
    TRANSFERENCIA: "Transferencia",
    USDT: "USDT",
  },
  TIPO_DEUDA_LABEL: {
    ENTRANTE: "Le deben a la tienda",
    SALIENTE: "La tienda debe",
  },
};

// 4) PdfService real (transpilado). Se neutraliza `descargarPdf` (usa DOM).
const { PdfService } = loadTsModule(
  path.join(root, "src", "app", "core", "services", "pdf.service.ts"),
  {
    "../../shared": sharedStub,
    "../utils/reporte-caja.util": util,
    // El TS se transpila con interop: se accede como `jspdf_1.default`.
    jspdf: { default: jsPDF },
    "jspdf-autotable": { default: autoTable },
  },
);

const servicio = new PdfService();
// Reemplaza el guardado del navegador por escritura a disco.
servicio.descargarPdf = (doc, nombre) => {
  const out = path.join(root, nombre);
  fs.writeFileSync(out, Buffer.from(doc.output("arraybuffer")));
  console.log(`PDF generado: ${out}`);
};

// 5) Datos de prueba (período COMPLETO).
const Z = { USD: 0, COP: 0, Bs: 0, USDT: 0 };
const reporte = {
  totalIngresosUSD: 1181 + 1027400 / 3100 + 95000 / 950 + 50, // ≈ 1,893.42
  totalIngresosOperativosUSD: 1181 + 1027400 / 3100 + 95000 / 950 + 50,
  totalIngresosCajaUSD: 0, // se recalcula abajo
  totalEgresosOperativosUSD: 300 + 310000 / 3100, // 300 + 100 = 400
  totalSalidasPropietarioUSD: 150 + 310000 / 3100 + 80, // 150 + 100 + 80 = 330
  totalPropietarioUSD: 150 + 310000 / 3100, // 250
  totalFondoReservaAportesUSD: 80,
  totalFondoReservaRetirosUSD: 40,
  saldoNetoUSD: 0, // se recalcula abajo
  gananciaNetaNegocioUSD: 0,
  ingresosPorMonedaOriginal: { ...Z, USD: 1181, COP: 1027400, Bs: 95000, USDT: 50 },
  ingresosPorMonedaUSD: { ...Z, USD: 1181, COP: 331.42, Bs: 100, USDT: 50 },
  egresosOperativosPorMonedaOriginal: { ...Z, USD: 300, COP: 310000 },
  egresosOperativosPorMonedaUSD: { ...Z, USD: 300, COP: 100 },
  netoPorMonedaOriginal: { ...Z, USD: 881, COP: 717400, Bs: 95000, USDT: 50 },
  netoPorMonedaUSD: { ...Z, USD: 881, COP: 231.42, Bs: 100, USDT: 50 },
  salidasPropietario: {
    movimientos: [
      {
        id: "t1",
        moneda: "USD",
        monto: 150,
        montoUSD: 150,
        concepto: "Retiro Propietario",
        categoriaDistribucion: "thony",
        createdAt: "2026-09-10T15:00:00Z",
      },
      {
        id: "t2",
        moneda: "COP",
        monto: 310000,
        montoUSD: 100,
        concepto: "Propietario gastos",
        categoriaDistribucion: "thony",
        createdAt: "2026-09-20T12:00:00Z",
      },
      {
        id: "t3",
        moneda: "USD",
        monto: 80,
        montoUSD: 80,
        concepto: "Aporte Fondo Reserva (10%) - Venta",
        categoriaDistribucion: "fondoReserva",
        createdAt: "2026-09-25T12:00:00Z",
      },
    ],
    totalUSD: 330,
    totalPorMonedaOriginal: { ...Z, USD: 230, COP: 310000 },
    porcentajeSobreIngresos: 17.4,
    aviso: "Distribución utilidad: 330.00 USD (Propietario 250.00 + Fondo Reserva 80.00)",
    thony: {
      totalUSD: 250,
      totalPorMonedaOriginal: { ...Z, USD: 150, COP: 310000 },
    },
    fondoReserva: {
      totalUSD: 80,
      totalPorMonedaOriginal: { ...Z, USD: 80 },
    },
    fondoReservaRetiros: {
      totalUSD: 40,
      totalPorMonedaOriginal: { ...Z, USD: 40 },
      movimientos: [
        {
          id: "fr1",
          moneda: "USD",
          monto: 40,
          montoUSD: 40,
          concepto: "Retiro Fondo Reserva - ajuste",
          categoriaDistribucion: "fondoReserva",
          createdAt: "2026-09-28T12:00:00Z",
        },
      ],
    },
  },
  tasasUsadas: [
    { moneda: "USD", tasaPorUSD: 1 },
    { moneda: "COP", tasaPorUSD: 3100 },
    { moneda: "Bs", tasaPorUSD: 950 },
    { moneda: "USDT", tasaPorUSD: 1 },
  ],
  desde: "2026-09-04",
  hasta: "2026-10-10",
  diffDays: 37,
  totalMovimientos: 42,
};
reporte.totalIngresosCajaUSD =
  reporte.totalIngresosUSD + reporte.totalFondoReservaRetirosUSD;
reporte.saldoNetoUSD =
  reporte.totalIngresosCajaUSD -
  reporte.totalEgresosOperativosUSD -
  reporte.totalPropietarioUSD -
  reporte.totalFondoReservaAportesUSD;
reporte.gananciaNetaNegocioUSD =
  reporte.totalIngresosOperativosUSD - reporte.totalEgresosOperativosUSD;

const deudas = [
  { fecha: "2026-09-05", contraparte: "cliente a", tipo: "ENTRANTE", monto: 100, moneda: "USD", notas: "", saldada: false, createdAt: "2026-09-05T00:00:00Z" },
  { fecha: "2026-09-06", contraparte: "Cliente A", tipo: "ENTRANTE", monto: 50000, moneda: "COP", notas: "", saldada: false, createdAt: "2026-09-06T00:00:00Z" },
  { fecha: "2026-09-07", contraparte: "Cliente A", tipo: "ENTRANTE", monto: 50, moneda: "USD", notas: "", saldada: false, createdAt: "2026-09-07T00:00:00Z" },
  { fecha: "2026-09-08", contraparte: "proveedor a", tipo: "SALIENTE", monto: 120, moneda: "USD", notas: "", saldada: false, createdAt: "2026-09-08T00:00:00Z" },
  { fecha: "2026-09-09", contraparte: "Propietario", tipo: "SALIENTE", monto: 200, moneda: "Bs", notas: "", saldada: false, createdAt: "2026-09-09T00:00:00Z" },
  { fecha: "2026-09-10", contraparte: "comisiones propietario agosto", tipo: "SALIENTE", monto: 30, moneda: "USD", notas: "interno", saldada: false, createdAt: "2026-09-10T00:00:00Z" },
  { fecha: "2026-09-11", contraparte: "sueldo propietario", tipo: "SALIENTE", monto: 200, moneda: "USD", notas: "interno", saldada: false, createdAt: "2026-09-11T00:00:00Z" },
];

const movimientos = [
  { id: "m1", tipo: "EGRESO_MANUAL", direccion: "salida", moneda: "USD", monto: 300, concepto: "Compra de repuestos", metodoPago: "EFECTIVO", usuario: { nombreCompleto: "Propietario" }, createdAt: "2026-09-15T10:00:00Z" },
  { id: "m2", tipo: "EGRESO_MANUAL", direccion: "salida", moneda: "COP", monto: 310000, concepto: "Servicios", metodoPago: "TRANSFERENCIA", usuario: { nombreCompleto: "Propietario" }, createdAt: "2026-09-16T10:00:00Z" },
];

servicio.generarReporteCajaConsolidado(
  reporte,
  "COMPLETO",
  reporte.desde,
  reporte.hasta,
  deudas,
  movimientos,
);

// Imprime el resumen del util para verificación rápida en consola.
const resumen = util.agruparDeudas(deudas);
console.log("Personas únicas:", resumen.personasUnicas);
console.log("Entrante USD:", resumen.totalEntrantePorMoneda.USD, "| COP:", resumen.totalEntrantePorMoneda.COP);
console.log("Internos USD:", resumen.otrosInternosPorMoneda.USD);
