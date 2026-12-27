import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, BeforeInsert, BeforeUpdate } from 'typeorm';
import { RolUsuario } from './enums';
import * as bcrypt from 'bcrypt';

@Entity('usuarios')
export class Usuario {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 255, unique: true })
  username: string;

  @Column({ name: 'password_hash', length: 255, select: false, nullable: true })
  passwordHash: string;

  /**
   * FK al `auth.users.id` de Supabase (flujo híbrido — Opción B).
   * Se llena automáticamente por el trigger `handle_new_user`
   * (backend/database/migrations/002_supabase_auth.sql).
   * Nullable por compatibilidad con usuarios creados antes de Supabase Auth.
   */
  @Column({ name: 'auth_user_id', type: 'uuid', nullable: true, unique: true })
  authUserId: string;

  @Column({ name: 'nombre_completo', length: 100 })
  nombreCompleto: string;

  @Column({
    type: 'int',
    default: RolUsuario.CAJERO,
  })
  rol: RolUsuario;

  @Column({ default: true })
  activo: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  // Add a helper to set password securely
  static async hashPassword(password: string): Promise<string> {
    return await bcrypt.hash(password, 12);
  }
}
