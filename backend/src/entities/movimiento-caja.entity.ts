import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { SesionCaja } from './sesion-caja.entity';
import { Usuario } from './usuario.entity';
import { TipoMovimiento, Moneda, MetodoPago, DireccionMovimiento } from './enums';

@Entity('movimientos_caja')
@Index('idx_movimientos_caja_created_at', ['createdAt'], { synchronize: false } as any)
@Index('idx_movimientos_caja_direccion', ['direccion'], { synchronize: false } as any)
@Index('idx_movimientos_caja_sesion_created', ['sesionCajaId', 'createdAt'], { synchronize: false } as any)
@Index('idx_movimientos_caja_usuario_created', ['usuarioId', 'createdAt'], { synchronize: false } as any)
@Index('idx_movimientos_caja_referencia', ['referenciaId', 'createdAt'], { synchronize: false } as any)
export class MovimientoCaja {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_movimientos_caja_sesion')
  @Column({ name: 'sesion_caja_id' })
  sesionCajaId: string;

  @ManyToOne(() => SesionCaja, (sesion) => sesion.movimientos)
  @JoinColumn({ name: 'sesion_caja_id' })
  sesionCaja: SesionCaja;

  @Column({ name: 'usuario_id' })
  usuarioId: string;

  @ManyToOne(() => Usuario)
  @JoinColumn({ name: 'usuario_id' })
  usuario: Usuario;

  @Column({
    type: 'enum',
    enum: TipoMovimiento,
  })
  tipo: TipoMovimiento;

  /**
   * Dirección explícita del movimiento (entrada/salida). Principal fuente de
   * verdad para clasificar ingresos vs egresos; no depende del texto del concepto.
   * Nullable para compatibilidad con filas históricas creadas antes de esta columna
   * (el servicio deriva la dirección del `tipo` cuando es null).
   */
  @Column({
    type: 'enum',
    enum: DireccionMovimiento,
    nullable: true,
  })
  direccion: DireccionMovimiento | null;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  monto: number;

  @Column({
    type: 'enum',
    enum: Moneda,
    default: Moneda.USD,
  })
  moneda: Moneda;

  @Column({
    type: 'enum',
    enum: MetodoPago,
    default: MetodoPago.EFECTIVO,
  })
  metodoPago: MetodoPago;

  @Column({ length: 255 })
  concepto: string;

  @Column({ name: 'referencia_id', type: 'uuid', nullable: true })
  referenciaId: string;

  @Column({ name: 'servicio_id', type: 'uuid', nullable: true })
  servicioId: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
