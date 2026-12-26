import { IsOptional, IsString, IsEnum, IsDateString, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';

export enum PeriodoFlujo {
  SEMANAL = 'SEMANAL',
  MENSUAL = 'MENSUAL',
  COMPLETO = 'COMPLETO',
}

export class ReporteFlujoQueryDto {
  @IsOptional()
  @IsEnum(PeriodoFlujo)
  periodo?: PeriodoFlujo;

  @IsOptional()
  @IsDateString()
  @ValidateIf((o) => !o.periodo || o.periodo === PeriodoFlujo.MENSUAL)
  desde?: string;

  @IsOptional()
  @IsDateString()
  @ValidateIf((o) => !o.periodo || o.periodo === PeriodoFlujo.MENSUAL)
  hasta?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => (value ? String(value).trim() : value))
  mes?: string;
}