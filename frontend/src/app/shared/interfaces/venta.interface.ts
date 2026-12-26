import { Moneda, MetodoPago } from "./caja.interface";

/** Línea de detalle de una venta. */
export interface VentaDetalle {
  id: string;
  ventaId: string;
  productoId: string;
  producto?: { id: string; nombre: string; codigoBarras?: string | null };
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

/** Venta completa devuelta por el backend. */
export interface Venta {
  id: string;
  numeroTicket: string;
  sesionCajaId: string;
  usuarioId: string;
  usuario?: { id: string; nombreCompleto?: string; username?: string };
  clienteNombre: string;
  clienteCedula: string | null;
  clienteTelefono: string | null;
  moneda: Moneda;
  subtotal: number;
  descuento: number;
  total: number;
  metodoPago: MetodoPago;
  createdAt: string;
  detalles: VentaDetalle[];
}

/** Ítem de detalle al crear una venta. */
export interface CrearVentaItem {
  productoId: string;
  cantidad: number;
  precioUnitario?: number;
  numerosSerie?: string[];
}

/** Cuerpo para crear una venta (POST /ventas). */
export interface CrearVentaPayload {
  clienteNombre?: string;
  clienteCedula?: string;
  clienteTelefono?: string;
  moneda?: Moneda;
  descuento?: number;
  metodoPago: MetodoPago;
  sesionCajaId?: string;
  detalles: CrearVentaItem[];
}

/** Filtros soportados por GET /ventas. */
export interface VentasQuery {
  sesionCajaId?: string;
  from?: string;
  to?: string;
  limit?: number;
}
