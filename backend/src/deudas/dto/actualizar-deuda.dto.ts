import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Moneda, TipoDeuda } from '../../entities/enums';

/** Actualización parcial de un registro de deuda (todos los campos opcionales). */
export class ActualizarDeudaDto {
  @IsOptional()
  @IsDateString({ strict: true }, { message: 'fecha debe tener formato YYYY-MM-DD' })
  fecha?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Indica el deudor/acreedor' })
  @MaxLength(150, { message: 'El nombre no puede superar 150 caracteres' })
  contraparte?: string;

  @IsOptional()
  @IsEnum(TipoDeuda, { message: 'tipo debe ser ENTRANTE o SALIENTE' })
  tipo?: TipoDeuda;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'monto inválido' })
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  monto?: number;

  @IsOptional()
  @IsEnum(Moneda)
  moneda?: Moneda;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notas?: string;

  @IsOptional()
  @IsBoolean({ message: 'saldada debe ser true o false' })
  saldada?: boolean;
}