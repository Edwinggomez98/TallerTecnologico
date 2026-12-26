-- =============================================================================
-- ADD TOKEN BLACKLIST TABLE FOR JWT INVALIDATION (C-2)
-- =============================================================================
-- Guarda el SHA-256 del refresh token (nunca el token en claro) para que una
-- fuga de la tabla no comprometa sesiones. La entidad TypeORM espera estas
-- columnas: id, user_id, token_hash, expires_at, reason, created_at.
CREATE TABLE IF NOT EXISTS token_blacklist (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    reason VARCHAR(20) NOT NULL DEFAULT 'rotation',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Índice rápido de búsqueda por token revocado
CREATE INDEX IF NOT EXISTS idx_token_blacklist_token ON token_blacklist(token_hash);
CREATE INDEX IF NOT EXISTS idx_token_blacklist_usuarios ON token_blacklist(user_id);
CREATE INDEX IF NOT EXISTS idx_token_blacklist_expires ON token_blacklist(expires_at);
