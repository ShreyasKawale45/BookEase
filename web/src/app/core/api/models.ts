/**
 * API DTOs (BookEase API v1).
 *
 * Generated from the API's Swagger by NSwag (`npm run gen:api` → api.generated.ts) and re-exported here
 * under the names the app uses, so frontend and backend can't drift: change the API, regenerate, and
 * `ng build` flags every mismatch. Do not hand-edit api.generated.ts.
 */
import type * as Api from './api.generated';
import type { ThemeAppearance, TradeId } from '../../themes/types';

export type Trade = Api.Trade;
export type DepositType = Api.DepositType;

// ---------- Auth ----------
export type RegisterRequest = Api.AuthController_RegisterRequest;
export type LoginRequest = Api.AuthController_LoginRequest;
export type BusinessSummaryDto = Api.BusinessSummaryDto;
export type MeDto = Api.MeDto;
export type AuthResponse = Api.AuthResponse;

// ---------- Hours ----------
/** weekday: 0 = Sunday … 6 = Saturday; start/end "HH:mm". A closed day has no ranges. */
export type HoursRangeDto = Api.HoursRangeDto;

// ---------- Onboarding ----------
export type SlugCheckResponse = Api.SlugCheckDto;
export type OnboardingServiceInput = Api.ServicePresetInput;
export type CreateBusinessRequest = Api.CreateBusinessCommand;

// ---------- Services ----------
export type ServiceDto = Api.ServiceDto;
export type ServiceUpsert = Api.ServiceUpsertRequest;

// ---------- Staff ----------
export type StaffDto = Api.StaffDto;
export type StaffUpsert = Api.StaffUpsertRequest;

// ---------- Settings ----------
export type BusinessProfileDto = Api.BusinessProfileDto;
/** Owner theme overrides. appearance: 'auto' | 'light' | 'dark'. Null colour = the trade theme's own. */
export type ThemeSettingsDto = Omit<Api.ThemeSettingsDto, 'appearance'> & { appearance: ThemeAppearance };
export type ThemeSettingsUpdate = { primary: string | null; accent: string | null; appearance: ThemeAppearance };
/** A live demo business for /demo/:trade. */
export type DemoBusinessDto = Api.DemoBusinessDto;
export type BusinessProfileUpdate = Api.UpdateProfileCommand;
export type UpdateBusinessHoursRequest = Api.SetBusinessHoursCommand;

// ---------- Public booking (anonymous, tenant resolved from slug / reference) ----------
export type BookingStatus = Api.BookingStatus;
export type PaymentStatusSummary = Api.PaymentStatusSummary;
export type BookingRulesDto = Api.BookingRulesDto;
export type PublicServiceDto = Api.PublicServiceDto;
export type PublicStaffDto = Api.PublicStaffDto;
export type PublicBusinessDto = Api.PublicBusinessDto;
/** time = business-local "HH:mm"; startAt = ISO instant with offset; staffIds = who is free then. */
export type SlotDto = Api.SlotDto;
export type AvailabilityDto = Api.AvailabilityDto;
export type BookingClientInput = Api.BookingClientInput;
/** `website` is a honeypot: always send null/empty from real users. */
export type CreatePublicBookingRequest = Api.CreatePublicBookingRequest;
export type PublicBookingBusinessDto = Api.PublicBookingBusinessDto;
export type PublicBookingDto = Api.PublicBookingDto;
export type CancelBookingRequest = Api.CancelBookingRequest;
export type RescheduleBookingRequest = Api.RescheduleBookingRequest;

// ---------- Dashboard (Phase 3) ----------
export type BookingSource = Api.BookingSource;
export type BookingSort = Api.BookingSort;
export type ClientSort = Api.ClientSort;
/** One booking row (table, calendar, timeline). Instants are ISO strings with offset. */
export type BookingListItemDto = Api.BookingListItemDto;
export type BookingEventDto = Api.BookingEventDto;
export type BookingDetailDto = Api.BookingDetailDto;
export type BookingPage = Api.PagedResultOfBookingListItemDto;
export type NewClientInput = Api.NewClientInput;
export type CreateManualBookingRequest = Api.CreateManualBookingRequest;
export type UpdateBookingStatusRequest = Api.UpdateBookingStatusRequest;
export type MoveBookingRequest = Api.MoveBookingRequest;
export type UpdateBookingNotesRequest = Api.UpdateBookingNotesRequest;
export type StatDto = Api.StatDto;
export type TodayDto = Api.TodayDto;
export type DashboardStatsDto = Api.DashboardStatsDto;
export type DashboardSummaryDto = Api.DashboardSummaryDto;
export type ClientListItemDto = Api.ClientListItemDto;
export type ClientPage = Api.PagedResultOfClientListItemDto;
export type ClientStatsDto = Api.ClientStatsDto;
export type ClientProfileDto = Api.ClientProfileDto;
export type ClientUpsertRequest = Api.ClientUpsertRequest;

// ---------- Payments (Phase 4) ----------
export type PaymentMethod = Api.PaymentMethod;
export type PaymentOption = Api.PaymentOption;
export type PaymentProviderType = Api.PaymentProviderType;
export type PaymentStatus = Api.PaymentStatus;
export type PaymentChoice = Api.PaymentChoice;
export type PublicPaymentOptionsDto = Api.PublicPaymentOptionsDto;
export type PublicPaymentDto = Api.PublicPaymentDto;
export type PaymentInstructionsDto = Api.PaymentInstructionsDto;
export type RazorpayCheckoutDto = Api.RazorpayCheckoutDto;
export type UpiInstructionsDto = Api.UpiInstructionsDto;
export type PayBookingRequest = Api.PayBookingRequest;
export type RazorpayVerifyRequest = Api.RazorpayVerifyRequest;
export type UpiReferenceRequest = Api.UpiReferenceRequest;
export type PaymentListItemDto = Api.PaymentListItemDto;
export type PaymentPage = Api.PagedResultOfPaymentListItemDto;
export type MethodTotalDto = Api.MethodTotalDto;
export type DailyTotalDto = Api.DailyTotalDto;
export type BookingDueDto = Api.BookingDueDto;
export type PaymentsSummaryDto = Api.PaymentsSummaryDto;
export type BookingPaymentsDto = Api.BookingPaymentsDto;
export type MarkPaidRequest = Api.MarkPaidRequest;
export type RefundRequest = Api.RefundRequest;
export type PaymentSettingsDto = Api.PaymentSettingsDto;
/** Secrets: null = keep the stored value, "" = remove it. */
export type UpdatePaymentSettingsRequest = Api.UpdatePaymentSettingsCommand;
export type RazorpayCheckDto = Api.RazorpayCheckDto;
export type BookingPoliciesDto = Api.BookingPoliciesDto;
export type UpdatePoliciesRequest = Api.UpdatePoliciesCommand;

// ---------- Reminders & notifications (Phase 5) ----------
export type ReminderKind = Api.ReminderKind;
export type ReminderChannel = Api.ReminderChannel;
export type ReminderStatus = Api.ReminderStatus;
/** mode "smtp" = really sent; "pickup" = no mail server, saved as .eml files in pickupDirectory. */
export type EmailDeliveryInfo = Api.EmailDeliveryInfo;
export type ReminderSettingsDto = Api.ReminderSettingsDto;
/** template null = reset to the neutral default wording. */
export type UpdateReminderSettingsRequest = Api.UpdateReminderSettingsCommand;
export type TestEmailResultDto = Api.TestEmailResultDto;
export type ReminderLogItemDto = Api.ReminderLogItemDto;
export type ReminderPage = Api.PagedResultOfReminderLogItemDto;
export type ReminderSummaryDto = Api.ReminderSummaryDto;
export type WhatsAppReminderRequest = Api.WhatsAppReminderRequest;

// ---------- Packages & reviews (Phase 7) ----------
export type PackageDto = Api.PackageDto;
export type PackageUpsertRequest = Api.PackageUpsertRequest;
/** status: 'active' | 'used_up' | 'expired'. */
export type ClientPackageDto = Api.ClientPackageDto;
export type PackageRedemptionDto = Api.PackageRedemptionDto;
/** method: cash | upi | card | other (money taken by the owner). */
export type SellPackageRequest = Api.SellPackageRequest;
export type RedeemPackageRequest = Api.RedeemPackageRequest;
export type PublicReviewDto = Api.PublicReviewDto;
export type PublicReviewPage = Api.PagedResultOfPublicReviewDto;
/** breakdown[i] = number of (i+1)-star reviews. */
export type ReviewSummaryDto = Api.ReviewSummaryDto;
export type PublicBookingReviewDto = Api.PublicBookingReviewDto;
export type SubmitReviewRequest = Api.SubmitReviewRequest;
export type ReviewItemDto = Api.ReviewItemDto;
export type ReviewListDto = Api.ReviewListDto;
// ---------- Analytics (Phase 7) ----------
export type AnalyticsDto = Api.AnalyticsDto;
export type AnalyticsTotalsDto = Api.AnalyticsTotalsDto;
export type AnalyticsDayDto = Api.AnalyticsDayDto;
export type AnalyticsSliceDto = Api.AnalyticsSliceDto;
// ---------- Billing (BookEase Pro) ----------
export type SubscriptionPlan = Api.SubscriptionPlan;
export type BillingInterval = Api.BillingInterval;
export type SubscriptionStatus = Api.SubscriptionStatus;
export type PlanUsageDto = Api.PlanUsageDto;
export type SubscriptionDto = Api.SubscriptionDto;
/** onlineUpgradeAvailable: the platform's Razorpay plans are configured, so Upgrade can take payment. */
export type BillingDto = Api.BillingDto;
export type BillingCheckoutDto = Api.BillingCheckoutDto;
export type VerifySubscriptionRequest = Api.VerifySubscriptionRequest;
// ---------- Super admin ----------
export type AdminStatsDto = Api.AdminStatsDto;
export type AdminBusinessItemDto = Api.AdminBusinessItemDto;
export type AdminBusinessPage = Api.PagedResultOfAdminBusinessItemDto;
export type AdminBusinessDetailDto = Api.AdminBusinessDetailDto;
export type AdminUpdateBusinessRequest = Api.AdminUpdateBusinessRequest;
export type AdminSubscriptionItemDto = Api.AdminSubscriptionItemDto;
export type AdminSubscriptionPage = Api.PagedResultOfAdminSubscriptionItemDto;

// Compile-time guard: the API's trade enum and the theme registry must list the same trades.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const TRADES_MATCH_API: Same<Trade, TradeId> = true;

// ---------- Errors ----------
/** RFC 7807 ProblemDetails (+ ValidationProblemDetails.errors). */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: Record<string, string[]>;
  [key: string]: unknown;
}
