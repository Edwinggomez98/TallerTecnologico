import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';
import { RegisterUser } from '../../shared';

@Injectable({
  providedIn: 'root'
})
export class UserService {
  private readonly api = inject(ApiService);

  register(user: RegisterUser): Observable<any> {
    return this.api.post('auth/register', user);
  }

  changePassword(body: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }): Observable<any> {
    return this.api.post('auth/change-password', body);
  }

  getUsers(): Observable<any[]> {
    return this.api.get('users');
  }

  getUserById(id: string): Observable<any> {
    return this.api.get(`users/${id}`);
  }
}
