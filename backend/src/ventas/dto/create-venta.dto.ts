import {
  IsArray,
  IsNotEmpty,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

export class VentaDetalleItemDto {
  @IsUUID()
  productoId: string;

  @IsNumber()
  @Min(1)
  cantidad: number;

  /** Optional override; defaults to product.precioVenta */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  precioUnitario?: number;

  /** Required when product.requiereSerie is true */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  numerosSerie?: string[];
}

export class CreateVentaDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  clienteNombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  clienteCedula?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  clienteTelefono?: string;

  /** Moneda en la que se transa la venta. Default: USD */
  @IsOptional()
  @IsIn(['USD', 'COP', 'Bs', 'USDT'])
  moneda?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  descuento?: number;

  @IsString()
  @IsNotEmpty({ message: 'El método de pago es requerido' })
  @MaxLength(30)
  metodoPago: string;

  /** Optional: defaults to the user's active cash session */
  @IsOptional()
  @IsUUID()
  sesionCajaId?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'La venta debe tener al menos un producto' })
  @ValidateNested({ each: true })
  @Type(() => VentaDetalleItemDto)
  detalles: VentaDetalleItemDto[];
}
