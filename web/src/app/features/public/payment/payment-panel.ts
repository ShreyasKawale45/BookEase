import { DestroyRef, ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PublicApi } from '../../../core/api/api';
import { PaymentMethod, PaymentOption, PublicBookingDto, PublicPaymentOptionsDto } from '../../../core/api/models';
import { parseProblem } from '../../../core/api/problem';
import { RazorpayCheckout } from '../../../core/payments/razorpay-checkout';
import { formatMoney } from '../../../core/tenant/tenant.service';
import { ToastService } from '../../../core/toast/toast.service';
import { METHOD_META, defaultMethod, formatCountdown, msUntil, paymentChoices, paymentErrorMessage } from '../../../core/util/payments';
import { Button } from '../../../shared/ui/button';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';
import { QrCode } from '../../../shared/ui/qr-code';
import { PaymentPicker } from './payment-picker';

type Phase = 'idle' | 'opening' | 'verifying' | 'confirming' | 'notCompleted';

/**
 * Payment area of the booking page: resume a Razorpay payment (with the slot-hold countdown), pay to the
 * business's UPI ID (QR + deep link + UTR), or pay the balance online.
 */
@Component({
  selector: 'be-payment-panel',
  imports: [ReactiveFormsModule, RouterLink, Button, Field, Icon, QrCode, PaymentPicker],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    @let b = booking();
    @let pp = b.pendingPayment;

    @if (holdExpired()) {
      <section class="card mt-6 p-5 text-center" aria-live="polite">
        <div class="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-amber-500/15 text-amber-800"><be-icon name="hourglass" [size]="22" /></div>
        <h2 class="font-display text-lg font-bold">Time ran out</h2>
        <p class="mt-1 text-sm text-muted">We held this time for you while you paid, but the payment didn't finish. Please book again.</p>
        <a beBtn class="mt-4" [routerLink]="['/b', b.business.slug, 'book']">Book again</a>
      </section>
    } @else if (pp?.razorpay; as rzp) {
      <section class="card mt-6 overflow-hidden" aria-labelledby="pay-h" aria-live="polite">
        <div class="flex items-center gap-4 bg-primary/8 p-5">
          <span class="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-fg"><be-icon [name]="meta[pp!.method].icon" [size]="22" /></span>
          <div class="min-w-0 flex-1">
            <h2 id="pay-h" class="font-display text-lg font-bold">
              @switch (phase()) {
                @case ('verifying') { Checking your payment… }
                @case ('confirming') { Confirming with the bank… }
                @case ('notCompleted') { Payment not completed }
                @default { Complete your payment }
              }
            </h2>
            <p class="text-sm text-muted">{{ money(pp!.amount) }} · {{ meta[pp!.method].label }}</p>
          </div>
          @if (countdown(); as c) {
            <div class="text-right" role="timer" aria-label="Time left to pay">
              <p class="font-mono text-xl font-bold tabular-nums" [class.text-rose-600]="lowTime()">{{ c }}</p>
              <p class="text-[11px] text-muted">time held</p>
            </div>
          }
        </div>
        <div class="space-y-3 p-5">
          @if (phase() === 'notCompleted') {
            <p class="text-sm text-muted">The payment window was closed before the payment finished. No money was taken. You can try again{{ countdown() ? ' while your time is held' : '' }}.</p>
          } @else if (phase() === 'confirming') {
            <p class="text-sm text-muted">Your bank approved the payment; we're waiting for the final confirmation. This page updates by itself.</p>
          }
          @if (phase() !== 'confirming') {
            <button type="button" beBtn size="lg" [block]="true" [loading]="phase() === 'opening' || phase() === 'verifying'" (click)="openCheckout()">
              <be-icon name="lock" [size]="17" /> {{ phase() === 'notCompleted' ? 'Try again' : 'Pay ' + money(pp!.amount) }}
            </button>
            @if (otherMethods()) {
              <button type="button" beBtn variant="ghost" [block]="true" (click)="choosing.set(!choosing())">Use a different method</button>
            }
          }
          <p class="flex items-center justify-center gap-1.5 text-xs text-muted"><be-icon name="shield-check" [size]="14" /> Secure checkout by Razorpay</p>
        </div>
      </section>
    } @else if (pp?.upi; as upi) {
      <section class="card mt-6 overflow-hidden" aria-labelledby="upi-h">
        <div class="bg-primary/8 p-5 text-center">
          <h2 id="upi-h" class="font-display text-lg font-bold">Pay {{ money(pp!.amount) }} by UPI</h2>
          <p class="mt-0.5 text-sm text-muted">To {{ upi.payeeName }} · <span class="font-mono">{{ upi.upiId }}</span></p>
        </div>
        <div class="space-y-4 p-5">
          <div class="flex flex-col items-center gap-3">
            <be-qr-code [value]="upi.uri" [size]="196" />
            <p class="text-xs text-muted">Scan with any UPI app (GPay, PhonePe, Paytm, BHIM)</p>
            <a beBtn [block]="true" size="lg" class="sm:hidden" [href]="upi.uri"><be-icon name="smartphone" [size]="18" /> Open UPI app</a>
            <button type="button" class="text-xs font-semibold text-primary-ink" (click)="copy(upi.upiId)">Copy UPI ID</button>
          </div>
          <div class="rounded-theme-sm border border-border p-4">
            @if (upi.submittedReference) {
              <p class="flex items-start gap-2 text-sm">
                <be-icon name="check-circle" [size]="18" class="mt-px text-emerald-700" />
                <span>Thanks! We've sent your transaction ID <b class="font-mono">{{ upi.submittedReference }}</b> to {{ b.business.name }}. They'll confirm once they see the money.</span>
              </p>
            } @else {
              <p class="mb-3 text-sm text-muted">Paid? Enter the UPI transaction ID (UTR, 12 digits) so {{ b.business.name }} can match it. They confirm receipt — usually within a few hours.</p>
              <form class="flex items-start gap-2" (submit)="$event.preventDefault(); submitUtr(pp!.paymentId)" novalidate>
                <be-field class="flex-1" label="UPI transaction ID" for="utr" [control]="utr" [messages]="{ pattern: '6–40 letters or digits' }">
                  <input id="utr" class="input font-mono" [formControl]="utr" inputmode="numeric" autocomplete="off" placeholder="e.g. 412345678901" />
                </be-field>
                <button type="submit" beBtn class="mt-6" [loading]="savingUtr()">Send</button>
              </form>
            }
          </div>
          @if (otherMethods()) {
            <button type="button" beBtn variant="ghost" [block]="true" (click)="choosing.set(!choosing())">Use a different method</button>
          }
        </div>
      </section>
    } @else if (b.canPayOnline && options() && !choosing()) {
      <section class="card mt-6 flex items-center gap-4 p-5">
        <div class="min-w-0 flex-1">
          <p class="text-sm text-muted">Balance due</p>
          <p class="font-display text-xl font-bold">{{ money(b.balanceDue) }}</p>
        </div>
        <button type="button" beBtn (click)="choosing.set(true)"><be-icon name="wallet" [size]="17" /> Pay now</button>
      </section>
    }

    @if (choosing() && options(); as o) {
      <section class="card mt-4 p-5" animate.enter="fade-up">
        <div class="mb-4 flex items-start justify-between gap-3">
          <h2 class="font-display text-lg font-bold">Pay online</h2>
          <button type="button" class="grid size-9 place-items-center rounded-full text-muted hover:bg-primary/10" (click)="choosing.set(false)" aria-label="Close">
            <be-icon name="x" [size]="18" />
          </button>
        </div>
        <be-payment-picker
          [options]="o"
          [price]="b.totalAmount"
          [depositAmount]="b.depositAmount"
          [paid]="b.paidAmount"
          [currency]="b.business.currency"
          [allowVenue]="false"
          [holdNote]="false"
          [(method)]="payMethod"
          [(option)]="payOption"
        />
        <button type="button" beBtn size="lg" [block]="true" class="mt-4" [disabled]="!payMethod()" [loading]="starting()" (click)="startPayment()">Continue</button>
      </section>
    }
  `,
})
export class PaymentPanel {
  readonly booking = input.required<PublicBookingDto>();
  /** The business's payment options (null until the business has loaded). */
  readonly options = input<PublicPaymentOptionsDto | null>(null);
  /** Open Razorpay Checkout straight away (arriving from the booking wizard). */
  readonly autoOpen = input(false);
  readonly updated = output<PublicBookingDto>();

  private readonly api = inject(PublicApi);
  private readonly checkout = inject(RazorpayCheckout);
  private readonly toast = inject(ToastService);

  protected readonly meta = METHOD_META;
  protected readonly phase = signal<Phase>('idle');
  protected readonly choosing = signal(false);
  protected readonly starting = signal(false);
  protected readonly savingUtr = signal(false);
  protected readonly payMethod = signal<PaymentMethod | null>(null);
  protected readonly payOption = signal<PaymentOption>('full');
  protected readonly utr = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[A-Za-z0-9-]{6,40}$/)] });

  private readonly now = signal(Date.now());
  private autoOpened = false;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly holdLeft = computed(() => {
    const b = this.booking();
    return b.status === 'pendingPayment' ? msUntil(b.holdExpiresAt, this.now()) : null;
  });
  protected readonly countdown = computed(() => {
    const left = this.holdLeft();
    return left !== null && left > 0 ? formatCountdown(left) : null;
  });
  protected readonly lowTime = computed(() => (this.holdLeft() ?? Infinity) < 120_000);
  protected readonly holdExpired = computed(() => this.booking().status === 'pendingPayment' && !!this.booking().holdExpiresAt && this.holdLeft() === 0);
  /** Other online methods exist beyond the one in progress. */
  protected readonly otherMethods = computed(() => {
    const o = this.options();
    const pp = this.booking().pendingPayment;
    return !!o && !!pp && o.onlineMethods.some((m) => m !== pp.method);
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      if (this.pollTimer) clearTimeout(this.pollTimer);
    });

    effect(() => {
      const b = this.booking();
      if (this.autoOpen() && !this.autoOpened && b.pendingPayment?.razorpay && b.status === 'pendingPayment') {
        this.autoOpened = true;
        untracked(() => this.openCheckout());
      }
    });

    // Sensible default in the "pay online" picker.
    effect(() => {
      const o = this.options();
      const b = this.booking();
      if (!o || untracked(this.payMethod)) return;
      const c = paymentChoices(o, b.totalAmount, b.depositAmount);
      untracked(() => this.payMethod.set(c.online[0] ?? defaultMethod(c)));
    });
  }

  protected money(n: number): string {
    return formatMoney(n, this.booking().business.currency);
  }

  protected async openCheckout(): Promise<void> {
    const rzp = this.booking().pendingPayment?.razorpay;
    if (!rzp || this.phase() === 'opening' || this.phase() === 'verifying') return;
    this.phase.set('opening');
    try {
      const result = await this.checkout.open(rzp, this.checkout.themeColor());
      if (result.kind === 'success') {
        this.phase.set('verifying');
        this.api.verifyRazorpay(result.verify).subscribe({
          next: (b) => this.afterVerify(b),
          error: (err: unknown) => {
            // The webhook may still confirm it; keep checking the booking.
            const p = parseProblem(err);
            this.toast.error(paymentErrorMessage(p.code, p.detail, "We couldn't verify the payment yet."));
            this.phase.set('confirming');
            this.poll(0);
          },
        });
      } else {
        this.phase.set('notCompleted');
      }
    } catch (e) {
      this.phase.set('notCompleted');
      this.toast.error(e instanceof Error ? e.message : "Couldn't open the payment window.");
    }
  }

  private afterVerify(b: PublicBookingDto): void {
    this.updated.emit(b);
    if (this.isSettled(b)) {
      this.phase.set('idle');
      this.toast.success('Payment received — thank you!');
    } else {
      this.phase.set('confirming');
      this.poll(0);
    }
  }

  /** Paid (no unfinished payment left for this order). */
  private isSettled(b: PublicBookingDto): boolean {
    return !b.pendingPayment && b.status !== 'pendingPayment';
  }

  /** Waits for the webhook (up to ~1 minute). */
  private poll(attempt: number): void {
    if (attempt >= 20) {
      this.phase.set('idle');
      return;
    }
    this.pollTimer = setTimeout(() => {
      this.api.booking(this.booking().ref).subscribe({
        next: (b) => {
          this.updated.emit(b);
          if (this.isSettled(b)) {
            this.phase.set('idle');
            this.toast.success('Payment received — thank you!');
          } else this.poll(attempt + 1);
        },
        error: () => this.poll(attempt + 1),
      });
    }, 3000);
  }

  protected startPayment(): void {
    const method = this.payMethod();
    if (!method || this.starting()) return;
    this.starting.set(true);
    this.api.pay(this.booking().ref, { method, option: this.payOption() }).subscribe({
      next: (b) => {
        this.starting.set(false);
        this.choosing.set(false);
        this.phase.set('idle');
        this.updated.emit(b);
        if (b.pendingPayment?.razorpay) setTimeout(() => this.openCheckout());
      },
      error: (err: unknown) => {
        this.starting.set(false);
        const p = parseProblem(err);
        this.toast.error(paymentErrorMessage(p.code, p.detail ?? Object.values(p.fieldErrors)[0] ?? null, "Couldn't start the payment."));
        if (p.code === 'hold_expired' || p.code === 'nothing_due' || p.code === 'not_changeable') this.refresh();
      },
    });
  }

  protected submitUtr(paymentId: string): void {
    this.utr.markAsTouched();
    if (this.utr.invalid || this.savingUtr()) return;
    this.savingUtr.set(true);
    this.api.upiReference(this.booking().ref, { paymentId, reference: this.utr.value.trim() }).subscribe({
      next: (b) => {
        this.savingUtr.set(false);
        this.updated.emit(b);
        this.toast.success('Sent — thank you!');
      },
      error: (err: unknown) => {
        this.savingUtr.set(false);
        const p = parseProblem(err);
        if (p.fieldErrors['reference']) this.utr.setErrors({ server: p.fieldErrors['reference'] });
        else this.toast.error(paymentErrorMessage(p.code, p.detail, "Couldn't send the reference."));
        if (p.code === 'not_pending') this.refresh();
      },
    });
  }

  protected async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.success('UPI ID copied');
    } catch {
      this.toast.info(text);
    }
  }

  private refresh(): void {
    this.api.booking(this.booking().ref).subscribe({ next: (b) => this.updated.emit(b), error: () => undefined });
  }
}
