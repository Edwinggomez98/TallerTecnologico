import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { MetodoPago } from '../../entities/enums';

export class SaldarDeudaDto {
  @IsOptional()
  @IsBoolean()
  saldada?: boolean;

  @IsOptional()
  @IsBoolean()
  registrarEnCaja?: boolean;

  @IsOptional()
  @IsEnum(MetodoPago)
  metodoPago?: MetodoPago;
}
