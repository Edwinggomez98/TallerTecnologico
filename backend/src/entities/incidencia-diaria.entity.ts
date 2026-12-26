import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Usuario } from './usuario.entity';
import { SesionCaja } from './sesion-caja.entity';
import { PrioridadIncidencia } from './enums';

@Entity('incidencias_diarias')
export class IncidenciaDiaria {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'usuario_id' })
  usuarioId: string;

  @ManyToOne(() => Usuario)
  @JoinColumn({ name: 'usuario_id' })
  usuario: Usuario;

  @Column({ name: 'sesion_caja_id', nullable: true })
  sesionCajaId: string;

  @ManyToOne(() => SesionCaja, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'sesion_caja_id' })
  sesionCaja: SesionCaja;

  @Column({ length: 150, nullable: true })
  titulo: string;

  @Column({ type: 'text' })
  descripcion: string;

  @Column({
    type: 'enum',
    enum: PrioridadIncidencia,
    default: PrioridadIncidencia.NORMAL,
  })
  prioridad: PrioridadIncidencia;

  @Index('idx_incidencias_created_at')
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
