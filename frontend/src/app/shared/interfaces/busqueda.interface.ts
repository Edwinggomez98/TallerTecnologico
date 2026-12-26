/** Item de producto devuelto por `GET /buscar`. */
export interface BusquedaProducto {
  id: string;
  nombre: string;
  codigoBarras: string | null;
  stockActual: number;
}

/** Item de orden de servicio devuelto por `GET /buscar`. */
export interface BusquedaOrden {
  id: string;
  numeroOrden: string;
  clienteNombre: string;
  estado: string;
  tipoEquipo: string;
  marcaModelo: string | null;
}

/** Item de deuda devuelto por `GET /buscar`. */
export interface BusquedaDeuda {
  id: string;
  contraparte: string;
  monto: number;
  moneda: string;
  saldada: boolean;
}

/** Resultado agrupado de la búsqueda global del header. */
export interface BusquedaResultado {
  productos: BusquedaProducto[];
  ordenes: BusquedaOrden[];
  deudas: BusquedaDeuda[];
}

export const BUSQUEDA_VACIA: BusquedaResultado = {
  productos: [],
  ordenes: [],
  deudas: [],
};
