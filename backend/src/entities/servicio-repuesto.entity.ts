import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { OrdenServicio } from './orden-servicio.entity';
import { Producto } from './producto.entity';

@Entity('servicio_repuestos')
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
