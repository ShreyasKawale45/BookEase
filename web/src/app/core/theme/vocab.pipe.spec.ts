import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';
import { VocabPipe } from './vocab.pipe';

describe('VocabPipe', () => {
  let pipe: VocabPipe;
  let theme: ThemeService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    theme = TestBed.inject(ThemeService);
    pipe = TestBed.runInInjectionContext(() => new VocabPipe());
  });

  it('returns trade words for the active theme', () => {
    theme.apply('salon');
    expect(pipe.transform('staff')).toBe('Stylist');
    expect(pipe.transform('client')).toBe('Guest');
    expect(pipe.transform('service', 'plural')).toBe('Treatments');
  });

  it('updates when the theme changes', () => {
    theme.apply('salon');
    expect(pipe.transform('staff')).toBe('Stylist');
    theme.apply('pet');
    expect(pipe.transform('staff')).toBe('Groomer');
    theme.apply('detailing');
    expect(pipe.transform('service')).toBe('Package');
  });

  it('supports lower-casing', () => {
    theme.apply('physio');
    expect(pipe.transform('client', 'plural', 'lower')).toBe('patients');
  });

  it('uses generic words on the brand theme', () => {
    theme.reset();
    expect(pipe.transform('staff', 'plural')).toBe('Staff');
  });
});
