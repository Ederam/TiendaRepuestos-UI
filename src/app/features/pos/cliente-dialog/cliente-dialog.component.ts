/**
 * @fileoverview Modal para registro rápido de clientes desde el Punto de Venta (POS).
 * Implementa validación inteligente por tipo de documento:
 * - CC / CE: solo dígitos numéricos (`^[0-9]{5,15}$`), sanitizando guiones automáticamente.
 * - NIT: dígitos base (`^[0-9]{6,12}$`) con cálculo automático en vivo del Dígito de Verificación
 *   (`- DV`) mediante el algoritmo oficial Módulo 11 de la DIAN.
 */

import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  MatDialogModule,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';

import { ClienteService } from '@core/services/clientes/cliente.service';
import { NotificationService } from '@core/services/notification.service';
import {
  CreateClienteRequest,
  Cliente,
  TIPOS_DOCUMENTO,
  TipoDocumentoCliente,
} from '@core/models/cliente.models';

/**
 * Datos transferidos desde el POS al abrir el modal de cliente.
 */
export interface ClienteDialogData {
  /** Documento digitado previamente en el buscador de mostrador */
  documentoInicial?: string;
  /** Nombre o razón social digitado previamente en el formulario */
  nombreInicial?: string;
}

export interface TipoDocumentoOpcion {
  codigo: TipoDocumentoCliente;
  etiqueta: string;
  placeholder: string;
}

interface ClienteFormControls {
  tipoDocumento: FormControl<TipoDocumentoCliente>;
  documento: FormControl<string>;
  nombre: FormControl<string>;
  telefono: FormControl<string>;
  correo: FormControl<string>;
  direccion: FormControl<string>;
  esFacturaElectronica: FormControl<boolean>;
}

const DOCUMENTO_MOSTRADOR = '111111111111';
const REGEX_CC_CE = /^[0-9]{5,15}$/;
const REGEX_NIT_BASE = /^[0-9]{6,12}$/;
const REGEX_NIT_CON_DV = /^[0-9]{6,12}-[0-9]$/;
const PESOS_DIAN_MODULO_11: readonly number[] = [
  3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71,
];

/**
 * Calcula el Dígito de Verificación (DV) oficial de la DIAN (Módulo 11) para un NIT colombiano.
 */
export function calcularDigitoVerificacionDian(nitBase: string): number | null {
  const limpio: string = nitBase.replace(/\D/g, '');
  if (limpio.length < 6 || limpio.length > 12) {
    return null;
  }

  let suma: number = 0;
  for (let i: number = 0; i < limpio.length; i++) {
    const digito: number = Number(limpio[limpio.length - 1 - i]);
    suma += digito * PESOS_DIAN_MODULO_11[i];
  }

  const residuo: number = suma % 11;
  return residuo > 1 ? 11 - residuo : residuo;
}

@Component({
  selector: 'app-cliente-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatSlideToggleModule,
    MatTooltipModule,
  ],
  templateUrl: './cliente-dialog.component.html',
  styleUrl: './cliente-dialog.component.scss',
})
export class ClienteDialogComponent implements OnInit {
  private readonly fb: FormBuilder = inject(FormBuilder);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  readonly dialogRef: MatDialogRef<ClienteDialogComponent> = inject(
    MatDialogRef<ClienteDialogComponent>,
  );
  readonly data: ClienteDialogData | null = inject(MAT_DIALOG_DATA, {
    optional: true,
  });
  private readonly clienteService: ClienteService = inject(ClienteService);
  private readonly notify: NotificationService = inject(NotificationService);

  readonly isGuardando: WritableSignal<boolean> = signal<boolean>(false);
  readonly tipoActualSignal: WritableSignal<TipoDocumentoCliente> =
    signal<TipoDocumentoCliente>(TIPOS_DOCUMENTO[0]);
  readonly documentoBaseSignal: WritableSignal<string> = signal<string>('');

  readonly esTipoNit = computed<boolean>(
    () => this.tipoActualSignal() === TIPOS_DOCUMENTO[1],
  );

  /** Dígito de verificación calculado automáticamente cuando Tipo Doc. es NIT */
  readonly digitoVerificacionNit = computed<number | null>(() => {
    if (!this.esTipoNit()) {
      return null;
    }
    const base: string = this.extraerBaseNumerica(
      this.documentoBaseSignal(),
      12,
    );
    return calcularDigitoVerificacionDian(base);
  });

  readonly tiposDocumento: readonly TipoDocumentoOpcion[] = [
    {
      codigo: TIPOS_DOCUMENTO[0],
      etiqueta: 'CC — Cédula',
      placeholder: 'Ej: 80123456',
    },
    {
      codigo: TIPOS_DOCUMENTO[1],
      etiqueta: 'NIT — Empresa',
      placeholder: 'Ej: 901234567 (sin DV)',
    },
    {
      codigo: TIPOS_DOCUMENTO[2],
      etiqueta: 'CE — Extranjería',
      placeholder: 'Ej: 450987',
    },
  ];

  /** Validador dinámico dependiente del Tipo de Documento activo */
  private readonly validadorDocumento: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const valor: string = String(control.value ?? '').trim();
    if (!valor) {
      return null;
    }
    if (valor === DOCUMENTO_MOSTRADOR) {
      return { consumidorFinalReservado: true };
    }

    const tipo: TipoDocumentoCliente =
      this.form?.controls.tipoDocumento.value ?? this.tipoActualSignal();

    if (tipo === TIPOS_DOCUMENTO[1]) {
      if (!REGEX_NIT_BASE.test(valor) && !REGEX_NIT_CON_DV.test(valor)) {
        return { formatoNit: true };
      }
      return null;
    }

    if (!REGEX_CC_CE.test(valor)) {
      return { formatoCcCe: true };
    }
    return null;
  };

  /** Formulario reactivo tipado para la captura de datos del cliente */
  readonly form: FormGroup<ClienteFormControls> = this.fb.nonNullable.group({
    tipoDocumento: [
      TIPOS_DOCUMENTO[0] as TipoDocumentoCliente,
      [Validators.required],
    ],
    documento: [
      '',
      [Validators.required, Validators.maxLength(30), this.validadorDocumento],
    ],
    nombre: ['', [Validators.required, Validators.maxLength(150)]],
    telefono: ['', [Validators.maxLength(30)]],
    correo: ['', [Validators.email, Validators.maxLength(120)]],
    direccion: ['', [Validators.maxLength(200)]],
    esFacturaElectronica: [true],
  });

  ngOnInit(): void {
    const docInicial: string = (this.data?.documentoInicial ?? '').trim();
    const nomInicial: string = (this.data?.nombreInicial ?? '').trim();

    if (docInicial) {
      const tieneGuion: boolean = docInicial.includes('-');
      const tipoDetectado: TipoDocumentoCliente = tieneGuion
        ? TIPOS_DOCUMENTO[1]
        : TIPOS_DOCUMENTO[0];
      const maxLen: number = tipoDetectado === TIPOS_DOCUMENTO[1] ? 12 : 15;
      const baseLimpia: string = this.extraerBaseNumerica(docInicial, maxLen);

      this.tipoActualSignal.set(tipoDetectado);
      this.documentoBaseSignal.set(baseLimpia);
      this.form.patchValue({
        tipoDocumento: tipoDetectado,
        documento: baseLimpia,
      });
    }

    if (nomInicial) {
      this.form.patchValue({ nombre: nomInicial });
    }

    // Reaccionar al cambio entre NIT <-> CC/CE sanitizando guiones y revalidando al instante
    this.form.controls.tipoDocumento.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((nuevoTipo: TipoDocumentoCliente) => {
        this.tipoActualSignal.set(nuevoTipo);
        const actual: string = this.form.controls.documento.value;
        const maxLen: number = nuevoTipo === TIPOS_DOCUMENTO[1] ? 12 : 15;
        const sanitizado: string = this.extraerBaseNumerica(actual, maxLen);

        if (actual !== sanitizado) {
          this.form.controls.documento.setValue(sanitizado, {
            emitEvent: false,
          });
        }
        this.documentoBaseSignal.set(sanitizado);
        this.form.controls.documento.updateValueAndValidity();
      });
  }

  /**
   * Sanitiza en tiempo real la entrada del campo documento permitiendo solo dígitos base
   * (bloqueando guiones manuales y letras en CC, CE y base de NIT).
   */
  onDocumentoInput(event: Event): void {
    const input: HTMLInputElement = event.target as HTMLInputElement;
    const maxLen: number = this.esTipoNit() ? 12 : 15;
    const limpio: string = this.extraerBaseNumerica(input.value, maxLen);

    if (input.value !== limpio) {
      input.value = limpio;
    }
    this.documentoBaseSignal.set(limpio);
    this.form.controls.documento.setValue(limpio);
    this.form.controls.documento.updateValueAndValidity();
  }

  obtenerPlaceholderDocumento(): string {
    const tipo: TipoDocumentoCliente = this.tipoActualSignal();
    return (
      this.tiposDocumento.find((t) => t.codigo === tipo)?.placeholder ??
      'Ej: 80123456'
    );
  }

  obtenerEtiquetaDocumento(): string {
    return this.esTipoNit()
      ? 'Número de NIT (sin DV) *'
      : 'Número de Cédula / Documento *';
  }

  /**
   * Extrae únicamente los dígitos base anteriores a cualquier guion `-`, truncando al largo máximo.
   */
  private extraerBaseNumerica(valor: string, maxDigits: number): string {
    const parteBase: string = valor.split('-')[0] ?? '';
    return parteBase.replace(/\D/g, '').slice(0, maxDigits);
  }

  /**
   * Guarda el cliente enviando el payload real hacia POST /api/Clientes.
   * Si es NIT, adjunta automáticamente el `-DV` calculado por Módulo 11 DIAN.
   */
  guardar(): void {
    if (this.form.invalid || this.isGuardando()) {
      this.form.markAllAsTouched();
      return;
    }

    const val = this.form.getRawValue();
    const baseDigits: string = this.extraerBaseNumerica(
      val.documento,
      this.esTipoNit() ? 12 : 15,
    );
    const dv: number | null = this.digitoVerificacionNit();
    const documentoFinal: string =
      this.esTipoNit() && dv !== null ? `${baseDigits}-${dv}` : baseDigits;

    const request: CreateClienteRequest = {
      documento: documentoFinal,
      nombre: val.nombre.trim(),
      telefono: val.telefono.trim() || undefined,
      correo: val.correo.trim() || undefined,
      direccion: val.direccion.trim() || undefined,
      esFacturaElectronica: val.esFacturaElectronica,
    };

    this.isGuardando.set(true);
    this.clienteService.registrarCliente(request).subscribe({
      next: (clienteGuardado: Cliente) => {
        this.isGuardando.set(false);
        this.notify.showSuccess(
          `Cliente "${clienteGuardado.nombre}" (${clienteGuardado.documento}) registrado exitosamente.`,
        );
        this.dialogRef.close(clienteGuardado);
      },
      error: (err: HttpErrorResponse) => {
        this.isGuardando.set(false);
        const detalle: string =
          typeof err?.error === 'object' &&
          err.error !== null &&
          'detail' in err.error &&
          typeof (err.error as { detail?: unknown }).detail === 'string'
            ? (err.error as { detail: string }).detail
            : 'No se pudo registrar el cliente. Verifique que el NIT/Cédula no esté duplicado.';
        this.notify.showError(detalle);
      },
    });
  }

  /**
   * Cierra el diálogo sin emitir cambios.
   */
  cancelar(): void {
    this.dialogRef.close(null);
  }
}
