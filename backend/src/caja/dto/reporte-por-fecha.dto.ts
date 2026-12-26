import { IsDateString, IsOptional, IsUUID, Matches, IsString, IsEnum } from "class-validator";
import { Transform } from "class-transformer";

export enum PeriodoCaja {
  SEMANAL = 'SEMANAL',
  MENSUAL = 'MENSUAL',
  COMPLETO = 'COMPLETO',
}

/**
 * Query DTO para GET /caja/reportes/por-fecha y GET /caja/reportes/consolidado
 * Soporta filtros por período predefinido (como flujo):
 * - SEMANAL: última semana (desde lunes)
 * - MENSUAL: mes específico (param: mes=YYYY-MM)
 * - COMPLETO: todo el historial
 * - PERSONALIZADO: desde/hasta manuales
 */
export class ReportePorFechaQueryDto {
  @IsOptional()
  @IsEnum(PeriodoCaja)
  periodo?: PeriodoCaja;

  @IsOptional()
  @IsDateString(
    { strict: true },
    { message: "desde debe ser una fecha válida YYYY-MM-DD" },
  )
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "desde debe tener formato YYYY-MM-DD",
  })
  desde?: string;

  @IsOptional()
  @IsDateString(
    { strict: true },
    { message: "hasta debe ser una fecha válida YYYY-MM-DD" },
  )
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "hasta debe tener formato YYYY-MM-DD",
  })
  hasta?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => (value ? String(value).trim() : value))
  mes?: string; // Formato YYYY-MM, usado solo cuando periodo=MENSUAL

  @IsOptional()
  @IsUUID()
  usuario?: string;
}
