import { IsArray, IsEnum, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { Moneda } from '../../entities/enums';

export class SaldoMonedaDto {
  @IsEnum(Moneda)
  moneda: Moneda;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  saldo: number;
}

export class CerrarCajaDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaldoMonedaDto)
  saldoFinal: SaldoMonedaDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notasCierre?: string;
}
