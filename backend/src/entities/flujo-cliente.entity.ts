import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
  BeforeInsert,
} from 'typeorm';
import { Usuario } from './usuario.entity';
import { getCaracasNow, caracasTimestamptzTransformer } from '../common/utils/timezone';

/**
 * Registro de flujo de clientes que entran al establecimiento.
 * Solo recopila datos básicos: hora, qué preguntaron, y si compraron o no.
 * No incluye precios, montos, ni otros datos financieros.
 */
@Entity('flujo_clientes')
@Index('idx_flujo_clientes_created_at', ['createdAt'])
export class FlujoCliente {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_flujo_clientes_usuario')
  @Column({ name: 'usuario_id' })
  usuarioId: string;

  @ManyToOne(() => Usuario)
  @JoinColumn({ name: 'usuario_id' })
  usuario: Usuario;

  /** Qué preguntó o consultó el cliente */
  @Column({ type: 'text' })
  consulta: string;

  /** Si el cliente compró o no (boolean simple) */
  @Column({ name: 'compro', default: false })
  compro: boolean;

  /** Timestamp de cuando pasó el cliente (hora de Caracas UTC-4) */
  @Column({ name: 'created_at', type: 'timestamptz', transformer: caracasTimestamptzTransformer })
  createdAt: Date;

  @BeforeInsert()
  setCreatedAt() {
    this.createdAt = getCaracasNow();
  }
}