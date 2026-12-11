import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SettingsApi } from '../../../core/api/api';
import { BookingPoliciesDto, PaymentSettingsDto, RazorpayCheckDto } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { METHOD_META, ONLINE_METHODS } from '../../../core/util/payments';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';

const UPI_ID = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
const KEY_ID = /^rzp_(test|live)_[A-Za-z0-9]{8,32}$/;
const STEPS = [5, 10, 15, 20, 30, 60];
const INLINE_KEYS = ['onlineMethods', 'acceptCod', 'requireDeposit'];

/** /app/settings/payments — how customers pay (methods, UPI ID, Razorpay keys) and booking policies. */
@Component({
  selector: 'be-payment-settings',
  imports: [ReactiveFormsModule, Button, Chip, Field, Icon, VocabPipe],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    @if (loading()) {
      <div class="space-y-4">
        <div class="card h-80 animate-pulse"></div>
        <div class="card h-64 animate-pulse"></div>
      </div>
    } @else {
      <!-- How customers pay -->
      <form class="card grid gap-6 p-5 sm:p-7" [formGroup]="pay" (ngSubmit)="savePayments()" novalidate>
        <div>
          <h2 class="font-display text-lg font-bold">How customers pay</h2>
          <p class="text-sm text-muted">Shown on your booking page. Pay at venue needs no setup.</p>
        </div>

        <div class="grid gap-3">
          <div class="flex items-center justify-between gap-4 rounded-theme-sm border border-border px-4 py-3">
            <span class="flex items-center gap-3">
              <span class="grid size-9 place-items-center rounded-full bg-primary/10 text-primary-ink"><be-icon name="banknote" [size]="17" /></span>
              <span>
                <span id="pm-cod" class="block text-sm font-semibold">Pay at venue</span>
                <span class="block text-xs text-muted">Book now, pay when they arrive. You tap “Mark paid”.</span>
              </span>
            </span>
            <button type="button" role="switch" class="switch" aria-labelledby="pm-cod" [attr.aria-checked]="pay.controls.acceptCod.value" [disabled]="!owner()" (click)="toggle('acceptCod')"></button>
          </div>
          @if (fieldError('acceptCod'); as e) {
            <p class="-mt-1 text-xs font-medium text-rose-600" role="alert">{{ e }}</p>
          }

          <fieldset class="rounded-theme-sm border border-border px-4 py-3">
            <legend class="px-1 text-xs font-semibold text-muted">Online</legend>
            <div class="grid gap-2 sm:grid-cols-2">
              @for (m of online; track m) {
                @let ctl = pay.controls[m];
                @let needsGateway = m !== 'upi' && !gatewayReady();
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="flex items-center gap-2.5">
                    <!-- Unavailable methods: dim the icon only, so the text stays readable. -->
                    <be-icon [name]="meta[m].icon" [size]="17" [class]="needsGateway && !ctl.value ? 'text-muted' : 'text-primary-ink'" />
                    <span>
                      <span [id]="'pm-' + m" class="block text-sm font-semibold">{{ meta[m].label }}</span>
                      <span class="block text-[11px] text-muted">{{ m === 'upi' && !gatewayReady() ? 'To your UPI ID, you confirm receipt' : needsGateway ? 'Needs Razorpay' : 'Via Razorpay' }}</span>
                    </span>
                  </span>
                  <button type="button" role="switch" class="switch" [attr.aria-labelledby]="'pm-' + m" [attr.aria-checked]="ctl.value" [disabled]="!owner()" (click)="toggle(m)"></button>
                </div>
              }
            </div>
            @if (fieldError('onlineMethods'); as e) {
              <p class="mt-2 text-xs font-medium text-rose-600" role="alert">{{ e }}</p>
            }
            <p class="mt-2 text-[11px] text-muted">Cards, netbanking and wallets go through Razorpay (UPI too, when connected — payments then confirm automatically).</p>
          </fieldset>

          <div class="flex items-center justify-between gap-4 rounded-theme-sm border border-border px-4 py-3">
            <span>
              <span id="pm-dep" class="block text-sm font-semibold">Require a deposit</span>
              <span class="block text-xs text-muted">For {{ 'service' | vocab: 'plural' : 'lower' }} with a deposit, customers must pay it online to book.</span>
            </span>
            <button type="button" role="switch" class="switch" aria-labelledby="pm-dep" [attr.aria-checked]="pay.controls.requireDeposit.value" [disabled]="!owner()" (click)="toggle('requireDeposit')"></button>
          </div>
          @if (fieldError('requireDeposit'); as e) {
            <p class="-mt-1 text-xs font-medium text-rose-600" role="alert">{{ e }}</p>
          }
        </div>

        <be-field label="Your UPI ID" for="pm-upi" [optional]="true" hint="Customers can pay straight to it (QR / UPI app). Without Razorpay you confirm each payment." [control]="pay.controls.upiId" [messages]="{ pattern: 'Enter a UPI ID like name@bank' }">
          <input id="pm-upi" class="input font-mono" formControlName="upiId" placeholder="yourname@okaxis" autocomplete="off" />
        </be-field>

        <!-- Razorpay -->
        <section class="grid gap-4 rounded-theme border border-border p-4 sm:p-5">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="mr-auto font-display text-base font-bold">Razorpay</h3>
            @if (settings()?.razorpayMode; as mode) {
              <be-chip [tone]="mode === 'live' ? 'success' : 'warning'">{{ mode === 'live' ? 'Live mode' : 'Test mode' }}</be-chip>
            } @else {
              <be-chip>Not connected</be-chip>
            }
          </div>
          <p class="-mt-2 text-xs text-muted">
            Find these in Razorpay Dashboard → Account &amp; Settings → API keys. Secrets are encrypted and never shown again.
          </p>
          <be-field label="Key ID" for="pm-kid" [optional]="true" [control]="pay.controls.razorpayKeyId" [messages]="{ pattern: 'Looks like rzp_test_XXXXXXXXXXXXXX' }">
            <input id="pm-kid" class="input font-mono" formControlName="razorpayKeyId" placeholder="rzp_test_…" autocomplete="off" spellcheck="false" />
          </be-field>
          @for (s of secrets; track s.key) {
            @let isSet = secretSet(s.key);
            <be-field [label]="s.label" [for]="'pm-' + s.key" [optional]="true" [hint]="s.hint" [control]="pay.controls[s.key]">
              <div class="flex gap-2">
                <input
                  [id]="'pm-' + s.key"
                  class="input flex-1 font-mono"
                  type="password"
                  [formControlName]="s.key"
                  [placeholder]="removing()[s.key] ? 'Will be removed when you save' : isSet ? '•••••••• saved — type to replace' : 'Paste secret'"
                  autocomplete="new-password"
                  spellcheck="false"
                />
                @if (isSet && owner()) {
                  <button type="button" beBtn variant="ghost" [class.!text-rose-600]="!removing()[s.key]" (click)="toggleRemove(s.key)">
                    {{ removing()[s.key] ? 'Undo' : 'Remove' }}
                  </button>
                }
              </div>
            </be-field>
          }
          <div>
            <span class="label">Webhook URL</span>
            <div class="flex gap-2">
              <input class="input flex-1 font-mono text-xs" [value]="settings()?.webhookUrl ?? ''" readonly aria-label="Webhook URL" />
              <button type="button" beBtn variant="outline" (click)="copyWebhook()"><be-icon name="copy" [size]="15" /> Copy</button>
            </div>
            <p class="mt-1.5 text-[11px] text-muted">
              Razorpay Dashboard → Webhooks → Add: this URL, the same secret as above, events <span class="font-mono">payment.captured</span>, <span class="font-mono">payment.failed</span>, <span class="font-mono">order.paid</span>, <span class="font-mono">refund.processed</span>.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <button type="button" beBtn variant="outline" size="sm" [disabled]="!settings()?.razorpayKeySecretSet || pay.dirty" [loading]="checking()" (click)="check()">
              <be-icon name="refresh-cw" [size]="15" /> Check connection
            </button>
            @if (pay.dirty && settings()?.razorpayKeySecretSet) {
              <span class="text-xs text-muted">Save first to check the new keys.</span>
            }
            @if (checkResult(); as r) {
              <span class="flex items-center gap-1.5 text-sm font-medium" [class]="r.ok ? 'text-emerald-700' : 'text-rose-600'" role="status">
                <be-icon [name]="r.ok ? 'check-circle' : 'alert-circle'" [size]="16" /> {{ r.message }}
              </span>
            }
          </div>
        </section>

        @if (owner()) {
          <div class="flex justify-end gap-2 border-t border-border pt-5">
            <button type="button" beBtn variant="ghost" (click)="resetPayments()" [disabled]="!payDirty()">Discard</button>
            <button type="submit" beBtn [loading]="savingPay()" [disabled]="!payDirty()">Save payment settings</button>
          </div>
        } @else {
          <p class="border-t border-border pt-4 text-xs text-muted">Only the owner can change payment settings.</p>
        }
      </form>

      <!-- Policies -->
      <form class="card mt-6 grid gap-5 p-5 sm:grid-cols-2 sm:p-7" [formGroup]="policy" (ngSubmit)="savePolicies()" novalidate>
        <div class="sm:col-span-2">
          <h2 class="font-display text-lg font-bold">Booking &amp; cancellation policy</h2>
          <p class="text-sm text-muted">Applies to online {{ 'booking' | vocab: 'plural' : 'lower' }}.</p>
        </div>

        <be-field label="Free cancellation up to" for="po-fc" hint="Hours before the start. Customers can cancel or reschedule online until then." [control]="policy.controls.freeCancellationHours" [messages]="{ min: '0 or more', max: 'At most 720 hours' }">
          <div class="relative"><input id="po-fc" class="input !pr-14" type="number" inputmode="numeric" formControlName="freeCancellationHours" /><span class="suffix">hours</span></div>
        </be-field>
        <be-field label="Hold time while paying" for="po-hold" hint="An unpaid online booking keeps its slot this long." [control]="policy.controls.paymentHoldMinutes" [messages]="{ min: 'At least 5 minutes', max: 'At most 60 minutes' }">
          <div class="relative"><input id="po-hold" class="input !pr-16" type="number" inputmode="numeric" formControlName="paymentHoldMinutes" /><span class="suffix">minutes</span></div>
        </be-field>

        @for (t of toggles; track t.key) {
          <div class="flex items-center justify-between gap-4 rounded-theme-sm border border-border px-4 py-3 sm:col-span-2" [class.opacity-60]="t.key === 'keepDepositOnCancel' && !policy.controls.autoRefundOnCancel.value">
            <span>
              <span [id]="'po-' + t.key" class="block text-sm font-semibold">{{ t.label }}</span>
              <span class="block text-xs text-muted">{{ t.hint }}</span>
            </span>
            <button type="button" role="switch" class="switch" [attr.aria-labelledby]="'po-' + t.key" [attr.aria-checked]="policy.controls[t.key].value" [disabled]="!owner()" (click)="togglePolicy(t.key)"></button>
          </div>
        }

        <be-field label="Minimum notice" for="po-lead" hint="How soon before the start people can book." [control]="policy.controls.leadTimeMinutes" [messages]="{ min: '0 or more', max: 'At most 7 days' }">
          <div class="relative"><input id="po-lead" class="input !pr-16" type="number" inputmode="numeric" formControlName="leadTimeMinutes" /><span class="suffix">minutes</span></div>
        </be-field>
        <be-field label="Book up to" for="po-adv" hint="How far ahead people can book." [control]="policy.controls.maxAdvanceDays" [messages]="{ min: 'At least 1 day', max: 'At most 365 days' }">
          <div class="relative"><input id="po-adv" class="input !pr-12" type="number" inputmode="numeric" formControlName="maxAdvanceDays" /><span class="suffix">days</span></div>
        </be-field>
        <be-field label="Start times every" for="po-step" [control]="policy.controls.slotStepMinutes">
          <select id="po-step" class="input" formControlName="slotStepMinutes">
            @for (s of steps; track s) {
              <option [ngValue]="s">{{ s }} minutes</option>
            }
          </select>
        </be-field>

        @if (owner()) {
          <div class="flex justify-end gap-2 border-t border-border pt-5 sm:col-span-2">
            <button type="button" beBtn variant="ghost" (click)="resetPolicies()" [disabled]="policy.pristine">Discard</button>
            <button type="submit" beBtn [loading]="savingPolicy()" [disabled]="policy.pristine">Save policy</button>
          </div>
        }
      </form>
    }
  `,
  styles: `
    .suffix {
      position: absolute;
      top: 50%;
      right: 0.9rem;
      transform: translateY(-50%);
      font-size: 0.75rem;
      color: var(--muted);
      pointer-events: none;
    }
  `,
})
export class PaymentSettingsPage {
  private readonly api = inject(SettingsApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly owner = inject(AuthService).isOwner;

  protected readonly meta = METHOD_META;
  protected readonly online = ONLINE_METHODS as readonly ('upi' | 'card' | 'netbanking' | 'wallet')[];
  protected readonly steps = STEPS;
  protected readonly secrets = [
    { key: 'razorpayKeySecret' as const, label: 'Key Secret', hint: 'Pairs with the Key ID.' },
    { key: 'razorpayWebhookSecret' as const, label: 'Webhook secret', hint: 'The secret you set on the webhook below. Payments confirm reliably only with it.' },
  ];
  protected readonly toggles = [
    { key: 'autoConfirm' as const, label: 'Confirm bookings automatically', hint: 'Off: new online bookings wait for you to confirm.' },
    { key: 'autoRefundOnCancel' as const, label: 'Refund online payments on free cancellation', hint: 'When a customer cancels in time, card/UPI payments made through Razorpay are refunded automatically.' },
    { key: 'keepDepositOnCancel' as const, label: 'Keep the deposit', hint: 'Deposits are non-refundable: only the rest is refunded.' },
  ];

  protected readonly loading = signal(true);
  protected readonly savingPay = signal(false);
  protected readonly savingPolicy = signal(false);
  protected readonly checking = signal(false);
  protected readonly settings = signal<PaymentSettingsDto | null>(null);
  protected readonly policies = signal<BookingPoliciesDto | null>(null);
  protected readonly checkResult = signal<RazorpayCheckDto | null>(null);
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected readonly removing = signal<Record<string, boolean>>({});

  protected readonly pay = this.fb.group({
    acceptCod: [true],
    requireDeposit: [false],
    upi: [false],
    card: [false],
    netbanking: [false],
    wallet: [false],
    upiId: ['', [Validators.pattern(UPI_ID), Validators.maxLength(300)]],
    razorpayKeyId: ['', [Validators.pattern(KEY_ID)]],
    razorpayKeySecret: ['', [Validators.maxLength(200)]],
    razorpayWebhookSecret: ['', [Validators.maxLength(200)]],
  });

  protected readonly policy = this.fb.group({
    freeCancellationHours: [24, [Validators.required, Validators.min(0), Validators.max(720)]],
    paymentHoldMinutes: [10, [Validators.required, Validators.min(5), Validators.max(60)]],
    autoConfirm: [true],
    autoRefundOnCancel: [true],
    keepDepositOnCancel: [false],
    leadTimeMinutes: [60, [Validators.required, Validators.min(0), Validators.max(10080)]],
    maxAdvanceDays: [60, [Validators.required, Validators.min(1), Validators.max(365)]],
    slotStepMinutes: [15, [Validators.required]],
  });

  private readonly payValue = toSignal(this.pay.valueChanges, { initialValue: this.pay.getRawValue() });
  /** Razorpay usable after saving: key id present and a secret stored or being entered (and not removed). */
  protected readonly gatewayReady = computed(() => {
    const v = this.payValue();
    const hasSecret = (!!this.settings()?.razorpayKeySecretSet && !this.removing()['razorpayKeySecret']) || !!v.razorpayKeySecret;
    return !!v.razorpayKeyId && hasSecret;
  });
  protected readonly payDirty = computed(() => {
    this.payValue();
    return this.pay.dirty || Object.values(this.removing()).some(Boolean);
  });

  constructor() {
    this.api.getPayments().subscribe({
      next: (s) => {
        this.settings.set(s);
        this.resetPayments();
        this.api.getPolicies().subscribe({
          next: (p) => {
            this.policies.set(p);
            this.resetPolicies();
            this.loading.set(false);
          },
          error: (err) => this.fail(err),
        });
      },
      error: (err) => this.fail(err),
    });
  }

  private fail(err: unknown): void {
    this.toast.error(problemMessage(parseProblem(err)));
    this.loading.set(false);
  }

  protected fieldError(key: string): string | null {
    return this.serverErrors()[key] ?? null;
  }

  protected secretSet(key: 'razorpayKeySecret' | 'razorpayWebhookSecret'): boolean {
    const s = this.settings();
    return key === 'razorpayKeySecret' ? !!s?.razorpayKeySecretSet : !!s?.razorpayWebhookSecretSet;
  }

  protected toggle(key: 'acceptCod' | 'requireDeposit' | 'upi' | 'card' | 'netbanking' | 'wallet'): void {
    const c = this.pay.controls[key];
    c.setValue(!c.value);
    c.markAsDirty();
    this.serverErrors.set({});
  }

  protected togglePolicy(key: 'autoConfirm' | 'autoRefundOnCancel' | 'keepDepositOnCancel'): void {
    const c = this.policy.controls[key];
    c.setValue(!c.value);
    c.markAsDirty();
  }

  protected toggleRemove(key: string): void {
    this.removing.update((r) => ({ ...r, [key]: !r[key] }));
    this.pay.controls[key as 'razorpayKeySecret'].setValue('');
  }

  protected resetPayments(): void {
    const s = this.settings();
    if (!s) return;
    this.pay.reset({
      acceptCod: s.acceptCod,
      requireDeposit: s.requireDeposit,
      upi: s.onlineMethods.includes('upi'),
      card: s.onlineMethods.includes('card'),
      netbanking: s.onlineMethods.includes('netbanking'),
      wallet: s.onlineMethods.includes('wallet'),
      upiId: s.upiId ?? '',
      razorpayKeyId: s.razorpayKeyId ?? '',
      razorpayKeySecret: '',
      razorpayWebhookSecret: '',
    });
    this.removing.set({});
    this.serverErrors.set({});
    if (!this.owner()) this.pay.disable();
  }

  protected resetPolicies(): void {
    const p = this.policies();
    if (!p) return;
    this.policy.reset({ ...p });
    if (!this.owner()) this.policy.disable();
  }

  protected savePayments(): void {
    this.pay.markAllAsTouched();
    if (this.pay.invalid || this.savingPay()) return;
    const v = this.pay.getRawValue();
    const secret = (key: 'razorpayKeySecret' | 'razorpayWebhookSecret'): string | null =>
      this.removing()[key] ? '' : v[key].trim() ? v[key].trim() : null; // null = keep stored value
    this.savingPay.set(true);
    this.serverErrors.set({});
    this.api
      .updatePayments({
        acceptCod: v.acceptCod,
        requireDeposit: v.requireDeposit,
        onlineMethods: this.online.filter((m) => v[m]),
        upiId: v.upiId.trim() || null,
        razorpayKeyId: v.razorpayKeyId.trim() || null,
        razorpayKeySecret: secret('razorpayKeySecret'),
        razorpayWebhookSecret: secret('razorpayWebhookSecret'),
      })
      .subscribe({
        next: (s) => {
          this.savingPay.set(false);
          this.settings.set(s);
          this.checkResult.set(null);
          this.resetPayments();
          this.toast.success('Payment settings saved');
        },
        error: (err) => {
          this.savingPay.set(false);
          const p = parseProblem(err);
          this.serverErrors.set(p.fieldErrors);
          applyFieldErrors(this.pay, p.fieldErrors);
          // Keys shown inline next to a switch or as a control error; anything else goes to a toast.
          const other = Object.entries(p.fieldErrors).filter(([k]) => !INLINE_KEYS.includes(k) && !this.pay.get(k));
          if (!Object.keys(p.fieldErrors).length) this.toast.error(problemMessage(p));
          else if (other.length) this.toast.error(other[0][1]);
        },
      });
  }

  protected savePolicies(): void {
    this.policy.markAllAsTouched();
    if (this.policy.invalid || this.savingPolicy()) return;
    const v = this.policy.getRawValue();
    this.savingPolicy.set(true);
    this.api.updatePolicies({ ...v, slotStepMinutes: Number(v.slotStepMinutes) }).subscribe({
      next: (p) => {
        this.savingPolicy.set(false);
        this.policies.set(p);
        this.resetPolicies();
        this.toast.success('Policy saved');
      },
      error: (err) => {
        this.savingPolicy.set(false);
        const p = parseProblem(err);
        const unmatched = applyFieldErrors(this.policy, p.fieldErrors);
        if (!Object.keys(p.fieldErrors).length) this.toast.error(problemMessage(p));
        else if (unmatched.length) this.toast.error(unmatched[0]);
      },
    });
  }

  protected check(): void {
    this.checking.set(true);
    this.checkResult.set(null);
    this.api.checkRazorpay().subscribe({
      next: (r) => {
        this.checking.set(false);
        this.checkResult.set(r);
      },
      error: (err) => {
        this.checking.set(false);
        this.checkResult.set({ ok: false, message: problemMessage(parseProblem(err)) });
      },
    });
  }

  protected async copyWebhook(): Promise<void> {
    const url = this.settings()?.webhookUrl ?? '';
    try {
      await navigator.clipboard.writeText(url);
      this.toast.success('Webhook URL copied');
    } catch {
      this.toast.info(url);
    }
  }
}
