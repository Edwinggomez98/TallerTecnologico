import {
  IsBooleanString,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from "class-validator";
import { TipoDeuda } from "../../entities/enums";

/** Filtros de consulta para GET /deudas. */
export class ConsultarDeudasDto {
  /** Fecha inicial inclusiva (YYYY-MM-DD). */
  @IsOptional()
  @IsDateString(
    { strict: true },
    { message: "desde debe tener formato YYYY-MM-DD" },
  )
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "desde debe tener formato YYYY-MM-DD",
  })
  desde?: string;

  /** Fecha final inclusiva (YYYY-MM-DD). */
  @IsOptional()
  @IsDateString(
    { strict: true },
    { message: "hasta debe tener formato YYYY-MM-DD" },
  )
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "hasta debe tener formato YYYY-MM-DD",
  })
  hasta?: string;

  /** Filtra por dirección: ENTRANTE o SALIENTE. */
  @IsOptional()
  @IsEnum(TipoDeuda)
  tipo?: TipoDeuda;

  /** true = solo saldadas, false = solo pendientes. */
  @IsOptional()
  @IsBooleanString({ message: "saldada debe ser true o false" })
  saldada?: string;

  /** Búsqueda parcial por deudor/acreedor (contraparte), insensible a mayúsculas. */
  @IsOptional()
  @IsString()
  @MaxLength(150, { message: "contraparte no puede superar 150 caracteres" })
  contraparte?: string;
}
