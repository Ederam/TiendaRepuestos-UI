/**
 * @fileoverview Diálogo modal para la creación y edición de repuestos en MACROLATAS.
 * Proporciona validación reactiva de formularios, sugerencia asistida de códigos SKU
 * sincronizada en tiempo real con la descripción comercial y soporte para catálogos multiorigen.
 */

import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

// Angular Material
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  MatDialogModule,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

// Core
import {
  Producto,
  CreateProductoRequest,
  CondicionRepuesto,
  OrigenInventario,
} from '../../../core/models/producto.models';
import {
  CATEGORIAS_REPUESTOS,
  CategoriaOption,
} from '../../../core/constants/categorias.constants';
import {
  esCodigoSkuGenerico,
  generarCodigoSugerido,
} from '../../../core/utils/sku-generator.util';

/**
 * Contrato de datos inyectados al abrir el diálogo modal.
 */
export interface ProductoDialogData {
  /** Instancia del producto en caso de operación de edición */
  producto?: Producto;
  /** Modo operativo del diálogo modal */
  modo: 'crear' | 'editar';
}

/**
 * Estructura para opciones de procedencia de inventario con descripciones amigables.
 */
export interface OrigenOpcion {
  valor: OrigenInventario;
  etiqueta: string;
}

@Component({
  selector: 'app-producto-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatSelectModule,
    MatIconModule,
    MatTooltipModule,
  ],
  templateUrl: './producto-dialog.component.html',
  styleUrl: './producto-dialog.component.scss',
})
export class ProductoDialogComponent implements OnInit {
  /** Constructor de formularios reactivos inyectado */
  private readonly fb: FormBuilder = inject(FormBuilder);

  /** Referencia de control del diálogo modal */
  readonly dialogRef: MatDialogRef<ProductoDialogComponent> = inject(
    MatDialogRef<ProductoDialogComponent>,
  );

  /** Datos contextuales transferidos al abrir el modal */
  readonly data: ProductoDialogData = inject(MAT_DIALOG_DATA);

  /** Colección inmutable de categorías disponibles en el sistema */
  readonly categorias: readonly CategoriaOption[] = CATEGORIAS_REPUESTOS;

  /** Marcas de fabricantes aftermarket disponibles para selección */
  readonly marcasRepuesto: readonly string[] = [
    'TYC',
    'DEPO',
    'CHINA',
    'ORIGINAL',
    'GENÉRICO',
    'FITAM',
    'VICC',
  ];

  /** Opciones de condición física del repuesto */
  readonly condiciones: readonly CondicionRepuesto[] = ['Nuevo', 'Segunda'];

  /** Procedencias de inventario admitidas con etiquetas amigables para el operador */
  readonly origenesOpciones: readonly OrigenOpcion[] = [
    {
      valor: 'PROPIO_MACROLATAS',
      etiqueta: '🏢 Propio de Almacén (MACROLATAS)',
    },
    {
      valor: 'ALIADO_EUROCAR',
      etiqueta: '🤝 Aliado Eurocar',
    },
    {
      valor: 'ALIADO_LATAS',
      etiqueta: '🤝 Aliado Latas y Bomperes',
    },
  ];

  /**
   * Bandera que determina si el usuario ha escrito manualmente un código SKU específico.
   * Si es false, el código se recalcula automáticamente al cambiar la descripción comercial.
   */
  codigoEditadoManualmente: boolean = false;

  /** Descripción inicial cargada al abrir el modal para detectar modificaciones en edición */
  private nombreInicial: string = '';

  /** Correlativo numérico preservado durante la edición para evitar saltos aleatorios */
  private correlativoActual?: number;

  /** Formulario reactivo tipado para la captura del repuesto */
  readonly form: FormGroup = this.fb.group({
    codigo: [
      this.data.producto?.codigo || '',
      [Validators.required, Validators.maxLength(50)],
    ],
    nombre: [
      this.data.producto?.nombre || '',
      [Validators.required, Validators.maxLength(150)],
    ],
    descripcion: [this.data.producto?.descripcion || ''],
    categoriaId: [this.data.producto?.categoriaId || 1, [Validators.required]],
    marcaRepuesto: [this.data.producto?.marcaRepuesto || 'GENÉRICO'],
    marcaVehiculo: [this.data.producto?.marcaVehiculo || 'MULTIMARCA'],
    condicion: [
      this.data.producto?.condicion || ('Nuevo' as CondicionRepuesto),
      [Validators.required],
    ],
    origen: [
      this.data.producto?.origen || ('PROPIO_MACROLATAS' as OrigenInventario),
      [Validators.required],
    ],
    ubicacion: [
      this.data.producto?.ubicacion || 'BODEGA PRINCIPAL',
      [Validators.maxLength(100)],
    ],
    costo: [
      this.data.producto?.costo ?? 0,
      [Validators.required, Validators.min(0)],
    ],
    precioVenta: [
      this.data.producto?.precioVenta ?? 0,
      [Validators.required, Validators.min(0)],
    ],
    stockActual: [
      this.data.producto?.stockActual ?? 1,
      [Validators.required, Validators.min(0)],
    ],
    stockMinimo: [
      this.data.producto?.stockMinimo ?? 2,
      [Validators.required, Validators.min(0)],
    ],
  });

  /**
   * Ciclo de inicialización: normaliza el código en mayúsculas en modo edición,
   * habilita recálculo automático si el SKU previo está vacío o es genérico (ej. REP-...),
   * y garantiza el origen predeterminado PROPIO_MACROLATAS en modo creación.
   */
  ngOnInit(): void {
    this.nombreInicial = (this.data.producto?.nombre ?? '').trim();

    if (this.data.modo === 'editar' && this.data.producto?.codigo) {
      const codigoNormalizado: string = this.data.producto.codigo
        .toUpperCase()
        .trim();
      this.form
        .get('codigo')
        ?.setValue(codigoNormalizado, {
          emitEvent: false,
        });

      const esGenerico: boolean = esCodigoSkuGenerico(codigoNormalizado);
      this.codigoEditadoManualmente = !esGenerico;
      this.correlativoActual = this.extraerCorrelativo(codigoNormalizado);
    } else {
      this.codigoEditadoManualmente = false;
      // Garantizar que en modo creación el origen predeterminado sea PROPIO_MACROLATAS
      if (!this.form.get('origen')?.value) {
        this.form.patchValue({ origen: 'PROPIO_MACROLATAS' });
      }
    }
  }

  /**
   * Se ejecuta cuando el usuario escribe en el campo código.
   * Si el usuario borra por completo el código o ingresa un prefijo genérico (ej. REP-...),
   * rehabilita la sugerencia automática del SKU.
   */
  onCodigoManualInput(): void {
    const val: string = String(this.form.get('codigo')?.value ?? '').trim();
    if (!val || esCodigoSkuGenerico(val)) {
      this.codigoEditadoManualmente = false;
      this.correlativoActual = this.extraerCorrelativo(val);
      return;
    }
    this.codigoEditadoManualmente = true;
  }

  /**
   * Sincroniza o recalcula dinámicamente el código SKU a partir de la descripción comercial.
   * Se activa ante cambios (input/change) y en el evento blur del campo nombre.
   * En creación y edición, si el código actual está vacío o corresponde a un prefijo genérico
   * previo (ej. REP-...) o aún no ha sido fijado manualmente, recalcula el SKU según reglas de colisión.
   */
  sincronizarCodigoConNombre(): void {
    const nombreActual: string = String(this.form.get('nombre')?.value ?? '').trim();
    if (nombreActual.length < 3) {
      return;
    }

    const codigoActual: string = String(this.form.get('codigo')?.value ?? '').trim();
    const esVacioOGenerico: boolean =
      !codigoActual || esCodigoSkuGenerico(codigoActual);

    if (this.codigoEditadoManualmente && !esVacioOGenerico) {
      return;
    }

    const correlativoBase: number | undefined =
      this.correlativoActual ?? this.extraerCorrelativo(codigoActual);
    const sugerido: string = generarCodigoSugerido(nombreActual, correlativoBase);
    if (!sugerido) {
      return;
    }

    // En edición, si no se modificó la descripción y el nuevo SKU sigue siendo genérico, conservar el actual
    if (
      this.data.modo === 'editar' &&
      nombreActual === this.nombreInicial &&
      codigoActual &&
      esCodigoSkuGenerico(sugerido)
    ) {
      return;
    }

    this.correlativoActual = this.extraerCorrelativo(sugerido);
    this.codigoEditadoManualmente = false;
    this.form.patchValue({ codigo: sugerido }, { emitEvent: false });
  }

  /**
   * Genera o regenera un código sugerido bajo demanda del operador mediante el botón de asistencia.
   * Restablece la bandera de edición manual y asigna un nuevo correlativo.
   */
  sugerirCodigoManual(): void {
    const nombreActual: string = String(this.form.get('nombre')?.value ?? '').trim();
    const sugerido: string = generarCodigoSugerido(nombreActual);
    if (sugerido) {
      this.correlativoActual = this.extraerCorrelativo(sugerido);
      this.form.patchValue({ codigo: sugerido });
      this.codigoEditadoManualmente = false;
    }
  }

  /**
   * Extrae el correlativo numérico final de un SKU (ej. `REP-0042` -> `42`), si existe.
   */
  private extraerCorrelativo(codigo: string | null | undefined): number | undefined {
    const texto: string = (codigo ?? '').trim();
    const match: RegExpMatchArray | null = /-(\d+)$/.exec(texto);
    if (!match) {
      return undefined;
    }
    const numero: number = Number.parseInt(match[1], 10);
    return Number.isFinite(numero) && numero > 0 ? numero : undefined;
  }

  /**
   * Asegura la conversión a mayúsculas y recorte de espacios del código al salir del campo.
   */
  onCodigoBlur(): void {
    const control = this.form.get('codigo');
    if (control?.value) {
      control.setValue(control.value.toString().toUpperCase().trim());
    }
  }

  /**
   * Asigna una plantilla de texto al campo nombre y genera automáticamente su código SKU representativo.
   * @param textoEjemplo Descripción sugerida para el repuesto.
   */
  copiarPlantilla(textoEjemplo: string): void {
    this.form.patchValue({ nombre: textoEjemplo });
    this.codigoEditadoManualmente = false;
    const codigoSugerido: string = generarCodigoSugerido(textoEjemplo);
    if (codigoSugerido) {
      this.form.patchValue({ codigo: codigoSugerido });
    }
  }

  /**
   * Valida el formulario y emite la entidad estructurada cerrando el diálogo modal.
   */
  onGuardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const val = this.form.getRawValue();

    const payload: CreateProductoRequest = {
      codigo: val.codigo.toString().toUpperCase().trim(),
      nombre: val.nombre.toString().trim(),
      descripcion: val.descripcion?.trim() || '',
      categoriaId: Number(val.categoriaId),
      marcaRepuesto: val.marcaRepuesto,
      marcaVehiculo: val.marcaVehiculo,
      condicion: val.condicion,
      origen: val.origen,
      ubicacion: val.ubicacion?.trim().toUpperCase() || 'BODEGA PRINCIPAL',
      costo: Number(val.costo),
      precioVenta: Number(val.precioVenta),
      stockActual: Number(val.stockActual),
      stockMinimo: Number(val.stockMinimo),
    };

    this.dialogRef.close(payload);
  }

  /**
   * Cierra el diálogo modal sin emitir cambios.
   */
  onCancelar(): void {
    this.dialogRef.close(null);
  }
}
