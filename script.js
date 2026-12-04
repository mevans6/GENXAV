import { mountIntakeGuard } from './intake-guard.js';

const form = document.querySelector('#intake-form');
const error = document.querySelector('#form-error');
const formPanel = document.querySelector('#form-panel');
const successPanel = document.querySelector('#success-panel');
const guard = form ? mountIntakeGuard(form, 'project-intake') : null;
let intakeId = crypto.randomUUID();
form?.addEventListener('input', () => { intakeId = crypto.randomUUID(); });
form?.addEventListener('submit', async event => {
  event.preventDefault();
  const data = new FormData(form), issues = [], submit = form.querySelector('[type="submit"]');
  if (submit.disabled) return;
  if (!data.get('name')?.trim()) issues.push('name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.get('email') || '')) issues.push('a valid email address');
  if (!data.get('phone')?.trim()) issues.push('phone');
  if ((data.get('description') || '').trim().length < 12) issues.push('a project description of at least 12 characters');
  if (issues.length) { error.textContent = `Please add ${issues.join(', ')}.`; error.hidden = false; return; }
  error.hidden = true; submit.disabled = true; submit.textContent = 'Sending…';
  try {
    const turnstile_token = await guard.token();
    const response = await fetch('/api/intake', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...Object.fromEntries(data), id: intakeId, turnstile_token }),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Your request could not be sent. Please try again.');
    formPanel.hidden = true; successPanel.hidden = false; successPanel.focus();
  } catch (e) {
    guard.reset();
    error.textContent = e.message || 'Your request could not be sent. Please call (704) 247-7074 or email matt@genxav.com.';
    error.hidden = false;
  } finally { submit.disabled = false; submit.textContent = 'Send project intake'; }
});
document.querySelector('#send-another')?.addEventListener('click', () => {
  form.reset(); guard.restart(); intakeId = crypto.randomUUID();
  successPanel.hidden = true; formPanel.hidden = false;
  form.querySelector('[name="name"]')?.focus();
});
document.querySelector('#year').textContent = new Date().getFullYear();
