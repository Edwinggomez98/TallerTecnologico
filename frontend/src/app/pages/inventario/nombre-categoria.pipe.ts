import { Pipe, PipeTransform } from '@angular/core';
import { Categoria } from '../../shared';

@Pipe({
  name: 'nombreCategoria',
  pure: true,
  standalone: true,
})
export class NombreCategoriaPipe implements PipeTransform {
  transform(categoriaId: number | null | undefined, categorias: Categoria[]): string {
    if (categoriaId === null || categoriaId === undefined) return 'Sin categoría';
    return categorias.find((c) => c.id === categoriaId)?.nombre ?? 'Sin categoría';
  }
}