import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { Usuario } from "./usuario.entity";

/**
 * Tokens refresh revocados (logout) o ya usados (rotación).
 * Permite invalidar un refresh token robado de forma inmediata.
 */
@Entity("token_blacklist")
@Index("idx_token_blacklist_expires", ['expiresAt'], { synchronize: false } as any)
export class TokenBlacklist {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Index("idx_token_blacklist_usuarios")
  @Column({ name: "user_id", type: "uuid" })
  userId: string;

  @ManyToOne(() => Usuario, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  usuario: Usuario;

  /** Hash del token revocado — NUNCA el token en claro (protege la base si se filtra). */
  @Index("idx_token_blacklist_token")
  @Column({ name: "token_hash", length: 64, unique: true })
  tokenHash: string;

  /** Expiración del token original: permite purgar filas viejas automáticamente. */
  @Column({ name: "expires_at", type: "timestamptz" })
  expiresAt: Date;

  /** Razón: 'logout' | 'rotation' */
  @Column({ name: "reason", length: 20, default: "rotation" })
  reason: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
