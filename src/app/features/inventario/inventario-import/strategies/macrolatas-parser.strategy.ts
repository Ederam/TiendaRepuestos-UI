import * as XLSX from 'xlsx';
import {
  CargaMasivaItemRequest,
  CondicionRepuesto,
} from '@core/models/producto.models';
import { ExcelParserStrategy } from './excel-parser.strategy';
import { ExcelNumericUtils } from '../utils/excel-numeric.utils';
import { generarSkuAutogeneradoExcel } from '@core/utils/sku-generator.util';

type ExcelRow = Record<string, unknown>;

const HOJAS_METADATA_EXCLUIDAS: ReadonlySet<string> = new Set<string>([
  'WO_CADENACN',
  'RESUMEN',
  'CONFIGURACION',
  'CONFIGURACIÓN',
  'CONFIG',
  'METADATA',
  'PARAMETROS',
  'PARÁMETROS',
]);

/**
 * Estrategia de procesamiento para libros de Excel nativos de MACROLATAS (incluyendo exportaciones World Office).
 * - Ignora automáticamente hojas de metadata (ej. `wo_cadenaCN`, `RESUMEN`, `CONFIGURACION`).
 * - Procesa explícitamente hojas `NUEVO` (condición `Nuevo`) y `SEG` (condición `Segunda`).
 * - Mapea `Precio2` hacia `precioVenta` preservando precios reales > 0 y enviando 0 cuando está vacío o en 0.
 * - Aplica regla híbrida de códigos: conserva códigos existentes con deduplicación y autogenera SKUs cuando vienen vacíos.
 */
export class MacrolatasParserStrategy implements ExcelParserStrategy {
  private readonly codigosRegistrados: Set<string> = new Set<string>();
  private contadorSecuencia: number = 1;

  parse(workbook: XLSX.WorkBook): CargaMasivaItemRequest[] {
    this.codigosRegistrados.clear();
    this.contadorSecuencia = 1;

    const hojasCandidatas: string[] = workbook.SheetNames.filter(
      (nombreHoja: string) => !this.esHojaMetadata(nombreHoja),
    );

    const hojasExplicitasCondicion: string[] = hojasCandidatas.filter(
      (nombreHoja: string) => this.esHojaExplicitaCondicion(nombreHoja),
    );

    const hojasAProcesar: string[] =
      hojasExplicitasCondicion.length > 0
        ? hojasExplicitasCondicion
        : hojasCandidatas;

    return hojasAProcesar.flatMap((sheetName: string) => {
      const sheet: XLSX.WorkSheet | undefined = workbook.Sheets[sheetName];
      if (!sheet) {
        return [];
      }

      const rows: ExcelRow[] = XLSX.utils.sheet_to_json<ExcelRow>(sheet, {
        defval: '',
        raw: false,
      });

      const condicionHoja: CondicionRepuesto =
        this.resolverCondicionPorHoja(sheetName);
      const categoriaHoja: string = this.esHojaExplicitaCondicion(sheetName)
        ? 'Colisión / Latas'
        : sheetName.trim() || 'Colisión / Latas';

      return rows.flatMap((row: ExcelRow) =>
        this.mapearFila(row, categoriaHoja, condicionHoja),
      );
    });
  }

  private esHojaMetadata(nombreHoja: string): boolean {
    const normalizada: string = nombreHoja.trim().toUpperCase();
    if (!normalizada) {
      return true;
    }
    return (
      HOJAS_METADATA_EXCLUIDAS.has(normalizada) ||
      normalizada.startsWith('WO_')
    );
  }

  private esHojaExplicitaCondicion(nombreHoja: string): boolean {
    const normalizada: string = nombreHoja.trim().toUpperCase();
    return (
      normalizada === 'NUEVO' ||
      normalizada === 'NUEVOS' ||
      normalizada === 'SEG' ||
      normalizada === 'SEGUNDA' ||
      normalizada === 'SEGUNDAS' ||
      normalizada === 'USADO' ||
      normalizada === 'USADOS'
    );
  }

  private resolverCondicionPorHoja(nombreHoja: string): CondicionRepuesto {
    const normalizada: string = nombreHoja.trim().toUpperCase();
    if (
      normalizada === 'SEG' ||
      normalizada === 'SEGUNDA' ||
      normalizada === 'SEGUNDAS' ||
      normalizada === 'USADO' ||
      normalizada === 'USADOS' ||
      normalizada.startsWith('SEG ') ||
      normalizada.startsWith('SEG_') ||
      normalizada.startsWith('SEG-')
    ) {
      return 'Segunda';
    }
    return 'Nuevo';
  }

  private obtenerValorColumna(
    row: ExcelRow,
    clavesCandidatas: readonly string[],
  ): unknown {
    for (const clave of clavesCandidatas) {
      if (clave in row) {
        const valorDirecto: unknown = row[clave];
        if (
          valorDirecto !== undefined &&
          valorDirecto !== null &&
          String(valorDirecto).trim() !== ''
        ) {
          return valorDirecto;
        }
      }
    }

    const clavesNormalizadas: Map<string, string> = new Map<string, string>();
    for (const key of Object.keys(row)) {
      clavesNormalizadas.set(this.normalizarEncabezado(key), key);
    }

    for (const candidata of clavesCandidatas) {
      const claveReal: string | undefined = clavesNormalizadas.get(
        this.normalizarEncabezado(candidata),
      );
      if (claveReal !== undefined) {
        const valor: unknown = row[claveReal];
        if (
          valor !== undefined &&
          valor !== null &&
          String(valor).trim() !== ''
        ) {
          return valor;
        }
      }
    }

    return '';
  }

  private normalizarEncabezado(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase()
      .replace(/[\s_]+/g, '');
  }

  private mapearFila(
    row: ExcelRow,
    categoria: string,
    condicion: CondicionRepuesto,
  ): CargaMasivaItemRequest[] {
    const nombre: string = String(
      this.obtenerValorColumna(row, [
        'Descripción',
        'DESCRIPCION',
        'DESCRPCION',
        'NOMBRE',
      ]),
    ).trim();

    // Si la fila no contiene ni nombre ni descripción, se omite por estar vacía
    if (!nombre) {
      return [];
    }

    const codigoRaw: string = String(
      this.obtenerValorColumna(row, [
        'Codigo_Producto',
        'REFERENCIA',
        'CODIGO',
        'SKU',
      ]),
    ).trim();

    let codigoFinal: string = '';
    let esAutogenerado: boolean = false;

    if (codigoRaw) {
      // 1. Si trae código, normalizar a mayúsculas y validar contra duplicados en el lote
      const baseCode: string = codigoRaw.toUpperCase();
      let candidate: string = baseCode;
      let duplicadoIndex: number = 2;

      while (this.codigosRegistrados.has(candidate)) {
        candidate = `${baseCode}-D${duplicadoIndex}`;
        duplicadoIndex++;
      }

      codigoFinal = candidate;
      this.codigosRegistrados.add(codigoFinal);
      esAutogenerado = false;
    } else {
      // 2. Si la celda de código viene vacía, autogenerar con diccionario de colisión + lado + secuencia
      let sku: string = generarSkuAutogeneradoExcel(
        nombre,
        this.contadorSecuencia++,
      );
      while (this.codigosRegistrados.has(sku)) {
        sku = generarSkuAutogeneradoExcel(nombre, this.contadorSecuencia++);
      }
      codigoFinal = sku;
      this.codigosRegistrados.add(codigoFinal);
      esAutogenerado = true;
    }

    // Priorizar 'Precio2' hacia precioVenta; si es 0 o vacío, enviar 0 sin alterar precios reales > 0
    const precio2: number = ExcelNumericUtils.parse(
      this.obtenerValorColumna(row, ['Precio2', 'PRECIO2', 'PRECIO 2']),
    );
    const precioAlternativo: number =
      precio2 > 0
        ? precio2
        : ExcelNumericUtils.parse(
            this.obtenerValorColumna(row, [
              'PRECIO',
              'PRECIO VENTA',
              'VR VENTA',
              'VALOR',
            ]),
          );
    const precioVenta: number = precioAlternativo > 0 ? precioAlternativo : 0;

    const costoBruto: number = ExcelNumericUtils.parse(
      this.obtenerValorColumna(row, ['COSTO', 'VR COSTO', 'COMPRA']),
    );
    const costo: number =
      costoBruto > 0
        ? costoBruto
        : precioVenta > 0
          ? Math.round(precioVenta * 0.7)
          : 0;

    const stockBruto: number = ExcelNumericUtils.parse(
      this.obtenerValorColumna(row, ['Cant', 'CANT', 'CANTIDAD', 'STOCK']),
    );
    const stockActual: number = stockBruto > 0 ? Math.floor(stockBruto) : 1;

    const marcaCruda: string = String(
      this.obtenerValorColumna(row, ['MARCA', 'MARCA REPUESTO', 'FABRICANTE']),
    )
      .trim()
      .toUpperCase();
    const vehiculoCrudo: string = String(
      this.obtenerValorColumna(row, ['MARCA VEHICULO', 'VEHICULO']),
    )
      .trim()
      .toUpperCase();
    const ubiCruda: string = String(
      this.obtenerValorColumna(row, [
        'UBICACIÓN',
        'UBICACION',
        'Personalizado14',
        'BODEGA',
      ]),
    )
      .trim()
      .toUpperCase();

    return [
      {
        codigo: codigoFinal,
        nombre,
        categoriaNombre: categoria,
        marcaRepuesto: marcaCruda || 'GENÉRICO',
        marcaVehiculo: vehiculoCrudo || 'MULTIMARCA',
        condicion,
        origen: 'PROPIO_MACROLATAS',
        ubicacion: ubiCruda || 'BODEGA PRINCIPAL',
        costo,
        precioVenta,
        stockActual,
        esCodigoAutogenerado: esAutogenerado,
      },
    ];
  }
}
