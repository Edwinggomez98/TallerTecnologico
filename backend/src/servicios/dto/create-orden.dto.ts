import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  IsEnum,
  MaxLength,
  Min,
} from 'class-validator';
import { Moneda } from '../../entities/enums';

export class CreateOrdenDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  clienteNombre: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  clienteCedula?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  clienteTelefono: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  tipoEquipo: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  marcaModelo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  numeroSerie?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  clavePatron?: string;

  @IsOptional()
  @IsString()
  accesorios?: string;

  @IsString()
  @IsNotEmpty({ message: 'La falla reportada es requerida' })
  fallaReportada: string;

  @IsOptional()
  @IsString()
  notaInterna?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  montoEstimado?: number;

  @IsOptional()
  @IsEnum(Moneda)
  montoEstimadoMoneda?: Moneda;

  @IsOptional()
  @IsUUID()
  tecnicoId?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  abonoInicial?: number;
}
