import { Deuda, Moneda, MovimientoCaja } from '../../shared';

/**
 * Utilidades puras del reporte de flujo de caja.
 *
 * Se aíslan del servicio de PDF para poder probarlas sin jsPDF y para tener
 * UNA sola fuente de verdad en:
 *  - formato numérico (formatMoney),
 *  - normalización/agrupación de deudas (alias, persona/moneda, no-personas).
 */

/** Monedas soportadas (mismo orden que el reporte). */
export const MONEDAS_REPORTE: Moneda[] = ['USD', 'COP', 'Bs', 'USDT'];

/**
 * Formato numérico ÚNICO del reporte (punto 7):
 * separador de miles = coma, separador decimal = punto, para TODAS las monedas.
 * USD/USDT → 2 decimales; COP/Bs → 0 decimales (montos enteros típicos).
 * No se usan puntos como separador de miles (se evita la locale es-CO).
 */
export function formatMoney(amount: number, currency: Moneda): string {
  const decimals = currency === 'COP' || currency === 'Bs' ? 0 : 2;
  const n = Number.isFinite(amount) ? amount : 0;
  const sign = n < 0 ? '-' : '';
  const fixed = Math.abs(n).toFixed(decimals);
  const [entera, decimales] = fixed.split('.');
  const conMiles = entera.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cuerpo = decimales ? `${conMiles}.${decimales}` : conMiles;
  return `${sign}${cuerpo}`;
}

/** Igual que formatMoney pero con el signo explícito (+ / -) para columnas de neto. */
export function formatMoneySigned(amount: number, currency: Moneda): string {
  const base = formatMoney(Math.abs(amount), currency);
  return `${amount < 0 ? '-' : '+'}${base}`;
}

/**
 * Formatea una tasa de cambio (unidades de moneda por 1 USD) con coma de miles
 * y hasta 4 decimales, sin ceros decimales sobrantes.
 * Ej.: 3100 -> "3,100"; 36.5 -> "36.5"; 36.125 -> "36.125".
 */
export function formatTasaCambio(tasa: number): string {
  const n = Number.isFinite(tasa) ? tasa : 0;
  const fixed = Math.abs(n).toFixed(4).replace(/\.?0+$/, '');
  const [entera, decimales] = (fixed || '0').split('.');
  const conMiles = entera.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cuerpo = decimales ? `${conMiles}.${decimales}` : conMiles;
  return `${n < 0 ? '-' : ''}${cuerpo}`;
}

// ─────────────────────────────────────────────────────────────
// Clasificación de movimientos (compartida con la regla del backend)
// ─────────────────────────────────────────────────────────────

/**
 * Conceptos que identifican una salida de distribución de utilidad (no gasto
 * operativo): retiros del propietario ("thony") y aportes al fondo de reserva.
 * Debe coincidir con CONCEPTOS_DISTRIBUCION_UTILIDAD del backend.
 */
export const CONCEPTOS_DISTRIBUCION_UTILIDAD = ['thony', 'fondo reserva'] as const;

/** Dirección explícita del movimiento; fallback histórico derivado del tipo. */
export function esMovimientoEntrada(
  movimiento: Pick<MovimientoCaja, 'direccion' | 'tipo'>,
): boolean {
  const direccion =
    movimiento.direccion ??
    (String(movimiento.tipo ?? '').startsWith('INGRESO') ? 'entrada' : 'salida');
  return direccion === 'entrada';
}

/**
 * ¿Es una salida de distribución de utilidad (Propietario / Fondo de Reserva)?
 * Misma regla de negocio que aplica el backend: salida manual cuyo concepto
 * contiene alguno de los conceptos de distribución.
 */
export function esSalidaDistribucionUtilidad(
  movimiento: Pick<MovimientoCaja, 'direccion' | 'tipo' | 'concepto'>,
): boolean {
  if (esMovimientoEntrada(movimiento) || movimiento.tipo !== 'EGRESO_MANUAL') {
    return false;
  }
  const concepto = (movimiento.concepto ?? '').toLowerCase();
  return CONCEPTOS_DISTRIBUCION_UTILIDAD.some((c) => concepto.includes(c));
}

// ─────────────────────────────────────────────────────────────
// Normalización de deudas (punto 3)
// ─────────────────────────────────────────────────────────────

/** Diccionario de alias → nombre canónico. Claves en minúsculas y sin espacios extra. */
const ALIAS_CONTRAPARTE: Record<string, string> = {
  cliente a: 'Cliente A',
  cliente ae: 'Cliente A',
  'proveedor a': 'Proveedor A',
  proveedor a: 'Proveedor A',
  'propietario gomez': 'Propietario',
};

/** Entradas que NO son personas (gastos/sueldos/comisiones): categoría propia. */
const PATRON_NO_PERSONA = /(sueldo|comisi[oó]n|comisiones|nomina|n[oó]mina|pago\s+de\s+servicio)/i;

/** Normaliza un nombre de contraparte: trim + case-insensitive + alias. */
export function normalizarContraparte(nombre: string | null | undefined): string {
  const limpio = (nombre ?? '').trim().replace(/\s+/g, ' ');
  if (!limpio) return 'Sin nombre';
  const clave = limpio.toLowerCase();
  return ALIAS_CONTRAPARTE[clave] ?? limpio;
}

/** ¿La contraparte es una persona/empresa real o una entrada interna (sueldo/comisión)? */
export function esPersona(nombre: string): boolean {
  return !PATRON_NO_PERSONA.test(nombre);
}

/** Fila agregada de deuda: una persona/entrada + su dirección + montos por moneda. */
export interface DeudaAgrupada {
  contraparte: string;
  tipo: 'ENTRANTE' | 'SALIENTE';
  esPersona: boolean;
  montosPorMoneda: Record<Moneda, number>;
}

/** Resumen de deudas agrupadas, listo para el reporte. */
export interface ResumenDeudas {
  /** Filas agrupadas por contraparte normalizada + tipo (montos por moneda). */
  filas: DeudaAgrupada[];
  /** Totales por tipo y por moneda (SIN mezclar monedas distintas). */
  totalEntrantePorMoneda: Record<Moneda, number>;
  totalSalientePorMoneda: Record<Moneda, number>;
  /** Nº de personas únicas (contrapartes reales, sin las internas). */
  personasUnicas: number;
  /** Nº de registros de deuda considerados (entradas reales del vlog). */
  totalRegistros: number;
  /** Montos de entradas que no son personas (sueldos/comisiones), por moneda. */
  otrosInternosPorMoneda: Record<Moneda, number>;
}

const zeros = (): Record<Moneda, number> => ({ USD: 0, COP: 0, Bs: 0, USDT: 0 });

/**
 * Agrupa deudas por persona normalizada y moneda, separando las entradas que no
 * son personas en su propia categoría. Los totales NUNCA suman monedas distintas.
 */
export function agruparDeudas(deudas: Deuda[]): ResumenDeudas {
  const filasMap = new Map<string, DeudaAgrupada>();
  const totalEntrantePorMoneda = zeros();
  const totalSalientePorMoneda = zeros();
  const otrosInternosPorMoneda = zeros();
  const personas = new Set<string>();

  for (const d of deudas) {
    const contraparte = normalizarContraparte(d.contraparte);
    const persona = esPersona(contraparte);
    const moneda = d.moneda;
    const monto = Number(d.monto) || 0;

    const key = `${d.tipo}|${contraparte}`;
    if (!filasMap.has(key)) {
      filasMap.set(key, {
        contraparte,
        tipo: d.tipo,
        esPersona: persona,
        montosPorMoneda: zeros(),
      });
    }
    filasMap.get(key)!.montosPorMoneda[moneda] += monto;

    if (d.tipo === 'ENTRANTE') {
      totalEntrantePorMoneda[moneda] += monto;
    } else {
      totalSalientePorMoneda[moneda] += monto;
    }

    if (persona) {
      personas.add(contraparte);
    } else {
      otrosInternosPorMoneda[moneda] += monto;
    }
  }

  return {
    filas: Array.from(filasMap.values()),
    totalEntrantePorMoneda,
    totalSalientePorMoneda,
    personasUnicas: personas.size,
    totalRegistros: deudas.length,
    otrosInternosPorMoneda,
  };
}
