/**
 * @fileoverview Componente compartido y unificado de filtros rápidos (ORIGEN, MARCA y TIPO)
 * para las vistas de Punto de Venta (/pos) e Inventario (/inventario).
 * - En escritorio/portátil (>= 768px): muestra chips con flex-wrap limpio y aireado.
 * - En móvil (< 768px): colapsa en un panel desplegable con contador de filtros activos
 *   y chips en wrap ordenado sin scroll horizontal.
 */

import {
  Component,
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
export class CatalogoFiltrosComponent {
  private readonly breakpointObserver: BreakpointObserver =
    inject(BreakpointObserver);

  /** Filtros activos provenientes del contenedor padre (POS o Inventario) */
  readonly origenSeleccionado = input<FiltroOrigenValor>('');
  readonly marcaSeleccionada = input<string>('');
  readonly tipoSeleccionado = input<string>('');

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

  /** Controla la expansión del acordeón de filtros en móvil */
  readonly panelMovilAbierto: WritableSignal<boolean> = signal<boolean>(false);

  /** Contador reactivo de filtros actualmente aplicados */
  readonly totalFiltrosActivos = computed<number>(() => {
    let total: number = 0;
    if (this.origenSeleccionado()) total++;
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

  /** Alterna el panel desplegable de filtros en pantallas móviles */
  alternarPanelMovil(): void {
    this.panelMovilAbierto.update((abierto: boolean) => !abierto);
  }

  /** Limpia los filtros activos sin colapsar/expandir inesperadamente el acordeón */
  onLimpiar(event: Event): void {
    event.stopPropagation();
    this.limpiar.emit();
  }
}
