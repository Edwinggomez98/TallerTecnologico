import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Configuración del fondo de reserva de caja.
 * Solo existe un registro (singleton) con la configuración global.
 */
@Entity('config_fondo_reserva')
export class ConfigFondoReserva {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Porcentaje aplicado a todos los ingresos. Ej: 10 = 10% */
  @Column({ name: 'porcentaje_automatico', type: 'decimal', precision: 5, scale: 2, default: 10.00 })
  porcentajeAutomatico: number;

  /** Columna heredada del esquema; los ingresos manuales ahora usan el porcentaje. */
  @Column({ name: 'monto_fijo_manual_usd', type: 'decimal', precision: 12, scale: 2, default: 1.00 })
  montoFijoManualUSD: number;

  /** Si está activo el fondo de reserva */
  @Column({ default: true })
  activo: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}