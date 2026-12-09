/** Anonymous customer-facing pages: no session restore, no login redirects. */
const PUBLIC_PAGE = /^\/(b|booking)\//;
/** Anonymous API endpoints (tenant resolved from slug / booking reference). */
const PUBLIC_API = '/api/public/';

export function isPublicPage(path: string | null | undefined): boolean {
  return PUBLIC_PAGE.test(path ?? '');
}

export function isPublicApi(url: string): boolean {
  return url.includes(PUBLIC_API);
}
