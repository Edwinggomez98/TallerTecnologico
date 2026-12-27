import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from "typeorm";
import { Usuario } from "./usuario.entity";
import { Moneda, TipoDeuda } from "./enums";

/**
 * Vlog de deudas: registro informativo de montos pendientes a favor
 * (ENTRANTE: le deben a la tienda) o en contra de la tienda (SALIENTE: la tienda debe).
 *
 * Crear el registro no afecta caja. Al saldar, el usuario puede optar por
 * registrar el pago como movimiento de caja.
 */
@Entity("deudas")
@Index("idx_deudas_fecha_created", ['fecha', 'createdAt'], { synchronize: false } as any)
@Index("idx_deudas_saldada_fecha", ['saldada', 'fecha'], { synchronize: false } as any)
@Index("idx_deudas_usuario", ['usuarioId'], { synchronize: false } as any)
export class Deuda {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  /** Fecha de la deuda (por defecto hoy; puede editarse para registros atrasados). */
  @Index("idx_deudas_fecha")
  @Column({ type: "date", default: () => "CURRENT_DATE" })
  fecha: string;

  /** Nombre de la persona/empresa: deudor (si le deben a la tienda) o acreedor (si la tienda debe). */
  @Column({ name: "contraparte", length: 150 })
  contraparte: string;

  /** ENTRANTE = le deben a la tienda | SALIENTE = la tienda debe. */
  @Column({ type: "enum", enum: TipoDeuda })
  tipo: TipoDeuda;

  @Column({ type: "decimal", precision: 12, scale: 2 })
  monto: number;

  @Column({ type: "enum", enum: Moneda, default: Moneda.USD })
  moneda: Moneda;

  /** Nota/observación libre del registro. */
  @Column({ type: "text", nullable: true })
  notas: string;

  /** Marca si la deuda ya fue saldada/resuelta (deja de contarse como pendiente). */
  @Column({ default: false })
  saldada: boolean;

  @Column({ name: "usuario_id" })
  usuarioId: string;

  @ManyToOne(() => Usuario)
  @JoinColumn({ name: "usuario_id" })
  usuario: Usuario;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
