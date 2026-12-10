import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { OnboardingApi } from '../../core/api/api';
import { CreateBusinessRequest, HoursRangeDto, SlugCheckResponse } from '../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../core/api/problem';
import { AuthService } from '../../core/auth/auth.service';
import { bookingUrlFor, formatMoney } from '../../core/tenant/tenant.service';
import { ThemeService } from '../../core/theme/theme.service';
import { VocabPipe } from '../../core/theme/vocab.pipe';
import { ToastService } from '../../core/toast/toast.service';
import { CURRENCIES, DEFAULT_HOURS, allTimezones, validateRanges } from '../../core/util/hours';
import { SLUG_MAX, SLUG_PATTERN, slugify } from '../../core/util/slugify';
import { ALL_THEMES, THEME_REGISTRY, isTradeId } from '../../themes/registry';
import { TradeId } from '../../themes/types';
import { Button } from '../../shared/ui/button';
import { Field } from '../../shared/ui/field';
import { HoursEditor } from '../../shared/ui/hours-editor';
import { Icon } from '../../shared/ui/icon';
import { ShareLink } from '../../shared/ui/share-link';

interface PresetRow {
  selected: boolean;
  name: string;
  category: string | null;
  durationMin: number;
  price: number;
}

type SlugState = 'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'error';

const STEPS = ['Trade', 'Business', 'Hours', 'Services', 'Share'] as const;

/** Onboarding wizard: trade → business details → hours → service presets → share link. */
@Component({
  selector: 'be-onboarding',
  imports: [ReactiveFormsModule, Button, Field, HoursEditor, Icon, ShareLink, VocabPipe],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './onboarding.html',
})
export class Onboarding implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(OnboardingApi);
  private readonly auth = inject(AuthService);
  private readonly themeService = inject(ThemeService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly steps = STEPS;
  protected readonly themes = ALL_THEMES;
  protected readonly timezones = allTimezones();
  protected readonly currencies = CURRENCIES;
  protected readonly slugMax = SLUG_MAX;

  protected readonly step = signal(0);
  private readonly scrollTopOnStep = effect(() => {
    this.step();
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  protected readonly trade = signal<TradeId | null>(null);
  protected readonly theme = computed(() => (this.trade() ? THEME_REGISTRY[this.trade()!] : null));
  protected readonly hours = signal<HoursRangeDto[]>(DEFAULT_HOURS);
  protected readonly hoursValid = computed(() => validateRanges(this.hours()).size === 0 && this.hours().length > 0);
  protected readonly presets = signal<PresetRow[]>([]);
  protected readonly selectedCount = computed(() => this.presets().filter((p) => p.selected).length);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly slugState = signal<SlugState>('idle');
  protected readonly slugSuggestion = signal<string | null>(null);
  protected readonly createdSlug = signal<string | null>(null);
  protected readonly bookingUrl = computed(() => (this.createdSlug() ? bookingUrlFor(this.createdSlug()!, document) : ''));
  protected readonly firstName = this.auth.firstName;
  /** Bumped on form events so signal-driven bits (step guard) re-evaluate. */
  private readonly formTick = signal(0);

  /** True once the user types in the slug box themselves (stop auto-deriving it from the name). */
  private slugEdited = false;

  protected readonly details = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    slug: ['', [Validators.required, Validators.maxLength(SLUG_MAX), Validators.pattern(SLUG_PATTERN)]],
    phone: ['', [Validators.required, Validators.pattern(/^\+?[0-9 ()-]{7,20}$/)]],
    email: ['', [Validators.email, Validators.maxLength(256)]],
    city: ['', [Validators.required, Validators.maxLength(80)]],
    address: ['', [Validators.maxLength(300)]],
    timeZoneId: ['Asia/Kolkata', [Validators.required]],
    currency: ['INR', [Validators.required]],
  });

  protected readonly canContinue = computed(() => {
    this.formTick();
    switch (this.step()) {
      case 0:
        return this.trade() !== null;
      case 1:
        return this.details.valid && this.slugState() !== 'taken' && this.slugState() !== 'checking';
      case 2:
        return this.hoursValid();
      case 3:
        return true;
      default:
        return false;
    }
  });

  ngOnInit(): void {
    this.themeService.reset();
    const preset = this.route.snapshot.queryParamMap.get('trade');
    if (isTradeId(preset)) this.selectTrade(preset);

    this.details.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.formTick.update((n) => n + 1));

    // Auto-derive the slug from the business name until the user edits it.
    this.details.controls.name.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((name) => {
      if (!this.slugEdited) this.details.controls.slug.setValue(slugify(name));
    });

    // Debounced availability check.
    this.details.controls.slug.valueChanges
      .pipe(
        map((s) => s.trim()),
        distinctUntilChanged(),
        tap((slug) => {
          this.slugSuggestion.set(null);
          this.slugState.set(!slug ? 'idle' : SLUG_PATTERN.test(slug) ? 'checking' : 'invalid');
        }),
        debounceTime(400),
        filter((slug) => !!slug && SLUG_PATTERN.test(slug)),
        switchMap((slug) =>
          this.api.slugCheck(slug).pipe(catchError(() => of<SlugCheckResponse | null>(null))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        if (!res) {
          this.slugState.set('error');
          return;
        }
        if (res.slug !== this.details.controls.slug.value.trim()) return;
        this.slugState.set(res.available ? 'available' : 'taken');
        this.slugSuggestion.set(res.available ? null : res.suggestion);
      });
  }

  protected selectTrade(id: TradeId): void {
    this.trade.set(id);
    const theme = THEME_REGISTRY[id];
    this.themeService.apply(theme);
    this.presets.set(
      theme.servicePresets.map((p) => ({ selected: true, name: p.name, category: p.category ?? null, durationMin: p.duration, price: p.price })),
    );
  }

  protected onSlugInput(value: string): void {
    this.slugEdited = true;
    const cleaned = value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-{2,}/g, '-');
    if (cleaned !== value) this.details.controls.slug.setValue(cleaned);
  }

  protected useSuggestion(): void {
    const s = this.slugSuggestion();
    if (s) {
      this.slugEdited = true;
      this.details.controls.slug.setValue(s);
    }
  }

  protected updatePreset(index: number, patch: Partial<PresetRow>): void {
    this.presets.update((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  protected toggleAllPresets(selected: boolean): void {
    this.presets.update((rows) => rows.map((r) => ({ ...r, selected })));
  }

  protected money(amount: number): string {
    return formatMoney(amount, this.details.controls.currency.value);
  }

  protected back(): void {
    if (this.step() > 0 && this.step() < 4) this.step.update((s) => s - 1);
  }

  protected next(): void {
    if (this.step() === 1) {
      this.details.markAllAsTouched();
      this.formTick.update((n) => n + 1);
    }
    if (!this.canContinue()) return;
    if (this.step() === 3) {
      this.submit();
      return;
    }
    this.step.update((s) => s + 1);
  }

  protected goTo(index: number): void {
    // Only allow jumping back to completed steps.
    if (index < this.step() && this.step() < 4) this.step.set(index);
  }

  private submit(): void {
    const trade = this.trade();
    if (!trade || this.submitting()) return;
    const d = this.details.getRawValue();
    const body: CreateBusinessRequest = {
      trade,
      name: d.name.trim(),
      slug: d.slug.trim(),
      phone: d.phone.trim(),
      email: d.email.trim() || null,
      city: d.city.trim(),
      address: d.address.trim() || null,
      timeZoneId: d.timeZoneId,
      currency: d.currency,
      hours: this.hours(),
      services: this.presets()
        .filter((p) => p.selected && p.name.trim())
        .map((p) => ({ name: p.name.trim(), category: p.category, durationMin: p.durationMin, price: p.price })),
      // New businesses start with their trade's reminder wording (editable later under Reminders).
      reminderTemplate: THEME_REGISTRY[trade].copy.reminderTemplate,
    };

    this.submitting.set(true);
    this.error.set(null);
    this.api.createBusiness(body).subscribe({
      next: (res) => {
        this.auth.setSession(res);
        this.createdSlug.set(res.user.business?.slug ?? body.slug);
        this.submitting.set(false);
        this.step.set(4);
        this.toast.success(`${body.name} is live!`);
      },
      error: (err) => {
        const p = parseProblem(err);
        const unmatched = applyFieldErrors(this.details, p.fieldErrors);
        const detailsFieldFailed = Object.keys(p.fieldErrors).some((k) => this.details.get(k));
        this.error.set(unmatched[0] ?? problemMessage(p));
        this.submitting.set(false);
        if (detailsFieldFailed || p.status === 409) this.step.set(1);
      },
    });
  }

  protected finish(): void {
    void this.router.navigateByUrl('/app');
  }
}
