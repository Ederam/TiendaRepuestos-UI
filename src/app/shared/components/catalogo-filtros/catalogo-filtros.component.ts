/**
 * @fileoverview Componente compartido y unificado de filtros rápidos (ORIGEN, MARCA y TIPO)
 * para las vistas de Punto de Venta (/pos) e Inventario (/inventario).
 * - En escritorio/portátil (>= 768px): barra superior compacta con ORIGEN + botón toggle
 *   "Filtros (N)" que permite ocultar o desplegar MARCA y TIPO con un clic para maximizar
 *   el espacio vertical de resultados.
 * - En móvil (< 768px): colapsa todos los filtros en un acordeón limpio sin scroll horizontal.
 */

import {
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  WritableSignal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { MatIconModule } from '@angular/material/icon';
import {
  FILTROS_MARCA_VEHICULO,
  FILTROS_ORIGEN_INVENTARIO,
  FILTROS_TIPO_REPUESTO,
  FiltroOrigenOpcion,
  FiltroOrigenValor,
  FiltroRapidoOpcion,
} from '@core/constants/categorias.constants';

const MOBILE_FILTER_BREAKPOINT = '(max-width: 767.98px)';

@Component({
  selector: 'app-catalogo-filtros',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  templateUrl: './catalogo-filtros.component.html',
  styleUrl: './catalogo-filtros.component.scss',
})
export class CatalogoFiltrosComponent implements OnInit {
  private readonly breakpointObserver: BreakpointObserver =
    inject(BreakpointObserver);

  /** Filtros activos provenientes del contenedor padre (POS o Inventario) */
  readonly origenSeleccionado = input<FiltroOrigenValor>('');
  readonly marcaSeleccionada = input<string>('');
  readonly tipoSeleccionado = input<string>('');

  /** Permite iniciar MARCA y TIPO colapsados en portátil/escritorio (ideal para /pos con ticket abierto) */
  readonly colapsadoInicialDesktop = input<boolean>(false);

  /** Clave opcional en localStorage para recordar la preferencia de colapso en escritorio */
  readonly storageKeyDesktop = input<string>('');

  /** Eventos emitidos al cambiar cualquier filtro o restablecerlos */
  readonly origenChange = output<FiltroOrigenValor>();
  readonly marcaChange = output<string>();
  readonly tipoChange = output<string>();
  readonly limpiar = output<void>();

  /** Catálogos homologados de píldoras */
  readonly filtrosOrigen: readonly FiltroOrigenOpcion[] =
    FILTROS_ORIGEN_INVENTARIO;
  readonly filtrosMarca: readonly FiltroRapidoOpcion[] = FILTROS_MARCA_VEHICULO;
  readonly filtrosTipo: readonly FiltroRapidoOpcion[] = FILTROS_TIPO_REPUESTO;

  /** Determina si el viewport activo corresponde a móvil (< 768px) */
  readonly isMobile: WritableSignal<boolean> = signal<boolean>(false);

  /** Controla la expansión del acordeón completo en móvil (< 768px) */
  readonly panelMovilAbierto: WritableSignal<boolean> = signal<boolean>(false);

  /** Controla la expansión de MARCA y TIPO en portátil/escritorio (>= 768px) */
  readonly panelDesktopAbierto: WritableSignal<boolean> = signal<boolean>(true);

  /** Contador total de filtros activos (Origen + Marca + Tipo) */
  readonly totalFiltrosActivos = computed<number>(() => {
    let total: number = 0;
    if (this.origenSeleccionado()) total++;
    if (this.marcaSeleccionada()) total++;
    if (this.tipoSeleccionado()) total++;
    return total;
  });

  /** Contador de filtros activos dentro de la sección colapsable de escritorio (Marca + Tipo) */
  readonly filtrosMarcaTipoActivos = computed<number>(() => {
    let total: number = 0;
    if (this.marcaSeleccionada()) total++;
    if (this.tipoSeleccionado()) total++;
    return total;
  });

  constructor() {
    this.breakpointObserver
      .observe([MOBILE_FILTER_BREAKPOINT])
      .pipe(takeUntilDestroyed())
      .subscribe((state: BreakpointState) => {
        this.isMobile.set(state.matches);
        if (!state.matches) {
          this.panelMovilAbierto.set(false);
        }
      });
  }

  ngOnInit(): void {
    const key: string = this.storageKeyDesktop().trim();
    if (key) {
      try {
        const guardado: string | null = localStorage.getItem(key);
        if (guardado === 'true' || guardado === 'false') {
          this.panelDesktopAbierto.set(guardado === 'true');
          return;
        }
      } catch {
        // Ignorar restricciones de almacenamiento
      }
    }
    this.panelDesktopAbierto.set(!this.colapsadoInicialDesktop());
  }

  /** Alterna el panel desplegable de filtros en pantallas móviles */
  alternarPanelMovil(): void {
    this.panelMovilAbierto.update((abierto: boolean) => !abierto);
  }

  /** Alterna la visibilidad de MARCA y TIPO en portátil/escritorio */
  alternarPanelDesktop(): void {
    const siguiente: boolean = !this.panelDesktopAbierto();
    this.panelDesktopAbierto.set(siguiente);

    const key: string = this.storageKeyDesktop().trim();
    if (key) {
      try {
        localStorage.setItem(key, String(siguiente));
      } catch {
        // Ignorar restricciones de almacenamiento
      }
    }
  }

  /** Quita rápidamente el filtro de marca desde el resumen compacto */
  quitarMarca(event: Event): void {
    event.stopPropagation();
    this.marcaChange.emit('');
  }

  /** Quita rápidamente el filtro de tipo desde el resumen compacto */
  quitarTipo(event: Event): void {
    event.stopPropagation();
    this.tipoChange.emit('');
  }

  /** Limpia todos los filtros activos sin alterar el estado del panel */
  onLimpiar(event: Event): void {
    event.stopPropagation();
    this.limpiar.emit();
  }
}
