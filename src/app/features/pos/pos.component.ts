/**
 * @fileoverview Componente Orquestador de Punto de Venta (POS) para MACROLATAS.
 * Coordina la vista principal desacoplando la lógica en subcomponentes especializados (SRP):
 * - PosCatalogComponent: Catálogo, filtros unificados y buscador reactivo.
 * - PosTicketComponent: Gestión del ticket, cliente DIAN/Mostrador y cobro.
 * - PosCartService: Estado reactivo y control de precios/cantidades de la canasta.
 * Gestiona de forma independiente la visibilidad del ticket en Escritorio (>= 1024px)
 * frente al drawer/overlay a pantalla completa en Móvil/Tablet (< 1024px).
 */

import {
  Component,
  ViewChild,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { MatIconModule } from '@angular/material/icon';
import { PosCatalogComponent } from './components/pos-catalog/pos-catalog.component';
import { PosTicketComponent } from './components/pos-ticket/pos-ticket.component';
import { PosCartService } from './services/pos-cart.service';

const COMPACT_POS_BREAKPOINT = '(max-width: 1023.98px)';

@Component({
  selector: 'app-pos',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    PosCatalogComponent,
    PosTicketComponent,
  ],
  templateUrl: './pos.component.html',
  styleUrl: './pos.component.scss',
})
export class PosComponent {
  private readonly cartService: PosCartService = inject(PosCartService);
  private readonly breakpointObserver: BreakpointObserver =
    inject(BreakpointObserver);

  @ViewChild(PosCatalogComponent) readonly catalog?: PosCatalogComponent;

  /** Indica si el viewport está en modo móvil/tablet (< 1024px) */
  readonly isCompactViewport: WritableSignal<boolean> = signal<boolean>(false);

  /** Visibilidad del panel lateral derecho del ticket en Escritorio (>= 1024px) */
  readonly ticketDesktopVisible: WritableSignal<boolean> =
    signal<boolean>(true);

  /** Visibilidad del drawer/overlay a pantalla completa del ticket en Móvil/Tablet (< 1024px) */
  readonly ticketMobileOpen: WritableSignal<boolean> = signal<boolean>(false);

  /** Métricas reactivas de la canasta para la barra flotante y botones de acceso */
  readonly cantidadItemsTicket = this.cartService.cantidadItems;
  readonly subtotalTicket = this.cartService.subtotal;

  constructor() {
    this.breakpointObserver
      .observe([COMPACT_POS_BREAKPOINT])
      .pipe(takeUntilDestroyed())
      .subscribe((state: BreakpointState) => {
        const esCompacto: boolean = state.matches;
        this.isCompactViewport.set(esCompacto);

        // Al volver a escritorio (>= 1024px), cerrar overlay móvil y asegurar visibilidad del panel lateral
        if (!esCompacto) {
          this.ticketMobileOpen.set(false);
          this.ticketDesktopVisible.set(true);
        }
      });
  }

  /** Alterna el panel lateral del ticket en Escritorio (>= 1024px) */
  alternarTicketDesktop(): void {
    if (this.isCompactViewport()) {
      this.ticketMobileOpen.update((abierto: boolean) => !abierto);
      return;
    }
    this.ticketDesktopVisible.update((visible: boolean) => !visible);
  }

  /** Abre el ticket como overlay a pantalla completa en Móvil/Tablet (< 1024px) */
  abrirTicketMovil(): void {
    this.ticketMobileOpen.set(true);
  }

  /** Cierra el overlay móvil del ticket para seguir agregando repuestos */
  cerrarTicketMovil(): void {
    this.ticketMobileOpen.set(false);
  }

  /**
   * Se ejecuta tras el registro exitoso de una venta en PosTicketComponent.
   * Refresca existencias y cierra el overlay móvil para retornar al catálogo.
   */
  onVentaRegistrada(): void {
    this.ticketMobileOpen.set(false);
    this.catalog?.buscarProductos();
  }
}
