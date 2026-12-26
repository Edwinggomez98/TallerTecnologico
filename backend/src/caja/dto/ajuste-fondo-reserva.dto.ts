import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { Moneda } from '../../entities/enums';

/** Sentido de un ajuste manual del fondo de reserva. */
export type TipoAjusteFondo = 'APORTE' | 'RETIRO';

/**
 * Ajuste manual del fondo de reserva del mes actual.
 * - APORTE: saca efectivo de la caja (EGRESO_MANUAL) y lo acumula en el fondo.
 * - RETIRO: devuelve efectivo del fondo a la caja (INGRESO_MANUAL).
 * Requiere una sesión de caja abierta (se usa `sesionCajaId` o la del usuario).
 */
export class AjusteFondoReservaDto {
  @IsIn(['APORTE', 'RETIRO'], { message: 'El tipo debe ser APORTE o RETIRO' })
  tipo: TipoAjusteFondo;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto debe tener máximo 2 decimales' },
  )
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  @Type(() => Number)
  monto: number;

  @IsEnum(Moneda, { message: 'Moneda inválida' })
  moneda: Moneda;

  @IsOptional()
  @IsUUID(undefined, { message: 'sesionCajaId inválido' })
  sesionCajaId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  concepto?: string;
}
