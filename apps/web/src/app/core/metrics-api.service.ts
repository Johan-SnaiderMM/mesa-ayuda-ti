import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './config';
import type { Metrics } from './models';

@Injectable({ providedIn: 'root' })
export class MetricsApi {
  private readonly http = inject(HttpClient);

  get(days: number): Observable<Metrics> {
    return this.http.get<Metrics>(`${API_URL}/metrics`, { params: { days } });
  }
}
