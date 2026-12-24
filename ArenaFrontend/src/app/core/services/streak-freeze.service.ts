import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface StreakFreezeStatus {
  weeklyAllowance: number;
  freezesLeft: number;
  freezeAvailable: boolean;
  frozenToday: boolean;
  frozenDates: string[];
  allFrozenDates: string[];
}

@Injectable({ providedIn: 'root' })
export class StreakFreezeService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/streak-freeze`;

  getStatus(): Observable<StreakFreezeStatus> {
    return this.http.get<StreakFreezeStatus>(`${this.base}/status`);
  }

  useFreeze(): Observable<StreakFreezeStatus> {
    return this.http.post<StreakFreezeStatus>(`${this.base}/use`, {});
  }
}
