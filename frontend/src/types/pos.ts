export type MetodoPago = 'efectivo' | 'debito' | 'transferencia' | 'qr';
export type TipoComprobante = 'X' | 'C';

export interface BateriaInfo {
  disponible: boolean;
  porcentaje: number;
  estado: string;
  cargando: boolean;
  fuente: string;
}

// ============================================================================
// VERSIÓN PRINCIPAL (v1): Cobro Directo / Facturación por Monto (sin DB)
// ============================================================================

export interface ItemImporte {
  id: number;
  descripcion: string;
  monto: number;
}

export interface ComprobanteDirectoOut {
  tipo: TipoComprobante;
  punto_venta: number;
  nro_comprobante: number;
  total: number;
  metodo_pago: string;
  cae?: string | null;
  cae_vencimiento?: string | null;
  qr_arca?: string | null;
  impreso: boolean;
  creado_en: string;
}

// ============================================================================
// VERSIÓN POSTERIOR (v2): Catálogo, Carrito WebSocket y Sesiones QR
// ============================================================================

export interface Producto {
  id: number;
  codigo_barras: string;
  nombre: string;
  categoria: string;
  precio: number;
  stock: number;
  unidad: string;
}

export interface CarritoItem {
  producto_id: number;
  codigo_barras: string;
  nombre: string;
  precio_unitario: number;
  cantidad: number;
  unidad: string;
  subtotal: number;
}

export interface CarritoEstado {
  items: CarritoItem[];
  total: number;
  cantidad_total: number;
  clientes_moviles: number;
}

export interface SesionQR {
  token: string;
  ip_local: string;
  puerto: number;
  url_movil: string;
  expira_en: string;
}

export interface VentaOut {
  id: number;
  tipo: TipoComprobante;
  punto_venta: number;
  nro_comprobante: number;
  total: number;
  metodo_pago: string;
  cae?: string | null;
  cae_vencimiento?: string | null;
  qr_arca?: string | null;
  estado_arca: string;
  impreso: boolean;
  creado_en: string;
}
