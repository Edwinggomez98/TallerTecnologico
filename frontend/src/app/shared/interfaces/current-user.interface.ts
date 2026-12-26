import { RoleType } from '../constants/roles.constant';

export interface CurrentUser {
  id: string;
  username: string;
  nombreCompleto: string;
  rol: RoleType;
  activo: boolean;
  createdAt?: string;
}