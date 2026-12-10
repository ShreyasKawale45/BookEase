import { DOCUMENT } from '@angular/common';
import { Injectable, NgZone, inject } from '@angular/core';
import { BillingCheckoutDto, RazorpayCheckoutDto, RazorpayVerifyRequest, VerifySubscriptionRequest } from '../api/models';

const SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

/** Minimal typing of the Razorpay Checkout global (checkout.js). */
interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', handler: (resp: { error?: { description?: string; reason?: string } }) => void): void;
}
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

export type CheckoutResult =
  | { kind: 'success'; verify: RazorpayVerifyRequest }
  | { kind: 'dismissed' }
  | { kind: 'failed'; message: string };

export type SubscriptionCheckoutResult = { kind: 'success'; verify: VerifySubscriptionRequest } | { kind: 'dismissed' };

/** What Razorpay Checkout hands the success handler in subscription mode. */
export interface SubscriptionCheckoutResponse {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

/**
 * Checkout options for subscription mode: `subscription_id` instead of `order_id`, and no amount
 * (Razorpay charges what the subscription's plan says). Handler and modal callbacks are added by the caller.
 */
export function subscriptionCheckoutOptions(dto: BillingCheckoutDto, themeColor?: string | null): Record<string, unknown> {
  return {
    key: dto.keyId,
    subscription_id: dto.subscriptionId,
    name: dto.name,
    description: dto.description,
    prefill: {
      ...(dto.prefillName ? { name: dto.prefillName } : {}),
      ...(dto.prefillEmail ? { email: dto.prefillEmail } : {}),
      ...(dto.prefillContact ? { contact: dto.prefillContact } : {}),
    },
    theme: themeColor ? { color: themeColor } : undefined,
  };
}

/** Razorpay's success payload → the body for POST /api/billing/verify. */
export function toVerifySubscription(resp: SubscriptionCheckoutResponse): VerifySubscriptionRequest {
  return {
    razorpayPaymentId: resp.razorpay_payment_id,
    razorpaySubscriptionId: resp.razorpay_subscription_id,
    razorpaySignature: resp.razorpay_signature,
  };
}

/**
 * Opens Razorpay Checkout (UPI intent, cards, netbanking, wallets). The script is loaded lazily, once.
 * Success only means the customer finished in the modal: the server must still verify (and the webhook confirms).
 */
@Injectable({ providedIn: 'root' })
export class RazorpayCheckout {
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private loading: Promise<RazorpayCtor> | null = null;

  load(): Promise<RazorpayCtor> {
    const win = this.document.defaultView as (Window & { Razorpay?: RazorpayCtor }) | null;
    if (win?.Razorpay) return Promise.resolve(win.Razorpay);
    if (this.loading) return this.loading;
    this.loading = new Promise<RazorpayCtor>((resolve, reject) => {
      const script = this.document.createElement('script');
      script.src = SCRIPT_URL;
      script.async = true;
      script.onload = () => (win?.Razorpay ? resolve(win.Razorpay) : reject(new Error('Razorpay failed to load')));
      script.onerror = () => {
        this.loading = null;
        script.remove();
        reject(new Error("Couldn't load the payment window. Check your connection and try again."));
      };
      this.document.head.appendChild(script);
    });
    return this.loading;
  }

  async open(dto: RazorpayCheckoutDto, themeColor?: string | null): Promise<CheckoutResult> {
    const Razorpay = await this.load();
    return new Promise<CheckoutResult>((resolve) => {
      let settled = false;
      const done = (r: CheckoutResult) => {
        if (settled) return;
        settled = true;
        this.zone.run(() => resolve(r));
      };
      const rzp = new Razorpay({
        key: dto.keyId,
        order_id: dto.orderId,
        amount: dto.amountSubunits,
        currency: dto.currency,
        name: dto.name,
        description: dto.description,
        prefill: {
          name: dto.prefillName,
          contact: dto.prefillContact,
          ...(dto.prefillEmail ? { email: dto.prefillEmail } : {}),
          ...(dto.method ? { method: dto.method } : {}),
        },
        theme: themeColor ? { color: themeColor } : undefined,
        retry: { enabled: true, max_count: 3 },
        handler: (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
          done({
            kind: 'success',
            verify: {
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            },
          }),
        modal: { ondismiss: () => done({ kind: 'dismissed' }), confirm_close: true },
      });
      // With retry enabled the modal stays open after a failure; we only learn about it if the customer closes it.
      rzp.on('payment.failed', () => undefined);
      rzp.open();
    });
  }

  /**
   * Opens Checkout for a BookEase Pro subscription (the business paying BookEase). Success only means the
   * owner authorised the mandate in the modal: the server verifies the signature and asks Razorpay for the status.
   */
  async openSubscription(dto: BillingCheckoutDto, themeColor?: string | null): Promise<SubscriptionCheckoutResult> {
    const Razorpay = await this.load();
    return new Promise<SubscriptionCheckoutResult>((resolve) => {
      let settled = false;
      const done = (r: SubscriptionCheckoutResult) => {
        if (settled) return;
        settled = true;
        this.zone.run(() => resolve(r));
      };
      const rzp = new Razorpay({
        ...subscriptionCheckoutOptions(dto, themeColor),
        handler: (resp: SubscriptionCheckoutResponse) => done({ kind: 'success', verify: toVerifySubscription(resp) }),
        modal: { ondismiss: () => done({ kind: 'dismissed' }), confirm_close: true },
      });
      // Failures stay inside the modal (the owner can retry there); closing it counts as dismissed.
      rzp.on('payment.failed', () => undefined);
      rzp.open();
    });
  }

  /** Current --primary colour (owner override or theme), as Razorpay wants a hex/rgb string. */
  themeColor(): string | null {
    const win = this.document.defaultView;
    const v = win?.getComputedStyle(this.document.documentElement).getPropertyValue('--primary').trim();
    return v || null;
  }
}
