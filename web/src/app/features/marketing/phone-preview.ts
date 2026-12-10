import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { ThemeService } from '../../core/theme/theme.service';
import { formatDuration } from '../../core/util/booking-time';
import { AppTheme, ServicePreset } from '../../themes/types';
import { Icon } from '../../shared/ui/icon';
import { IntakePreview } from './intake-preview';
import { SAMPLE_CLIENTS, SAMPLE_SLOTS, presetPrice, sampleDays, themeStyle, withArticle } from './demo-content';

type Step = 'service' | 'time' | 'details';

const STEPS: { id: Step; label: string }[] = [
  { id: 'service', label: 'Service' },
  { id: 'time', label: 'Time' },
  { id: 'details', label: 'Details' },
];

/**
 * A phone-frame preview of a business's booking page, themed by `theme` on its own element
 * (the rest of the page keeps its theme). `compact`: one screen (services, times, CTA) for the
 * landing hero. `flow`: the three booking steps with tabs, for the demo pages. Display only:
 * nothing is booked or sent.
 */
@Component({
  selector: 'be-phone-preview',
  imports: [Icon, IntakePreview],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let t = theme();
    @let v = t.vocab;
    @if (mode() === 'flow') {
      <div
        role="tablist"
        aria-label="Booking steps"
        class="mx-auto mb-4 flex w-full max-w-[300px] rounded-full border border-border bg-surface-alt p-1 shadow-sm"
        (keydown)="onTabKey($event)"
      >
        @for (s of steps; track s.id; let i = $index) {
          <button
            type="button"
            role="tab"
            class="min-h-11 flex-1 rounded-full px-2 text-sm font-semibold transition"
            [class]="step() === s.id ? 'bg-primary text-primary-fg shadow-sm' : 'text-muted hover:text-text'"
            [id]="idPrefix() + '-tab-' + s.id"
            [attr.aria-selected]="step() === s.id"
            [attr.aria-controls]="idPrefix() + '-panel'"
            [attr.tabindex]="step() === s.id ? 0 : -1"
            (click)="go(s.id)"
          >
            <span class="opacity-70">{{ i + 1 }}</span> {{ s.id === 'service' ? v.service : s.label }}
          </button>
        }
      </div>
    }

    <div class="phone mx-auto" [class.phone-flow]="mode() === 'flow'">
      <div class="phone-notch" aria-hidden="true"></div>
      <div
        class="screen flex flex-col bg-surface text-text"
        [style]="vars()"
        [class.dark]="t.tokens.dark"
        [class.glassy]="glass()"
        role="group"
        [attr.aria-label]="'Preview of a ' + t.label + ' booking page'"
      >
        <div class="flex h-9 shrink-0 items-center justify-between px-6 pt-1 text-[11px] font-semibold text-text" aria-hidden="true">
          <span>9:41</span>
          <span class="flex items-center gap-1"><span class="h-2 w-4 rounded-sm bg-current opacity-80"></span></span>
        </div>

        @if (mode() === 'compact') {
          <div class="min-h-0 flex-1 overflow-y-auto" tabindex="0" [attr.aria-label]="t.label + ' booking page preview content'">
            <div class="hero-band mx-3 rounded-theme p-4 text-primary-fg">
              <div class="flex items-center gap-2.5">
                <span class="grid size-10 shrink-0 place-items-center rounded-theme-sm bg-primary-fg/15 ring-1 ring-primary-fg/25">
                  <be-icon [name]="t.icon" [size]="20" />
                </span>
                <div class="min-w-0">
                  <p class="truncate font-display text-base leading-tight font-bold">{{ business() }}</p>
                  <p class="text-[11px] font-semibold">{{ t.label }}</p>
                </div>
              </div>
              <p class="mt-3 text-[13px] leading-snug">{{ t.copy.heroTagline }}</p>
            </div>

            <p class="eyebrow mt-4 px-4">{{ v.servicePlural }}</p>
            <ul class="mt-2 space-y-2 px-3">
              @for (p of t.servicePresets.slice(0, 3); track p.name; let i = $index) {
                <li>
                  <button
                    type="button"
                    class="svc flex w-full min-h-11 items-center gap-3 rounded-theme-sm border bg-surface-alt px-3 py-2.5 text-left transition"
                    [class]="selected() === i ? 'border-primary ring-2 ring-primary/25' : 'border-border'"
                    [attr.aria-pressed]="selected() === i"
                    (click)="selected.set(i)"
                  >
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-[13px] font-semibold">{{ p.name }}</span>
                      <span class="block text-[11px] text-muted">{{ duration(p.duration) }}</span>
                    </span>
                    <span class="text-[13px] font-bold text-primary-ink">{{ price(p.price) }}</span>
                  </button>
                </li>
              }
            </ul>

            <p class="eyebrow mt-4 px-4">Tomorrow</p>
            <div class="mt-2 space-y-2 px-3 pb-4">
              @for (g of slots.slice(0, 2); track g.label; let gi = $index) {
                <div>
                  <p class="mb-1 text-[11px] font-semibold text-muted">{{ g.label }}</p>
                  <div class="grid grid-cols-4 gap-1.5">
                    @for (s of g.slots; track s.time) {
                      @let key = g.label + s.time;
                      <button
                        type="button"
                        class="min-h-11 rounded-theme-sm border text-xs font-semibold transition disabled:line-through disabled:opacity-45"
                        [class]="slot() === key ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface-alt text-text'"
                        [disabled]="s.taken"
                        [attr.aria-pressed]="slot() === key"
                        [attr.aria-label]="g.label + ' ' + s.time + (s.taken ? ', booked' : '')"
                        (click)="slot.set(key)"
                      >
                        {{ s.time }}
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          </div>
          <div class="shrink-0 border-t border-border bg-surface-alt/90 p-3">
            <span class="flex min-h-11 w-full items-center justify-center gap-2 rounded-theme-sm bg-primary px-4 text-sm font-semibold text-primary-fg shadow-sm">
              {{ t.copy.ctaLabel }} <be-icon name="arrow-right" [size]="16" />
            </span>
          </div>
        } @else {
          <div class="flex shrink-0 items-center gap-2 border-b border-border px-4 pb-3">
            <be-icon name="arrow-left" [size]="16" class="text-muted" />
            <p class="min-w-0 flex-1 truncate text-[13px] font-semibold">Book at {{ business() }}</p>
            <span class="text-[11px] font-semibold text-muted">{{ stepIndex() + 1 }} / 3</span>
          </div>
          <div class="flex shrink-0 gap-1 px-4 pt-2" aria-hidden="true">
            @for (s of steps; track s.id; let i = $index) {
              <span class="h-1 flex-1 rounded-full" [class]="i <= stepIndex() ? 'bg-primary' : 'bg-border'"></span>
            }
          </div>

          <div
            class="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-4"
            role="tabpanel"
            tabindex="0"
            [id]="idPrefix() + '-panel'"
            [attr.aria-labelledby]="idPrefix() + '-tab-' + step()"
          >
            @if (done()) {
              <div class="pop flex flex-col items-center pt-10 text-center">
                <span class="grid size-16 place-items-center rounded-full bg-primary text-primary-fg shadow-lg"><be-icon name="check" [size]="30" /></span>
                <p class="mt-4 font-display text-xl font-bold">{{ v.booking }} requested</p>
                <p class="mt-1 text-[13px] text-muted">{{ chosen()?.name }} · tomorrow {{ slotTime() }}</p>
                <p class="mt-4 rounded-theme-sm bg-primary/10 px-3 py-2 text-xs text-text">This is a preview. Nothing was booked.</p>
                <button type="button" class="mt-4 min-h-11 rounded-full px-4 text-sm font-semibold text-primary-ink underline-offset-4 hover:underline" (click)="restart()">
                  Start over
                </button>
              </div>
            } @else {
              @switch (step()) {
                @case ('service') {
                  <h3 class="font-display text-lg leading-tight font-bold">Choose {{ withArticle(v.service.toLowerCase()) }}</h3>
                  <ul class="mt-3 space-y-2">
                    @for (p of t.servicePresets; track p.name; let i = $index) {
                      <li>
                        <button
                          type="button"
                          class="svc flex w-full min-h-11 items-start gap-3 rounded-theme-sm border bg-surface-alt p-3 text-left transition"
                          [class]="selected() === i ? 'border-primary ring-2 ring-primary/25' : 'border-border'"
                          [attr.aria-pressed]="selected() === i"
                          (click)="selected.set(i)"
                        >
                          <span class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2" [class]="selected() === i ? 'border-primary bg-primary text-primary-fg' : 'border-border'">
                            @if (selected() === i) {
                              <be-icon name="check" [size]="12" [stroke]="3" />
                            }
                          </span>
                          <span class="min-w-0 flex-1">
                            <span class="block text-[13px] leading-snug font-semibold">{{ p.name }}</span>
                            <span class="mt-0.5 block text-[11px] text-muted">{{ duration(p.duration) }}@if (p.category) { · {{ p.category }} }</span>
                          </span>
                          <span class="text-[13px] font-bold text-primary-ink">{{ price(p.price) }}</span>
                        </button>
                      </li>
                    }
                  </ul>
                }
                @case ('time') {
                  <h3 class="font-display text-lg leading-tight font-bold">Pick a time</h3>
                  <div class="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
                    @for (d of days; track d.iso; let i = $index) {
                      <button
                        type="button"
                        class="flex min-h-14 w-12 shrink-0 flex-col items-center justify-center rounded-theme-sm border text-center transition"
                        [class]="day() === i ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface-alt'"
                        [attr.aria-pressed]="day() === i"
                        (click)="day.set(i)"
                      >
                        <span class="text-[10px] font-semibold uppercase" [class.opacity-80]="day() === i" [class.text-muted]="day() !== i">{{ d.weekday }}</span>
                        <span class="text-sm font-bold">{{ d.day }}</span>
                      </button>
                    }
                  </div>
                  @for (g of slots; track g.label) {
                    <p class="mt-3 mb-1.5 text-[11px] font-semibold text-muted">{{ g.label }}</p>
                    <div class="grid grid-cols-4 gap-1.5">
                      @for (s of g.slots; track s.time) {
                        @let key = g.label + s.time;
                        <button
                          type="button"
                          class="min-h-11 rounded-theme-sm border text-xs font-semibold transition disabled:line-through disabled:opacity-45"
                          [class]="slot() === key ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface-alt text-text'"
                          [disabled]="s.taken"
                          [attr.aria-pressed]="slot() === key"
                          [attr.aria-label]="g.label + ' ' + s.time + (s.taken ? ', booked' : '')"
                          (click)="slot.set(key)"
                        >
                          {{ s.time }}
                        </button>
                      }
                    </div>
                  }
                }
                @case ('details') {
                  <h3 class="font-display text-lg leading-tight font-bold">Your details</h3>
                  <div class="mt-3 space-y-3.5">
                    <div>
                      <label class="label" [for]="idPrefix() + '-name'">Name</label>
                      <input [id]="idPrefix() + '-name'" class="input preview-input" disabled [value]="sampleClient" />
                    </div>
                    <div>
                      <label class="label" [for]="idPrefix() + '-phone'">Phone</label>
                      <input [id]="idPrefix() + '-phone'" class="input preview-input" type="tel" disabled value="+91 98765 43210" />
                    </div>
                  </div>
                  @if (t.intakeFields.length) {
                    <p class="mt-5 font-display text-[15px] font-bold">A few details for your {{ v.staff.toLowerCase() }}</p>
                    <p class="mb-3 text-[11px] text-muted">Asked only by {{ t.label }} businesses.</p>
                    <be-intake-preview [fields]="t.intakeFields" [idPrefix]="idPrefix() + '-intake'" />
                  }
                }
              }
            }
          </div>

          @if (!done()) {
            <div class="shrink-0 border-t border-border bg-surface-alt/90 p-3">
              @if (chosen(); as c) {
                <p class="mb-2 truncate text-center text-[11px] text-muted">
                  {{ c.name }} · {{ price(c.price) }} · {{ duration(c.duration) }}@if (slotTime()) { · {{ slotTime() }} }
                </p>
              }
              <button
                type="button"
                class="flex min-h-11 w-full items-center justify-center gap-2 rounded-theme-sm bg-primary px-4 text-sm font-semibold text-primary-fg shadow-sm transition hover:brightness-110 active:scale-[0.99]"
                (click)="next()"
              >
                {{ step() === 'details' ? t.copy.ctaLabel : 'Continue' }} <be-icon name="arrow-right" [size]="16" />
              </button>
            </div>
          }
        }
      </div>
    </div>
  `,
  styles: `
    .phone {
      position: relative;
      width: 300px;
      max-width: 100%;
      padding: 10px;
      border-radius: 2.75rem;
      background: #0b0d12;
      box-shadow:
        0 0 0 1px rgb(255 255 255 / 0.08),
        0 40px 80px -30px rgb(15 23 42 / 0.55),
        0 20px 40px -20px rgb(15 23 42 / 0.35);
    }
    .phone-notch {
      position: absolute;
      top: 16px;
      left: 50%;
      z-index: 2;
      width: 84px;
      height: 22px;
      transform: translateX(-50%);
      border-radius: 9999px;
      background: #0b0d12;
    }
    .screen {
      height: 560px;
      overflow: hidden;
      border-radius: 2.15rem;
      transition: background-color 300ms ease, color 300ms ease;
    }
    .phone-flow .screen {
      height: 600px;
    }
    .hero-band {
      background:
        radial-gradient(120% 90% at 100% 0%, color-mix(in oklab, var(--accent) 45%, transparent), transparent 60%),
        var(--primary);
      transition: background-color 300ms ease;
    }
    .glassy .svc {
      background: color-mix(in oklab, var(--surface-alt) 70%, transparent);
      backdrop-filter: blur(12px);
    }
    .preview-input {
      min-height: 40px;
      padding: 0.5rem 0.75rem;
      font-size: 0.8125rem;
    }
  `,
})
export class PhonePreview {
  private readonly themes = inject(ThemeService);

  readonly theme = input.required<AppTheme>();
  readonly business = input('Your business');
  readonly mode = input<'compact' | 'flow'>('compact');
  /** Prefix for element ids (several previews can share a page). */
  readonly idPrefix = input('phone');

  protected readonly steps = STEPS;
  protected readonly slots = SAMPLE_SLOTS;
  protected readonly days = sampleDays(5);
  protected readonly sampleClient = SAMPLE_CLIENTS[0];
  protected readonly withArticle = withArticle;
  protected readonly duration = formatDuration;
  protected readonly price = presetPrice;

  protected readonly vars = computed(() => themeStyle(this.theme()));
  protected readonly glass = computed(() => this.theme().layout.cardStyle === 'glass');

  /** Selections reset when the trade changes. */
  protected readonly selected = linkedSignal<AppTheme, number>({ source: this.theme, computation: () => 0 });
  protected readonly slot = linkedSignal<AppTheme, string | null>({ source: this.theme, computation: () => 'Morning10:30' });
  protected readonly step = linkedSignal<AppTheme, Step>({ source: this.theme, computation: () => 'service' });
  protected readonly done = linkedSignal<AppTheme, boolean>({ source: this.theme, computation: () => false });
  protected readonly day = signal(1);

  protected readonly stepIndex = computed(() => STEPS.findIndex((s) => s.id === this.step()));
  protected readonly chosen = computed<ServicePreset | null>(() => this.theme().servicePresets[this.selected()] ?? null);
  protected readonly slotTime = computed(() => {
    const key = this.slot();
    if (!key) return '';
    const g = SAMPLE_SLOTS.find((x) => key.startsWith(x.label));
    return g ? key.slice(g.label.length) : '';
  });

  constructor() {
    effect(() => this.themes.loadFonts(this.theme()));
  }

  protected go(step: Step): void {
    this.done.set(false);
    this.step.set(step);
  }

  protected next(): void {
    const i = this.stepIndex();
    if (i < STEPS.length - 1) this.step.set(STEPS[i + 1].id);
    else this.done.set(true);
  }

  protected restart(): void {
    this.done.set(false);
    this.step.set('service');
  }

  /** Arrow keys move between the step tabs (WAI-ARIA tabs pattern). */
  protected onTabKey(e: KeyboardEvent): void {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const next = STEPS[(this.stepIndex() + delta + STEPS.length) % STEPS.length].id;
    this.go(next);
    const el = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`#${this.idPrefix()}-tab-${next}`);
    el?.focus();
  }
}
