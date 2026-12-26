import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { CategoriasService } from './categorias.service';
import { CreateCategoriaDto } from './dto/create-categoria.dto';
import { UpdateCategoriaDto } from './dto/update-categoria.dto';
import { Roles, RolesGuard } from '../common';
import { RolUsuario } from '../entities/enums';

@Controller('categorias')
@UseGuards(RolesGuard)
export class CategoriasController {
  constructor(private readonly categoriasService: CategoriasService) {}

  /** List categories — any authenticated user */
  @Get()
  findAll() {
    return this.categoriasService.findAll();
  }

  /** Get category by id — any authenticated user */
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.categoriasService.findOne(id);
  }

  /** Create category — admin only */
  @Post()
  @Roles(RolUsuario.ADMIN)
  create(@Body() dto: CreateCategoriaDto) {
    return this.categoriasService.create(dto);
  }

  /** Update category — admin only */
  @Patch(':id')
  @Roles(RolUsuario.ADMIN)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCategoriaDto) {
    return this.categoriasService.update(id, dto);
  }

  /** Delete category — admin only */
  @Delete(':id')
  @Roles(RolUsuario.ADMIN)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.categoriasService.remove(id);
  }
}
