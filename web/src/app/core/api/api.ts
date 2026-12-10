import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  BookingDetailDto,
  BookingListItemDto,
  BookingPage,
  BookingSort,
  ClientPage,
  ClientProfileDto,
  ClientSort,
  ClientUpsertRequest,
  CreateManualBookingRequest,
  DashboardSummaryDto,
  MoveBookingRequest,
  UpdateBookingStatusRequest,
  BookingStatus,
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
  BookingPaymentsDto,
  BookingPoliciesDto,
  MarkPaidRequest,
  PayBookingRequest,
  PaymentMethod,
  PaymentPage,
  PaymentProviderType,
  PaymentSettingsDto,
  PaymentStatus,
  PaymentsSummaryDto,
  RazorpayCheckDto,
  RazorpayVerifyRequest,
  RefundRequest,
  UpdatePaymentSettingsRequest,
  UpdatePoliciesRequest,
  UpiReferenceRequest,
  ReminderChannel,
  ReminderKind,
  ReminderLogItemDto,
  ReminderPage,
  ReminderSettingsDto,
  ReminderStatus,
  ReminderSummaryDto,
  TestEmailResultDto,
  UpdateReminderSettingsRequest,
  DemoBusinessDto,
  ThemeSettingsDto,
  ThemeSettingsUpdate,
  PackageDto,
  PackageUpsertRequest,
  ClientPackageDto,
  SellPackageRequest,
  PublicReviewPage,
  SubmitReviewRequest,
  ReviewItemDto,
  ReviewListDto,
  AnalyticsDto,
  BillingDto,
  BillingCheckoutDto,
  BillingInterval,
  VerifySubscriptionRequest,
  AdminStatsDto,
  AdminBusinessPage,
  AdminBusinessDetailDto,
  AdminUpdateBusinessRequest,
  AdminSubscriptionPage,
  SubscriptionPlan,
  SubscriptionStatus,
  Trade,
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
  getTheme(): Observable<ThemeSettingsDto> {
    return this.http.get<ThemeSettingsDto>(`${base}/settings/theme`);
  }
  /** Owner only. */
  updateTheme(body: ThemeSettingsUpdate): Observable<ThemeSettingsDto> {
    return this.http.put<ThemeSettingsDto>(`${base}/settings/theme`, body);
  }
  getHours(): Observable<HoursRangeDto[]> {
    return this.http.get<HoursRangeDto[]>(`${base}/settings/hours`);
  }
  setHours(body: UpdateBusinessHoursRequest): Observable<HoursRangeDto[]> {
    return this.http.put<HoursRangeDto[]>(`${base}/settings/hours`, body);
  }
  getPayments(): Observable<PaymentSettingsDto> {
    return this.http.get<PaymentSettingsDto>(`${base}/settings/payments`);
  }
  /** Secrets are write-only: null keeps the stored value, "" removes it. */
  updatePayments(body: UpdatePaymentSettingsRequest): Observable<PaymentSettingsDto> {
    return this.http.put<PaymentSettingsDto>(`${base}/settings/payments`, body);
  }
  checkRazorpay(): Observable<RazorpayCheckDto> {
    return this.http.post<RazorpayCheckDto>(`${base}/settings/payments/razorpay/check`, null);
  }
  getPolicies(): Observable<BookingPoliciesDto> {
    return this.http.get<BookingPoliciesDto>(`${base}/settings/policies`);
  }
  updatePolicies(body: UpdatePoliciesRequest): Observable<BookingPoliciesDto> {
    return this.http.put<BookingPoliciesDto>(`${base}/settings/policies`, body);
  }
  getReminders(): Observable<ReminderSettingsDto> {
    return this.http.get<ReminderSettingsDto>(`${base}/settings/reminders`);
  }
  /** Owner only. template null resets the wording to the neutral default. */
  updateReminders(body: UpdateReminderSettingsRequest): Observable<ReminderSettingsDto> {
    return this.http.put<ReminderSettingsDto>(`${base}/settings/reminders`, body);
  }
  /** Sends a sample reminder to the signed-in owner's email (502 `email_error` if the mail server refuses). */
  testReminderEmail(): Observable<TestEmailResultDto> {
    return this.http.post<TestEmailResultDto>(`${base}/settings/reminders/test`, null);
  }
}

/** Anonymous public booking endpoints (tenant resolved from the slug or booking reference). */
@Injectable({ providedIn: 'root' })
export class PublicApi {
  private readonly http = inject(HttpClient);

  /** Live demo businesses for /demo/:trade (empty when the server has none configured). */
  demos(): Observable<DemoBusinessDto[]> {
    return this.http.get<DemoBusinessDto[]>(`${base}/public/demos`);
  }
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
  /** Start (or retry) an online payment for the deposit or the balance. */
  pay(ref: string, body: PayBookingRequest): Observable<PublicBookingDto> {
    return this.http.post<PublicBookingDto>(`${base}/public/bookings/${encodeURIComponent(ref)}/pay`, body);
  }
  /** Customer's UPI transaction reference (UTR); the business still confirms receipt. */
  upiReference(ref: string, body: UpiReferenceRequest): Observable<PublicBookingDto> {
    return this.http.post<PublicBookingDto>(`${base}/public/bookings/${encodeURIComponent(ref)}/upi-reference`, body);
  }
  /** Razorpay Checkout success callback (server re-checks the signature with Razorpay). */
  verifyRazorpay(body: RazorpayVerifyRequest): Observable<PublicBookingDto> {
    return this.http.post<PublicBookingDto>(`${base}/public/payments/razorpay/verify`, body);
  }
}

// ---------- Dashboard (Phase 3) ----------

/** Query for GET /api/bookings. from/to are ISO instants on StartAt (to exclusive). */
export interface BookingQuery {
  from?: string | null;
  to?: string | null;
  status?: BookingStatus[];
  staffId?: string | null;
  serviceId?: string | null;
  clientId?: string | null;
  search?: string | null;
  sort?: BookingSort;
  page?: number;
  pageSize?: number;
}

export interface ClientQuery {
  search?: string | null;
  tag?: string | null;
  lastVisitFrom?: string | null;
  lastVisitTo?: string | null;
  /** Only clients with no completed visit yet (lastVisit range ignored). */
  neverVisited?: boolean | null;
  sort?: ClientSort;
  page?: number;
  pageSize?: number;
}

/** HttpParams from a flat object: skips null/undefined/'' and repeats array values (status=a&status=b). */
export function toParams(query: object): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      for (const v of value) params = params.append(key, String(v));
    } else {
      params = params.set(key, String(value));
    }
  }
  return params;
}

@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly http = inject(HttpClient);

  /** date = business-local yyyy-MM-dd (default today). */
  summary(date?: string | null, periodDays = 7): Observable<DashboardSummaryDto> {
    return this.http.get<DashboardSummaryDto>(`${base}/dashboard/summary`, { params: toParams({ date, periodDays }) });
  }
}

@Injectable({ providedIn: 'root' })
export class BookingsApi {
  private readonly http = inject(HttpClient);

  list(query: BookingQuery): Observable<BookingPage> {
    return this.http.get<BookingPage>(`${base}/bookings`, { params: toParams(query) });
  }
  get(id: string): Observable<BookingDetailDto> {
    return this.http.get<BookingDetailDto>(`${base}/bookings/${id}`);
  }
  create(body: CreateManualBookingRequest): Observable<BookingDetailDto> {
    return this.http.post<BookingDetailDto>(`${base}/bookings`, body);
  }
  setStatus(id: string, body: UpdateBookingStatusRequest): Observable<BookingListItemDto> {
    return this.http.patch<BookingListItemDto>(`${base}/bookings/${id}/status`, body);
  }
  move(id: string, body: MoveBookingRequest): Observable<BookingListItemDto> {
    return this.http.patch<BookingListItemDto>(`${base}/bookings/${id}/schedule`, body);
  }
  setNotes(id: string, notes: string | null): Observable<BookingListItemDto> {
    return this.http.patch<BookingListItemDto>(`${base}/bookings/${id}/notes`, { notes });
  }
  payments(id: string): Observable<BookingPaymentsDto> {
    return this.http.get<BookingPaymentsDto>(`${base}/bookings/${id}/payments`);
  }
}

// ---------- Payments (Phase 4) ----------

/** Query for GET /api/payments. from/to filter CreatedAt (ISO instants, to exclusive). */
export interface PaymentQuery {
  from?: string | null;
  to?: string | null;
  status?: PaymentStatus[];
  provider?: PaymentProviderType | null;
  method?: PaymentMethod | null;
  search?: string | null;
  page?: number;
  pageSize?: number;
}

@Injectable({ providedIn: 'root' })
export class PaymentsApi {
  private readonly http = inject(HttpClient);

  list(query: PaymentQuery): Observable<PaymentPage> {
    return this.http.get<PaymentPage>(`${base}/payments`, { params: toParams(query) });
  }
  /** from/to = business-local yyyy-MM-dd, inclusive (default last 7 days). */
  summary(from?: string | null, to?: string | null): Observable<PaymentsSummaryDto> {
    return this.http.get<PaymentsSummaryDto>(`${base}/payments/summary`, { params: toParams({ from, to }) });
  }
  markPaid(bookingId: string, body: MarkPaidRequest): Observable<BookingPaymentsDto> {
    return this.http.post<BookingPaymentsDto>(`${base}/payments/${bookingId}/mark-paid`, body);
  }
  refund(paymentId: string, body: RefundRequest): Observable<BookingPaymentsDto> {
    return this.http.post<BookingPaymentsDto>(`${base}/payments/${paymentId}/refund`, body);
  }
}

@Injectable({ providedIn: 'root' })
export class ClientsApi {
  private readonly http = inject(HttpClient);

  list(query: ClientQuery): Observable<ClientPage> {
    return this.http.get<ClientPage>(`${base}/clients`, { params: toParams(query) });
  }
  tags(): Observable<string[]> {
    return this.http.get<string[]>(`${base}/clients/tags`);
  }
  /** CSV of all clients matching the filters (paging ignored). */
  export(query: Omit<ClientQuery, 'sort' | 'page' | 'pageSize'>): Observable<HttpResponse<Blob>> {
    return this.http.get(`${base}/clients/export`, { params: toParams(query), responseType: 'blob', observe: 'response' });
  }
  get(id: string): Observable<ClientProfileDto> {
    return this.http.get<ClientProfileDto>(`${base}/clients/${id}`);
  }
  create(body: ClientUpsertRequest): Observable<ClientProfileDto> {
    return this.http.post<ClientProfileDto>(`${base}/clients`, body);
  }
  update(id: string, body: ClientUpsertRequest): Observable<ClientProfileDto> {
    return this.http.put<ClientProfileDto>(`${base}/clients/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${base}/clients/${id}`);
  }
}

// ---------- Reminders & notifications (Phase 5) ----------

/** Query for GET /api/reminders. Only status=scheduled is ordered soonest first (the queue); else newest first. */
export interface ReminderQuery {
  status?: ReminderStatus[];
  channel?: ReminderChannel | null;
  kind?: ReminderKind | null;
  bookingId?: string | null;
  search?: string | null;
  page?: number;
  pageSize?: number;
}

@Injectable({ providedIn: 'root' })
export class RemindersApi {
  private readonly http = inject(HttpClient);

  list(query: ReminderQuery): Observable<ReminderPage> {
    return this.http.get<ReminderPage>(`${base}/reminders`, { params: toParams(query) });
  }
  summary(): Observable<ReminderSummaryDto> {
    return this.http.get<ReminderSummaryDto>(`${base}/reminders/summary`);
  }
  /** Queue a failed message again (409 `not_failed`). */
  retry(id: string): Observable<ReminderLogItemDto> {
    return this.http.post<ReminderLogItemDto>(`${base}/reminders/${id}/retry`, null);
  }
  /** Every message for one booking. */
  forBooking(bookingId: string): Observable<ReminderLogItemDto[]> {
    return this.http.get<ReminderLogItemDto[]>(`${base}/bookings/${bookingId}/reminders`);
  }
  /** Email the client a reminder now (409 `no_email` / `not_remindable`). */
  emailBooking(bookingId: string): Observable<ReminderLogItemDto> {
    return this.http.post<ReminderLogItemDto>(`${base}/bookings/${bookingId}/reminders/email`, null);
  }
  /** Record a wa.me reminder the owner opened, for the delivery log. */
  logWhatsApp(bookingId: string, text: string): Observable<ReminderLogItemDto> {
    return this.http.post<ReminderLogItemDto>(`${base}/bookings/${bookingId}/reminders/whatsapp`, { text });
  }
}

// ---------- Phase 7 ----------

@Injectable({ providedIn: 'root' })
export class PackagesApi {
  private readonly http = inject(HttpClient);

  list(): Observable<PackageDto[]> {
    return this.http.get<PackageDto[]>(`${base}/packages`);
  }
  create(body: PackageUpsertRequest): Observable<PackageDto> {
    return this.http.post<PackageDto>(`${base}/packages`, body);
  }
  update(id: string, body: PackageUpsertRequest): Observable<PackageDto> {
    return this.http.put<PackageDto>(`${base}/packages/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${base}/packages/${id}`);
  }
  forClient(clientId: string): Observable<ClientPackageDto[]> {
    return this.http.get<ClientPackageDto[]>(`${base}/clients/${clientId}/packages`);
  }
  sell(clientId: string, body: SellPackageRequest): Observable<ClientPackageDto> {
    return this.http.post<ClientPackageDto>(`${base}/clients/${clientId}/packages`, body);
  }
  /** The client's packages that can pay for this booking. */
  optionsForBooking(bookingId: string): Observable<ClientPackageDto[]> {
    return this.http.get<ClientPackageDto[]>(`${base}/bookings/${bookingId}/package-options`);
  }
  redeem(bookingId: string, clientPackageId: string): Observable<BookingPaymentsDto> {
    return this.http.post<BookingPaymentsDto>(`${base}/bookings/${bookingId}/redeem-package`, { clientPackageId });
  }
  undoRedeem(bookingId: string): Observable<BookingPaymentsDto> {
    return this.http.delete<BookingPaymentsDto>(`${base}/bookings/${bookingId}/redeem-package`);
  }
}

export interface ReviewQuery {
  rating?: number | null;
  published?: boolean | null;
  page?: number;
  pageSize?: number;
}

@Injectable({ providedIn: 'root' })
export class ReviewsApi {
  private readonly http = inject(HttpClient);

  list(query: ReviewQuery = {}): Observable<ReviewListDto> {
    return this.http.get<ReviewListDto>(`${base}/reviews`, { params: toParams(query) });
  }
  setPublished(id: string, isPublished: boolean): Observable<ReviewItemDto> {
    return this.http.put<ReviewItemDto>(`${base}/reviews/${id}/published`, { isPublished });
  }
  /** Public: published reviews of a business. */
  forBusiness(slug: string, page = 1, pageSize = 10): Observable<PublicReviewPage> {
    return this.http.get<PublicReviewPage>(`${base}/public/b/${encodeURIComponent(slug)}/reviews`, { params: toParams({ page, pageSize }) });
  }
  /** Public: the client rates their completed booking (phone proves it's them). */
  submit(ref: string, body: SubmitReviewRequest): Observable<PublicBookingDto> {
    return this.http.post<PublicBookingDto>(`${base}/public/bookings/${encodeURIComponent(ref)}/review`, body);
  }
}

@Injectable({ providedIn: 'root' })
export class AnalyticsApi {
  private readonly http = inject(HttpClient);

  /** from/to: business-local yyyy-MM-dd (default: last 30 days). */
  get(from?: string | null, to?: string | null): Observable<AnalyticsDto> {
    return this.http.get<AnalyticsDto>(`${base}/analytics`, { params: toParams({ from, to }) });
  }
}

@Injectable({ providedIn: 'root' })
export class BillingApi {
  private readonly http = inject(HttpClient);

  get(): Observable<BillingDto> {
    return this.http.get<BillingDto>(`${base}/billing`);
  }
  subscribe(interval: BillingInterval): Observable<BillingCheckoutDto> {
    return this.http.post<BillingCheckoutDto>(`${base}/billing/subscribe`, { interval });
  }
  verify(body: VerifySubscriptionRequest): Observable<BillingDto> {
    return this.http.post<BillingDto>(`${base}/billing/verify`, body);
  }
  cancel(): Observable<BillingDto> {
    return this.http.post<BillingDto>(`${base}/billing/cancel`, {});
  }
}

export interface AdminBusinessQuery {
  search?: string | null;
  trade?: Trade | null;
  plan?: SubscriptionPlan | null;
  active?: boolean | null;
  page?: number;
  pageSize?: number;
}

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);

  stats(): Observable<AdminStatsDto> {
    return this.http.get<AdminStatsDto>(`${base}/admin/stats`);
  }
  businesses(query: AdminBusinessQuery = {}): Observable<AdminBusinessPage> {
    return this.http.get<AdminBusinessPage>(`${base}/admin/businesses`, { params: toParams(query) });
  }
  business(id: string): Observable<AdminBusinessDetailDto> {
    return this.http.get<AdminBusinessDetailDto>(`${base}/admin/businesses/${id}`);
  }
  updateBusiness(id: string, body: AdminUpdateBusinessRequest): Observable<AdminBusinessDetailDto> {
    return this.http.patch<AdminBusinessDetailDto>(`${base}/admin/businesses/${id}`, body);
  }
  subscriptions(status?: SubscriptionStatus | null, page = 1, pageSize = 25): Observable<AdminSubscriptionPage> {
    return this.http.get<AdminSubscriptionPage>(`${base}/admin/subscriptions`, { params: toParams({ status, page, pageSize }) });
  }
}
