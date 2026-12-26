import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** Parámetros de la búsqueda global del header. */
export class BuscarDto {
  /** Texto a buscar (mínimo 2 caracteres). */
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'q debe ser un texto' })
  @MinLength(2, { message: 'q debe tener al menos 2 caracteres' })
  @MaxLength(100, { message: 'q no puede superar 100 caracteres' })
  q: string;

  /** Máximo de resultados por grupo (1-10). */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un entero' })
  @Min(1, { message: 'limit debe ser mayor que 0' })
  @Max(10, { message: 'limit no puede superar 10' })
  limit?: number;
}
