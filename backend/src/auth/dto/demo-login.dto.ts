import { IsIn } from 'class-validator';

/** Rol de la cuenta fija para el acceso rápido de demostración. */
export type DemoRole = 'admin' | 'vendedor';

export class DemoLoginDto {
  @IsIn(['admin', 'vendedor'], {
    message: 'role debe ser "admin" o "vendedor"',
  })
  role: DemoRole;
}
