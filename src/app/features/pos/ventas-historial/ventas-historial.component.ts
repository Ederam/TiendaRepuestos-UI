/**
 * @fileoverview Componente de consulta y reimpresión de comprobantes de ventas para MACROLATAS.
 * Permite buscar por consecutivo oficial (VTA-XXXXX), cliente o documento,
 * además de invocar el diálogo de impresión térmica para cualquier comprobante histórico.
 */

import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, distinctUntilChanged } from 'rxjs';

// Angular Material
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { RouterModule } from '@angular/router';

// Core Services & Models
import { VentaService } from '../../../core/services/ventas/venta.service';
import { AuthService } from '../../../core/services/auth/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { VentaResponse } from '../../../core/models/venta.models';
import { TicketDialogComponent } from '../ticket-dialog/ticket-dialog.component';
import { CarritoItem } from '../services/pos-cart.service';
import { obtenerClaseMetodoPago } from '../../../core/constants/pagos.constants';
import { MetodoPagoLabelPipe } from '../../../core/pipes/metodo-pago-label.pipe';

/** Opción estructurada del selector de auditoría por vendedor */
export interface VendedorOption {
  key: string;
  nombre: string;
  esUsuarioActual: boolean;
}

@Component({
  selector: 'app-ventas-historial',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterModule,
    MatCardModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatProgressBarModule,
    MatTooltipModule,
    MetodoPagoLabelPipe,
  ],
  templateUrl: './ventas-historial.component.html',
  styleUrl: './ventas-historial.component.scss',
})
export class VentasHistorialComponent implements OnInit {
  private readonly ventaService = inject(VentaService);
  private readonly authService = inject(AuthService);
  private readonly notify = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  /** Indica si el usuario autenticado tiene rol Administrador para auditar por vendedor */
  readonly isAdmin = this.authService.isAdmin;

  /** Helper centralizado para estilizar badges según la forma de pago */
  readonly obtenerClaseMetodoPago = obtenerClaseMetodoPago;

  /** Identificador del usuario autenticado (extraído de sesión o JWT) */
  readonly currentUserId = this.authService.currentUserId;

  /** Listado bruto de comprobantes registrados */
  private readonly _ventas = signal<VentaResponse[]>([]);

  /** Estado de carga asíncrona */
  readonly isLoading = signal<boolean>(false);

  /** Filtro de búsqueda en tiempo real */
  readonly filtroControl = new FormControl<string>('', { nonNullable: true });
  readonly filtroTexto = signal<string>('');

  /** Filtro reactivo por vendedor seleccionado (solo Administrador) */
  readonly vendedorSeleccionado = signal<string>('');
  readonly vendedoresDisponibles = signal<VendedorOption[]>([]);
  private vendedoresDirectorio: { key: string; nombre: string }[] = [];

  /** Columnas proyectadas en la grilla */
  readonly displayedColumns: string[] = [
    'numeroComprobante',
    'fechaVenta',
    'cliente',
    'vendedor',
    'metodoPago',
    'total',
    'acciones',
  ];

  /** Ventas filtradas de forma reactiva mediante Signals */
  readonly ventasFiltradas = computed(() => {
    const termino = this.filtroTexto().toLowerCase().trim();
    const vendedorFiltro = this.isAdmin()
      ? this.vendedorSeleccionado().trim()
      : '';
    let lista = this._ventas();

    if (vendedorFiltro) {
      const filtroNormalizado: string = vendedorFiltro.toLowerCase();
      lista = lista.filter(
        (v) =>
          v.usuarioId?.toLowerCase() === filtroNormalizado ||
          v.nombreVendedor?.toLowerCase() === filtroNormalizado,
      );
    }

    if (!termino) {
      return lista;
    }

    return lista.filter(
      (v) =>
        (v.numeroComprobante &&
          v.numeroComprobante.toLowerCase().includes(termino)) ||
        (v.clienteNombre && v.clienteNombre.toLowerCase().includes(termino)) ||
        (v.clienteDocumento &&
          v.clienteDocumento.toLowerCase().includes(termino)) ||
        (v.nombreVendedor && v.nombreVendedor.toLowerCase().includes(termino)),
    );
  });

  /** Monto total acumulado de las ventas filtradas */
  readonly totalRecaudado = computed(() =>
    this.ventasFiltradas().reduce((acum, v) => acum + v.total, 0),
  );

  ngOnInit(): void {
    if (this.isAdmin()) {
      const usuarioActualId: string | null = this.currentUserId();
      if (usuarioActualId) {
        this.vendedorSeleccionado.set(usuarioActualId);
      }
      this.actualizarCatalogoVendedores([]);
      this.cargarDirectorioVendedores();
    }
    this.cargarHistorial();
    this.filtroControl.valueChanges
      .pipe(debounceTime(250), distinctUntilChanged())
      .subscribe((valor) => this.filtroTexto.set(valor));
  }

  /**
   * Consulta directamente GET /api/Usuarios/vendedores para poblar el selector con todos los usuarios registrados.
   */
  private cargarDirectorioVendedores(): void {
    this.authService.obtenerVendedores().subscribe({
      next: (usuarios) => {
        this.vendedoresDirectorio = (usuarios || []).map((u) => ({
          key: u.id,
          nombre: u.nombreCompleto,
        }));
        this.actualizarCatalogoVendedores(this._ventas());
      },
      error: () => {
        this.actualizarCatalogoVendedores(this._ventas());
      },
    });
  }

  /**
   * Actualiza el filtro de vendedor (solo Administrador) y recarga reactivamente la lista.
   */
  onVendedorChange(valor: string): void {
    this.vendedorSeleccionado.set(valor || '');
    this.cargarHistorial();
  }

  /**
   * Obtiene la relación histórica de ventas desde el servicio (HTTP o Mock).
   */
  cargarHistorial(): void {
    this.isLoading.set(true);
    const filtroVendedor = this.isAdmin()
      ? this.vendedorSeleccionado() || undefined
      : undefined;

    this.ventaService.obtenerVentas(filtroVendedor).subscribe({
      next: (data) => {
        // Orden descendente por fecha para ver las más recientes primero
        const ordenadas = [...data].sort(
          (a, b) =>
            new Date(b.fechaVenta).getTime() - new Date(a.fechaVenta).getTime(),
        );
        this._ventas.set(ordenadas);
        this.actualizarCatalogoVendedores(ordenadas);
        this.isLoading.set(false);
      },
      error: () => {
        this.notify.showError('No fue posible cargar el historial de ventas.');
        this.isLoading.set(false);
      },
    });
  }

  private actualizarCatalogoVendedores(ventas: VentaResponse[]): void {
    if (!this.isAdmin()) return;

    const usuarioActualId: string | null = this.currentUserId();
    const usuarioActualIdLower: string | null =
      usuarioActualId?.toLowerCase() ?? null;
    const nombreUsuarioActual: string =
      this.authService.currentUser()?.nombreCompleto?.trim() || 'Mi usuario';

    const mapa = new Map<string, VendedorOption>();

    const registrarOpcion = (rawKey: string, rawNombre: string): void => {
      const key: string = rawKey.trim();
      const nombre: string = rawNombre.trim();
      if (!key || !nombre) {
        return;
      }
      const keyLower: string = key.toLowerCase();
      const esActual: boolean =
        usuarioActualIdLower !== null && keyLower === usuarioActualIdLower;
      const claveCanon: string =
        esActual && usuarioActualId ? usuarioActualId : key;

      mapa.set(keyLower, {
        key: claveCanon,
        nombre,
        esUsuarioActual: esActual,
      });
    };

    if (usuarioActualId) {
      registrarOpcion(usuarioActualId, nombreUsuarioActual);
    }

    for (const dir of this.vendedoresDirectorio) {
      registrarOpcion(dir.key, dir.nombre);
    }

    if (this.vendedorSeleccionado()) {
      for (const item of this.vendedoresDisponibles()) {
        if (!mapa.has(item.key.toLowerCase())) {
          registrarOpcion(item.key, item.nombre);
        }
      }
    }

    for (const venta of ventas) {
      const nombre: string = venta.nombreVendedor?.trim() ?? '';
      const key: string = (venta.usuarioId || nombre).trim();
      if (key && nombre && !mapa.has(key.toLowerCase())) {
        registrarOpcion(key, nombre);
      }
    }

    const opcionesOrdenadas: VendedorOption[] = Array.from(mapa.values()).sort(
      (a, b) => {
        if (a.esUsuarioActual && !b.esUsuarioActual) return -1;
        if (!a.esUsuarioActual && b.esUsuarioActual) return 1;
        return a.nombre.localeCompare(b.nombre, 'es');
      },
    );

    this.vendedoresDisponibles.set(opcionesOrdenadas);
  }

  /**
   * Abre el modal térmico para reimprimir el comprobante seleccionado.
   * Sincroniza la estructura completa del Producto con categoriaId numérico.
   * @param venta Datos del comprobante a reimprimir.
   */
  reimprimir(venta: VentaResponse): void {
    const itemsAdaptados: CarritoItem[] = (venta.detalles || []).map((d) => ({
      producto: {
        id: d.productoId,
        codigo: 'REF',
        nombre: d.nombreProducto,
        precioVenta: d.precioUnitario,
        costo: 0,
        stockActual: 0,
        stockMinimo: 0,
        categoriaId: 0,
        origen: 'PROPIO_MACROLATAS',
        condicion: 'Nuevo',
        activo: true,
      },
      cantidad: d.cantidad,
      precioUnitario: d.precioUnitario,
      costoUnitario: 0,
      subtotal: d.subtotal,
      esBajoCosto: false,
      esPrecioInvalido: false,
    }));

    this.dialog.open(TicketDialogComponent, {
      width: '420px',
      disableClose: true,
      data: {
        venta,
        items: itemsAdaptados,
        clienteNombre: venta.clienteNombre,
        clienteDocumento: venta.clienteDocumento,
        vendedorNombre: venta.nombreVendedor || undefined,
        metodoPago: venta.metodoPago,
      },
    });
  }
}
