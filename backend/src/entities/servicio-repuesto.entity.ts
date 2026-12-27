import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { OrdenServicio } from './orden-servicio.entity';
import { Producto } from './producto.entity';

@Entity('servicio_repuestos')
@Index('idx_servicio_repuestos_orden', ['ordenServicioId'], { synchronize: false } as any)
@Index('idx_servicio_repuestos_producto', ['productoId'], { synchronize: false } as any)
export class ServicioRepuesto {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'orden_servicio_id' })
  ordenServicioId: string;

  @ManyToOne(() => OrdenServicio, (orden) => orden.repuestos, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orden_servicio_id' })
  ordenServicio: OrdenServicio;

  @Column({ name: 'producto_id' })
  productoId: string;

  @ManyToOne(() => Producto)
  @JoinColumn({ name: 'producto_id' })
  producto: Producto;

  @Column()
  cantidad: number;

  @Column({ name: 'precio_unitario', type: 'decimal', precision: 12, scale: 2 })
  precioUnitario: number;
}
