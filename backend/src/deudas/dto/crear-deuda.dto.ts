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
} from "class-validator";
import { Moneda, TipoDeuda } from "../../entities/enums";

/** Crea un registro de deuda en el vlog. No afecta caja ni dashboard. */
export class CrearDeudaDto {
  /** Fecha de la deuda (YYYY-MM-DD). Si no se envía, se usa la de hoy. */
  @IsOptional()
  @IsDateString(
    { strict: true },
    { message: "fecha debe tener formato YYYY-MM-DD" },
  )
  fecha?: string;

  /** Deudor si la tienda va a recibir (ENTRANTE) o acreedor si la tienda debe (SALIENTE). */
  @IsString()
  @IsNotEmpty({ message: "Indica el deudor/acreedor" })
  @MaxLength(150, { message: "El nombre no puede superar 150 caracteres" })
  contraparte: string;

  @IsEnum(TipoDeuda, { message: "tipo debe ser ENTRANTE o SALIENTE" })
  tipo: TipoDeuda;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: "monto inválido" })
  @Min(0.01, { message: "El monto debe ser mayor a 0" })
  monto: number;

  @IsEnum(Moneda)
  moneda: Moneda;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notas?: string;
}
