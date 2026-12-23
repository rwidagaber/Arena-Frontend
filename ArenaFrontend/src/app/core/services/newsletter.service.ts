import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class NewsletterService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/newsletter`;

  subscribe(email: string): Observable<void> {
    return this.http.post<void>(`${this.base}/subscribe`, { email });
  }
}
