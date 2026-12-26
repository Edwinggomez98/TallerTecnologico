-- Migration: Create flujo_clientes table for tracking customer flow
-- Date: 2024

CREATE TABLE IF NOT EXISTS flujo_clientes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    consulta TEXT NOT NULL,
    compro BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_flujo_clientes_created_at ON flujo_clientes(created_at);
CREATE INDEX IF NOT EXISTS idx_flujo_clientes_usuario ON flujo_clientes(usuario_id);

COMMENT ON TABLE flujo_clientes IS 'Registro de flujo de clientes que entran al establecimiento: hora, qué preguntaron, y si compraron o no';
COMMENT ON COLUMN flujo_clientes.consulta IS 'Qué preguntó o consultó el cliente';
COMMENT ON COLUMN flujo_clientes.compro IS 'Si el cliente compró o no (boolean simple)';