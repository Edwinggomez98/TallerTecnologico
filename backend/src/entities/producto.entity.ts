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
import { Categoria } from './categoria.entity';
import { ProductoSerie } from './producto-serie.entity';

@Entity('productos')
export class Producto {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_productos_codigo')
  @Column({ name: 'codigo_barras', length: 100, unique: true, nullable: true })
  codigoBarras: string;

  @Column({ length: 150 })
  nombre: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string;

  @Column({ name: 'categoria_id', nullable: true })
  categoriaId: number;

  @ManyToOne(() => Categoria, (categoria) => categoria.productos, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'categoria_id' })
  categoria: Categoria;

  @Column({ name: 'precio_costo', type: 'decimal', precision: 12, scale: 2 })
  precioCosto: number;

  @Column({ name: 'precio_venta', type: 'decimal', precision: 12, scale: 2 })
  precioVenta: number;

  @Column({ name: 'stock_actual', default: 0 })
  stockActual: number;

  @Column({ name: 'stock_minimo', default: 2 })
  stockMinimo: number;

  @Column({ name: 'requiere_serie', default: false })
  requiereSerie: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @OneToMany(() => ProductoSerie, (serie) => serie.producto)
  series: ProductoSerie[];
}
