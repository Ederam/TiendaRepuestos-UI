export class ExcelNumericUtils {
  static parse(valor: unknown): number {
    if (valor === null || valor === undefined || valor === '') {
      return 0;
    }

    if (typeof valor === 'number') {
      return Number.isFinite(valor) && valor > 0 ? valor : 0;
    }

    let str: string = String(valor)
      .trim()
      .replace(/\$/g, '')
      .replace(/\s/g, '');

    if (!str) {
      return 0;
    }

    if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(str)) {
      // Formato US: 1,250,000 o 1,250,000.50
      str = str.replace(/,/g, '');
    } else if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(str)) {
      // Formato CO/ES: 1.250.000 o 1.250.000,50
      str = str.replace(/\./g, '').replace(',', '.');
    } else if (/^\d+\.\d{1,2}$/.test(str)) {
      // Decimal con punto: 85000.00
    } else if (/^\d+,\d{1,2}$/.test(str)) {
      // Decimal con coma: 85000,50
      str = str.replace(',', '.');
    } else if (str.includes('.') && !str.includes(',')) {
      str = str.replace(/\./g, '');
    } else if (str.includes(',') && str.includes('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else if (str.includes(',')) {
      str = str.replace(/,/g, '');
    }

    const parsed: number = Number.parseFloat(str);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
}
