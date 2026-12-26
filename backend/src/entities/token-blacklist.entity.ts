import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from "typeorm";

/**
 * Tokens refresh revocados (logout) o ya usados (rotación).
 * Permite invalidar un refresh token robado de forma inmediata.
 */
@Entity("token_blacklist")
export class TokenBlacklist {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Index("idx_token_blacklist_usuarios")
  @Column({ name: "user_id" })
  userId: string;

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
