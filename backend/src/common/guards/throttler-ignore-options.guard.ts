import { ExecutionContext, Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

/**
 * Guard de rate limiting que NO cuenta las peticiones preflight OPTIONS (CORS)
 * ni el health-check raíz contra el límite global.
 *
 * Motivo: el ThrottlerGuard global cuenta TODAS las peticiones HTTP, incluyendo
 * los OPTIONS que el navegador dispara antes de cada POST/PUT/PATCH/DELETE con
 * Content-Type: application/json. Con una SPA eso duplica el consumo y el 429
 * "se dispara antes de tiempo" aunque no se alcancen las 100 peticiones reales.
 */
@Injectable()
export class ThrottlerIgnoreOptionsGuard extends ThrottlerGuard {
  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();

    // Ignorar preflight CORS: no consumen recursos reales del negocio.
    if (req?.method === "OPTIONS") {
      return true;
    }

    // Ignorar el health-check raíz (GET /api) para no contaminar el contador.
    if (
      req?.method === "GET" &&
      (req?.path === "/" || req?.baseUrl === "" || req?.url === "/")
    ) {
      return true;
    }

    return (await super.shouldSkip(context)) as boolean;
  }
}
