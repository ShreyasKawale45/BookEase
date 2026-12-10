import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PublicServiceDto } from '../../core/api/models';
import { formatMoney } from '../../core/tenant/tenant.service';
import { VocabPipe } from '../../core/theme/vocab.pipe';
import { WEEKDAYS } from '../../core/util/hours';
import { formatDuration, formatInZone, hoursForWeekday, todayInZone } from '../../core/util/booking-time';
import { countryCodeForCurrency, telLink, whatsappLink } from '../../core/util/whatsapp';
import { Avatar } from '../../shared/ui/avatar';
import { Button } from '../../shared/ui/button';
import { Chip } from '../../shared/ui/card';
import { Icon } from '../../shared/ui/icon';
import { Stars } from '../../shared/ui/stars';
import { PublicBusinessService } from './public-business.service';
import { BusinessReviews } from './reviews/business-reviews';
import { formatAverage, reviewCountLabel } from './reviews/review-utils';

/** /b/:slug — the business's public page: hero, services, team, reviews, hours, location. */
@Component({
  selector: 'be-business-home',
  imports: [NgTemplateOutlet, RouterLink, VocabPipe, Avatar, Button, BusinessReviews, Chip, Icon, Stars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './business-home.html',
  styleUrl: './public.css',
})
export class BusinessHome {
  private readonly store = inject(PublicBusinessService);
  private readonly document = inject(DOCUMENT);

  protected readonly b = computed(() => this.store.business()!);
  protected readonly theme = this.store.theme;
  protected readonly layout = computed(() => this.theme().layout);
  protected readonly compact = computed(() => this.layout().density === 'compact');

  protected readonly category = signal<string | null>(null);
  protected readonly categories = computed<string[]>(() =>
    Array.from(new Set(this.b().services.map((s) => s.category).filter((c): c is string => !!c))),
  );
  protected readonly visibleServices = computed(() => {
    const c = this.category();
    return c ? this.b().services.filter((s) => s.category === c) : this.b().services;
  });

  protected readonly fromPrice = computed(() => {
    const prices = this.b().services.map((s) => s.price);
    return prices.length ? formatMoney(Math.min(...prices), this.b().currency) : null;
  });

  /** Rating summary for the header, only once there are reviews. */
  protected readonly rating = computed(() => {
    const r = this.b().reviews;
    return r && r.count > 0 ? { value: r.average, average: formatAverage(r.average), count: reviewCountLabel(r.count) } : null;
  });

  protected readonly cc = computed(() => countryCodeForCurrency(this.b().currency));
  protected readonly callHref = computed(() => (this.b().phone ? telLink(this.b().phone) : null));
  protected readonly whatsappHref = computed(() => {
    const wa = this.b().whatsApp || this.b().phone;
    return wa ? whatsappLink(wa, `Hi ${this.b().name}!`, this.cc()) : null;
  });
  protected readonly mapsHref = computed(() => {
    const q = [this.b().name, this.b().address, this.b().city].filter(Boolean).join(', ');
    return this.b().address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
  });

  /** Weekday rows, Monday first, with today highlighted (business time zone). */
  protected readonly hours = computed(() => {
    const todayIso = todayInZone(this.b().timeZoneId);
    const [y, m, d] = todayIso.split('-').map(Number);
    const todayWeekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return WEEKDAYS.map((w) => ({
      label: w.long,
      text: hoursForWeekday(this.b().openingHours, w.value),
      today: w.value === todayWeekday,
    }));
  });

  /** "Open now · until 19:00" / "Closed now". */
  protected readonly openNow = computed(() => {
    const tz = this.b().timeZoneId;
    const now = formatInZone(new Date(), tz, { hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' });
    const [weekdayShort, hhmm] = now.split(' ');
    const weekday = WEEKDAYS.find((w) => w.short === weekdayShort)?.value;
    const range = this.b().openingHours.find((r) => r.weekday === weekday && r.start <= hhmm && hhmm < r.end);
    return range ? { open: true, text: `Open now · until ${range.end}` } : { open: false, text: 'Closed now' };
  });

  protected scrollToReviews(): void {
    const el = this.document.getElementById('reviews');
    if (!el) return;
    const reduce = this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    el.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }

  protected price(s: PublicServiceDto): string {
    return formatMoney(s.price, this.b().currency);
  }

  protected duration(min: number): string {
    return formatDuration(min);
  }

  protected deposit(s: PublicServiceDto): string | null {
    if (s.depositType === 'fixed' && s.depositValue > 0) return `${formatMoney(s.depositValue, this.b().currency)} deposit`;
    if (s.depositType === 'percent' && s.depositValue > 0) return `${s.depositValue}% deposit`;
    return null;
  }

  protected staffNames(s: PublicServiceDto): string | null {
    if (!s.staffIds.length || s.staffIds.length === this.b().staff.length) return null;
    return this.b()
      .staff.filter((m) => s.staffIds.includes(m.id))
      .map((m) => m.name.split(' ')[0])
      .join(', ');
  }
}
