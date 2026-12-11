import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { SettingsApi } from '../../../core/api/api';
import { BusinessProfileDto, ThemeSettingsDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { TenantService, formatMoney } from '../../../core/tenant/tenant.service';
import { HEX_COLOR, contrast } from '../../../core/theme/color';
import { ThemeService, resolveTokens } from '../../../core/theme/theme.service';
import { ToastService } from '../../../core/toast/toast.service';
import { ALL_THEMES, getTheme } from '../../../themes/registry';
import { ThemeAppearance, ThemeOverrides, TradeId } from '../../../themes/types';
import { Button } from '../../../shared/ui/button';
import { Icon } from '../../../shared/ui/icon';

/** Curated brand colours offered as one-click swatches (the trade's own colour is always first). */
const SWATCHES = ['#0F172A', '#4F46E5', '#2563EB', '#0E7490', '#0F766E', '#15803D', '#B45309', '#C2410C', '#BE123C', '#9D174D', '#7C3AED'];

const APPEARANCES: { id: ThemeAppearance; label: string }[] = [
  { id: 'auto', label: 'Theme default' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

/** Settings → Theme: brand colour, accent and light/dark on top of the trade theme, with a live preview. */
@Component({
  selector: 'be-theme-settings',
  imports: [RouterLink, Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .swatch {
      width: 2.75rem;
      height: 2.75rem;
      border-radius: 9999px;
      border: 2px solid var(--surface-alt);
      box-shadow: 0 0 0 1px var(--border);
      display: grid;
      place-items: center;
      transition: transform 120ms ease;
    }
    .swatch:hover {
      transform: scale(1.06);
    }
    .swatch[aria-pressed='true'] {
      box-shadow: 0 0 0 2px var(--text);
    }
    .preview {
      font-family: var(--font-body);
      background: var(--surface);
      color: var(--text);
    }
    @media (prefers-reduced-motion: reduce) {
      .swatch {
        transition: none;
      }
    }
  `,
  template: `
    @if (loading()) {
      <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <div class="card h-[32rem] animate-pulse"></div>
        <div class="card h-[32rem] animate-pulse"></div>
      </div>
    } @else {
      <div class="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <form class="card grid gap-7 p-5 sm:p-7" (submit)="$event.preventDefault(); save()" novalidate>
          <section aria-labelledby="t-trade">
            <h2 id="t-trade" class="text-base font-bold text-text">Your trade theme</h2>
            <p class="mt-1 text-sm text-muted">
              Fonts, layout, wording and booking questions come from the <strong class="text-text">{{ ownTheme().label }}</strong> theme.
              Make it yours with a brand colour.
            </p>
            <div class="mt-4 flex flex-wrap items-center gap-3 rounded-theme-sm border border-border bg-surface p-3">
              <span class="grid size-10 place-items-center rounded-theme-sm" [style.background]="ownTheme().tokens.primary" [style.color]="ownTheme().tokens.primaryFg">
                <be-icon [name]="ownTheme().icon" [size]="18" />
              </span>
              <div class="min-w-0">
                <p class="text-sm font-semibold text-text">{{ ownTheme().label }}</p>
                <p class="text-xs text-muted">{{ ownTheme().fonts.display }} + {{ ownTheme().fonts.body }} · {{ ownTheme().tokens.dark ? 'Dark' : 'Light' }} by default</p>
              </div>
              <div class="ml-auto flex gap-1.5" aria-hidden="true">
                @for (c of themeColors(); track $index) {
                  <span class="size-5 rounded-full border border-border" [style.background]="c"></span>
                }
              </div>
            </div>
          </section>

          <section aria-labelledby="t-primary">
            <div class="flex items-baseline justify-between gap-3">
              <h2 id="t-primary" class="text-base font-bold text-text">Brand colour</h2>
              @if (primary()) {
                <button type="button" class="text-sm font-semibold text-primary-ink hover:underline" (click)="primary.set(null)">Use theme colour</button>
              }
            </div>
            <p class="mt-1 text-sm text-muted">Buttons, links and highlights on your booking page and dashboard.</p>
            <div class="mt-4 flex flex-wrap gap-2.5" role="group" aria-label="Brand colour swatches">
              @for (c of swatches(); track c; let first = $first) {
                <button
                  type="button"
                  class="swatch"
                  [style.background]="c"
                  [attr.aria-pressed]="effectivePrimary() === c"
                  [attr.aria-label]="first ? 'Theme colour ' + c : c"
                  [title]="first ? 'Theme colour' : c"
                  (click)="pickPrimary(c)"
                >
                  @if (effectivePrimary() === c) {
                    <be-icon name="check" [size]="16" [style.color]="fgOn(c)" />
                  }
                </button>
              }
            </div>
            <div class="mt-4 flex flex-wrap items-center gap-3">
              <label class="flex items-center gap-2 text-sm text-muted" for="t-primary-picker">
                <input id="t-primary-picker" type="color" class="size-11 cursor-pointer rounded-theme-sm border border-border bg-surface-alt p-1" [value]="effectivePrimary()" (input)="pickPrimary(asValue($event))" />
                Custom
              </label>
              <input
                class="input w-36 font-mono uppercase"
                aria-label="Brand colour hex code"
                maxlength="7"
                [value]="effectivePrimary()"
                (change)="typed('primary', asValue($event))"
                [attr.aria-invalid]="errors()['primary'] ? true : null"
                aria-describedby="t-primary-help"
              />
              <span id="t-primary-help" class="flex items-center gap-1.5 text-xs font-semibold" [class]="readable() ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-400'">
                <be-icon [name]="readable() ? 'check-circle' : 'alert-circle'" [size]="14" />
                Button text {{ tokens().primaryFg === '#FFFFFF' ? 'white' : 'dark' }} · {{ ratio() }}:1 {{ readable() ? 'readable' : 'low contrast' }}
              </span>
            </div>
            @if (errors()['primary']) {
              <p class="mt-2 text-sm text-rose-600" role="alert">{{ errors()['primary'] }}</p>
            }
          </section>

          <section aria-labelledby="t-accent">
            <div class="flex items-baseline justify-between gap-3">
              <h2 id="t-accent" class="text-base font-bold text-text">Accent colour</h2>
              @if (accent()) {
                <button type="button" class="text-sm font-semibold text-primary-ink hover:underline" (click)="accent.set(null)">Use theme accent</button>
              }
            </div>
            <p class="mt-1 text-sm text-muted">Small touches: badges, gradients and highlights.</p>
            <div class="mt-3 flex flex-wrap items-center gap-3">
              <input type="color" class="size-11 cursor-pointer rounded-theme-sm border border-border bg-surface-alt p-1" aria-label="Pick accent colour" [value]="effectiveAccent()" (input)="accent.set(asValue($event).toUpperCase())" />
              <input
                class="input w-36 font-mono uppercase"
                aria-label="Accent colour hex code"
                maxlength="7"
                [value]="effectiveAccent()"
                (change)="typed('accent', asValue($event))"
                [attr.aria-invalid]="errors()['accent'] ? true : null"
              />
            </div>
            @if (errors()['accent']) {
              <p class="mt-2 text-sm text-rose-600" role="alert">{{ errors()['accent'] }}</p>
            }
          </section>

          <section aria-labelledby="t-appearance">
            <h2 id="t-appearance" class="text-base font-bold text-text">Appearance</h2>
            <p class="mt-1 text-sm text-muted">
              Theme default is {{ ownTheme().tokens.dark ? 'dark' : 'light' }} for {{ ownTheme().label }}. Applies to your booking page and dashboard.
            </p>
            <div class="mt-3 inline-flex rounded-theme-sm border border-border bg-surface p-1" role="radiogroup" aria-labelledby="t-appearance">
              @for (a of appearances; track a.id) {
                <button
                  type="button"
                  role="radio"
                  class="min-h-11 rounded-theme-sm px-4 text-sm font-semibold transition"
                  [class]="appearance() === a.id ? 'bg-surface-alt text-text shadow-sm' : 'text-muted hover:text-text'"
                  [attr.aria-checked]="appearance() === a.id"
                  (click)="appearance.set(a.id)"
                >
                  {{ a.label }}
                </button>
              }
            </div>
          </section>

          <section class="rounded-theme-sm border border-dashed border-border p-4 text-sm text-muted">
            Logo and cover image live in
            <a routerLink="../profile" class="font-semibold text-primary-ink hover:underline">Business profile</a>.
          </section>

          @if (!canEdit()) {
            <p class="rounded-theme-sm bg-surface p-3 text-sm text-muted" role="note">Only the business owner can change the theme.</p>
          }

          <div class="flex flex-wrap justify-end gap-2 border-t border-border pt-5">
            <button type="button" beBtn variant="ghost" (click)="discard()" [disabled]="!dirty()">Discard</button>
            <button type="submit" beBtn [loading]="saving()" [disabled]="!dirty() || !canEdit()">Save theme</button>
          </div>
        </form>

        <aside class="xl:sticky xl:top-6" aria-labelledby="t-preview">
          <div class="mb-3 flex items-center justify-between gap-3">
            <h2 id="t-preview" class="text-sm font-bold text-text">Live preview</h2>
            <label class="flex items-center gap-2 text-xs text-muted" for="t-trade-preview">
              Preview as
              <select id="t-trade-preview" class="input h-9 py-0 text-xs" (change)="previewTrade.set(asTrade($event))">
                @for (t of themes; track t.id) {
                  <option [value]="t.id" [selected]="t.id === previewTrade()">{{ t.label }}{{ t.id === ownTrade() ? ' (yours)' : '' }}</option>
                }
              </select>
            </label>
          </div>

          <div #preview class="preview overflow-hidden border border-border" [style.border-radius]="'calc(var(--radius) * 1.5)'" [style.box-shadow]="'var(--shadow)'">
            <div
              class="relative h-28 bg-cover bg-center"
              [style.background-image]="cover() ? 'url(' + cover() + ')' : 'linear-gradient(135deg, var(--primary), color-mix(in oklab, var(--primary) 55%, var(--accent)))'"
            >
              <div class="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent"></div>
            </div>
            <div class="px-5 pb-5">
              <div class="-mt-8 flex items-end gap-3">
                <span class="relative grid size-16 place-items-center overflow-hidden border-4 bg-surface-alt text-primary-ink" style="border-color: var(--surface); border-radius: var(--radius)">
                  @if (logo()) {
                    <img [src]="logo()" alt="" class="size-full object-cover" />
                  } @else {
                    <be-icon [name]="previewTheme().icon" [size]="26" />
                  }
                </span>
              </div>
              <p class="mt-3 font-display text-xl font-bold">{{ businessName() }}</p>
              <p class="text-xs text-muted">{{ previewTheme().copy.heroTagline }}</p>

              <p class="mt-4 text-xs font-semibold tracking-wide text-muted uppercase">{{ previewTheme().vocab.servicePlural }}</p>
              <ul class="mt-2 grid gap-2">
                @for (s of previewServices(); track s.name; let first = $first) {
                  <li
                    class="flex items-center justify-between gap-3 border bg-surface-alt px-3 py-2.5"
                    style="border-radius: calc(var(--radius) * 0.6)"
                    [style.border-color]="first ? 'var(--primary)' : 'var(--border)'"
                  >
                    <span class="min-w-0">
                      <span class="block truncate text-sm font-semibold">{{ s.name }}</span>
                      <span class="text-xs text-muted">{{ s.duration }} min</span>
                    </span>
                    <span class="text-sm font-bold text-primary-ink">{{ money(s.price) }}</span>
                  </li>
                }
              </ul>

              <div class="mt-4 flex flex-wrap gap-1.5" aria-hidden="true">
                @for (t of ['10:00', '10:30', '11:00', '11:30']; track t; let first = $first) {
                  <span
                    class="rounded-full border px-3 py-1 text-xs font-semibold"
                    [style.background]="first ? 'var(--primary)' : 'var(--surface-alt)'"
                    [style.color]="first ? 'var(--primary-fg)' : 'var(--text)'"
                    [style.border-color]="first ? 'var(--primary)' : 'var(--border)'"
                    >{{ t }}</span
                  >
                }
                <span class="rounded-full px-3 py-1 text-xs font-semibold" style="background: color-mix(in oklab, var(--accent) 30%, transparent)">New</span>
              </div>

              <span class="mt-5 flex h-11 items-center justify-center bg-primary text-sm font-bold text-primary-fg" style="border-radius: calc(var(--radius) * 0.6)">
                {{ previewTheme().copy.ctaLabel }}
              </span>
              <p class="mt-3 text-center text-xs">
                <span class="font-semibold text-primary-ink">Choose a {{ previewTheme().vocab.staff.toLowerCase() }}</span>
                <span class="text-muted"> · {{ previewTheme().vocab.client }} details next</span>
              </p>
            </div>
          </div>
          @if (previewTrade() !== ownTrade()) {
            <p class="mt-3 flex items-start gap-2 text-xs text-muted">
              <be-icon name="info" [size]="14" class="mt-0.5 shrink-0" />
              Previewing the {{ previewTheme().label }} theme. Your business stays on {{ ownTheme().label }}.
            </p>
          }
        </aside>
      </div>
    }
  `,
})
export class ThemeSettingsPage implements OnInit {
  private readonly api = inject(SettingsApi);
  private readonly auth = inject(AuthService);
  private readonly tenant = inject(TenantService);
  private readonly themeService = inject(ThemeService);
  private readonly toast = inject(ToastService);

  private readonly previewEl = viewChild<ElementRef<HTMLElement>>('preview');

  protected readonly themes = ALL_THEMES;
  protected readonly appearances = APPEARANCES;
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly errors = signal<Record<string, string>>({});

  private readonly saved = signal<ThemeSettingsDto | null>(null);
  private readonly profile = signal<BusinessProfileDto | null>(null);
  protected readonly primary = signal<string | null>(null);
  protected readonly accent = signal<string | null>(null);
  protected readonly appearance = signal<ThemeAppearance>('auto');

  protected readonly ownTrade = computed<TradeId>(() => (this.tenant.trade() ?? 'salon') as TradeId);
  protected readonly ownTheme = computed(() => getTheme(this.ownTrade()));
  protected readonly previewTrade = signal<TradeId>('salon');
  protected readonly previewTheme = computed(() => getTheme(this.previewTrade()));
  protected readonly canEdit = this.auth.isOwner;

  protected readonly themeColors = computed(() => {
    const t = this.ownTheme().tokens;
    return [t.primary, t.accent, t.surface, t.text];
  });
  protected readonly swatches = computed(() => {
    const own = this.previewTheme().tokens.primary.toUpperCase();
    return [own, ...SWATCHES.filter((c) => c !== own)];
  });
  protected readonly effectivePrimary = computed(() => (this.primary() ?? this.previewTheme().tokens.primary).toUpperCase());
  protected readonly effectiveAccent = computed(() => (this.accent() ?? this.previewTheme().tokens.accent).toUpperCase());

  protected readonly overrides = computed<ThemeOverrides>(() => ({
    primary: this.primary() ?? undefined,
    accent: this.accent() ?? undefined,
    appearance: this.appearance(),
  }));
  protected readonly tokens = computed(() => resolveTokens(this.previewTheme().tokens, this.overrides()));
  protected readonly ratio = computed(() => contrast(this.tokens().primaryFg, this.tokens().primary).toFixed(1));
  protected readonly readable = computed(() => contrast(this.tokens().primaryFg, this.tokens().primary) >= 4.5);

  protected readonly dirty = computed(() => {
    const s = this.saved();
    if (!s) return false;
    return (s.primary ?? null) !== this.primary() || (s.accent ?? null) !== this.accent() || (s.appearance ?? 'auto') !== this.appearance();
  });

  protected readonly businessName = computed(() => this.profile()?.name ?? this.tenant.business()?.name ?? 'Your business');
  protected readonly logo = computed(() => this.profile()?.logoUrl ?? null);
  protected readonly cover = computed(() => {
    const url = this.profile()?.coverUrl;
    // Only plain http(s) URLs go into CSS url(); anything else falls back to the gradient.
    return url && /^https?:\/\/[^\s'"()\\]+$/.test(url) ? url : null;
  });
  protected readonly previewServices = computed(() => this.previewTheme().servicePresets.slice(0, 3));

  constructor() {
    // Re-theme only the preview card while editing; the dashboard changes on save.
    effect(() => {
      const el = this.previewEl()?.nativeElement;
      if (el) this.themeService.apply(this.previewTheme(), el, this.overrides());
    });
  }

  ngOnInit(): void {
    this.previewTrade.set(this.ownTrade());
    forkJoin({ theme: this.api.getTheme(), profile: this.api.getProfile() }).subscribe({
      next: ({ theme, profile }) => {
        this.profile.set(profile);
        this.load(theme);
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(problemMessage(parseProblem(err)));
        this.loading.set(false);
      },
    });
  }

  protected pickPrimary(c: string): void {
    const hex = c.toUpperCase();
    // Picking the trade's own colour means "no override".
    this.primary.set(hex === this.ownTheme().tokens.primary.toUpperCase() ? null : hex);
    this.clearError('primary');
  }

  protected typed(field: 'primary' | 'accent', raw: string): void {
    let v = raw.trim().toUpperCase();
    if (v && !v.startsWith('#')) v = '#' + v;
    if (!v) {
      this[field].set(null);
    } else if (HEX_COLOR.test(v)) {
      if (field === 'primary') this.pickPrimary(v);
      else this.accent.set(v === this.ownTheme().tokens.accent.toUpperCase() ? null : v);
    } else {
      this.errors.update((e) => ({ ...e, [field]: 'Use a 6-digit hex colour like #C2185B.' }));
      return;
    }
    this.clearError(field);
  }

  protected discard(): void {
    const s = this.saved();
    if (s) this.load(s);
    this.errors.set({});
  }

  protected save(): void {
    if (!this.dirty() || this.saving() || !this.canEdit()) return;
    this.saving.set(true);
    this.api.updateTheme({ primary: this.primary(), accent: this.accent(), appearance: this.appearance() }).subscribe({
      next: (t) => {
        this.load(t);
        this.saving.set(false);
        // The dashboard shell re-applies the theme from the session's business summary.
        this.auth.patchBusiness({ themeOverrides: serialize(t) });
        this.toast.success('Theme saved. Your booking page uses it now.');
      },
      error: (err) => {
        this.saving.set(false);
        const problem = parseProblem(err);
        this.errors.set(problem.fieldErrors);
        if (!Object.keys(problem.fieldErrors).length) this.toast.error(problemMessage(problem));
      },
    });
  }

  protected fgOn(c: string): string {
    return resolveTokens(this.previewTheme().tokens, { primary: c }).primaryFg;
  }

  protected money(amount: number): string {
    return formatMoney(amount, this.tenant.currency());
  }

  protected asValue(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected asTrade(e: Event): TradeId {
    return (e.target as HTMLSelectElement).value as TradeId;
  }

  private load(t: ThemeSettingsDto): void {
    this.saved.set(t);
    this.primary.set(t.primary ?? null);
    this.accent.set(t.accent ?? null);
    this.appearance.set((t.appearance as ThemeAppearance) ?? 'auto');
  }

  private clearError(field: string): void {
    this.errors.update((e) => {
      const { [field]: _, ...rest } = e;
      return rest;
    });
  }
}

/** Same JSON shape the API stores (absent keys = theme default). */
function serialize(t: ThemeSettingsDto): string | null {
  const o: Record<string, string> = {};
  if (t.primary) o['primary'] = t.primary;
  if (t.accent) o['accent'] = t.accent;
  if (t.appearance && t.appearance !== 'auto') o['appearance'] = t.appearance;
  return Object.keys(o).length ? JSON.stringify(o) : null;
}
