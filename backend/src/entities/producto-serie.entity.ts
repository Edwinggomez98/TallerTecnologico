import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Producto } from './producto.entity';

@Entity('productos_series')
@Index('idx_productos_series_producto_estado', ['productoId', 'estado'], { synchronize: false } as any)
export class ProductoSerie {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'producto_id' })
  productoId: string;

  @ManyToOne(() => Producto, (producto) => producto.series, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'producto_id' })
  producto: Producto;

  @Index('idx_productos_series_num')
  @Column({ name: 'numero_serie', length: 100, unique: true })
  numeroSerie: string;

  @Column({ length: 20, default: 'DISPONIBLE' })
  estado: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
