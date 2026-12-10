import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMoney } from '../../core/tenant/tenant.service';
import { ThemeService } from '../../core/theme/theme.service';
import { formatDuration } from '../../core/util/booking-time';
import { ALL_THEMES, BRAND_THEME, THEME_REGISTRY } from '../../themes/registry';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';
import { DemoDirectory } from './demo-directory';
import { presetPrice, sampleBusinessName, sampleDay, sampleReminder, tradeFromParam, withArticle } from './demo-content';
import { MarketingFooter } from './marketing-footer';
import { MarketingHeader } from './marketing-header';
import { PhonePreview } from './phone-preview';

/**
 * `/demo/:trade` — sales demo, fully themed with the trade's theme (applied to the whole page and
 * reset to the brand theme on leave). Everything trade-specific comes from the theme registry.
 */
@Component({
  selector: 'be-trade-demo',
  imports: [NgTemplateOutlet, RouterLink, Button, Icon, MarketingFooter, MarketingHeader, PhonePreview],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  styleUrl: './marketing.css',
  templateUrl: './demo.html',
  styles: `
    .hero-dark {
      background:
        radial-gradient(55% 70% at 85% 15%, color-mix(in oklab, var(--accent) 30%, transparent), transparent 70%),
        radial-gradient(60% 80% at 10% 0%, color-mix(in oklab, var(--primary) 45%, transparent), transparent 70%),
        color-mix(in oklab, var(--primary) 22%, #07090d);
    }
    .hero-art {
      background:
        radial-gradient(90% 70% at 20% 10%, color-mix(in oklab, var(--accent) 70%, transparent) 0%, transparent 60%),
        linear-gradient(135deg, var(--primary) 0%, color-mix(in oklab, var(--primary) 55%, var(--accent)) 100%);
    }
    .blob {
      position: absolute;
      border-radius: 9999px;
      filter: blur(48px);
      opacity: 0.45;
      pointer-events: none;
    }
    .glass-card {
      background: color-mix(in oklab, var(--surface-alt) 70%, transparent);
      backdrop-filter: blur(14px) saturate(1.2);
    }
    .stack-card {
      transition: transform 300ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .wa {
      background: #efeae2;
      color: #111b21;
    }
    .wa-head {
      background: #075e54;
      color: #fff;
    }
    .wa-bubble {
      background: #d9fdd3;
      color: #111b21;
    }
    .wa-meta {
      color: #4a5a63;
    }
  `,
})
export class TradeDemo implements OnDestroy {
  private readonly themes = inject(ThemeService);
  private readonly demos = inject(DemoDirectory);
  private readonly origin = inject(DOCUMENT).location?.origin ?? '';

  /** Route param (component input binding). Unknown values are redirected by the route guard. */
  readonly trade = input<string>();

  protected readonly all = ALL_THEMES;
  protected readonly theme = computed(() => THEME_REGISTRY[tradeFromParam(this.trade())]);
  protected readonly v = computed(() => this.theme().vocab);
  protected readonly generic = BRAND_THEME.vocab;
  protected readonly live = computed(() => this.demos.forTrade(this.theme().id));
  protected readonly business = computed(() => sampleBusinessName(this.live()?.name));
  protected readonly glass = computed(() => this.theme().layout.cardStyle === 'glass');
  protected readonly sectionPad = computed(() => (this.theme().layout.density === 'compact' ? 'py-12 sm:py-16' : 'py-16 sm:py-24'));

  protected readonly reminder = computed(() => sampleReminder(this.theme(), this.business(), `${this.origin}/booking/BE-7K2Q`));
  protected readonly today = computed(() => sampleDay(this.theme()));
  protected readonly revenue = computed(() => formatMoney(this.today().reduce((sum, b) => sum + b.price, 0)));

  /** Generic word → this trade's word. */
  protected readonly vocabRows = computed(() => {
    const v = this.v();
    const g = this.generic;
    return [
      { generic: g.staff, trade: v.staff, icon: 'user' },
      { generic: g.client, trade: v.client, icon: 'users' },
      { generic: g.service, trade: v.service, icon: 'tag' },
      { generic: g.booking, trade: v.booking, icon: 'calendar' },
    ];
  });

  protected readonly phrases = computed(() => {
    const v = this.v();
    return [`Book ${withArticle(v.staff)}`, `Your ${v.clientPlural.toLowerCase()}`, `All ${v.servicePlural.toLowerCase()}`, `Upcoming ${v.bookingPlural.toLowerCase()}`];
  });

  protected readonly withArticle = withArticle;
  protected readonly duration = formatDuration;
  protected readonly price = presetPrice;
  protected readonly money = formatMoney;

  constructor() {
    effect(() => this.themes.apply(this.theme().id));
  }

  ngOnDestroy(): void {
    this.themes.reset();
  }
}
