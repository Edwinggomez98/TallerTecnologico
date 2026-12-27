#!/usr/bin/env node
/**
 * Utilidad de base de datos del proyecto (build inicial y reset del seed).
 *
 * Uso:
 *   node scripts/db.cjs init    -> aplica db/schema.sql y luego db/seed.sql
 *   node scripts/db.cjs reset   -> aplica solo db/seed.sql (borra datos de
 *                                  negocio y restaura el seed; conserva usuarios)
 *
 * Conexión:
 *   1. DATABASE_URL (tiene prioridad), o
 *   2. variables DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD/DB_DATABASE.
 *   Si existe backend/.env se cargan las variables que falten.
 *
 * SSL: se activa con DB_SSL=true (como en el backend) o con el parámetro
 * sslmode de DATABASE_URL. Opcional: DB_SSL_CA / DB_SSL_CA_FILE /
 * DB_SSL_REJECT_UNAUTHORIZED=false.
 */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const BACKEND_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(BACKEND_DIR, '..');
const SCHEMA_FILE = path.join(ROOT_DIR, 'db', 'schema.sql');
const SEED_FILE = path.join(ROOT_DIR, 'db', 'seed.sql');

/** Carga backend/.env sin sobrescribir variables ya definidas en el entorno. */
function loadDotEnv() {
  const envPath = path.join(BACKEND_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function buildSslConfig() {
  const sslFlag = (process.env.DB_SSL ?? '').toLowerCase() === 'true';
  if (!sslFlag) return undefined;

  const rejectUnauthorized =
    (process.env.DB_SSL_REJECT_UNAUTHORIZED ?? 'true').toLowerCase() !== 'false';

  let ca = process.env.DB_SSL_CA;
  if (!ca && process.env.DB_SSL_CA_FILE) {
    const candidate = path.resolve(BACKEND_DIR, process.env.DB_SSL_CA_FILE);
    if (fs.existsSync(candidate)) {
      ca = fs.readFileSync(candidate, 'utf8');
    } else {
      throw new Error(`No se encontró el certificado CA en: ${candidate}`);
    }
  }
  return ca ? { ca, rejectUnauthorized } : { rejectUnauthorized };
}

function buildClientConfig() {
  const ssl = buildSslConfig();

  if (process.env.DATABASE_URL) {
    const config = { connectionString: process.env.DATABASE_URL };
    if (ssl) config.ssl = ssl;
    return config;
  }

  const required = ['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_DATABASE'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(
      `Faltan variables de conexión: ${missing.join(', ')}. ` +
        'Define DATABASE_URL o las variables DB_* en backend/.env.',
    );
  }

  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_DATABASE,
    ...(ssl ? { ssl } : {}),
  };
}

async function runSqlFile(client, filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`No existe el archivo SQL: ${filePath}`);
  }
  const sql = fs.readFileSync(filePath, 'utf8');
  await client.query(sql);
}

async function printSummary(client) {
  const { rows } = await client.query(`
    SELECT
      (SELECT count(*) FROM public.usuarios)          AS usuarios,
      (SELECT count(*) FROM public.categorias)        AS categorias,
      (SELECT count(*) FROM public.productos)         AS productos,
      (SELECT count(*) FROM public.ventas)            AS ventas,
      (SELECT count(*) FROM public.movimientos_caja)  AS movimientos_caja,
      (SELECT count(*) FROM public.ordenes_servicio)  AS ordenes_servicio,
      (SELECT count(*) FROM public.deudas)            AS deudas,
      (SELECT count(*) FROM public.flujo_clientes)    AS flujo_clientes
  `);
  const r = rows[0];
  console.log(
    `Resumen: usuarios=${r.usuarios}, categorias=${r.categorias}, productos=${r.productos}, ` +
      `ventas=${r.ventas}, movimientos_caja=${r.movimientos_caja}, ` +
      `ordenes_servicio=${r.ordenes_servicio}, deudas=${r.deudas}, flujo_clientes=${r.flujo_clientes}`,
  );
}

async function main() {
  const mode = (process.argv[2] ?? '').toLowerCase();
  if (!['init', 'reset'].includes(mode)) {
    console.error('Uso: node scripts/db.cjs <init|reset>');
    process.exitCode = 1;
    return;
  }

  loadDotEnv();
  const client = new Client(buildClientConfig());
  await client.connect();
  try {
    if (mode === 'init') {
      console.log(`Aplicando esquema: ${path.relative(ROOT_DIR, SCHEMA_FILE)}`);
      await runSqlFile(client, SCHEMA_FILE);
    }
    console.log(`Aplicando seed: ${path.relative(ROOT_DIR, SEED_FILE)}`);
    await runSqlFile(client, SEED_FILE);
    await printSummary(client);
    console.log(
      mode === 'init'
        ? 'Base de datos inicializada correctamente.'
        : 'Seed restaurado correctamente (datos de negocio reiniciados).',
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Error de base de datos:', error instanceof Error ? error.message : error);
  process.exit(1);
});
