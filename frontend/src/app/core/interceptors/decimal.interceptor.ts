import { HttpResponse, HttpInterceptorFn } from "@angular/common/http";
import { map } from "rxjs";

/**
 * Interceptor que convierte strings numéricos del backend a numbers reales.
 *
 * TypeORM con PostgreSQL devuelve columnas `decimal` / `numeric` como strings
 * en la serialización JSON (ej. "100.00" en vez de 100). Esto rompe operaciones
 * aritméticas en el Frontend ("50.00" + 10 = "50.0010" por concatenación).
 *
 * Este interceptor inspecciona cada respuesta HTTP y convierte recursivamente
 * los strings que representan números a su tipo `number` equivalente.
 */
export const decimalInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req).pipe(
    map((event) => {
      // El union de HttpEvent incluye HttpSentEvent/HttpHeaderResponse sin `body`.
      // Solo `HttpResponse<T>` tiene body/clone: estrechar el tipo antes de tocar el body.
      if (event instanceof HttpResponse) {
        if (
          event.body !== null &&
          event.body !== undefined &&
          typeof event.body === "object"
        ) {
          const cloned = event.clone({ body: convertDecimals(event.body) });
          return cloned;
        }
      }
      return event;
    }),
  );
};

/**
 * Regex que detecta strings numéricos: enteros (42), decimales (3.14),
 * negativos (-7.5) y notación científica (1e3).
 */
const NUMERIC_STRING_RE = /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/;

function convertDecimals(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(convertDecimals);
  }

  if (obj !== null && typeof obj === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (typeof value === "string" && NUMERIC_STRING_RE.test(value)) {
        const num = Number(value);
        result[key] = Number.isFinite(num) ? num : value;
      } else {
        result[key] = convertDecimals(value);
      }
    }
    return result;
  }

  return obj;
}
