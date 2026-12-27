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
    'BETTER_AUTH_SECRET',
    'BETTER_AUTH_URL',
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

  const betterAuthUrl = String(config.BETTER_AUTH_URL).trim();
  if (!/^https?:\/\//i.test(betterAuthUrl)) {
    throw new Error(
      `BETTER_AUTH_URL must start with http:// or https://. Received: ${betterAuthUrl}`,
    );
  }

  const jwtRefreshSecret = String(config.JWT_REFRESH_SECRET);
  const betterAuthSecret = String(config.BETTER_AUTH_SECRET);

  // C-4: los secrets se validan SIEMPRE (excepto en NODE_ENV=test, que usa
  // secretos de prueba). Antes solo se validaban en production, de modo que un
  // NODE_ENV mal seteado (ej. 'prod' o vacío tras un typo) arrancaba con
  // secrets débiles. Ahora falla rápido en cualquier entorno real.
  //
  // Better Auth usa BETTER_AUTH_SECRET para hashear contraseñas y firmar sus
  // datos; además el backend firma con él los access tokens (JwtModule +
  // JwtStrategy). JWT_REFRESH_SECRET firma los refresh tokens.
  if (nodeEnv !== 'test') {
    if (betterAuthSecret.length < 32) {
      throw new Error(
        `BETTER_AUTH_SECRET must be at least 32 characters (current: ${betterAuthSecret.length}).`,
      );
    }

    // Valores conocidos/débilmente documentados en el repo o placeholders.
    const KNOWN_WEAK_SECRETS = [
      'secret',
      'super_secret',
      'change_in_production',
      'change_me_generate_a_long_random_secret',
      'change_me_generate_a_long_random_refresh_secret',
      'change_me_generate_a_long_better_auth_secret',
      'dev_only_jwt_secret_replace_before_deploy_32chars_min',
    ];
    if (
      KNOWN_WEAK_SECRETS.includes(betterAuthSecret) ||
      KNOWN_WEAK_SECRETS.some((weak) => betterAuthSecret.startsWith(weak)) ||
      betterAuthSecret.includes('change_me') ||
      betterAuthSecret.includes('super_secret')
    ) {
      throw new Error(
        'BETTER_AUTH_SECRET uses a known default/placeholder value. Generate a random secret.',
      );
    }

    if (jwtRefreshSecret.length < 32) {
      throw new Error(
        `JWT_REFRESH_SECRET must be at least 32 characters (current: ${jwtRefreshSecret.length}).`,
      );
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

    if (betterAuthSecret === jwtRefreshSecret) {
      throw new Error('BETTER_AUTH_SECRET and JWT_REFRESH_SECRET must be different values.');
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
