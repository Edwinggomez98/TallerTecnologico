import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { Notification } from '../../shared';

@Injectable({
  providedIn: 'root'
})
export class NotificationService {
  private notificationSubject = new BehaviorSubject<Notification | null>(null);
  notification$ = this.notificationSubject.asObservable();

  show(message: string, type: 'success' | 'error' | 'info' = 'info') {
    this.notificationSubject.next({ message, type });
    setTimeout(() => this.notificationSubject.next(null), 3000);
  }
  
  success(message: string) {
    this.show(message, 'success');
  }
  
  error(message: string) {
    this.show(message, 'error');
  }
  
  info(message: string) {
    this.show(message, 'info');
  }
}
