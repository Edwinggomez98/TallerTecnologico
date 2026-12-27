/**
 * Validates required environment variables at bootstrap.
 * Fails fast so the API never starts with insecure/missing config.
 */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const required = [
    'NODE_ENV',
    'PORT',
    'HOST',
    'API_PREFIX',
    'FRONTEND_URL',
    'DB_HOST',
    'DB_PORT',
    'DB_USERNAME',
    'DB_PASSWORD',
    'DB_DATABASE',
    'DB_SYNCHRONIZE',
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'JWT_EXPIRES_IN',
    // Cuentas fijas del sistema (solo admin y vendedor)
    'AUTH_ADMIN_USERNAME',
    'AUTH_ADMIN_PASSWORD',
    'AUTH_ADMIN_NOMBRE',
    'AUTH_VENDEDOR_USERNAME',
    'AUTH_VENDEDOR_PASSWORD',
    'AUTH_VENDEDOR_NOMBRE',
  ] as const;

  const missing = required.filter((key) => {
    const value = config[key];
    return value === undefined || value === null || String(value).trim() === '';
  });

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        'Copy backend/.env.example to backend/.env and fill in the values.',
    );
  }

  const nodeEnv = String(config.NODE_ENV);
  if (!['development', 'production', 'test'].includes(nodeEnv)) {
    throw new Error(`NODE_ENV must be development, production, or test. Received: ${nodeEnv}`);
  }

  const jwtRefreshSecret = String(config.JWT_REFRESH_SECRET);
  const supabaseJwtSecret = String(config.SUPABASE_JWT_SECRET);

  // C-4: los secrets se validan SIEMPRE (excepto en NODE_ENV=test, que usa
  // secretos de prueba). Antes solo se validaban en production, de modo que un
  // NODE_ENV mal seteado (ej. 'prod' o vacío tras un typo) arrancaba con
  // secrets débiles. Ahora falla rápido en cualquier entorno real.
  //
  // Flujo híbrido (Opción B): la firma del access token depende EXCLUSIVAMENTE
  // de SUPABASE_JWT_SECRET (JwtModule + JwtStrategy). JWT_SECRET legacy ya no
  // se exige ni se valida. JWT_REFRESH_SECRET sigue firmando los refresh tokens.
  if (nodeEnv !== 'test') {
    if (supabaseJwtSecret.length < 32) {
      throw new Error(
        `SUPABASE_JWT_SECRET must be at least 32 characters (current: ${supabaseJwtSecret.length}). ` +
          'Copy it from your Supabase project: Dashboard → Settings → API → JWT Secret.',
      );
    }

    // Valores conocidos/débilmente documentados en el repo o placeholders.
    const KNOWN_WEAK_SECRETS = [
      'secret',
      'super_secret',
      'change_in_production',
      'change_me_generate_a_long_random_secret',
      'change_me_generate_a_long_random_refresh_secret',
      'change_me_generate_a_long_supabase_jwt_secret',
      'dev_only_jwt_secret_replace_before_deploy_32chars_min',
    ];
    if (
      KNOWN_WEAK_SECRETS.includes(supabaseJwtSecret) ||
      KNOWN_WEAK_SECRETS.some((weak) => supabaseJwtSecret.startsWith(weak)) ||
      supabaseJwtSecret.includes('change_me') ||
      supabaseJwtSecret.includes('super_secret')
    ) {
      throw new Error(
        'SUPABASE_JWT_SECRET uses a known default/placeholder value. ' +
          'Copy the real one from your Supabase project: Settings → API → JWT Secret.',
      );
    }

    if (jwtRefreshSecret.length < 32) {
      throw new Error(
        `JWT_REFRESH_SECRET must be at least 32 characters (current: ${jwtRefreshSecret.length}).`,  );
        }

    if (
      KNOWN_WEAK_SECRETS.includes(jwtRefreshSecret) ||
      KNOWN_WEAK_SECRETS.some((weak) => jwtRefreshSecret.startsWith(weak)) ||
      jwtRefreshSecret.includes('change_me')
    ) {
      throw new Error(
        'JWT_REFRESH_SECRET uses a known default/placeholder value. Rotate it.',
      );
    }

    if (supabaseJwtSecret === jwtRefreshSecret) {
      throw new Error('SUPABASE_JWT_SECRET and JWT_REFRESH_SECRET must be different values.');
    }
  }

  if (nodeEnv === 'production') {
    if (String(config.DB_SYNCHRONIZE).toLowerCase() === 'true') {
      throw new Error('DB_SYNCHRONIZE must be false in production.');
    }

    if (String(config.DB_PASSWORD) === 'postgres' || String(config.DB_PASSWORD).length < 8) {
      throw new Error('DB_PASSWORD must be a strong non-default value in production.');
    }

    if (String(config.DB_SSL).toLowerCase() !== 'true') {
      throw new Error('DB_SSL must be true in production.');
    }
  }

  const port = Number(config.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer between 1 and 65535. Received: ${config.PORT}`);
  }

  const dbPort = Number(config.DB_PORT);
  if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
    throw new Error(`DB_PORT must be an integer between 1 and 65535. Received: ${config.DB_PORT}`);
  }

  const rateKeys = [
    'CAJA_TASA_USD',
    'CAJA_TASA_USDT',
    'CAJA_TASA_COP',
    'CAJA_TASA_BS',
    'CAJA_TASA_Bs',
  ];
  for (const key of rateKeys) {
    const value = config[key];
    if (value === undefined || value === null || String(value).trim() === '') continue;
    const rate = Number(value);
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error(`${key} must be a finite number greater than zero.`);
    }
  }

  return config;
}
