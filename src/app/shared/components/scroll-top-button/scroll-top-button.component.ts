/**
 * @fileoverview Botón flotante circular "Ir Arriba" (Scroll to Top) reutilizable en /pos e /inventario.
 * Monitorea dinámicamente el scroll tanto del contenedor interno (si aplica en escritorio)
 * como del contenedor de página (.page-container) y ventana, mostrándose al superar ~300px.
 */

import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnChanges,
  OnDestroy,
  inject,
  input,
  signal,
  WritableSignal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

const SCROLL_THRESHOLD_PX = 300;

@Component({
  selector: 'app-scroll-top-button',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatTooltipModule],
  templateUrl: './scroll-top-button.component.html',
  styleUrl: './scroll-top-button.component.scss',
})
export class ScrollTopButtonComponent
  implements AfterViewInit, OnChanges, OnDestroy
{
  private readonly hostRef: ElementRef<HTMLElement> = inject(
    ElementRef<HTMLElement>,
  );
  private readonly ngZone: NgZone = inject(NgZone);

  /** Contenedor scrollable específico opcional (ej. grilla o lista interna en /pos escritorio) */
  readonly targetContainer = input<HTMLElement | null>(null);

  /** Eleva la posición inferior en móvil/tablet cuando existe barra flotante de ticket */
  readonly elevarEnMovil = input<boolean>(false);

  /** Posiciona el botón dentro de su contenedor relativo en escritorio para no cubrir paneles laterales */
  readonly ancladoAlContenedorDesktop = input<boolean>(false);

  /** Visibilidad reactiva cuando el desplazamiento vertical supera los 300px */
  readonly visible: WritableSignal<boolean> = signal<boolean>(false);

  private pageContainerEl: HTMLElement | null = null;
  private boundTargetEl: HTMLElement | null = null;

  private readonly onScrollHandler = (): void => {
    const scrollTarget: number = this.boundTargetEl?.scrollTop ?? 0;
    const scrollPage: number = this.pageContainerEl?.scrollTop ?? 0;
    const scrollWin: number =
      typeof window !== 'undefined' ? window.scrollY : 0;

    const debeMostrar: boolean =
      Math.max(scrollTarget, scrollPage, scrollWin) > SCROLL_THRESHOLD_PX;

    if (this.visible() !== debeMostrar) {
      this.ngZone.run(() => this.visible.set(debeMostrar));
    }
  };

  ngAfterViewInit(): void {
    this.pageContainerEl =
      this.hostRef.nativeElement.closest<HTMLElement>('.page-container');

    this.ngZone.runOutsideAngular(() => {
      this.pageContainerEl?.addEventListener('scroll', this.onScrollHandler, {
        passive: true,
      });
      if (typeof window !== 'undefined') {
        window.addEventListener('scroll', this.onScrollHandler, {
          passive: true,
        });
      }
      this.vincularTargetActual();
    });
  }

  ngOnChanges(): void {
    this.ngZone.runOutsideAngular(() => {
      this.vincularTargetActual();
    });
    this.onScrollHandler();
  }

  ngOnDestroy(): void {
    this.pageContainerEl?.removeEventListener('scroll', this.onScrollHandler);
    this.boundTargetEl?.removeEventListener('scroll', this.onScrollHandler);
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.onScrollHandler);
    }
  }

  /** Desplaza suavemente hasta el inicio (buscador y filtros) */
  irArriba(): void {
    this.boundTargetEl?.scrollTo({ top: 0, behavior: 'smooth' });
    this.pageContainerEl?.scrollTo({ top: 0, behavior: 'smooth' });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  private vincularTargetActual(): void {
    const nuevoTarget: HTMLElement | null = this.targetContainer();
    if (this.boundTargetEl === nuevoTarget) {
      return;
    }
    this.boundTargetEl?.removeEventListener('scroll', this.onScrollHandler);
    this.boundTargetEl = nuevoTarget;
    this.boundTargetEl?.addEventListener('scroll', this.onScrollHandler, {
      passive: true,
    });
  }
}
