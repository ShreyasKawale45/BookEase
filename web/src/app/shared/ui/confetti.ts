import { ChangeDetectionStrategy, Component } from '@angular/core';

interface Piece {
  left: number;
  delay: number;
  duration: number;
  drift: number;
  rotate: number;
  color: string;
  round: boolean;
}

const COLORS = ['var(--primary)', 'var(--accent)', '#34d399', '#60a5fa', '#f472b6'];

/** One-shot CSS confetti burst (decorative; hidden from assistive tech, off for reduced motion). */
@Component({
  selector: 'be-confetti',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none absolute inset-x-0 top-0 h-[70vh] overflow-hidden', 'aria-hidden': 'true' },
  template: `
    @for (p of pieces; track $index) {
      <i
        class="piece"
        [class.round]="p.round"
        [style.left.%]="p.left"
        [style.background]="p.color"
        [style.animation-delay.ms]="p.delay"
        [style.animation-duration.ms]="p.duration"
        [style.--drift.px]="p.drift"
        [style.--rot.deg]="p.rotate"
      ></i>
    }
  `,
  styles: `
    .piece {
      position: absolute;
      top: -12px;
      width: 8px;
      height: 14px;
      border-radius: 2px;
      opacity: 0;
      animation-name: be-confetti-fall;
      animation-timing-function: cubic-bezier(0.25, 0.6, 0.4, 1);
      animation-fill-mode: forwards;
    }
    .piece.round {
      width: 9px;
      height: 9px;
      border-radius: 9999px;
    }
    @keyframes be-confetti-fall {
      0% { opacity: 1; transform: translate3d(0, 0, 0) rotate(0deg); }
      85% { opacity: 1; }
      100% { opacity: 0; transform: translate3d(var(--drift), 70vh, 0) rotate(var(--rot)); }
    }
    @media (prefers-reduced-motion: reduce) {
      .piece { display: none; }
    }
  `,
})
export class Confetti {
  protected readonly pieces: Piece[] = Array.from({ length: 70 }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 500,
    duration: 1800 + Math.random() * 1600,
    drift: (Math.random() - 0.5) * 220,
    rotate: (Math.random() - 0.5) * 1080,
    color: COLORS[i % COLORS.length],
    round: i % 3 === 0,
  }));
}
