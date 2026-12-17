/**
 * @fileoverview Adaptador HTTP real de ProductoService que consume la Web API de ASP.NET Core 8.
 * Normaliza contratos entre el backend y el frontend, mapeando GUIDs y entidades de catálogo.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ProductoService } from './producto.service';
import {
  Producto,
  CreateProductoRequest,
  CargaMasivaItemRequest,
  CargaMasivaResponse,
  CondicionRepuesto,
  OrigenInventario,
} from '../../models/producto.models';
import {
  PagedResponse,
  ProductoFilterParams,
} from '../../models/api-response.models';

interface BackendProductoDto {
  id: string;
  nombre: string;
  codigoParte?: string;
  codigo?: string;
  descripcion?: string;
  categoriaId: string | number;
  nombreCategoria?: string;
  precioVenta: number;
  costo?: number;
  stockActual: number;
  stockMinimo: number;
  estado?: number | string;
  origen?: string;
  ubicacion?: string;
  marcaRepuesto?: string;
  marcaVehiculo?: string;
  condicion?: string;
  activo: boolean;
}

@Injectable()
export class ProductoHttpService extends ProductoService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly apiUrl: string = `${environment.apiUrl}/Productos`;

  private mapearCategoriaIdAGuid(categoriaId?: number): string {
    const id = Number(categoriaId) || 1;
    return `00000000-0000-0000-0000-${id.toString().padStart(12, '0')}`;
  }

  private normalizarCondicion(valor?: string): CondicionRepuesto {
    const norm: string = (valor ?? '').trim().toLowerCase();
    if (norm.startsWith('seg') || norm.includes('usad')) {
      return 'Segunda';
    }
    return 'Nuevo';
  }

  private normalizarOrigen(valor?: string): OrigenInventario {
    const norm: string = (valor ?? '').trim().toUpperCase();
    if (norm === 'ALIADO_EUROCAR') return 'ALIADO_EUROCAR';
    if (norm === 'EXTERNO_EUROCAR') return 'EXTERNO_EUROCAR';
    if (norm === 'ALIADO_LATAS') return 'ALIADO_LATAS';
    return 'PROPIO_MACROLATAS';
  }

  private normalizarProducto(dto: BackendProductoDto): Producto {
    const parsedCategoriaId = Number(dto.categoriaId);
    let catIdFinal = 1;
    if (!isNaN(parsedCategoriaId) && parsedCategoriaId > 0) {
      catIdFinal = parsedCategoriaId;
    } else if (typeof dto.categoriaId === 'string') {
      const match = dto.categoriaId.match(/-0*([1-9]\d*)$/);
      if (match) {
        catIdFinal = parseInt(match[1], 10);
      }
    }

    return {
      id: dto.id ? dto.id.toString() : '00000000-0000-0000-0000-000000000000',
      codigo: (dto.codigoParte || dto.codigo || '').trim().toUpperCase(),
      nombre: dto.nombre,
      descripcion: dto.descripcion,
      categoriaId: catIdFinal,
      nombreCategoria: dto.nombreCategoria || 'General',
      marcaRepuesto: dto.marcaRepuesto || 'GENÉRICO',
      marcaVehiculo: dto.marcaVehiculo || 'MULTIMARCA',
      condicion: this.normalizarCondicion(dto.condicion),
      origen: this.normalizarOrigen(dto.origen),
      ubicacion: dto.ubicacion || 'BODEGA PRINCIPAL',
      costo: dto.costo ?? 0,
      precioVenta: dto.precioVenta ?? 0,
      stockActual: dto.stockActual ?? 0,
      stockMinimo: dto.stockMinimo ?? 2,
      activo: dto.activo ?? true,
    };
  }

  override cargaMasiva(
    items: CargaMasivaItemRequest[],
  ): Observable<CargaMasivaResponse> {
    const payload = items.map((item: CargaMasivaItemRequest) => ({
      codigoParte: item.codigo.trim().toUpperCase(),
      nombre: item.nombre.trim(),
      descripcion: item.descripcion || '',
      precioVenta: item.precioVenta,
      costo: item.costo,
      stockActual: item.stockActual,
      ubicacion: item.ubicacion || 'BODEGA PRINCIPAL',
      origen: item.origen || 'PROPIO_MACROLATAS',
      marcaRepuesto: item.marcaRepuesto || 'GENÉRICO',
      marcaVehiculo: item.marcaVehiculo || 'MULTIMARCA',
      condicion: item.condicion || 'Nuevo',
      categoriaId: null,
    }));

    return this.http.post<CargaMasivaResponse>(
      `${this.apiUrl}/carga-masiva`,
      payload,
    );
  }

  override getProductosPaginado(
    params: ProductoFilterParams,
  ): Observable<PagedResponse<Producto>> {
    let httpParams: HttpParams = new HttpParams();

    if (params.busqueda && params.busqueda.trim() !== '') {
      httpParams = httpParams.set('busqueda', params.busqueda.trim());
    }
    if (params.categoriaId !== undefined && params.categoriaId !== null) {
      httpParams = httpParams.set('categoriaId', params.categoriaId.toString());
    }
    if (params.soloActivos !== undefined && params.soloActivos !== null) {
      httpParams = httpParams.set('soloActivos', params.soloActivos.toString());
    }
    if (params.origen && params.origen.trim() !== '') {
      httpParams = httpParams.set('origen', params.origen.trim());
    }

    httpParams = httpParams.set(
      'pageNumber',
      (params.pageNumber ?? 1).toString(),
    );
    httpParams = httpParams.set('pageSize', (params.pageSize ?? 10).toString());

    return this.http
      .get<PagedResponse<BackendProductoDto>>(`${this.apiUrl}/paginado`, {
        params: httpParams,
      })
      .pipe(
        map((response) => ({
          ...response,
          items: (response.items || []).map((dto) =>
            this.normalizarProducto(dto),
          ),
        })),
      );
  }

  override createProducto(
    request: CreateProductoRequest,
  ): Observable<Producto> {
    const payload = {
      nombre: request.nombre.trim(),
      codigoParte: request.codigo.trim().toUpperCase(),
      precioVenta: request.precioVenta,
      costo: request.costo,
      stockInicial: request.stockActual,
      stockMinimo: request.stockMinimo,
      estado: 0,
      categoriaId: this.mapearCategoriaIdAGuid(request.categoriaId),
      ubicacion: request.ubicacion?.trim().toUpperCase() || 'BODEGA PRINCIPAL',
      marcaRepuesto: request.marcaRepuesto || 'GENÉRICO',
      marcaVehiculo: request.marcaVehiculo || 'MULTIMARCA',
      condicion: request.condicion || 'Nuevo',
      descripcion: request.descripcion?.trim() || '',
    };

    return this.http
      .post<BackendProductoDto>(this.apiUrl, payload)
      .pipe(map((dto) => this.normalizarProducto(dto)));
  }

  override updateProducto(
    id: string,
    request: CreateProductoRequest,
  ): Observable<Producto> {
    const payload = {
      nombre: request.nombre.trim(),
      codigoParte: request.codigo.trim().toUpperCase(),
      precioVenta: request.precioVenta,
      costo: request.costo,
      categoriaId: this.mapearCategoriaIdAGuid(request.categoriaId),
      stockActual: request.stockActual,
      stockMinimo: request.stockMinimo,
      ubicacion: request.ubicacion?.trim().toUpperCase(),
      marcaRepuesto: request.marcaRepuesto,
      marcaVehiculo: request.marcaVehiculo,
      condicion: request.condicion,
      descripcion: request.descripcion?.trim(),
    };

    return this.http
      .put<BackendProductoDto>(`${this.apiUrl}/${id}`, payload)
      .pipe(map((dto) => this.normalizarProducto(dto)));
  }
}
