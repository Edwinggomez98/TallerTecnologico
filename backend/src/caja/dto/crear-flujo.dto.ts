import { IsString, IsBoolean, IsNotEmpty, MaxLength } from 'class-validator';

export class CrearFlujoDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  consulta: string;

  @IsBoolean()
  compro: boolean;
}