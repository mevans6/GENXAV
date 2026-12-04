type Turnstile = {
  ready: (callback: () => void) => void;
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  getResponse: (id: string) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: Turnstile } }
let scriptReady: Promise<void> | undefined;
function loadTurnstile() {
  if (window.turnstile) return new Promise<void>(resolve => window.turnstile!.ready(resolve));
  if (!scriptReady) scriptReady = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    const timeout = window.setTimeout(() => { script.remove(); reject(Error('Security check timed out. Please refresh and try again.')); }, 15000);
    script.onload = () => {
      if (!window.turnstile) { clearTimeout(timeout); reject(Error('Security check could not load. Please refresh and try again.')); return; }
      window.turnstile.ready(() => { clearTimeout(timeout); resolve(); });
    };
    script.onerror = () => { clearTimeout(timeout); script.remove(); reject(Error('Security check could not load. Please refresh and try again.')); };
    document.head.append(script);
  }).catch(error => { scriptReady = undefined; throw error; });
  return scriptReady;
}

// Shared by the static project form and the React consulting form; no new library.
export function mountIntakeGuard(form: HTMLFormElement, action: 'project-intake' | 'consulting-intake') {
  const rendered = form.querySelector<HTMLInputElement>('[name="rendered_at"]')!;
  const container = form.querySelector<HTMLElement>('[data-intake-verification]')!;
  rendered.value = String(Date.now());
  let widget: string | undefined;
  let configured = false;
  let disposed = false;
  const ready = (async () => {
    const response = await fetch('/api/consulting/intake/config', { cache: 'no-store' });
    if (!response.ok) throw Error('Security check could not load. Please refresh and try again.');
    const config = await response.json();
    if (!config.turnstileSiteKey || disposed) return;
    configured = true;
    await loadTurnstile();
    if (disposed) return;
    widget = window.turnstile!.render(container, {
      sitekey: config.turnstileSiteKey, action, theme: 'auto', size: 'flexible',
      appearance: 'interaction-only', tabindex: 0,
      // The widget stays keyboard-accessible if a managed challenge needs interaction.
      'refresh-expired': 'auto',
    });
  })();
  // Defer any loading error to the form's accessible submit error, without an unhandled rejection.
  void ready.catch(() => {});
  return {
    async token() {
      await ready;
      const token = widget === undefined ? '' : window.turnstile!.getResponse(widget);
      if (configured && !token) throw Error('Please complete the security check below, then submit again. If it does not appear, refresh the page.');
      return token;
    },
    reset() { if (widget !== undefined) window.turnstile?.reset(widget); },
    restart() { rendered.value = String(Date.now()); if (widget !== undefined) window.turnstile?.reset(widget); },
    destroy() { disposed = true; if (widget !== undefined) window.turnstile?.remove(widget); },
  };
}
