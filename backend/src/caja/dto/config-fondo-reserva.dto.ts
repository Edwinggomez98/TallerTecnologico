import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class ActualizarConfigFondoReservaDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0, { message: 'El porcentaje no puede ser negativo' })
  @Max(100, { message: 'El porcentaje no puede superar 100%' })
  @Type(() => Number)
  porcentajeAutomatico?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class ConfigFondoReservaResponseDto {
  id: string;
  porcentajeAutomatico: number;
  activo: boolean;
  createdAt: Date;
  updatedAt: Date;
}