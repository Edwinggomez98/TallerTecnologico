/**
 * Utilidades de zona horaria para Caracas (UTC-4)
 * Venezuela no tiene horario de verano, siempre es UTC-4
 */

export const CARACAS_TIMEZONE_OFFSET = -4; // UTC-4
export const CARACAS_TIMEZONE_STRING = 'America/Caracas';

/**
 * Obtiene la fecha/hora actual en zona horaria de Caracas (UTC-4)
 * Retorna un objeto Date que representa el momento actual en Caracas
 */
export function getCaracasNow(): Date {
  const now = new Date();
  // Convertir a Caracas time (UTC-4)
  // getTimezoneOffset() retorna minutos de diferencia con UTC (ej: 240 para UTC-4)
  // Pero como el servidor está en UTC, getTimezoneOffset() = 0
  // Así que restamos 4 horas manualmente
  return new Date(now.getTime() + CARACAS_TIMEZONE_OFFSET * 60 * 60 * 1000);
}

/**
 * Convierte una fecha UTC a fecha Caracas (UTC-4)
 * Útil para transformers de TypeORM
 */
export function toCaracasTime(date: Date): Date {
  if (!date) return date;
  return new Date(date.getTime() + CARACAS_TIMEZONE_OFFSET * 60 * 60 * 1000);
}

/**
 * Convierte una fecha Caracas (UTC-4) a UTC
 * Útil para transformers de TypeORM (lectura)
 */
export function fromCaracasTime(date: Date): Date {
  if (!date) return date;
  return new Date(date.getTime() - CARACAS_TIMEZONE_OFFSET * 60 * 60 * 1000);
}

/**
 * Transformer de TypeORM para columnas timestamptz que guardan hora de Caracas
 * Al guardar: convierte UTC del servidor a Caracas (UTC-4)
 * Al leer: mantiene como está (PostgreSQL timestamptz maneja la conversión)
 */
export const caracasTimestamptzTransformer = {
  to: (value: Date): Date => {
    if (!value) return value;
    // El value viene como UTC del servidor, lo convertimos a "Caracas time"
    // PostgreSQL timestamptz almacenará correctamente el instante
    return toCaracasTime(value);
  },
  from: (value: Date): Date => {
    if (!value) return value;
    // Al leer, PostgreSQL ya convierte a la zona horaria de la sesión
    // Devolvemos tal cual
    return value;
  },
};

/**
 * Transformer para columnas timestamp SIN zona horaria (timestamp)
 * Guarda la hora local de Caracas como si fuera UTC
 */
export const caracasTimestampTransformer = {
  to: (value: Date): Date => {
    if (!value) return value;
    return toCaracasTime(value);
  },
  from: (value: Date): Date => {
    if (!value) return value;
    return fromCaracasTime(value);
  },
};