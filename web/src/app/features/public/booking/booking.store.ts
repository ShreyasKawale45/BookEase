import { Injectable, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { CreatePublicBookingRequest, PaymentMethod, PaymentOption, PublicBusinessDto, SlotDto } from '../../../core/api/models';
import { amountNow, defaultMethod, paymentChoices } from '../../../core/util/payments';
import { IntakeGroup, buildIntakeGroup, intakeValue } from '../../../core/util/intake-form';
import { getTheme } from '../../../themes/registry';
import { staffForService } from '../public-business.service';

export type WizardStep = 'service' | 'staff' | 'time' | 'details' | 'payment' | 'review';
export const WIZARD_STEPS: readonly WizardStep[] = ['service', 'staff', 'time', 'details', 'payment', 'review'];

export const PHONE_PATTERN = /^\+?[0-9][0-9 ()\-]{6,18}$/;

/**
 * State of one booking attempt (component-scoped signal store). Changing an earlier choice clears
 * the choices that depend on it, so the review step can never show a stale combination.
 */
@Injectable()
export class BookingStore {
  private readonly fb = inject(NonNullableFormBuilder);

  readonly business = signal<PublicBusinessDto | null>(null);
  readonly step = signal<WizardStep>('service');
  readonly serviceId = signal<string | null>(null);
  /** null = any available; undefined = not chosen yet. */
  readonly staffId = signal<string | null | undefined>(undefined);
  readonly date = signal<string | null>(null);
  readonly slot = signal<SlotDto | null>(null);
  /** Bumped to force the slot picker to reload (after a 409). */
  readonly slotsVersion = signal(0);
  readonly submitting = signal(false);
  /** 'cash' = pay at venue. */
  readonly paymentMethod = signal<PaymentMethod | null>(null);
  readonly paymentOption = signal<PaymentOption>('deposit');

  readonly details = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    email: ['', [Validators.email, Validators.maxLength(200)]],
    notes: ['', [Validators.maxLength(1000)]],
    /** Honeypot: hidden from people, bots fill it. */
    website: [''],
  });
  intake: IntakeGroup = buildIntakeGroup([]);

  readonly theme = computed(() => getTheme(this.business()?.trade));
  readonly intakeFields = computed(() => this.theme().intakeFields);
  readonly service = computed(() => this.business()?.services.find((s) => s.id === this.serviceId()) ?? null);
  readonly eligibleStaff = computed(() => staffForService(this.service(), this.business()?.staff ?? []));
  /** With one (or no) eligible person there is nothing to choose: the staff step is skipped. */
  readonly skipStaff = computed(() => this.eligibleStaff().length <= 1);
  /** What the customer may pay with for the chosen service (business settings + service deposit). */
  readonly paymentChoices = computed(() => {
    const b = this.business();
    const s = this.service();
    return b && s ? paymentChoices(b.payments, s.price, s.depositAmount) : null;
  });
  /** The payment step only appears when there is something to choose. */
  readonly skipPayment = computed(() => this.paymentChoices()?.noChoice ?? true);
  /** Amount charged now (0 = pay at venue). */
  readonly payNow = computed(() => {
    const s = this.service();
    if (!s || this.skipPayment()) return 0;
    return amountNow(this.paymentMethod(), this.effectiveOption(), s.price, s.depositAmount);
  });
  readonly effectiveOption = computed<PaymentOption>(() => (this.paymentChoices()?.depositChoice ? this.paymentOption() : 'full'));
  readonly steps = computed(() =>
    WIZARD_STEPS.filter((s) => (s !== 'staff' || !this.skipStaff()) && (s !== 'payment' || !this.skipPayment())),
  );
  readonly stepIndex = computed(() => Math.max(0, this.steps().indexOf(this.step())));
  /** The staff member chosen, or (for "any") the one the slot will most likely go to. */
  readonly staffMember = computed(() => {
    const staff = this.business()?.staff ?? [];
    const id = this.staffId() ?? (this.skipStaff() ? this.eligibleStaff()[0]?.id : null);
    return staff.find((s) => s.id === id) ?? null;
  });
  /** staffId to query availability with (null = any). */
  readonly queryStaffId = computed(() => (this.skipStaff() ? (this.eligibleStaff()[0]?.id ?? null) : (this.staffId() ?? null)));

  init(business: PublicBusinessDto, serviceId?: string | null): void {
    this.business.set(business);
    this.intake = buildIntakeGroup(this.intakeFields());
    if (serviceId && business.services.some((s) => s.id === serviceId)) {
      this.selectService(serviceId);
      this.next();
    }
  }

  selectService(id: string): void {
    if (this.serviceId() === id) return;
    this.serviceId.set(id);
    const eligible = this.eligibleStaff();
    const current = this.staffId();
    if (current && !eligible.some((s) => s.id === current)) this.staffId.set(undefined);
    if (this.skipStaff()) this.staffId.set(null);
    this.slot.set(null);
    const choices = this.paymentChoices();
    this.paymentMethod.set(choices ? defaultMethod(choices) : null);
    this.paymentOption.set('deposit');
  }

  selectStaff(id: string | null): void {
    if (this.staffId() === id) return;
    this.staffId.set(id);
    this.slot.set(null);
  }

  selectDate(iso: string | null): void {
    if (this.date() === iso) return;
    this.date.set(iso);
    this.slot.set(null);
  }

  selectSlot(slot: SlotDto): void {
    this.slot.set(slot);
  }

  canLeave(step: WizardStep): boolean {
    switch (step) {
      case 'service':
        return !!this.service();
      case 'staff':
        return this.staffId() !== undefined;
      case 'time':
        return !!this.slot();
      case 'details':
        return this.details.valid && this.intake.valid;
      case 'payment':
        return this.paymentMethod() !== null;
      case 'review':
        return !this.submitting();
    }
  }

  /** Every step before `step` is complete (used for clickable step pills). */
  reachable(step: WizardStep): boolean {
    const steps = this.steps();
    const idx = steps.indexOf(step);
    return idx >= 0 && steps.slice(0, idx).every((s) => this.canLeave(s));
  }

  next(): void {
    const steps = this.steps();
    const i = steps.indexOf(this.step());
    if (i < steps.length - 1 && this.canLeave(this.step())) this.step.set(steps[i + 1]);
  }

  back(): void {
    const steps = this.steps();
    const i = steps.indexOf(this.step());
    if (i > 0) this.step.set(steps[i - 1]);
  }

  goTo(step: WizardStep): void {
    if (this.reachable(step)) this.step.set(step);
  }

  /** The time was taken by someone else: back to the time step with fresh slots. */
  /** Payment choice no longer valid (settings changed / deposit now required): back to the payment step. */
  paymentConflict(): void {
    if (!this.skipPayment()) this.step.set('payment');
  }

  slotConflict(): void {
    this.slot.set(null);
    this.slotsVersion.update((v) => v + 1);
    this.step.set('time');
  }

  request(): CreatePublicBookingRequest {
    const d = this.details.getRawValue();
    const intake = intakeValue(this.intake, this.intakeFields());
    return {
      serviceId: this.serviceId()!,
      staffId: this.skipStaff() ? (this.eligibleStaff()[0]?.id ?? null) : (this.staffId() ?? null),
      startAt: this.slot()!.startAt,
      client: { name: d.name.trim(), phone: d.phone.trim(), email: d.email.trim() || null },
      intake: Object.keys(intake).length ? intake : null,
      notes: d.notes.trim() || null,
      website: d.website || null,
      payment: this.payNow() > 0 ? { method: this.paymentMethod()!, option: this.effectiveOption() } : null,
    };
  }
}
