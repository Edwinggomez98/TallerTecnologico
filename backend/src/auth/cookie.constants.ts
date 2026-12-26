import { CookieOptions } from "express";

export const ACCESS_TOKEN_COOKIE = "access_token";
export const REFRESH_TOKEN_COOKIE = "refresh_token";

/**
 * Opciones de cookie para los tokens JWT (C-1).
 * - httpOnly: el token NO es accesible desde JS (inmune a XSS).
 * - secure: solo HTTPS en producción.
 * - sameSite: 'lax' en dev (frontend y backend mismo origen vía proxy),
 *   'none' en producción (frontend y API en dominios distintos, requiere HTTPS).
 */
export function authCookieOptions(
  secure: boolean,
  maxAgeSeconds: number,
): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/",
    maxAge: maxAgeSeconds * 1000,
  };
}

export const clearCookieOptions = { path: "/" } as const;
