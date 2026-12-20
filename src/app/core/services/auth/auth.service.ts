/**
 * @fileoverview Servicio de autenticación y gestión del estado de sesión en Angular 19.
 * Contiene el estado reactivo con Signals y delega la ejecución de login a la subclase.
 */

import { Injectable, inject, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import {
  LoginRequest,
  LoginResponse,
  UserSession,
  RegistroUsuarioRequest,
  VendedorResumen,
} from '../../models/auth.models';
import { ROLES, RolUsuario } from '../../constants/roles.constants';
import { environment } from '../../../../environments/environment';

const TOKEN_KEY = 'TR_AUTH_TOKEN';
const USER_KEY = 'TR_AUTH_USER';

@Injectable()
export abstract class AuthService {
  protected readonly router = inject(Router);

  private readonly _currentUser = signal<UserSession | null>(
    this.getStoredUser(),
  );
  private readonly _token = signal<string | null>(
    localStorage.getItem(TOKEN_KEY),
  );

  readonly currentUser = this._currentUser.asReadonly();
  readonly token = this._token.asReadonly();
  readonly currentUserId = computed<string | null>(() => {
    const idSesion: string | undefined = this._currentUser()?.id?.trim();
    if (idSesion) {
      return idSesion;
    }
    return this.extraerUserIdDesdeToken(this._token());
  });
  readonly isAuthenticated = computed(
    () => !!this._token() && !this.isTokenExpired(),
  );
  readonly userRole = computed<RolUsuario | null>(
    () => this._currentUser()?.rol ?? null,
  );
  readonly isAdmin = computed(() => {
    const rol: unknown = this._currentUser()?.rol;
    return rol === ROLES.ADMIN || rol === 2 || rol === '2';
  });
  readonly isVendedor = computed(() => {
    const rol: unknown = this._currentUser()?.rol;
    return rol === ROLES.VENDEDOR || rol === 1 || rol === '1';
  });

  /** Método abstracto a implementar por AuthHttpService o AuthMockService */
  abstract login(credentials: LoginRequest): Observable<LoginResponse>;

  /** Registra un nuevo usuario (solo Administrador) vía POST /api/Auth/registro */
  abstract registrarUsuario(data: RegistroUsuarioRequest): Observable<unknown>;

  /** Obtiene la lista de usuarios/vendedores activos vía GET /api/Usuarios/vendedores */
  abstract obtenerVendedores(): Observable<VendedorResumen[]>;

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this._token.set(null);
    this._currentUser.set(null);
    this.router.navigate(['/auth/login']);
  }

  protected handleAuthSuccess(res: LoginResponse): void {
    const resolvedId: string | undefined =
      res.id?.trim() || this.extraerUserIdDesdeToken(res.token) || undefined;

    const session: UserSession = {
      id: resolvedId,
      email: res.email,
      rol: res.rol,
      nombreCompleto: res.nombreCompleto,
    };

    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(USER_KEY, JSON.stringify(session));

    this._token.set(res.token);
    this._currentUser.set(session);
  }

  private getStoredUser(): UserSession | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as UserSession;
    } catch {
      return null;
    }
  }

  private isTokenExpired(): boolean {
    const token = this._token();
    if (!token) return true;

    // Los tokens mock solo son válidos cuando la app corre explícitamente en modo mock
    if (token.startsWith('mock-jwt-token')) return !environment.useMocks;

    const decoded = this.decodificarPayloadJwt(token);
    if (!decoded) return true;

    const exp = decoded['exp'];
    if (typeof exp !== 'number') return false;
    return Math.floor(Date.now() / 1000) >= exp;
  }

  private extraerUserIdDesdeToken(token: string | null): string | null {
    if (!token || token.startsWith('mock-jwt-token')) {
      return null;
    }

    const decoded = this.decodificarPayloadJwt(token);
    if (!decoded) {
      return null;
    }

    const candidatos: unknown[] = [
      decoded['sub'],
      decoded[
        'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'
      ],
      decoded['nameid'],
      decoded['id'],
    ];

    for (const valor of candidatos) {
      if (typeof valor === 'string' && valor.trim().length > 0) {
        return valor.trim();
      }
    }

    return null;
  }

  private decodificarPayloadJwt(
    token: string,
  ): Record<string, unknown> | null {
    try {
      const partes: string[] = token.split('.');
      if (partes.length < 2) {
        return null;
      }
      const base64: string = partes[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded: string = base64.padEnd(
        base64.length + ((4 - (base64.length % 4)) % 4),
        '=',
      );
      const decodedJson: string = atob(padded);
      const parsed: unknown = JSON.parse(decodedJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  }
}
