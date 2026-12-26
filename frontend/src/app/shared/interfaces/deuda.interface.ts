import { Moneda } from "./caja.interface";

/** Dirección de una deuda en el vlog. */
export type TipoDeuda = "ENTRANTE" | "SALIENTE";

export const TIPOS_DEUDA: TipoDeuda[] = ["ENTRANTE", "SALIENTE"];

export const TIPO_DEUDA_LABEL: Record<TipoDeuda, string> = {
  ENTRANTE: "Le deben a la tienda",
  SALIENTE: "La tienda debe",
};

/** Registro de deuda; su pago puede registrarse opcionalmente en caja. */
export interface Deuda {
  id: string;
  /** Fecha de la deuda (YYYY-MM-DD). */
  fecha: string;
  /** Deudor (ENTRANTE) o acreedor (SALIENTE). */
  contraparte: string;
  tipo: TipoDeuda;
  monto: number;
  moneda: Moneda;
  notas: string | null;
  saldada: boolean;
  usuarioId: string;
  usuario?: { id: string; nombreCompleto?: string; username?: string };
  /** Movimiento de caja generado al saldar la deuda (respuesta de marcarSaldada). */
  movimientoId?: string | null;
  createdAt: string;
}

/** DTO para crear un registro de deuda. */
export interface CrearDeudaDto {
  fecha?: string;
  contraparte: string;
  tipo: TipoDeuda;
  monto: number;
  moneda: Moneda;
  notas?: string;
}

/** DTO para actualizar un registro de deuda. */
export interface ActualizarDeudaDto {
  fecha?: string;
  contraparte?: string;
  tipo?: TipoDeuda;
  monto?: number;
  moneda?: Moneda;
  notas?: string;
  saldada?: boolean;
}
