import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ProductosService } from './productos.service';
import { CreateProductoDto, CreateProductoSerieDto } from './dto/create-producto.dto';
import { UpdateProductoDto } from './dto/update-producto.dto';
import { BulkCreateProductoDto, BulkCreateResultDto } from './dto/bulk-create-producto.dto';
import { Roles, RolesGuard } from '../common';
import { RolUsuario } from '../entities/enums';
import { IsInt, IsNotEmpty, IsString } from 'class-validator';
import { Type } from 'class-transformer';

class AdjustStockDto {
  @Type(() => Number)
  @IsInt()
  delta: number;
}

class UpdateSerieEstadoDto {
  @IsString()
  @IsNotEmpty()
  estado: string;
}

@Controller('productos')
@UseGuards(RolesGuard)
export class ProductosController {
  constructor(private readonly productosService: ProductosService) {}

  /** List products with optional filters — any authenticated user */
  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('categoriaId') categoriaId?: string,
    @Query('stockBajo') stockBajo?: string,
  ) {
    return this.productosService.findAll({
      search,
      categoriaId: categoriaId ? parseInt(categoriaId, 10) : undefined,
      stockBajo: stockBajo === 'true' || stockBajo === '1',
    });
  }

  /** Lookup by barcode — any authenticated user */
  @Get('barcode/:codigo')
  findByBarcode(@Param('codigo') codigo: string) {
    return this.productosService.findByBarcode(codigo);
  }

  /** Get product detail — any authenticated user */
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.productosService.findOne(id);
  }

  /** Create product — admin only */
  @Post()
  @Roles(RolUsuario.ADMIN)
  create(@Body() dto: CreateProductoDto) {
    return this.productosService.create(dto);
  }

  /** Bulk create products — admin only */
  @Post('bulk')
  @Roles(RolUsuario.ADMIN)
  bulkCreate(@Body() dto: BulkCreateProductoDto): Promise<BulkCreateResultDto> {
    return this.productosService.bulkCreate(dto);
  }

  /** Update product — admin only */
  @Patch(':id')
  @Roles(RolUsuario.ADMIN)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductoDto) {
    return this.productosService.update(id, dto);
  }

  /** Adjust stock (positive or negative delta) — admin / cajero */
  @Patch(':id/stock')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  adjustStock(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdjustStockDto) {
    return this.productosService.adjustStock(id, dto.delta);
  }

  /** Delete product — admin only */
  @Delete(':id')
  @Roles(RolUsuario.ADMIN)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.productosService.remove(id);
  }

  // ── Series ──────────────────────────────────────────────

  /** List series for a product — any authenticated user */
  @Get(':id/series')
  listSeries(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('estado') estado?: string,
  ) {
    return this.productosService.listSeries(id, estado);
  }

  /** Add a serial number unit — admin only */
  @Post('series')
  @Roles(RolUsuario.ADMIN)
  addSerie(@Body() dto: CreateProductoSerieDto) {
    return this.productosService.addSerie(dto);
  }

  /** Update series status — admin / cajero */
  @Patch('series/:serieId')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  updateSerieEstado(
    @Param('serieId', ParseUUIDPipe) serieId: string,
    @Body() dto: UpdateSerieEstadoDto,
  ) {
    return this.productosService.updateSerieEstado(serieId, dto.estado);
  }
}
