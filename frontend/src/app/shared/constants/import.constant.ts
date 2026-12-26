export const CSV_HEADERS = [
  'nombre',
  'codigo_barras',
  'descripcion',
  'categoria',
  'precio_costo',
  'precio_venta',
  'stock',
  'stock_minimo',
  'requiere_serie',
] as const;

export const CSV_TEMPLATE_ROWS = [
  {
    nombre: 'Cargador USB-C 20W',
    codigo_barras: '7501234567890',
    descripcion: 'Cargador rapido compatible con iPhone y Android',
    categoria: 'Accesorios',
    precio_costo: '8.50',
    precio_venta: '15.00',
    stock: '20',
    stock_minimo: '5',
    requiere_serie: 'false',
  },
  {
    nombre: 'Laptop HP 15',
    codigo_barras: '',
    descripcion: 'Intel i5, 8GB RAM, 256GB SSD',
    categoria: 'Computadoras',
    precio_costo: '420.00',
    precio_venta: '599.00',
    stock: '3',
    stock_minimo: '1',
    requiere_serie: 'true',
  },
];
