import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PrioridadIncidencia } from '../../entities/enums';

export class UpdateIncidenciaDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  titulo?: string;

  @IsOptional()
  @IsString()
  descripcion?: string;

  @IsOptional()
  @IsEnum(PrioridadIncidencia)
  prioridad?: PrioridadIncidencia;
}
