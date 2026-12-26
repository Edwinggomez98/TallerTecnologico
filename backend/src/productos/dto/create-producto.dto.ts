import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateProductoDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  codigoBarras?: string;

  @IsString()
  @IsNotEmpty({ message: 'El nombre del producto es requerido' })
  @MaxLength(150)
  nombre: string;

  @IsOptional()
  @IsString()
  descripcion?: string;

  @IsOptional()
  @IsInt()
  categoriaId?: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  precioCosto: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  precioVenta: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  stockActual?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  stockMinimo?: number;

  @IsOptional()
  @IsBoolean()
  requiereSerie?: boolean;
}

export class CreateProductoSerieDto {
  @IsUUID()
  productoId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  numeroSerie: string;
}
