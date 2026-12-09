import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AuthResponse,
  AvailabilityDto,
  CancelBookingRequest,
  CreatePublicBookingRequest,
  PublicBookingDto,
  PublicBusinessDto,
  RescheduleBookingRequest,
  BusinessProfileDto,
  BusinessProfileUpdate,
  CreateBusinessRequest,
  HoursRangeDto,
  LoginRequest,
  MeDto,
  RegisterRequest,
  ServiceDto,
  ServiceUpsert,
  SlugCheckResponse,
  StaffDto,
  StaffUpsert,
  UpdateBusinessHoursRequest,
} from './models';

const base = `${environment.apiBaseUrl}/api`;

/** Thin typed wrappers over the REST API (STACK-DOTNET-ANGULAR.md §5). */
@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  register(body: RegisterRequest): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${base}/auth/register`, body);
  }
  login(body: LoginRequest): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${base}/auth/login`, body);
  }
  refresh(): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${base}/auth/refresh`, null);
  }
  logout(): Observable<void> {
    return this.http.post<void>(`${base}/auth/logout`, null);
  }
  me(): Observable<MeDto> {
    return this.http.get<MeDto>(`${base}/auth/me`);
  }
}

@Injectable({ providedIn: 'root' })
export class OnboardingApi {
  private readonly http = inject(HttpClient);

  slugCheck(slug: string): Observable<SlugCheckResponse> {
    return this.http.get<SlugCheckResponse>(`${base}/onboarding/slug-check`, { params: new HttpParams().set('slug', slug) });
  }
  createBusiness(body: CreateBusinessRequest): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${base}/onboarding/business`, body);
  }
}

@Injectable({ providedIn: 'root' })
export class ServicesApi {
  private readonly http = inject(HttpClient);

  list(): Observable<ServiceDto[]> {
    return this.http.get<ServiceDto[]>(`${base}/services`);
  }
  get(id: string): Observable<ServiceDto> {
    return this.http.get<ServiceDto>(`${base}/services/${id}`);
  }
  create(body: ServiceUpsert): Observable<ServiceDto> {
    return this.http.post<ServiceDto>(`${base}/services`, body);
  }
  update(id: string, body: ServiceUpsert): Observable<ServiceDto> {
    return this.http.put<ServiceDto>(`${base}/services/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${base}/services/${id}`);
  }
  reorder(ids: string[]): Observable<void> {
    return this.http.put<void>(`${base}/services/reorder`, { ids });
  }
}

@Injectable({ providedIn: 'root' })
export class StaffApi {
  private readonly http = inject(HttpClient);

  list(): Observable<StaffDto[]> {
    return this.http.get<StaffDto[]>(`${base}/staff`);
  }
  get(id: string): Observable<StaffDto> {
    return this.http.get<StaffDto>(`${base}/staff/${id}`);
  }
  create(body: StaffUpsert): Observable<StaffDto> {
    return this.http.post<StaffDto>(`${base}/staff`, body);
  }
  update(id: string, body: StaffUpsert): Observable<StaffDto> {
    return this.http.put<StaffDto>(`${base}/staff/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${base}/staff/${id}`);
  }
  getHours(id: string): Observable<HoursRangeDto[]> {
    return this.http.get<HoursRangeDto[]>(`${base}/staff/${id}/hours`);
  }
  setHours(id: string, ranges: HoursRangeDto[]): Observable<HoursRangeDto[]> {
    return this.http.put<HoursRangeDto[]>(`${base}/staff/${id}/hours`, { ranges });
  }
}

@Injectable({ providedIn: 'root' })
export class SettingsApi {
  private readonly http = inject(HttpClient);

  getProfile(): Observable<BusinessProfileDto> {
    return this.http.get<BusinessProfileDto>(`${base}/settings/profile`);
  }
  updateProfile(body: BusinessProfileUpdate): Observable<BusinessProfileDto> {
    return this.http.put<BusinessProfileDto>(`${base}/settings/profile`, body);
  }
  getHours(): Observable<HoursRangeDto[]> {
    return this.http.get<HoursRangeDto[]>(`${base}/settings/hours`);
  }
  setHours(body: UpdateBusinessHoursRequest): Observable<HoursRangeDto[]> {
    return this.http.put<HoursRangeDto[]>(`${base}/settings/hours`, body);
  }
}

/** Anonymous public booking endpoints (tenant resolved from the slug or booking reference). */
@Injectable({ providedIn: 'root' })
export class PublicApi {
  private readonly http = inject(HttpClient);

  business(slug: string): Observable<PublicBusinessDto> {
    return this.http.get<PublicBusinessDto>(`${base}/public/b/${encodeURIComponent(slug)}`);
  }
  /** Free start times for a service on a business-local date (yyyy-MM-dd). No staffId = any available. */
  availability(slug: string, serviceId: string, date: string, staffId?: string | null, rescheduleRef?: string | null): Observable<AvailabilityDto> {
    let params = new HttpParams().append('serviceIds', serviceId).set('date', date);
    if (staffId) params = params.set('staffId', staffId);
    // Rescheduling: the booking being moved doesn't block its own neighbourhood.
    if (rescheduleRef) params = params.set('rescheduleRef', rescheduleRef);
    return this.http.get<AvailabilityDto>(`${base}/public/b/${encodeURIComponent(slug)}/availability`, { params });
  }
  createBooking(slug: string, body: CreatePublicBookingRequest): Observable<PublicBookingDto> {
    return this.http.post<PublicBookingDto>(`${base}/public/b/${encodeURIComponent(slug)}/bookings`, body);
  }
  booking(ref: string): Observable<PublicBookingDto> {
    return this.http.get<PublicBookingDto>(`${base}/public/bookings/${encodeURIComponent(ref)}`);
  }
  cancel(ref: string, body: CancelBookingRequest): Observable<PublicBookingDto> {
    return this.http.post<PublicBookingDto>(`${base}/public/bookings/${encodeURIComponent(ref)}/cancel`, body);
  }
  reschedule(ref: string, body: RescheduleBookingRequest): Observable<PublicBookingDto> {
    return this.http.post<PublicBookingDto>(`${base}/public/bookings/${encodeURIComponent(ref)}/reschedule`, body);
  }
}
