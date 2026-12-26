import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { TipoMovimiento, Moneda, MetodoPago } from '../../entities/enums';

class DeudaIngresoDto {
  @IsIn(['cliente a', 'Propietario'], {
    message: 'El acreedor debe ser cliente a o Propietario',
  })
  acreedor: 'cliente a' | 'Propietario';

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'El porcentaje debe ser mayor a 0' })
  @Max(100, { message: 'El porcentaje no puede superar 100' })
  porcentaje: number;
}

export class CrearMovimientoDto {
  @IsIn(['INGRESO', 'EGRESO'], {
    message: 'Tipo inválido. Valores: INGRESO, EGRESO',
  })
  tipo: 'INGRESO' | 'EGRESO';

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  monto: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  concepto: string;

  @IsEnum(Moneda)
  moneda: Moneda;

  @IsEnum(MetodoPago)
  metodoPago: MetodoPago;

  @IsOptional()
  @IsUUID()
  referenciaId?: string;

  /**
   * Solo aplica a ingresos manuales.
   * Si es `false`, el ingreso NO aporta al fondo de reserva.
   * Por defecto (`undefined`/`true`) se aplica el porcentaje configurado.
   */
  @IsOptional()
  @IsBoolean()
  aplicarFondoReserva?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => DeudaIngresoDto)
  deuda?: DeudaIngresoDto;
}
