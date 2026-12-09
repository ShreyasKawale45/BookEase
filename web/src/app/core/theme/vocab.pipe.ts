import { Pipe, PipeTransform, inject } from '@angular/core';
import { VocabKey } from '../../themes/types';
import { ThemeService } from './theme.service';

/**
 * Trade vocabulary. Components never hard-code trade words:
 *   {{ 'staff' | vocab }}                 → "Stylist" / "Therapist" / "Groomer"
 *   {{ 'staff' | vocab:'plural' }}        → "Stylists"
 *   {{ 'client' | vocab:'plural':'lower' }} → "patients"
 *
 * Impure + reads the ThemeService signal, so it updates instantly when the theme changes.
 */
@Pipe({ name: 'vocab', pure: false })
export class VocabPipe implements PipeTransform {
  private readonly theme = inject(ThemeService);

  transform(key: VocabKey, form: 'singular' | 'plural' = 'singular', casing?: 'lower'): string {
    const word = this.theme.word(key, form === 'plural');
    return casing === 'lower' ? word.toLowerCase() : word;
  }
}
