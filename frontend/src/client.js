export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const endpoint = path => '/api' + path;
export async function request(path, {method = 'GET', data, form = false, signal} = {}) {
  const options = {method, signal, headers: {}, credentials: 'same-origin'};
  if (method !== 'GET') {
    const csrfResponse = await fetch(endpoint('/auth/csrf'), {credentials:'same-origin', signal});
    if (!csrfResponse.ok) throw new ApiError(csrfResponse.status, 'Could not start a secure request.');
    const csrf = await csrfResponse.json();
    options.headers[csrf.headerName] = csrf.token;
    if (data) {
      options.headers['Content-Type'] = form ? 'application/x-www-form-urlencoded' : 'application/json';
      options.body = form ? new URLSearchParams(data) : JSON.stringify(data);
    }
  }
  let response;
  try { response = await fetch(endpoint(path), options); }
  catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(503, 'Could not reach the server. Check that Spring Boot is running.');
  }
  if (response.status === 204) return;
  const json = await response.json().catch(() => null);
  if (!response.ok || json === null) {
    const messages = {
      400:'Check the details you entered.',
      401:path === '/auth/login' ? 'Email or password is incorrect.' : 'Log in to continue.',
      403:'The session changed. Retry the action or log in again.',
      500:'The server could not complete this request. Check the Spring Boot terminal.',
    };
    throw new ApiError(response.status, json?.message || messages[response.status] ||
      'Could not get a response from Spring Boot.');
  }
  return json;
}

const padding = n => String(n).padStart(2,'0');
export function today(now = new Date()) {
  return [now.getFullYear(), padding(now.getMonth()+1), padding(now.getDate())].join('-');
}
export function toPaise(value) {
  const str = String(value);
  const [whole, fraction = ''] = str.replace(/^-/,'').split('.');
  return (BigInt(whole)*100n + BigInt((fraction+'00').slice(0,2))) * (str.startsWith('-') ? -1n : 1n);
}
const inr = new Intl.NumberFormat('en-IN', {maximumFractionDigits:0});
export function rupees(value) {
  const n = toPaise(value);
  const a = n < 0n ? -n : n;
  return (n < 0n ? '−' : '') + '₹' + inr.format(a / 100n) + '.' + padding(a % 100n);
}
export function dateLabel(value) {
  return new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
}
export function monthLabel(value) {
  return new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'-01T00:00:00Z'));
}
export function percent(numerator, denominator) {
  const cents = toPaise(denominator);
  return cents <= 0n ? 0 : Number(toPaise(numerator)*10000n/cents) / 100;
}
