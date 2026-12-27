import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  Unique,
} from 'typeorm';

/**
 * Fondo de reserva de caja: acumula un porcentaje de los ingresos por mes calendario.
 */
@Entity('fondo_reserva_caja')
@Unique(['mes', 'anio'])
// Un solo registro por mes/año
@Index('idx_fondo_reserva_caja_anio_mes', ['anio', 'mes'], { synchronize: false } as any)
export class FondoReservaCaja {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Mes calendario (1-12) */
  @Column({ type: 'int' })
  @Index('idx_fondo_reserva_caja_mes')
  mes: number;

  /** Año calendario */
  @Column({ type: 'int' })
  @Index('idx_fondo_reserva_caja_anio')
  anio: number;

  /** Total acumulado en USD (moneda base) */
  @Column({ name: 'total_acumulado_usd', type: 'decimal', precision: 12, scale: 2, default: 0 })
  totalAcumuladoUSD: number;

  /** Desglose por moneda original (JSON) */
  @Column({ name: 'desglose_por_moneda', type: 'jsonb', nullable: true })
  desglosePorMoneda: Record<string, number> | null;

  /** Número de movimientos que aportaron al fondo este mes */
  @Column({ name: 'total_movimientos', type: 'int', default: 0 })
  totalMovimientos: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}