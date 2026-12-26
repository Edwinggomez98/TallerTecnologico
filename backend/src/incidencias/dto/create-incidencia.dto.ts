import { IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PrioridadIncidencia } from '../../entities/enums';

export class CreateIncidenciaDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  titulo?: string;

  @IsString()
  @IsNotEmpty({ message: 'La descripción es requerida' })
  descripcion: string;

  @IsOptional()
  @IsEnum(PrioridadIncidencia, {
    message: 'Prioridad inválida. Valores: BAJA, NORMAL, ALTA, CRITICA',
  })
  prioridad?: PrioridadIncidencia;

  @IsOptional()
  @IsUUID()
  sesionCajaId?: string;
}
