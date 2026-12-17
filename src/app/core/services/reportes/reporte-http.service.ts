/**
 * @fileoverview Adaptador HTTP real contra los endpoints de analítica de .NET 8.
 * Consume directamente GET /api/Reportes/dashboard y, únicamente ante HTTP 404
 * (backend sin endpoint consolidado desplegado aún), agrega métricas reales en vivo
 * desde los endpoints existentes de Reportes, Ventas y Productos.
 */

import { Injectable, inject } from '@angular/core';
import {
  HttpClient,
  HttpContext,
  HttpErrorResponse,
  HttpParams,
} from '@angular/common/http';
import { Observable, catchError, forkJoin, map, of, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ReporteService } from './reporte.service';
import {
  DashboardReporteResponse,
  MetodoPagoDistribucion,
  RepuestoTopVentas,
  StockCriticoItem,
  TopVendidoItem,
} from '../../models/reporte.models';
import { VentaResponse } from '../../models/venta.models';
import { PagedResponse } from '../../models/api-response.models';
import { SKIP_NOT_FOUND_TOAST } from '../../interceptors/error.interceptor';

interface ProductoResumenDto {
  id: string;
  codigoParte?: string;
  codigo?: string;
  nombre: string;
  nombreCategoria?: string;
}

@Injectable()
export class ReporteHttpService extends ReporteService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly apiBaseUrl: string = environment.apiUrl;
  private readonly reportesUrl: string = `${environment.apiUrl}/Reportes`;

  override getDashboardMetricas(): Observable<DashboardReporteResponse> {
    const context: HttpContext = new HttpContext().set(
      SKIP_NOT_FOUND_TOAST,
      true,
    );

    return this.http
      .get<DashboardReporteResponse>(`${this.reportesUrl}/dashboard`, {
        context,
      })
      .pipe(
        map((res: DashboardReporteResponse) => this.normalizarDashboard(res)),
        catchError((error: HttpErrorResponse) => {
          if (error.status === 404) {
            return this.construirDashboardDesdeEndpointsReales();
          }
          return throwError(() => error);
        }),
      );
  }

  private normalizarDashboard(
    res: DashboardReporteResponse,
  ): DashboardReporteResponse {
    return {
      resumen: {
        ventasHoyTotal: Number(res.resumen?.ventasHoyTotal ?? 0),
        ingresosHoyMonto: Number(res.resumen?.ingresosHoyMonto ?? 0),
        repuestosStockCritico: Number(res.resumen?.repuestosStockCritico ?? 0),
        totalReferenciasActivas: Number(
          res.resumen?.totalReferenciasActivas ?? 0,
        ),
      },
      topRepuestos: (res.topRepuestos ?? []).map((item: RepuestoTopVentas) => ({
        productoId: item.productoId,
        codigo: (item.codigo || '—').trim(),
        nombre: item.nombre || 'Repuesto',
        categoria: item.categoria || 'General',
        unidadesVendidas: Number(item.unidadesVendidas ?? 0),
        ingresosGenerados: Number(item.ingresosGenerados ?? 0),
      })),
      distribucionPagos: (res.distribucionPagos ?? []).map(
        (pago: MetodoPagoDistribucion) => ({
          metodoPago: pago.metodoPago || 'Efectivo',
          cantidadTransacciones: Number(pago.cantidadTransacciones ?? 0),
          totalMonto: Number(pago.totalMonto ?? 0),
          porcentaje: Number(pago.porcentaje ?? 0),
        }),
      ),
    };
  }

  /**
   * Composición en vivo con datos reales de PostgreSQL cuando el backend aún no expone /api/Reportes/dashboard.
   */
  private construirDashboardDesdeEndpointsReales(): Observable<DashboardReporteResponse> {
    const paramsProductos: HttpParams = new HttpParams()
      .set('soloActivos', 'true')
      .set('pageNumber', '1')
      .set('pageSize', '500');

    const paramsTop: HttpParams = new HttpParams().set('limite', '5');

    return forkJoin({
      stockCritico: this.http
        .get<StockCriticoItem[]>(`${this.reportesUrl}/stock-critico`)
        .pipe(catchError(() => of([] as StockCriticoItem[]))),
      topVendidos: this.http
        .get<TopVendidoItem[]>(`${this.reportesUrl}/top-vendidos`, {
          params: paramsTop,
        })
        .pipe(catchError(() => of([] as TopVendidoItem[]))),
      ventas: this.http
        .get<VentaResponse[]>(`${this.apiBaseUrl}/Ventas`)
        .pipe(catchError(() => of([] as VentaResponse[]))),
      productos: this.http
        .get<PagedResponse<ProductoResumenDto>>(
          `${this.apiBaseUrl}/Productos/paginado`,
          { params: paramsProductos },
        )
        .pipe(
          catchError(() =>
            of({
              items: [],
              totalCount: 0,
              pageNumber: 1,
              pageSize: 500,
              totalPages: 0,
              hasPreviousPage: false,
              hasNextPage: false,
            } as PagedResponse<ProductoResumenDto>),
          ),
        ),
    }).pipe(
      map(({ stockCritico, topVendidos, ventas, productos }) => {
        const hoy: Date = new Date();
        const ventasValidas: VentaResponse[] = ventas.filter(
          (v: VentaResponse) => v.estado?.toLowerCase() !== 'anulada',
        );

        const ventasHoy: VentaResponse[] = ventasValidas.filter(
          (v: VentaResponse) => {
            const fecha: Date = new Date(v.fechaVenta);
            return (
              fecha.getFullYear() === hoy.getFullYear() &&
              fecha.getMonth() === hoy.getMonth() &&
              fecha.getDate() === hoy.getDate()
            );
          },
        );

        const ingresosHoyMonto: number = ventasHoy.reduce(
          (acum: number, v: VentaResponse) => acum + Number(v.total ?? 0),
          0,
        );

        const productosPorId: Map<string, ProductoResumenDto> = new Map<
          string,
          ProductoResumenDto
        >();
        for (const prod of productos.items ?? []) {
          if (prod.id) {
            productosPorId.set(prod.id.toLowerCase(), prod);
          }
        }

        const topRepuestos: RepuestoTopVentas[] = topVendidos.map(
          (item: TopVendidoItem) => {
            const producto: ProductoResumenDto | undefined = productosPorId.get(
              String(item.productoId ?? '').toLowerCase(),
            );
            return {
              productoId: item.productoId,
              codigo: (
                item.codigo ||
                item.codigoParte ||
                producto?.codigoParte ||
                producto?.codigo ||
                '—'
              ).toUpperCase(),
              nombre:
                item.nombreProducto ||
                item.nombre ||
                producto?.nombre ||
                'Repuesto',
              categoria:
                item.categoria || producto?.nombreCategoria || 'Colisión / Latas',
              unidadesVendidas: Number(item.totalUnidadesVendidas ?? 0),
              ingresosGenerados: Number(item.totalRecaudado ?? 0),
            };
          },
        );

        const ventasParaPagos: VentaResponse[] =
          ventasHoy.length > 0 ? ventasHoy : ventasValidas;
        const distribucionPagos: MetodoPagoDistribucion[] =
          this.calcularDistribucionPagos(ventasParaPagos);

        return {
          resumen: {
            ventasHoyTotal: ventasHoy.length,
            ingresosHoyMonto,
            repuestosStockCritico: stockCritico.length,
            totalReferenciasActivas: Number(
              productos.totalCount ?? productos.items?.length ?? 0,
            ),
          },
          topRepuestos,
          distribucionPagos,
        };
      }),
    );
  }

  private calcularDistribucionPagos(
    ventas: VentaResponse[],
  ): MetodoPagoDistribucion[] {
    if (ventas.length === 0) {
      return [];
    }

    const totalGlobal: number = ventas.reduce(
      (acum: number, v: VentaResponse) => acum + Number(v.total ?? 0),
      0,
    );

    const agrupado: Map<string, { cantidad: number; monto: number }> = new Map<
      string,
      { cantidad: number; monto: number }
    >();

    for (const venta of ventas) {
      const etiqueta: string = this.formatearMetodoPago(venta.metodoPago);
      const actual: { cantidad: number; monto: number } = agrupado.get(
        etiqueta,
      ) ?? {
        cantidad: 0,
        monto: 0,
      };
      actual.cantidad += 1;
      actual.monto += Number(venta.total ?? 0);
      agrupado.set(etiqueta, actual);
    }

    return Array.from(agrupado.entries())
      .map(([metodoPago, stats]) => ({
        metodoPago,
        cantidadTransacciones: stats.cantidad,
        totalMonto: stats.monto,
        porcentaje:
          totalGlobal > 0
            ? Math.round((stats.monto / totalGlobal) * 1000) / 10
            : 0,
      }))
      .sort(
        (a: MetodoPagoDistribucion, b: MetodoPagoDistribucion) =>
          b.totalMonto - a.totalMonto,
      );
  }

  private formatearMetodoPago(metodo: string | undefined): string {
    const valor: string = (metodo ?? '').trim();
    switch (valor.toLowerCase()) {
      case 'efectivo':
        return 'Efectivo';
      case 'transferencia':
        return 'Transferencia';
      case 'tarjetacredito':
        return 'Tarjeta Crédito';
      case 'tarjetadebito':
        return 'Tarjeta Débito';
      default:
        return valor || 'Otro';
    }
  }
}
