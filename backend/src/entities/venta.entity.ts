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
import { SesionCaja } from './sesion-caja.entity';
import { Usuario } from './usuario.entity';
import { VentaDetalle } from './venta-detalle.entity';
import { Moneda } from './enums';

@Entity('ventas')
@Index('idx_ventas_sesion_created', ['sesionCajaId', 'createdAt'], { synchronize: false } as any)
@Index('idx_ventas_usuario_created', ['usuarioId', 'createdAt'], { synchronize: false } as any)
export class Venta {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'numero_ticket', length: 20, unique: true })
  numeroTicket: string;

  @Column({ name: 'sesion_caja_id' })
  sesionCajaId: string;

  @ManyToOne(() => SesionCaja)
  @JoinColumn({ name: 'sesion_caja_id' })
  sesionCaja: SesionCaja;

  @Column({ name: 'usuario_id' })
  usuarioId: string;

  @ManyToOne(() => Usuario)
  @JoinColumn({ name: 'usuario_id' })
  usuario: Usuario;

  @Column({ name: 'cliente_nombre', length: 100, default: 'Cliente General' })
  clienteNombre: string;

  @Column({ name: 'cliente_cedula', length: 30, nullable: true })
  clienteCedula: string | null;

  @Column({ name: 'cliente_telefono', length: 30, nullable: true })
  clienteTelefono: string | null;

  @Column({ name: 'moneda', type: 'enum', enum: Moneda, default: Moneda.USD })
  moneda: Moneda;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  subtotal: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0.00 })
  descuento: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  total: number;

  @Column({ name: 'metodo_pago', length: 30 })
  metodoPago: string;

  @Index('idx_ventas_created_at')
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @OneToMany(() => VentaDetalle, (detalle) => detalle.venta)
  detalles: VentaDetalle[];
}
