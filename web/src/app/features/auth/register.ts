import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { isTradeId } from '../../themes/registry';
import { applyFieldErrors, parseProblem, problemMessage } from '../../core/api/problem';
import { AuthService } from '../../core/auth/auth.service';
import { Button } from '../../shared/ui/button';
import { Field } from '../../shared/ui/field';
import { Icon } from '../../shared/ui/icon';

/** Mirrors the API's Identity password policy. */
const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

@Component({
  selector: 'be-register',
  imports: [ReactiveFormsModule, RouterLink, Button, Field, Icon],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <h1 class="font-display text-3xl font-extrabold text-text">Create your account</h1>
    <p class="mt-2 text-sm text-muted">Free forever for one staff member. No card needed.</p>

    @if (error()) {
      <div class="mt-6 flex items-start gap-2 rounded-theme-sm border border-rose-500/20 bg-rose-500/8 px-4 py-3 text-sm text-rose-700" role="alert">
        <be-icon name="alert-circle" class="mt-0.5" [size]="16" />
        <span>{{ error() }}</span>
      </div>
    }

    <form class="mt-8 space-y-5" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <be-field label="Your name" for="fullName" [control]="form.controls.fullName">
        <input id="fullName" class="input" formControlName="fullName" autocomplete="name" placeholder="e.g. Meera Kapoor" />
      </be-field>
      <be-field label="Work email" for="email" [control]="form.controls.email">
        <input id="email" type="email" class="input" formControlName="email" autocomplete="email" placeholder="you@business.com" />
      </be-field>
      <be-field
        label="Password"
        for="password"
        [control]="form.controls.password"
        [messages]="{ pattern: 'Use upper- and lower-case letters and a number (8+ characters).' }"
        hint="At least 8 characters with upper- and lower-case letters and a number."
      >
        <input id="password" type="password" class="input" formControlName="password" autocomplete="new-password" />
      </be-field>
      <button type="submit" beBtn size="lg" [block]="true" [loading]="loading()">
        Create account <be-icon name="arrow-right" [size]="18" />
      </button>
      <p class="text-center text-xs text-muted">By continuing you agree to the Terms and Privacy Policy.</p>
    </form>

    <p class="mt-8 text-center text-sm text-muted">
      Already have an account?
      <a routerLink="/auth/login" class="font-semibold text-primary-ink hover:underline">Log in</a>
    </p>
  `,
})
export class Register {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  private readonly trade = inject(ActivatedRoute).snapshot.queryParamMap.get('trade');
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    fullName: ['', [Validators.required, Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    password: ['', [Validators.required, Validators.pattern(PASSWORD_PATTERN)]],
  });

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    this.auth.register(this.form.getRawValue()).subscribe({
      // Came from a trade's demo or landing card (?trade=salon): onboarding starts with that trade picked.
      next: () => void this.router.navigate(['/onboarding'], { queryParams: isTradeId(this.trade) ? { trade: this.trade } : {} }),
      error: (err) => {
        const p = parseProblem(err);
        const unmatched = applyFieldErrors(this.form, p.fieldErrors);
        this.error.set(unmatched[0] ?? (Object.keys(p.fieldErrors).length ? null : problemMessage(p)));
        this.loading.set(false);
      },
    });
  }
}
