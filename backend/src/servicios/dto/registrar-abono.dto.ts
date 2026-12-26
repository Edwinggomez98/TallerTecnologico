import { IsEnum, IsNumber, Min } from "class-validator";
import { Moneda, MetodoPago } from "../../entities/enums";

export class RegistrarAbonoDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  monto: number;

  @IsEnum(Moneda)
  moneda: Moneda;

  @IsEnum(MetodoPago)
  metodoPago: MetodoPago;
}
