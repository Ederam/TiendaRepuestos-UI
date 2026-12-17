/**
 * @fileoverview Pipe standalone para presentar etiquetas legibles de formas de pago
 * alineadas con el enum `MetodoPago` del backend .NET 8.
 */

import { Pipe, PipeTransform } from '@angular/core';
import { formatearMetodoPago } from '../constants/pagos.constants';

@Pipe({
  name: 'metodoPagoLabel',
  standalone: true,
})
export class MetodoPagoLabelPipe implements PipeTransform {
  transform(valor: string | number | null | undefined): string {
    return formatearMetodoPago(valor);
  }
}
