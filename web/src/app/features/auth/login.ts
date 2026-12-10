import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { applyFieldErrors, parseProblem, problemMessage } from '../../core/api/problem';
import { AuthService } from '../../core/auth/auth.service';
import { Button } from '../../shared/ui/button';
import { Field } from '../../shared/ui/field';
import { Icon } from '../../shared/ui/icon';

@Component({
  selector: 'be-login',
  imports: [ReactiveFormsModule, RouterLink, Button, Field, Icon],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <h1 class="font-display text-3xl font-extrabold text-text">Welcome back</h1>
    <p class="mt-2 text-sm text-muted">Log in to manage your calendar and clients.</p>

    @if (error()) {
      <div class="mt-6 flex items-start gap-2 rounded-theme-sm border border-rose-500/20 bg-rose-500/8 px-4 py-3 text-sm text-rose-700" role="alert">
        <be-icon name="alert-circle" class="mt-0.5" [size]="16" />
        <span>{{ error() }}</span>
      </div>
    }

    <form class="mt-8 space-y-5" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <be-field label="Email" for="email" [control]="form.controls.email">
        <input id="email" type="email" class="input" formControlName="email" autocomplete="email" placeholder="you@business.com" />
      </be-field>
      <be-field label="Password" for="password" [control]="form.controls.password">
        <div class="relative">
          <input
            id="password"
            [type]="showPassword() ? 'text' : 'password'"
            class="input pr-12"
            formControlName="password"
            autocomplete="current-password"
          />
          <button
            type="button"
            class="absolute inset-y-0 right-0 grid w-12 place-items-center text-muted hover:text-text"
            (click)="showPassword.set(!showPassword())"
            [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
          >
            <be-icon [name]="showPassword() ? 'eye-off' : 'eye'" [size]="18" />
          </button>
        </div>
      </be-field>
      <button type="submit" beBtn size="lg" [block]="true" [loading]="loading()">Log in</button>
    </form>

    <p class="mt-8 text-center text-sm text-muted">
      New to BookEase?
      <a routerLink="/auth/register" class="font-semibold text-primary-ink hover:underline">Create an account</a>
    </p>
  `,
})
export class Login {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** Bound from ?returnUrl= via withComponentInputBinding. */
  readonly returnUrl = input<string>();

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly showPassword = signal(false);

  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    this.auth.login(this.form.getRawValue()).subscribe({
      next: () => {
        const target = this.safeReturnUrl() ?? this.auth.homeUrl();
        void this.router.navigateByUrl(target);
      },
      error: (err) => {
        const p = parseProblem(err);
        applyFieldErrors(this.form, p.fieldErrors);
        this.error.set(p.status === 401 ? 'Email or password is incorrect.' : problemMessage(p));
        this.loading.set(false);
      },
    });
  }

  private safeReturnUrl(): string | null {
    const url = this.returnUrl();
    return url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/auth') ? url : null;
  }
}
