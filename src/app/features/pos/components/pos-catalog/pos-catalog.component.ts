/**
 * @fileoverview Componente del Catálogo de Repuestos para el Punto de Venta (POS).
 * Responsable exclusivo de la búsqueda, filtros ergonómicos (Doble fila: Marcas y Tipos),
 * modos de visualización (Grid y Lista) y presentación de autopartes (SRP).
 */

import {
  Component,
  OnInit,
  inject,
  signal,
  computed,
  input,
  output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';

// Angular Material
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';

// Modelos y Servicios
import { Producto } from '@core/models/producto.models';
import { ProductoService } from '@core/services/productos/producto.service';
import { NotificationService } from '@core/services/notification.service';
import { PosCartService } from '../../services/pos-cart.service';
import {
  FiltroOrigenValor,
  coincideFiltroOrigen,
  coincideSinonimoColision,
  esOrigenPropio,
  obtenerEtiquetaOrigen,
} from '@core/constants/categorias.constants';
import { obtenerPosicionLado } from '@core/utils/sku-generator.util';
import { CatalogoFiltrosComponent } from '../../../../shared/components/catalogo-filtros/catalogo-filtros.component';
import { ScrollTopButtonComponent } from '../../../../shared/components/scroll-top-button/scroll-top-button.component';

@Component({
  selector: 'app-pos-catalog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    CatalogoFiltrosComponent,
    ScrollTopButtonComponent,
  ],
  templateUrl: './pos-catalog.component.html',
  styleUrl: './pos-catalog.component.scss',
})
export class PosCatalogComponent implements OnInit {
  private readonly productoService = inject(ProductoService);
  private readonly notify = inject(NotificationService);
  readonly cartService = inject(PosCartService);

  /** Estado de visibilidad del panel lateral del ticket y contador de ítems (Escritorio >= 1024px) */
  readonly ticketVisible = input<boolean>(true);
  readonly mostrarToggleTicket = input<boolean>(true);
  readonly cantidadEnTicket = input<number>(0);
  readonly toggleTicket = output<void>();

  /** Helpers compartidos para detección de lado y origen */
  readonly obtenerPosicionLado = obtenerPosicionLado;
  readonly esOrigenPropio = esOrigenPropio;
  readonly obtenerEtiquetaOrigen = obtenerEtiquetaOrigen;

  /** Señales de filtros */
  readonly filtroOrigen = signal<FiltroOrigenValor>('');
  readonly filtroMarca = signal<string>('');
  readonly filtroTipo = signal<string>('');
  readonly textoBusqueda = signal<string>('');

  /** Modo de visualización: 'grid' (tarjetas) o 'list' (lista mostrador) */
  readonly modoVista = signal<'grid' | 'list'>('grid');

  /** Estado de carga y productos base del backend */
  private readonly _productosBase = signal<Producto[]>([]);
  readonly isBuscando = signal<boolean>(false);

  /** Control reactivo para la barra de búsqueda */
  readonly searchControl = new FormControl<string>('', { nonNullable: true });

  /**
   * Filtro reactivo puro con Signals que cruza (Origen AND Texto AND Marca AND Tipo),
   * priorizando existencias disponibles e inventario propio (MACROLATAS) primero.
   */
  readonly productosDisponibles = computed(() => {
    const origen = this.filtroOrigen();
    const texto = this.textoBusqueda().toLowerCase().trim();
    const marca = this.filtroMarca().toUpperCase().trim();
    const tipo = this.filtroTipo().toUpperCase().trim();
    const base = this._productosBase();
    const itemsCarrito = this.cartService.items();

    const filtrados = base.filter((prod) => {
      // 0. Filtro por Origen de Inventario
      if (origen && !coincideFiltroOrigen(prod.origen, origen)) {
        return false;
      }

      // 1. Filtro por Texto (multi-token AND)
      if (texto) {
        const tokens = texto.split(/\s+/).filter(Boolean);
        const target =
          `${prod.nombre} ${prod.codigo} ${prod.marcaRepuesto || ''} ${prod.marcaVehiculo || ''}`.toLowerCase();
        const coincideTexto = tokens.every((token) => target.includes(token));
        if (!coincideTexto) return false;
      }

      // 2. Filtro por Marca de Vehículo
      if (marca) {
        const targetMarca =
          `${prod.marcaVehiculo || ''} ${prod.marcaRepuesto || ''} ${prod.nombre}`.toUpperCase();
        if (!targetMarca.includes(marca)) return false;
      }

      // 3. Filtro por Tipo de Autoparte con normalización de sinónimos de colisión
      if (tipo) {
        const targetTipo = `${prod.nombre} ${prod.descripcion || ''} ${prod.nombreCategoria || ''}`;
        if (!coincideSinonimoColision(targetTipo, tipo)) return false;
      }

      return true;
    });

    const proyectados = filtrados.map((prod: Producto) => {
      const cantidadEnCarrito: number = this.obtenerCantidadEnCarrito(prod);
      const stockDisponible: number = Math.max(
        0,
        prod.stockActual - cantidadEnCarrito,
      );

      return {
        ...prod,
        cantidadEnTicket: cantidadEnCarrito,
        stockDisponibleVisual: stockDisponible,
      };
    });

    // Mantener visibles los repuestos con stock físico > 0 (incluyendo los que ya están en ticket)
    // y priorizar inventario propio (MACROLATAS) antes de aliados; enviar solo agotados de bodega al final
    return proyectados.sort((a, b) => {
      if (a.stockActual > 0 && b.stockActual <= 0) return -1;
      if (a.stockActual <= 0 && b.stockActual > 0) return 1;

      const aPropio: boolean = esOrigenPropio(a.origen);
      const bPropio: boolean = esOrigenPropio(b.origen);
      if (aPropio && !bPropio) return -1;
      if (!aPropio && bPropio) return 1;

      return 0;
    });
  });

  ngOnInit(): void {
    // Recuperar modo de vista guardado
    try {
      const vistaGuardada = localStorage.getItem('macrolatas_pos_vista') as
        | 'grid'
        | 'list';
      if (vistaGuardada === 'grid' || vistaGuardada === 'list') {
        this.modoVista.set(vistaGuardada);
      }
    } catch {
      // Ignorar fallo de almacenamiento
    }

    this.setupBuscador();
    this.buscarProductos();
  }

  private setupBuscador(): void {
    this.searchControl.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged())
      .subscribe((valor) => {
        this.textoBusqueda.set(valor);
        this.buscarProductos();
      });
  }

  /**
   * Criterio combinado de búsqueda enviado a la capa de persistencia/API.
   */
  private construirCriterio(): string {
    const terminos: string[] = [];
    const texto = this.textoBusqueda().trim();
    if (texto) terminos.push(texto);

    const marca = this.filtroMarca();
    if (marca) terminos.push(marca);

    const tipo = this.filtroTipo();
    if (tipo) terminos.push(tipo);

    return terminos.join(' ');
  }

  /**
   * Consulta al servicio de productos con los términos combinados.
   */
  buscarProductos(): void {
    this.isBuscando.set(true);
    const query = this.construirCriterio();

    this.productoService
      .getProductosPaginado({
        busqueda: query,
        soloActivos: true,
        origen: this.filtroOrigen() || undefined,
        pageNumber: 1,
        pageSize: 60,
      })
      .subscribe({
        next: (res) => {
          this._productosBase.set(res.items);
          this.isBuscando.set(false);
        },
        error: () => this.isBuscando.set(false),
      });
  }

  /** Alterna entre cuadrícula y vista lista */
  alternarModoVista(modo: 'grid' | 'list'): void {
    this.modoVista.set(modo);
    try {
      localStorage.setItem('macrolatas_pos_vista', modo);
    } catch {
      // Ignorar
    }
  }

  /** Selecciona el filtro rápido de origen de inventario */
  seleccionarFiltroOrigen(valor: FiltroOrigenValor): void {
    this.filtroOrigen.set(valor);
    this.buscarProductos();
  }

  /** Selecciona o alterna píldora de marca */
  seleccionarFiltroMarca(valor: string): void {
    this.filtroMarca.set(valor);
    this.buscarProductos();
  }

  /** Selecciona o alterna píldora de tipo */
  seleccionarFiltroTipo(valor: string): void {
    this.filtroTipo.set(valor);
    this.buscarProductos();
  }

  /** Limpia todos los filtros activos */
  limpiarFiltros(): void {
    this.searchControl.setValue('');
    this.textoBusqueda.set('');
    this.filtroOrigen.set('');
    this.filtroMarca.set('');
    this.filtroTipo.set('');
    this.buscarProductos();
  }

  /** Cantidad que el producto tiene apartada en el ticket activo */
  obtenerCantidadEnCarrito(producto: Producto): number {
    const prodId =
      producto.id && producto.id !== '00000000-0000-0000-0000-000000000000'
        ? producto.id
        : null;
    const prodCodigo = (producto.codigo || '').trim().toUpperCase();
    const prodNombre = (producto.nombre || '').trim().toUpperCase();

    const item = this.cartService.items().find((i) => {
      if (
        prodId &&
        i.producto.id &&
        i.producto.id !== '00000000-0000-0000-0000-000000000000'
      ) {
        if (i.producto.id === prodId) return true;
      }
      const itemCodigo = (i.producto.codigo || '').trim().toUpperCase();
      if (prodCodigo && itemCodigo && prodCodigo === itemCodigo) return true;
      return prodNombre === (i.producto.nombre || '').trim().toUpperCase();
    });

    return item ? item.cantidad : 0;
  }

  /**
   * Incorpora el repuesto a la canasta con guarda defensiva estricta de existencias.
   * Si ya no hay unidades disponibles, aborta la operación de inmediato.
   */
  agregarAlCarrito(producto: Producto): void {
    if (producto.stockActual <= 0) {
      return;
    }

    const cantEnTicket: number = this.obtenerCantidadEnCarrito(producto);
    const stockDisponible: number = Math.max(
      0,
      producto.stockActual - cantEnTicket,
    );

    // Si todas las existencias ya están en el ticket, ignorar clic silenciosamente sin disparar toast de error
    if (stockDisponible <= 0) {
      return;
    }

    const res = this.cartService.agregarProducto(producto);
    if (!res.exito && res.mensaje) {
      this.notify.showWarning(res.mensaje);
    }
  }
}
