/**
 * @fileoverview Catálogo oficial de métodos de pago soportados en MACROLATAS.
 * Alineado estrictamente con el enum `MetodoPago` del backend .NET 8:
 * Efectivo = 1, TarjetaDebito = 2, TarjetaCredito = 3, Transferencia = 4.
 */

export const METODOS_PAGO = {
  EFECTIVO: {
    id: 1,
    label: 'Efectivo',
    code: 'Efectivo',
  },
  TRANSFERENCIA: {
    id: 4,
    label: 'Transferencia (Nequi / Daviplata / Bancolombia)',
    code: 'Transferencia',
  },
  TARJETA_DEBITO: {
    id: 2,
    label: 'Tarjeta Débito',
    code: 'TarjetaDebito',
  },
  TARJETA_CREDITO: {
    id: 3,
    label: 'Tarjeta Crédito',
    code: 'TarjetaCredito',
  },
} as const;

export type MetodoPagoId =
  (typeof METODOS_PAGO)[keyof typeof METODOS_PAGO]['id'];

export type MetodoPagoCode =
  (typeof METODOS_PAGO)[keyof typeof METODOS_PAGO]['code'];

export type MetodoPagoCssClass = 'efectivo' | 'transferencia' | 'tarjeta';

export const LISTA_METODOS_PAGO = Object.values(METODOS_PAGO);

/**
 * Diccionario tipado para traducción de códigos o identificadores numéricos del backend
 * hacia etiquetas legibles para caja, historial de ventas y reportes.
 */
export const ETIQUETAS_METODO_PAGO: Readonly<Record<string, string>> = {
  '1': METODOS_PAGO.EFECTIVO.label,
  efectivo: METODOS_PAGO.EFECTIVO.label,
  '2': METODOS_PAGO.TARJETA_DEBITO.label,
  tarjetadebito: METODOS_PAGO.TARJETA_DEBITO.label,
  'tarjeta debito': METODOS_PAGO.TARJETA_DEBITO.label,
  'tarjeta débito': METODOS_PAGO.TARJETA_DEBITO.label,
  '3': METODOS_PAGO.TARJETA_CREDITO.label,
  tarjetacredito: METODOS_PAGO.TARJETA_CREDITO.label,
  'tarjeta credito': METODOS_PAGO.TARJETA_CREDITO.label,
  'tarjeta crédito': METODOS_PAGO.TARJETA_CREDITO.label,
  '4': METODOS_PAGO.TRANSFERENCIA.label,
  transferencia: METODOS_PAGO.TRANSFERENCIA.label,
  tarjeta: 'Tarjeta Débito / Crédito',
};

/**
 * Convierte un identificador numérico del enum `MetodoPago` al nombre canónico del backend.
 */
export function obtenerCodigoMetodoPago(id: number): MetodoPagoCode {
  switch (id) {
    case METODOS_PAGO.EFECTIVO.id:
      return METODOS_PAGO.EFECTIVO.code;
    case METODOS_PAGO.TARJETA_DEBITO.id:
      return METODOS_PAGO.TARJETA_DEBITO.code;
    case METODOS_PAGO.TARJETA_CREDITO.id:
      return METODOS_PAGO.TARJETA_CREDITO.code;
    case METODOS_PAGO.TRANSFERENCIA.id:
      return METODOS_PAGO.TRANSFERENCIA.code;
    default:
      return METODOS_PAGO.EFECTIVO.code;
  }
}

/**
 * Devuelve una etiqueta visual legible para cualquier valor de método de pago
 * proveniente del backend (enum string, número o texto descriptivo).
 */
export function formatearMetodoPago(
  valor: string | number | null | undefined,
): string {
  if (valor === null || valor === undefined) {
    return METODOS_PAGO.EFECTIVO.label;
  }

  const raw: string = String(valor).trim();
  if (!raw) {
    return METODOS_PAGO.EFECTIVO.label;
  }

  const clave: string = raw.toLowerCase();
  const directo: string | undefined = ETIQUETAS_METODO_PAGO[clave];
  if (directo) {
    return directo;
  }

  if (clave.includes('transfer')) {
    return METODOS_PAGO.TRANSFERENCIA.label;
  }
  if (clave.includes('debito') || clave.includes('débito')) {
    return METODOS_PAGO.TARJETA_DEBITO.label;
  }
  if (clave.includes('credito') || clave.includes('crédito')) {
    return METODOS_PAGO.TARJETA_CREDITO.label;
  }
  if (clave.includes('efectivo')) {
    return METODOS_PAGO.EFECTIVO.label;
  }

  return raw;
}

/**
 * Retorna la clase CSS estandarizada de badge/barra para un medio de pago.
 */
export function obtenerClaseMetodoPago(
  valor: string | number | null | undefined,
): MetodoPagoCssClass {
  const etiqueta: string = formatearMetodoPago(valor).toLowerCase();
  if (etiqueta.includes('efectivo')) {
    return 'efectivo';
  }
  if (etiqueta.includes('transfer')) {
    return 'transferencia';
  }
  return 'tarjeta';
}
