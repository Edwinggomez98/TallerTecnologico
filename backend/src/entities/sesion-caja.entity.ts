import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { Usuario } from './usuario.entity';
import { EstadoCaja } from './enums';
import { MovimientoCaja } from './movimiento-caja.entity';

@Entity('sesiones_caja')
@Index('idx_sesiones_caja_una_abierta', ['estado'], { synchronize: false, unique: true, where: "\"estado\" = 'ABIERTA'" } as any)
@Index('idx_sesiones_caja_fecha_apertura', ['fechaApertura'], { synchronize: false } as any)
@Index('idx_sesiones_caja_estado_apertura', ['estado', 'fechaApertura'], { synchronize: false } as any)
@Index('idx_sesiones_caja_estado_cierre', ['estado', 'fechaCierre'], { synchronize: false } as any)
export class SesionCaja {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'usuario_id' })
  usuarioId: string;

  @ManyToOne(() => Usuario)
  @JoinColumn({ name: 'usuario_id' })
  usuario: Usuario;

  /** Saldo de apertura agregado, normalizado a USD. */
  @Column({ name: 'monto_apertura', type: 'decimal', precision: 12, scale: 2 })
  montoApertura: number;

  @Column({ name: 'monto_cierre_esperado', type: 'decimal', precision: 12, scale: 2, nullable: true })
  montoCierreEsperado: number;

  /** Saldo real agregado al cierre, normalizado a USD. */
  @Column({ name: 'monto_cierre_real', type: 'decimal', precision: 12, scale: 2, nullable: true })
  montoCierreReal: number;

  @Column({ name: 'saldo_inicial', type: 'jsonb', nullable: true })
  saldoInicial: { moneda: string; saldo: number }[] | null;

  @Column({ name: 'saldo_final', type: 'jsonb', nullable: true })
  saldoFinal: { moneda: string; saldo: number }[] | null;

  /** Saldo esperado al cierre, conservado por moneda antes de convertir a USD. */
  @Column({ name: 'saldo_esperado_por_moneda', type: 'jsonb', nullable: true })
  saldoEsperadoPorMoneda: { moneda: string; saldo: number }[] | null;

  /** Saldo efectivamente contado por el cajero al abrir (por moneda). */
  @Column({ name: 'saldo_declarado', type: 'jsonb', nullable: true })
  saldoDeclarado: { moneda: string; saldo: number }[] | null;

  /** (saldoDeclarado - saldoFinal de la sesión anterior) normalizado a USD. */
  @Column({ name: 'diferencia_apertura', type: 'decimal', precision: 12, scale: 2, default: 0 })
  diferenciaApertura: number;

  @Column({ name: 'notas_apertura', type: 'text', nullable: true })
  notasApertura: string;

  /** (saldoFinal - montoCierreEsperado) normalizado a USD. */
  @Column({ name: 'diferencia_cierre', type: 'decimal', precision: 12, scale: 2, nullable: true })
  diferenciaCierre: number;

  @Column({ name: 'notas_cierre', type: 'text', nullable: true })
  notasCierre: string;

  @Column({
    type: 'enum',
    enum: EstadoCaja,
    default: EstadoCaja.ABIERTA,
  })
  estado: EstadoCaja;

  @CreateDateColumn({ name: 'fecha_apertura', type: 'timestamptz' })
  fechaApertura: Date;

  @Column({ name: 'fecha_cierre', type: 'timestamptz', nullable: true })
  fechaCierre: Date;

  @OneToMany(() => MovimientoCaja, (mov) => mov.sesionCaja)
  movimientos: MovimientoCaja[];
}
