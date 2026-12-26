export interface ProductoPayload {
  nombre: string;
  codigoBarras?: string;
  descripcion?: string;
  categoriaId?: number;
  precioCosto: number;
  precioVenta: number;
  stockActual?: number;
  stockMinimo?: number;
  requiereSerie?: boolean;
}

export interface CsvPreviewRow {
  id: string;
  nombre: string;
  codigoBarras: string;
  descripcion: string;
  categoria: string;
  precioCosto: number | null;
  precioVenta: number | null;
  stockActual: number | null;
  stockMinimo: number | null;
  requiereSerie: boolean;
  error: string | null;
}

export interface BulkCreateResult {
  creados: number;
  errores: Array<{
    indice: number;
    producto: ProductoPayload;
    error: string;
  }>;
}
