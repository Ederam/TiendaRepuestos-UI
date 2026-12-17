/**
 * @fileoverview DTOs y modelos de métricas operativas y financieras para MACROLATAS.
 * Alineado con `ReporteDashboardDto` de ASP.NET Core 8 Web API.
 */

export interface MetricasResumen {
  ventasHoyTotal: number;
  ingresosHoyMonto: number;
  repuestosStockCritico: number;
  totalReferenciasActivas: number;
}

export interface RepuestoTopVentas {
  productoId: string | number;
  codigo: string;
  nombre: string;
  origen?: string;
  categoria: string;
  unidadesVendidas: number;
  ingresosGenerados: number;
}

export interface MetodoPagoDistribucion {
  metodoPago: string;
  cantidadTransacciones: number;
  totalMonto: number;
  porcentaje: number;
}

export interface MargenSegmentoDto {
  ingresos: number;
  costoEstimado: number;
  margenEstimado: number;
  porcentajeMargen: number;
}

export interface MargenEstimadoHoyDto {
  disponible: boolean;
  margenTotal: number;
  ventaPropia: MargenSegmentoDto;
  ventaTerceros: MargenSegmentoDto;
  itemsConCostoRegistrado: number;
  itemsSinCostoRegistrado: number;
}

export interface DashboardReporteResponse {
  resumen: MetricasResumen;
  topRepuestos: RepuestoTopVentas[];
  distribucionPagos: MetodoPagoDistribucion[];
  margenEstimadoHoy?: MargenEstimadoHoyDto;
}

export interface StockCriticoItem {
  id?: string;
  productoId?: string | number;
  codigo?: string;
  codigoParte?: string;
  nombre: string;
  categoria?: string;
  stockActual: number;
  stockMinimo: number;
  deficit?: number;
}

export interface TopVendidoItem {
  productoId: string | number;
  nombre?: string;
  nombreProducto?: string;
  codigo?: string;
  codigoParte?: string;
  categoria?: string;
  totalUnidadesVendidas: number;
  totalRecaudado: number;
}
