import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Usuario } from '../entities/usuario.entity';
import { UpdateUserDto } from './dto/update-user.dto';
import { isAdminRole } from '../entities/enums';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
  ) {}

  async findAll(): Promise<Partial<Usuario>[]> {
    return this.usuarioRepository.find({
      select: ['id', 'username', 'nombreCompleto', 'rol', 'activo', 'createdAt'],
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string): Promise<Partial<Usuario>> {
    const user = await this.usuarioRepository.findOne({
      where: { id },
      select: ['id', 'username', 'nombreCompleto', 'rol', 'activo', 'createdAt'],
    });

    if (!user) {
      throw new NotFoundException(`Usuario ${id} no encontrado`);
    }

    return user;
  }

  async update(id: string, dto: UpdateUserDto, requesterRol: number): Promise<Partial<Usuario>> {
    if (!isAdminRole(requesterRol)) {
      throw new ForbiddenException('Solo administradores pueden actualizar usuarios');
    }

    const user = await this.usuarioRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(`Usuario ${id} no encontrado`);
    }

    if (dto.nombreCompleto !== undefined) user.nombreCompleto = dto.nombreCompleto;
    if (dto.rol !== undefined) user.rol = dto.rol;
    if (dto.activo !== undefined) user.activo = dto.activo;

    await this.usuarioRepository.save(user);

    return {
      id: user.id,
      username: user.username,
      nombreCompleto: user.nombreCompleto,
      rol: user.rol,
      activo: user.activo,
      createdAt: user.createdAt,
    };
  }
}
