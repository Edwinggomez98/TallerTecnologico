import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { EstadoServicio, Moneda, MetodoPago } from './enums';
import { Usuario } from './usuario.entity';
import { ServicioRepuesto } from './servicio-repuesto.entity';

@Entity('ordenes_servicio')
@Index('idx_ordenes_servicio_created', ['createdAt'], { synchronize: false } as any)
@Index('idx_ordenes_servicio_tecnico', ['tecnicoId'], { synchronize: false } as any)
export class OrdenServicio {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'numero_orden', length: 20, unique: true })
  numeroOrden: string;

  @Column({ name: 'cliente_nombre', length: 100 })
  clienteNombre: string;

  @Column({ name: 'cliente_cedula', length: 30, nullable: true })
  clienteCedula: string;

  @Column({ name: 'cliente_telefono', length: 30 })
  clienteTelefono: string;

  @Column({ name: 'tipo_equipo', length: 60, default: 'Otro' })
  tipoEquipo: string;

  @Column({ name: 'marca_modelo', length: 100, nullable: true })
  marcaModelo: string;

  @Column({ name: 'numero_serie', length: 100, nullable: true })
  numeroSerie: string;

  @Column({ name: 'clave_patron', length: 100, nullable: true })
  clavePatron: string;

  @Column({ name: 'accesorios', type: 'text', nullable: true })
  accesorios: string;

  @Column({ name: 'falla_reportada', type: 'text' })
  fallaReportada: string;

  @Column({ name: 'diagnostico_tecnico', type: 'text', nullable: true })
  diagnosticoTecnico: string;

  /** Nota interna / comentarios del técnico sobre el trabajo realizado. */
  @Column({ name: 'nota_interna', type: 'text', nullable: true })
  notaInterna: string;

  @Index('idx_ordenes_servicio_estado')
  @Column({
    type: 'enum',
    enum: EstadoServicio,
    default: EstadoServicio.RECIBIDO,
  })
  estado: EstadoServicio;

  @Column({ name: 'monto_estimado', type: 'decimal', precision: 12, scale: 2, default: 0.00 })
  montoEstimado: number;

  /** Moneda en la que se cotizó el monto estimado (presupuesto). */
  @Column({ name: 'monto_estimado_moneda', type: 'enum', enum: Moneda, default: Moneda.USD })
  montoEstimadoMoneda: Moneda;

  @Column({ name: 'tecnico_id', nullable: true })
  tecnicoId: string;

  @ManyToOne(() => Usuario, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'tecnico_id' })
  tecnico: Usuario;

  @Column({ name: 'costo_mano_obra', type: 'decimal', precision: 12, scale: 2, default: 0.00 })
  costoManoObra: number;

  @Column({ name: 'costo_repuestos', type: 'decimal', precision: 12, scale: 2, default: 0.00 })
  costoRepuestos: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0.00 })
  total: number;

  @Column({ name: 'costo_total', type: 'decimal', precision: 12, scale: 2, default: 0.00 })
  costoTotal: number;

  @Column({ name: 'monto_pagado', type: 'decimal', precision: 12, scale: 2, default: 0.00 })
  montoPagado: number;

  /** Moneda en la que se registró el cobro final (entrega). */
  @Column({ name: 'moneda_cobro', type: 'enum', enum: Moneda, nullable: true })
  monedaCobro: Moneda;

  /** Método de pago del cobro final (entrega). */
  @Column({ name: 'metodo_pago_cobro', type: 'enum', enum: MetodoPago, nullable: true })
  metodoPagoCobro: MetodoPago;

  @Column({ name: 'abono_inicial', type: 'decimal', precision: 12, scale: 2, default: 0.00 })
  abonoInicial: number;

  /** Monto pendiente por cobrar: costoTotal - montoPagado */
  get montoPendiente(): number {
    return Math.max(0, Number(this.costoTotal) - Number(this.montoPagado));
  }

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => ServicioRepuesto, (repuesto) => repuesto.ordenServicio)
  repuestos: ServicioRepuesto[];
}
