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
 * Estrategia de procesamiento para planillas del aliado EUROCAR.
 * - Ignora automáticamente hojas de metadata como `wo_cadenaCN`.
 * - Procesa explícitamente hojas `NUEVO` (`Nuevo`) y `SEG` (`Segunda`) si existen en el libro.
 * - Mapea `Precio2` (o `PRECIO EURO` si tiene valor > 0) hacia `precioVenta`, enviando 0 cuando viene vacío o en 0.
 * - Soporta deduplicación de códigos y autogeneración asistida de SKU en celdas vacías.
 */
export class EurocarParserStrategy implements ExcelParserStrategy {
  private readonly codigosRegistrados: Set<string> = new Set<string>();
  private contadorSecuencia: number = 1;

  constructor(private readonly esSegunda: boolean = false) {}

  parse(workbook: XLSX.WorkBook): CargaMasivaItemRequest[] {
    this.codigosRegistrados.clear();
    this.contadorSecuencia = 1;

    const hojasCandidatas: string[] = workbook.SheetNames.filter(
      (nombreHoja: string) => !this.esHojaMetadata(nombreHoja),
    );
    if (hojasCandidatas.length === 0) {
      return [];
    }

    const hojasExplicitas: string[] = hojasCandidatas.filter(
      (nombreHoja: string) => this.esHojaExplicitaCondicion(nombreHoja),
    );

    const hojasAProcesar: string[] =
      hojasExplicitas.length > 0 ? hojasExplicitas : [hojasCandidatas[0]];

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

      return rows.flatMap((row: ExcelRow) =>
        this.mapearFila(row, condicionHoja),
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
    if (normalizada === 'NUEVO' || normalizada === 'NUEVOS') {
      return 'Nuevo';
    }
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
    return this.esSegunda ? 'Segunda' : 'Nuevo';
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
    if (!nombre) {
      return [];
    }

    const codigoRaw: string = String(
      this.obtenerValorColumna(row, [
        'Codigo_Producto',
        'REFERENCIA',
        'CODIGO',
      ]),
    ).trim();

    let codigoFinal: string = '';
    let esAutogenerado: boolean = false;

    if (codigoRaw) {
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

    // Priorizar PRECIO EURO si tiene valor real > 0; de lo contrario mapear Precio2 -> precioVenta (0 si vacío/0)
    const precioEuro: number = ExcelNumericUtils.parse(
      this.obtenerValorColumna(row, ['PRECIO EURO', 'PRECIOEURO']),
    );
    const precioBase: number = ExcelNumericUtils.parse(
      this.obtenerValorColumna(row, ['Precio2', 'PRECIO2', 'PRECIO 2']),
    );
    const precioVenta: number =
      precioEuro > 0 ? precioEuro : precioBase > 0 ? precioBase : 0;

    const cantEuro: number = ExcelNumericUtils.parse(
      this.obtenerValorColumna(row, ['CANT EURO', 'CANTEURO']),
    );
    const cantBase: number = ExcelNumericUtils.parse(
      this.obtenerValorColumna(row, ['Cant', 'CANT', 'CANTIDAD', 'STOCK']),
    );
    const stockActual: number =
      cantEuro > 0
        ? Math.floor(cantEuro)
        : cantBase > 0
          ? Math.floor(cantBase)
          : 1;

    const ubicacionCruda: string = String(
      this.obtenerValorColumna(row, [
        'UBI EURO',
        'Personalizado14',
        'UBICACIÓN',
        'UBICACION',
      ]),
    )
      .trim()
      .toUpperCase();

    return [
      {
        codigo: codigoFinal,
        nombre,
        categoriaNombre: 'Colisión / Latas',
        marcaRepuesto: this.extraerMarca(nombre),
        marcaVehiculo: this.extraerVehiculo(nombre),
        condicion,
        origen: 'ALIADO_EUROCAR',
        ubicacion: ubicacionCruda || 'BODEGA EUROCAR',
        costo: precioVenta > 0 ? Math.round(precioVenta * 0.8) : 0,
        precioVenta,
        stockActual,
        esCodigoAutogenerado: esAutogenerado,
      },
    ];
  }

  private extraerMarca(descripcion: string): string {
    const desc: string = descripcion.toUpperCase();
    if (desc.includes('TYC')) return 'TYC';
    if (desc.includes('DEPO')) return 'DEPO';
    if (desc.includes('TAIWAN')) return 'TAIWÁN';
    if (desc.includes('FITAM')) return 'FITAM';
    return 'GENÉRICO';
  }

  private extraerVehiculo(descripcion: string): string {
    const desc: string = descripcion.toUpperCase();
    if (desc.includes('AUDI')) return 'AUDI';
    if (desc.includes('RENAULT')) return 'RENAULT';
    if (desc.includes('CHEVROLET')) return 'CHEVROLET';
    if (desc.includes('MAZDA')) return 'MAZDA';
    if (desc.includes('NISSAN')) return 'NISSAN';
    if (desc.includes('TOYOTA')) return 'TOYOTA';
    if (desc.includes('FORD')) return 'FORD';
    if (desc.includes('HYUNDAI')) return 'HYUNDAI';
    if (desc.includes('KIA')) return 'KIA';
    return 'MULTIMARCA';
  }
}
