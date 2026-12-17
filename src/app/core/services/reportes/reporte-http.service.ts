/**
 * @fileoverview Adaptador HTTP real contra GET /api/Reportes/dashboard de ASP.NET Core 8.
 * Mapea exactamente las propiedades de `ReporteDashboardDto` sin ocultar errores HTTP.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ReporteService } from './reporte.service';
import {
  DashboardReporteResponse,
  MargenEstimadoHoyDto,
  MetodoPagoDistribucion,
  MetricasResumen,
  RepuestoTopVentas,
} from '../../models/reporte.models';

/** Contrato JSON exacto serializado en camelCase por `ReporteDashboardDto` (.NET 8) */
interface BackendTopRepuestoDto {
  productoId: string;
  codigoParte?: string;
  codigo?: string;
  nombreProducto?: string;
  nombre?: string;
  origen?: string;
  categoria?: string;
  unidadesVendidas?: number;
  ingresosGenerados?: number;
}

interface BackendDistribucionMedioPagoDto {
  metodoPago?: string;
  monto?: number;
  totalMonto?: number;
  transacciones?: number;
  cantidadTransacciones?: number;
  porcentaje?: number;
}

interface BackendReporteDashboardDto {
  ingresosHoy?: number;
  transaccionesHoy?: number;
  repuestosBajoMinimo?: number;
  catalogoActivo?: number;
  topRepuestosVendidos?: BackendTopRepuestoDto[];
  distribucionPorMedioPago?: BackendDistribucionMedioPagoDto[];
  margenEstimadoHoy?: MargenEstimadoHoyDto;
  resumen?: Partial<MetricasResumen>;
  topRepuestos?: BackendTopRepuestoDto[];
  distribucionPagos?: BackendDistribucionMedioPagoDto[];
}

@Injectable()
export class ReporteHttpService extends ReporteService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly reportesUrl: string = `${environment.apiUrl}/Reportes`;

  override getDashboardMetricas(): Observable<DashboardReporteResponse> {
    return this.http
      .get<BackendReporteDashboardDto>(`${this.reportesUrl}/dashboard`)
      .pipe(
        map((dto: BackendReporteDashboardDto) => this.mapearDashboard(dto)),
      );
  }

  private mapearDashboard(
    dto: BackendReporteDashboardDto,
  ): DashboardReporteResponse {
    const topOrigen: BackendTopRepuestoDto[] =
      dto.topRepuestosVendidos ?? dto.topRepuestos ?? [];
    const pagosOrigen: BackendDistribucionMedioPagoDto[] =
      dto.distribucionPorMedioPago ?? dto.distribucionPagos ?? [];

    const topRepuestos: RepuestoTopVentas[] = topOrigen.map(
      (item: BackendTopRepuestoDto) => ({
        productoId: item.productoId,
        codigo: (item.codigoParte || item.codigo || '—').trim(),
        nombre: (item.nombreProducto || item.nombre || 'Repuesto').trim(),
        origen: item.origen?.trim() || undefined,
        categoria: (item.categoria || 'General').trim(),
        unidadesVendidas: Number(item.unidadesVendidas ?? 0),
        ingresosGenerados: Number(item.ingresosGenerados ?? 0),
      }),
    );

    const distribucionPagos: MetodoPagoDistribucion[] = pagosOrigen.map(
      (pago: BackendDistribucionMedioPagoDto) => ({
        metodoPago: (pago.metodoPago || 'Efectivo').trim(),
        cantidadTransacciones: Number(
          pago.transacciones ?? pago.cantidadTransacciones ?? 0,
        ),
        totalMonto: Number(pago.monto ?? pago.totalMonto ?? 0),
        porcentaje: Number(pago.porcentaje ?? 0),
      }),
    );

    return {
      resumen: {
        ingresosHoyMonto: Number(
          dto.ingresosHoy ?? dto.resumen?.ingresosHoyMonto ?? 0,
        ),
        ventasHoyTotal: Number(
          dto.transaccionesHoy ?? dto.resumen?.ventasHoyTotal ?? 0,
        ),
        repuestosStockCritico: Number(
          dto.repuestosBajoMinimo ?? dto.resumen?.repuestosStockCritico ?? 0,
        ),
        totalReferenciasActivas: Number(
          dto.catalogoActivo ?? dto.resumen?.totalReferenciasActivas ?? 0,
        ),
      },
      topRepuestos,
      distribucionPagos,
      margenEstimadoHoy: dto.margenEstimadoHoy,
    };
  }
}
