import { Controller, Get, Patch, Param, Body, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { Roles, RolesGuard, CurrentUser, AuthUser } from '../common';
import { RolUsuario } from '../entities/enums';

@Controller('users')
@UseGuards(RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /** List all users — admin and staff (needed for the technician selector on service orders) */
  @Get()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  findAll() {
    return this.usersService.findAll();
  }

  /** Get user by id — admin only */
  @Get(':id')
  @Roles(RolUsuario.ADMIN)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOne(id);
  }

  /** Update user (nombre, rol, activo) — admin only */
  @Patch(':id')
  @Roles(RolUsuario.ADMIN)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.usersService.update(id, dto, user.rol);
  }
}
