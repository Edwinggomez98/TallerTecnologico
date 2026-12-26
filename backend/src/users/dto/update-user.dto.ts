import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  nombreCompleto?: string;

  @IsOptional()
  @IsInt()
  @IsIn([1, 2, 5], { message: 'Rol inválido. Valores: 1 (Cajero), 2 (Técnico), 5 (Admin)' })
  rol?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
