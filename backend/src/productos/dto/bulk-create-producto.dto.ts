import { IsArray, ValidateNested, ArrayMinSize, ArrayMaxSize } from 'class-validator';
import { Type } from 'class-transformer';
import { CreateProductoDto } from './create-producto.dto';

export class BulkCreateProductoDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateProductoDto)
  @ArrayMinSize(1, { message: 'Debe enviar al menos un producto' })
  @ArrayMaxSize(1000, { message: 'Máximo 1000 productos por lote' })
  productos: CreateProductoDto[];
}

export class BulkCreateResultDto {
  creados: number;
  errores: Array<{
    indice: number;
    producto: CreateProductoDto;
    error: string;
  }>;
}