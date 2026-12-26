-- =============================================================================
-- SCRIPT DE CREACIÓN DE BASE DE DATOS - SISTEMA TIENDA ELECTRÓNICA
-- Motor: PostgreSQL
-- Modulos: Usuarios, Inventario, Caja, Ventas, Servicios e Incidencias
-- =============================================================================

-- Habilitar extensión para generación de UUIDs si no está activa
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- 1. TIPOS ENUMERADOS (ENUMS)
-- =============================================================================
CREATE TYPE rol_usuario AS ENUM ('ADMIN', 'CAJERO', 'TECNICO');
CREATE TYPE estado_caja AS ENUM ('ABIERTA', 'CERRADA');
CREATE TYPE tipo_movimiento AS ENUM ('INGRESO_VENTA', 'INGRESO_SERVICIO', 'EGRESO_MANUAL', 'INGRESO_MANUAL', 'EGRESO_VENTA');
CREATE TYPE direccion_movimiento AS ENUM ('entrada', 'salida');
CREATE TYPE estado_servicio AS ENUM ('RECIBIDO', 'EN_DIAGNOSTICO', 'ESPERANDO_REPUESTO', 'REPARADO', 'ENTREGADO', 'CANCELADO');
CREATE TYPE prioridad_incidencia AS ENUM ('BAJA', 'NORMAL', 'ALTA', 'CRITICA');

-- =============================================================================
-- 2. MÓDULO DE AUTENTICACIÓN Y USUARIOS
-- =============================================================================
CREATE TABLE usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(255) UNIQUE NOT NULL,
    -- Legacy: la contraseña real vive en auth.users (Supabase Auth).
    password_hash VARCHAR(255),
    nombre_completo VARCHAR(100) NOT NULL,
    rol rol_usuario NOT NULL DEFAULT 'CAJERO',
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- =============================================================================
-- 3. MÓDULO DE INVENTARIO
-- =============================================================================
CREATE TABLE categorias (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL
);

CREATE TABLE productos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo_barras VARCHAR(100) UNIQUE,
    nombre VARCHAR(150) NOT NULL,
    descripcion TEXT,
    categoria_id INT REFERENCES categorias(id) ON DELETE SET NULL,
    precio_costo DECIMAL(12,2) NOT NULL CHECK (precio_costo >= 0),
    precio_venta DECIMAL(12,2) NOT NULL CHECK (precio_venta >= 0),
    stock_actual INT NOT NULL DEFAULT 0 CHECK (stock_actual >= 0),
    stock_minimo INT NOT NULL DEFAULT 2 CHECK (stock_minimo >= 0),
    requiere_serie BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE productos_series (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    producto_id UUID NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    numero_serie VARCHAR(100) UNIQUE NOT NULL,
    estado VARCHAR(20) DEFAULT 'DISPONIBLE', -- 'DISPONIBLE', 'VENDIDO', 'EN_REPARACION'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- =============================================================================
-- 4. MÓDULO DE CAJA
-- =============================================================================
CREATE TYPE divisa AS ENUM ('COP', 'USD', 'USDT', 'Bs');
CREATE TYPE tipo_transferencia AS ENUM ('EFECTIVO', 'BANCO', 'OTRO');

CREATE TABLE sesiones_caja (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    monto_apertura DECIMAL(12,2) NOT NULL CHECK (monto_apertura >= 0),
    monto_cierre_esperado DECIMAL(12,2),
    divisa divisa NOT NULL DEFAULT 'COP',
    tipo_transferencia tipo_transferencia NOT NULL DEFAULT 'EFECTIVO',
    banco_transferencia VARCHAR(100),
    monto_cierre_real DECIMAL(12,2),
    saldo_esperado_por_moneda JSONB,
    estado estado_caja NOT NULL DEFAULT 'ABIERTA',
    fecha_apertura TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    fecha_cierre TIMESTAMP WITH TIME ZONE
);

-- Caja única compartida: solo puede existir una sesión ABIERTA a la vez.
CREATE UNIQUE INDEX idx_sesiones_caja_una_abierta
    ON sesiones_caja ((estado))
    WHERE estado = 'ABIERTA';

CREATE TABLE movimientos_caja (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sesion_caja_id UUID NOT NULL REFERENCES sesiones_caja(id),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    tipo tipo_movimiento NOT NULL,
    -- Dirección explícita (entrada/salida); no depende del texto del concepto.
    direccion direccion_movimiento,
    monto DECIMAL(12,2) NOT NULL CHECK (monto > 0),
    concepto VARCHAR(255) NOT NULL,
    referencia_id UUID, -- ID de Venta u Orden de Servicio asociada
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
-- =============================================================================
-- MODULO DE ACTIVIDADES / NOTAS
-- =============================================================================
CREATE TABLE actividades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    nota TEXT NOT NULL,
    precio DECIMAL(12,2) CHECK(precio >= 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- =============================================================================
-- 5. MÓDULO DE VENTAS
-- =============================================================================

CREATE TABLE ventas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    numero_ticket VARCHAR(20) UNIQUE NOT NULL,
    sesion_caja_id UUID NOT NULL REFERENCES sesiones_caja(id),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    cliente_nombre VARCHAR(100) DEFAULT 'Cliente General',
    subtotal DECIMAL(12,2) NOT NULL CHECK (subtotal >= 0),
    descuento DECIMAL(12,2) DEFAULT 0.00 CHECK (descuento >= 0),
    total DECIMAL(12,2) NOT NULL CHECK (total >= 0),
    metodo_pago VARCHAR(30) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ventas_detalles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    venta_id UUID NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    producto_id UUID NOT NULL REFERENCES productos(id),
    cantidad INT NOT NULL CHECK (cantidad > 0),
    precio_unitario DECIMAL(12,2) NOT NULL CHECK (precio_unitario >= 0),
    subtotal DECIMAL(12,2) NOT NULL CHECK (subtotal >= 0)
);

-- =============================================================================
-- 6. MÓDULO DE SERVICIOS / TALLER
-- =============================================================================
CREATE TABLE ordenes_servicio (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    numero_orden VARCHAR(20) UNIQUE NOT NULL,
    cliente_nombre VARCHAR(100) NOT NULL,
    cliente_telefono VARCHAR(30) NOT NULL,
    equipo VARCHAR(100) NOT NULL,
    serie_o_imei VARCHAR(100),
    falla_reportada TEXT NOT NULL,
    diagnostico_tecnico TEXT,
    estado estado_servicio NOT NULL DEFAULT 'RECIBIDO',
    tecnico_id UUID REFERENCES usuarios(id),
    costo_mano_obra DECIMAL(12,2) DEFAULT 0.00 CHECK (costo_mano_obra >= 0),
    costo_repuestos DECIMAL(12,2) DEFAULT 0.00 CHECK (costo_repuestos >= 0),
    total DECIMAL(12,2) DEFAULT 0.00 CHECK (total >= 0),
    abono_inicial DECIMAL(12,2) DEFAULT 0.00 CHECK (abono_inicial >= 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE servicio_repuestos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    orden_servicio_id UUID NOT NULL REFERENCES ordenes_servicio(id) ON DELETE CASCADE,
    producto_id UUID NOT NULL REFERENCES productos(id),
    cantidad INT NOT NULL CHECK (cantidad > 0),
    precio_unitario DECIMAL(12,2) NOT NULL CHECK (precio_unitario >= 0)
);

-- =============================================================================
-- 7. MÓDULO DE INCIDENCIAS DIARIAS (BITÁCORA)
-- =============================================================================
CREATE TABLE incidencias_diarias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    sesion_caja_id UUID REFERENCES sesiones_caja(id) ON DELETE SET NULL,
    titulo VARCHAR(150),
    descripcion TEXT NOT NULL,
    prioridad prioridad_incidencia NOT NULL DEFAULT 'NORMAL',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- =============================================================================
-- 8. ÍNDICES DE RENDIMIENTO
-- =============================================================================
CREATE INDEX idx_productos_codigo ON productos(codigo_barras);
CREATE INDEX idx_productos_series_num ON productos_series(numero_serie);
CREATE INDEX idx_ventas_created_at ON ventas(created_at DESC);
CREATE INDEX idx_ordenes_servicio_estado ON ordenes_servicio(estado);
CREATE INDEX idx_movimientos_caja_sesion ON movimientos_caja(sesion_caja_id);
CREATE INDEX idx_incidencias_created_at ON incidencias_diarias(created_at DESC);

-- =============================================================================
-- 9. SEED INICIAL (CATEGORÍAS POR DEFECTO)
-- =============================================================================
-- SECURITY: Do NOT seed default users with known passwords in this script.
-- Create the first admin via a secure bootstrap/seed process that hashes
-- passwords with bcrypt (cost >= 12) and stores only the hash.
-- Example (run from app, never commit real passwords):
--   await bcrypt.hash(process.env.ADMIN_BOOTSTRAP_PASSWORD, 12)

INSERT INTO categorias (nombre) VALUES ('General'), ('Repuestos'), ('Accesorios');
-- =============================================================================
-- SEGURIDAD (C-2): token_blacklist — refresh tokens revocados (logout/rotación)
-- Almacena SHA-256 del token (nunca el token en claro).
-- =============================================================================
CREATE TABLE IF NOT EXISTS token_blacklist (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    reason VARCHAR(20) NOT NULL DEFAULT 'rotation',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_token_blacklist_token ON token_blacklist(token_hash);
CREATE INDEX IF NOT EXISTS idx_token_blacklist_usuarios ON token_blacklist(user_id);
CREATE INDEX IF NOT EXISTS idx_token_blacklist_expires ON token_blacklist(expires_at);