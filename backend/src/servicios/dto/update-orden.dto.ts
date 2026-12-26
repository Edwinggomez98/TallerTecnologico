import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { EstadoServicio, Moneda } from '../../entities/enums';

export class UpdateOrdenDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  clienteNombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  clienteCedula?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  clienteTelefono?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  tipoEquipo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  marcaModelo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  numeroSerie?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  clavePatron?: string | null;

  @IsOptional()
  @IsString()
  accesorios?: string | null;

  @IsOptional()
  @IsString()
  fallaReportada?: string;

  @IsOptional()
  @IsString()
  notaInterna?: string;

  @IsOptional()
  @IsString()
  diagnosticoTecnico?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  montoEstimado?: number;

  @IsOptional()
  @IsEnum(Moneda)
  montoEstimadoMoneda?: Moneda;

  @IsOptional()
  @IsEnum(EstadoServicio)
  estado?: EstadoServicio;

  @IsOptional()
  @IsUUID()
  tecnicoId?: string | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  costoManoObra?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  costoRepuestos?: number;

  /**
   * Total final a cobrar por la orden. Si se envía, se aplica tal cual
   * (permite ajustar el precio de cobro al completar la orden), en lugar
   * de recalcularse como mano de obra + repuestos.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  total?: number;

  @IsOptional()
  @IsEnum(Moneda)
  monedaCobro?: Moneda;
}

export class AddRepuestoDto {
  @IsUUID()
  productoId: string;

  @IsNumber()
  @Min(1)
  cantidad: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  precioUnitario?: number;
}
