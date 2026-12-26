import { Pipe, PipeTransform } from '@angular/core';
import { Producto } from '../../shared';

@Pipe({
  name: 'esStockBajo',
  pure: true,
  standalone: true,
})
export class EsStockBajoPipe implements PipeTransform {
  transform(producto: Producto): boolean {
    return producto.stockActual <= producto.stockMinimo;
  }
}