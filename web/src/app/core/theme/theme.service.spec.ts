import { TestBed } from '@angular/core/testing';
import { THEME_REGISTRY } from '../../themes/registry';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  let service: ThemeService;
  let el: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ThemeService);
    el = document.createElement('div');
  });

  it('starts on the neutral brand theme', () => {
    expect(service.theme().id).toBe('brand');
  });

  it('writes the trade tokens as CSS variables on the element', () => {
    service.apply('salon', el);
    expect(el.style.getPropertyValue('--primary')).toBe('#C2185B');
    expect(el.style.getPropertyValue('--accent')).toBe('#F5C26B');
    expect(el.style.getPropertyValue('--surface')).toBe('#FFF8F6');
    expect(el.style.getPropertyValue('--radius')).toBe('18px');
    expect(el.style.getPropertyValue('--font-display')).toContain('Playfair Display');
    expect(el.dataset['theme']).toBe('salon');
    expect(el.classList.contains('dark')).toBe(false);
    // Scoped preview: the page's active theme (vocabulary) is untouched.
    expect(service.theme().id).toBe('brand');
  });

  it('makes the theme active when applied to the page', () => {
    service.apply('salon');
    expect(service.theme().id).toBe('salon');
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('#C2185B');
    service.reset();
  });

  it('derives button text and ink for an owner colour, and switches appearance', () => {
    service.apply('pet', el, { primary: '#FDE047', appearance: 'dark' });
    expect(el.classList.contains('dark')).toBe(true);
    expect(el.style.getPropertyValue('--primary-fg')).not.toBe('#FFFFFF');
    expect(el.style.getPropertyValue('--primary-ink')).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('toggles the dark class for car detailing', () => {
    service.apply(THEME_REGISTRY.detailing, el);
    expect(el.classList.contains('dark')).toBe(true);
    service.apply('pet', el);
    expect(el.classList.contains('dark')).toBe(false);
  });

  it('lets owner overrides win, ignoring empty values', () => {
    service.apply('physio', el, { primary: '#123456', accent: '' });
    expect(el.style.getPropertyValue('--primary')).toBe('#123456');
    expect(el.style.getPropertyValue('--accent')).toBe('#7DD3C0');
  });

  it('injects each Google Font family only once', () => {
    service.apply('tutor', el);
    service.apply('tutor', el);
    const links = document.head.querySelectorAll('link[data-font="Poppins"]');
    expect(links.length).toBe(1);
    expect((links[0] as HTMLLinkElement).href).toContain('family=Poppins');
  });

  it('looks up vocabulary words', () => {
    service.apply('physio');
    expect(service.word('client')).toBe('Patient');
    expect(service.word('staff', true)).toBe('Therapists');
    service.reset();
  });
});
