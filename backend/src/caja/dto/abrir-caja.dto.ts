import { IsArray, IsEnum, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { Moneda } from '../../entities/enums';

export class SaldoMonedaDto {
  @IsEnum(Moneda)
  moneda: Moneda;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0, { message: 'El saldo no puede ser negativo' })
  saldo: number;
}

export class AbrirCajaDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaldoMonedaDto)
  saldoInicial: SaldoMonedaDto[];

  /** Saldo efectivamente contado por el cajero al abrir (por moneda). */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaldoMonedaDto)
  saldoDeclarado?: SaldoMonedaDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notasApertura?: string;
}
