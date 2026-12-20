/**
 * @fileoverview Dashboard de analítica y métricas para MACROLATAS.
 * Proporciona indicadores KPI, distribución de medios de pago y rotación de repuestos
 * sincronizados en vivo desde ReporteService (HTTP real o Mock según environment.useMocks).
 */

import { Component, OnInit, inject, signal, WritableSignal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

// Angular Material
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';

// Services, Pipes & Models
import { ReporteService } from '../../../core/services/reportes/reporte.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  DashboardReporteResponse,
  MetodoPagoDistribucion,
  RepuestoTopVentas,
} from '../../../core/models/reporte.models';
import { obtenerClaseMetodoPago } from '../../../core/constants/pagos.constants';
import { MetodoPagoLabelPipe } from '../../../core/pipes/metodo-pago-label.pipe';

export interface MetodoPagoViewItem {
  metodo: string;
  total: number;
  transacciones: number;
  porcentaje: number;
}

export interface TopRepuestoViewItem {
  productoId: string | number;
  codigo: string;
  nombre: string;
  cantidadVendida: number;
  linea: string;
  totalGenerado: number;
}

export interface DashboardViewState {
  ingresosHoy: number;
  transaccionesHoy: number;
  repuestosBajoStock: number;
  totalRepuestosActivos: number;
  ventasPorMetodo: MetodoPagoViewItem[];
  topRepuestos: TopRepuestoViewItem[];
}

const ESTADO_INICIAL_DASHBOARD: DashboardViewState = {
  ingresosHoy: 0,
  transaccionesHoy: 0,
  repuestosBajoStock: 0,
  totalRepuestosActivos: 0,
  ventasPorMetodo: [],
  topRepuestos: [],
};

@Component({
  selector: 'app-reportes-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MetodoPagoLabelPipe,
  ],
  templateUrl: './reportes-dashboard.component.html',
  styleUrl: './reportes-dashboard.component.scss',
})
export class ReportesDashboardComponent implements OnInit {
  private readonly reporteService: ReporteService = inject(ReporteService);
  private readonly notify: NotificationService = inject(NotificationService);

  readonly isLoading: WritableSignal<boolean> = signal<boolean>(false);

  /** Mensaje de error visible si falla el consumo de GET /api/Reportes/dashboard */
  readonly errorMensaje: WritableSignal<string | null> = signal<string | null>(
    null,
  );

  /** Helper centralizado para asignar clase CSS a cada medio de pago */
  readonly obtenerClaseMetodoPago = obtenerClaseMetodoPago;

  /** Datos reactivos del reporte sincronizados con la plantilla HTML (sin valores mock quemados) */
  readonly datos: WritableSignal<DashboardViewState> =
    signal<DashboardViewState>(ESTADO_INICIAL_DASHBOARD);

  ngOnInit(): void {
    this.cargarMetricas();
  }

  /**
   * Recarga en vivo las 4 tarjetas KPI, el Top 5 y la distribución por medio de pago.
   */
  cargarMetricas(): void {
    this.isLoading.set(true);
    this.errorMensaje.set(null);

    this.reporteService.getDashboardMetricas().subscribe({
      next: (res: DashboardReporteResponse) => {
        const nuevosTop: TopRepuestoViewItem[] = (res?.topRepuestos ?? []).map(
          (item: RepuestoTopVentas) => ({
            productoId: item.productoId,
            codigo: item.codigo || '—',
            nombre: item.nombre || 'Repuesto',
            cantidadVendida: Number(item.unidadesVendidas ?? 0),
            linea: this.resolverEtiquetaLinea(item.categoria, item.origen),
            totalGenerado: Number(item.ingresosGenerados ?? 0),
          }),
        );

        const nuevosPagos: MetodoPagoViewItem[] = (
          res?.distribucionPagos ?? []
        ).map((pago: MetodoPagoDistribucion) => ({
          metodo: pago.metodoPago || 'Efectivo',
          total: Number(pago.totalMonto ?? 0),
          transacciones: Number(pago.cantidadTransacciones ?? 0),
          porcentaje: Number(pago.porcentaje ?? 0),
        }));

        this.datos.set({
          ingresosHoy: Number(res?.resumen?.ingresosHoyMonto ?? 0),
          transaccionesHoy: Number(res?.resumen?.ventasHoyTotal ?? 0),
          repuestosBajoStock: Number(res?.resumen?.repuestosStockCritico ?? 0),
          totalRepuestosActivos: Number(
            res?.resumen?.totalReferenciasActivas ?? 0,
          ),
          ventasPorMetodo: nuevosPagos,
          topRepuestos: nuevosTop,
        });

        this.isLoading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        const detalleBackend: string =
          typeof err?.error === 'object' &&
          err.error !== null &&
          'detail' in err.error &&
          typeof (err.error as { detail?: unknown }).detail === 'string'
            ? (err.error as { detail: string }).detail
            : '';

        const mensaje: string =
          detalleBackend ||
          (err?.status
            ? `No fue posible cargar las métricas del dashboard (HTTP ${err.status}).`
            : 'No fue posible conectar con el servidor de reportes. Verifique que el backend esté activo.');

        this.errorMensaje.set(mensaje);
        this.notify.showError(mensaje);
        this.isLoading.set(false);
      },
    });
  }

  /**
   * Resuelve una etiqueta legible para la columna Línea cuando el repuesto proviene
   * de carga masiva sin categoría relacional asignada ("Sin Categoría").
   */
  private resolverEtiquetaLinea(categoria?: string, origen?: string): string {
    const catLimpia: string = (categoria ?? '').trim();
    if (catLimpia && catLimpia.toLowerCase() !== 'sin categoría' && catLimpia.toLowerCase() !== 'sin categoria') {
      return catLimpia;
    }

    const origenLimpio: string = (origen ?? '').trim().toUpperCase();
    if (origenLimpio.startsWith('PROPIO')) {
      return 'Colisión · MACROLATAS';
    }
    if (origenLimpio) {
      return `Colisión · ${origenLimpio.replace(/^ALIADO_/i, '')}`;
    }

    return 'Colisión General';
  }
}
