/**
 * @fileoverview Componente maestro (Shell) de TiendaRepuestos-UI.
 * Proporciona la estructura global con barra superior (Toolbar), menú lateral adaptativo
 * (fijo en escritorio/portátil y drawer superpuesto `mode="over"` en móvil < 768px)
 * y filtrado de opciones de navegación según los roles activos (RBAC).
 */

import { Component, ViewChild, inject, signal, WritableSignal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { MENU_PRINCIPAL, NavItem } from '../../constants/navigation.constants';

// Angular Material
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatSidenav, MatSidenavModule } from '@angular/material/sidenav';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { MatDialog } from '@angular/material/dialog';
import { UsuarioDialogComponent } from '../../../features/usuarios/usuario-dialog/usuario-dialog.component';

// Core Services
import { AuthService } from '../../services/auth/auth.service';

const MOBILE_BREAKPOINT = '(max-width: 767.98px)';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatToolbarModule,
    MatSidenavModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatDividerModule,
  ],
  templateUrl: './main-layout.component.html',
  styleUrl: './main-layout.component.scss',
})
export class MainLayoutComponent {
  private readonly authService: AuthService = inject(AuthService);
  private readonly router: Router = inject(Router);
  private readonly dialog: MatDialog = inject(MatDialog);
  private readonly breakpointObserver: BreakpointObserver =
    inject(BreakpointObserver);

  @ViewChild('sidenav') readonly sidenav?: MatSidenav;

  readonly navItems: readonly NavItem[] = MENU_PRINCIPAL;

  /** Indica si el viewport activo corresponde a móvil (< 768px) */
  readonly isMobile: WritableSignal<boolean> = signal<boolean>(false);

  /** Signal derivado del usuario actual en sesión */
  readonly currentUser = this.authService.currentUser;

  /** Signal que determina si el usuario en sesión es Administrador */
  readonly isAdmin = this.authService.isAdmin;

  constructor() {
    this.breakpointObserver
      .observe([MOBILE_BREAKPOINT])
      .pipe(takeUntilDestroyed())
      .subscribe((state: BreakpointState) => {
        this.isMobile.set(state.matches);
      });

    this.router.events
      .pipe(
        filter(
          (event): event is NavigationEnd => event instanceof NavigationEnd,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        if (this.isMobile()) {
          this.sidenav?.close();
        }
      });
  }

  /** Cierra el drawer superpuesto al seleccionar una ruta en pantallas móviles */
  cerrarMenuEnMovil(): void {
    if (this.isMobile()) {
      this.sidenav?.close();
    }
  }

  /**
   * Finaliza la sesión actual y redirige a la pantalla de login.
   */
  onLogout(): void {
    this.authService.logout();
  }

  /** Abre el modal de creación de usuarios (solo visible para Administrador). */
  abrirCrearUsuario(): void {
    if (!this.isAdmin()) return;
    this.dialog.open(UsuarioDialogComponent, {
      width: '460px',
      maxWidth: '95vw',
      panelClass: 'dark-dialog-panel',
    });
  }
}
