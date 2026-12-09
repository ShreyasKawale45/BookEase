import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';
import { VocabPipe } from './vocab.pipe';

describe('VocabPipe', () => {
  let pipe: VocabPipe;
  let theme: ThemeService;
  const el = document.createElement('div');

  beforeEach(() => {
    TestBed.configureTestingModule({});
    theme = TestBed.inject(ThemeService);
    pipe = TestBed.runInInjectionContext(() => new VocabPipe());
  });

  it('returns trade words for the active theme', () => {
    theme.apply('salon', el);
    expect(pipe.transform('staff')).toBe('Stylist');
    expect(pipe.transform('client')).toBe('Guest');
    expect(pipe.transform('service', 'plural')).toBe('Treatments');
  });

  it('updates when the theme changes', () => {
    theme.apply('salon', el);
    expect(pipe.transform('staff')).toBe('Stylist');
    theme.apply('pet', el);
    expect(pipe.transform('staff')).toBe('Groomer');
    theme.apply('detailing', el);
    expect(pipe.transform('service')).toBe('Package');
  });

  it('supports lower-casing', () => {
    theme.apply('physio', el);
    expect(pipe.transform('client', 'plural', 'lower')).toBe('patients');
  });

  it('uses generic words on the brand theme', () => {
    theme.reset(el);
    expect(pipe.transform('staff', 'plural')).toBe('Staff');
  });
});
