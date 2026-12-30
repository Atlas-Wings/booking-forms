// The back-office calls (design/bookings/public-api-contract.md):
//   GET  /api/public/form?brand=…&product=…
//   GET  /api/public/availability?product=…&month=YYYY-MM&brand=…
//   POST /api/public/requests
// Server answers are read by the mappers in src/lib/api-shapes.ts, so a change in the Backend's
// shapes only touches that file. Errors: { error, message, ...extra }.
import { T } from '../config/copy';
import { mapAvailability, mapBrand, mapFormOff, mapFormResponse, mapSendErrorFields } from './api-shapes';
import { mockFormOff, mockCancelPayment, mockCheckPromo, mockLead, mockCreateHold, mockGetAvailability, mockGetForm, mockGetHold, mockPaymentStatus, mockReleaseHold, mockSendRequest } from './mock-data';
import type { BookingRequest, BookingResult, Brand, Checkout, FormOff, Hold, HoldBody, HoldError, LoadResult, MonthAvailability, PaymentState, Promo, PromoCheck, PromoError, SendError, LeadBody } from './types';

/**
 * The real back office by default. Local dev can use the mock with PUBLIC_USE_MOCK=true
 * (a production build never uses it).
 */
export const USE_MOCK = import.meta.env.DEV && import.meta.env.PUBLIC_USE_MOCK === 'true';

// Empty (the default): same-origin /api, which vercel.json rewrites to api.atlaswings.ma (no CORS needed).
// Local dev against a back office: PUBLIC_BACKOFFICE_API_URL=http://localhost:<port> (its CORS allows localhost:4321).
const API = (import.meta.env.PUBLIC_BACKOFFICE_API_URL ?? '').replace(/\/$/, '');
const TIMEOUT_MS = 15000;

async function call(path: string, init: RequestInit = {}): Promise<Response> {
	const ctrl = new AbortController();
	const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
	try {
		// No cookies: the public API is anonymous, so no CSRF token is needed.
		return await fetch(`${API}${path}`, { ...init, credentials: 'omit', signal: ctrl.signal, headers: { Accept: 'application/json', ...init.headers } });
	} finally {
		clearTimeout(t);
	}
}

const body = (res: Response) => res.json().catch(() => null) as Promise<Record<string, unknown> | null>;

// Owner, 30 Dec (design/form-off): a call the client starts (load, days, hold, promo, send) refused with 410 form_off
// shows the "not taking requests" page; BookingApp listens here. Payments already started are not refused.
// "side" = a background or side call (days, promo check): while the client's hold is active it does not switch the page
// (owner, 30 Dec: a client who is paying can finish); "block" = a refused new hold or request: it always does.
export type OffFrom = 'side' | 'block';
let offHook: ((off: FormOff, from: OffFrom) => void) | null = null;
export const onFormOff = (fn: ((off: FormOff, from: OffFrom) => void) | null) => { offHook = fn; };
const isOff = (res: Response, b: Record<string, unknown> | null) => res.status === 410 && String(b?.error ?? b?.code ?? '') === 'form_off';
const offNow = (off: FormOff, from: OffFrom) => { offHook?.(off, from); };
/** Mock: ?mock_off=1 (off from the start), later (refused from the next call after the load), hold (after the first hold;
 *  a live hold token still goes through). */
const mockOff = (from: OffFrom, holdToken: string | null = null) => { const o = mockFormOff(false, holdToken); if (o) offNow(o, from); return !!o; };
/** 404/410 product_* answers carry the brand, so "This product is not available" can still show it. */
const brandOf = (b: Record<string, unknown> | null): Brand | null => mapBrand(b?.brand as Parameters<typeof mapBrand>[0], API);

/** Load the brand, the product and the form settings. */
export async function getForm(productId: string | null, brandId: string | null, productName: string | null = null): Promise<LoadResult> {
	if (USE_MOCK) { const off = mockFormOff(true); return off ? { status: 'off', off } : mockGetForm(productId, brandId, productName); }
	try {
		const q = new URLSearchParams();
		if (brandId) q.set('brand', brandId);
		if (productId) q.set('product', productId);
		const res = await call(`/api/public/form?${q}`);
		const b = await body(res);
		if (res.ok) return mapFormResponse(b, API, productName);
		if (isOff(res, b)) return { status: 'off', off: mapFormOff(b, API) };
		const code = String(b?.error ?? '');
		// brand_required (no aw_brand), brand_not_found, brand_inactive → "This booking page is not available".
		if (code.startsWith('brand')) return { status: 'inactive' };
		// product_required, product_not_found, product_inactive → "This product is not available".
		if (code.startsWith('product')) { const brand = brandOf(b); return brand ? { status: 'noProduct', brand } : { status: 'inactive' }; }
		return { status: 'error' }; // 429, 5xx, anything else: "We could not load the booking form" + Try again
	} catch {
		return { status: 'error' };
	}
}

/** The open, closed and full days of one month ("YYYY-MM"), with the day prices. Throws on any failure. */
export async function getAvailability(productId: string, brandId: string, month: string, holdToken?: string | null): Promise<MonthAvailability> {
	if (USE_MOCK) { if (/^(1|hold)$/.test(new URLSearchParams(location.search).get('mock_off') ?? '') && mockOff('side')) throw new Error('availability 410'); return mockGetAvailability(productId, month); }
	const q = new URLSearchParams({ product: productId, month, brand: brandId });
	// Batch 16: the client's own spot hold is left out of the seats left.
	if (holdToken) q.set('holdToken', holdToken);
	const res = await call(`/api/public/availability?${q}`);
	if (res.status === 410) { const b = await body(res); if (isOff(res, b)) offNow(mapFormOff(b, API), 'side'); }
	if (!res.ok) throw new Error(`availability ${res.status}`);
	return mapAvailability(await body(res), month);
}

/** The booking in a 2xx (or a 409 duplicate_request) answer: its reference and, to pay online, its checkout. */
function bookingOf(b: Record<string, unknown> | null): BookingResult | null {
	// A spam send gets a fake reference too: the form cannot tell, and shows it the same way.
	const reference = typeof b?.reference === 'string' ? b.reference : '';
	if (!reference) return null;
	const p = b?.payment as Checkout | null | undefined;
	// The payment: a PaymentIntent to pay on this page (clientSecret), or Stripe's page (checkoutUrl, the fallback).
	const secret = typeof p?.clientSecret === 'string' && p.clientSecret ? p.clientSecret : null;
	const url = typeof p?.checkoutUrl === 'string' ? p.checkoutUrl : '';
	return { reference, payment: p && (secret || url) ? { ...p, checkoutUrl: url, clientSecret: secret } : null };
}

/** Send the request. Resolves with the server's reference, or throws a SendError.
 *  `idempotencyKey` (header Idempotency-Key): one per booking attempt; the same key again (a retry after a lost
 *  answer) gets the same booking back from the server, never a second one. */
export async function sendRequest(req: BookingRequest, idempotencyKey: string): Promise<BookingResult> {
	if (USE_MOCK) { if (mockOff('block', req.holdToken ?? null)) throw { kind: 'off' } satisfies SendError; return mockSendRequest(req, idempotencyKey); }
	let res: Response;
	try {
		res = await call('/api/public/requests', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(req) });
	} catch {
		throw { kind: 'failed' } satisfies SendError;
	}
	const b = await body(res);
	if (isOff(res, b)) { offNow(mapFormOff(b, API), 'block'); throw { kind: 'off' } satisfies SendError; }
	if (res.ok) {
		const done = bookingOf(b);
		if (!done) throw { kind: 'failed' } satisfies SendError;
		return done;
	}
	const code = String(b?.error ?? '');
	// The same booking was already sent (same Idempotency-Key, or the server saw a double send): the booking in
	// the body is ours (go on to its checkout); without it, "We already got your booking".
	if (res.status === 409 && code === 'duplicate_request') {
		const done = bookingOf(b) ?? bookingOf((b?.booking ?? null) as Record<string, unknown> | null);
		if (done) return done;
		throw { kind: 'duplicate' } satisfies SendError;
	}
	// Batch 16: the spot hold ran out, or is of other choices than the request.
	if (res.status === 409 && code === 'hold_expired') throw { kind: 'holdExpired' } satisfies SendError;
	if (res.status === 409 && code === 'hold_mismatch') throw { kind: 'holdMismatch' } satisfies SendError;
	// Batch 17: the promo code no longer works (the server checks it again).
	if (code === 'promo_invalid') throw { kind: 'promo', error: promoError(b, req.promoCode ?? '', req.email) } satisfies SendError;
	if (res.status === 429) {
		const header = Number(res.headers.get('Retry-After'));
		const extra = Number(b?.retryAfterSeconds);
		throw { kind: 'rateLimited', retryAfterSeconds: extra > 0 ? extra : header > 0 ? header : null } satisfies SendError;
	}
	if (code === 'payment_unavailable') throw { kind: 'paymentUnavailable' } satisfies SendError;
	// The pin is outside every pickup zone (sent alone, when nothing else is wrong).
	if (code === 'pickup_out_of_zone') throw { kind: 'validation', fields: { pickup: T.errPickupOut } } satisfies SendError;
	if (code.startsWith('brand')) throw { kind: 'inactive' } satisfies SendError;
	if (code.startsWith('product')) throw { kind: 'noProduct', brand: brandOf(b) } satisfies SendError;
	if (res.status === 400) {
		const { fields, other } = mapSendErrorFields(b);
		// A reason the form has no field for: say it in plain words (never a bare "Could not send").
		if (other.length) throw { kind: 'reasons', text: [...Object.values(fields), ...other].join(' ') } satisfies SendError;
		if (Object.keys(fields).length) throw { kind: 'validation', fields } satisfies SendError;
		const msg = typeof b?.message === 'string' && b.message.trim() ? b.message.trim() : '';
		if (msg) throw { kind: 'reasons', text: msg } satisfies SendError;
	}
	throw { kind: 'failed' } satisfies SendError;
}

/** Batch 16: hold the spots on the last step (POST /api/public/holds?brand=…). `replaceToken` = the old hold, freed in
 *  the same go. Resolves with the hold, or throws a HoldError. */
export async function createHold(brandId: string, body: HoldBody): Promise<Hold> {
	if (USE_MOCK) { if (mockOff('block')) throw { kind: 'off' } satisfies HoldError; return mockCreateHold(body); }
	let res: Response;
	try {
		res = await call(`/api/public/holds?brand=${encodeURIComponent(brandId)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
	} catch {
		throw { kind: 'failed' } satisfies HoldError;
	}
	const b = await body0(res);
	if (res.status === 201 || res.ok) {
		const token = typeof b?.token === 'string' ? b.token : '';
		const exp = typeof b?.expiresAt === 'string' ? b.expiresAt : '';
		if (!token || !Number.isFinite(Date.parse(exp))) throw { kind: 'failed' } satisfies HoldError;
		const now = typeof b?.serverNow === 'string' && Number.isFinite(Date.parse(b.serverNow)) ? b.serverNow : new Date().toISOString();
		const mins = typeof b?.holdMinutes === 'number' && b.holdMinutes > 0 ? b.holdMinutes : 15;
		return { token, expiresAt: exp, serverNow: now, holdMinutes: mins, seatsLeft: typeof b?.seatsLeft === 'number' ? b.seatsLeft : null };
	}
	if (isOff(res, b)) { offNow(mapFormOff(b, API), 'block'); throw { kind: 'off' } satisfies HoldError; }
	const code = String(b?.error ?? '');
	if (res.status === 409 && code === 'not_enough') throw { kind: 'notEnough', seatsLeft: Math.max(0, Number(b?.seatsLeft) || 0) } satisfies HoldError;
	if (res.status === 409 && code === 'full') throw { kind: 'full' } satisfies HoldError;
	if (res.status === 429 && code === 'too_many_holds') throw { kind: 'tooMany' } satisfies HoldError;
	throw { kind: 'failed' } satisfies HoldError;
}
/** Batch 16: a hold's status (when the countdown reaches 0). Throws on any failure. */
export async function getHold(token: string): Promise<{ status: string; expiresAt: string; serverNow: string }> {
	if (USE_MOCK) return mockGetHold(token);
	const res = await call(`/api/public/holds/${encodeURIComponent(token)}`);
	const b = await body0(res);
	if (!res.ok || !b) throw new Error(`hold ${res.status}`);
	return { status: String(b.status ?? ''), expiresAt: String(b.expiresAt ?? ''), serverNow: String(b.serverNow ?? new Date().toISOString()) };
}
/** Batch 16: free a hold (leaving the page: sendBeacon, so it still goes out while the page closes). */
export function releaseHold(token: string): void {
	if (USE_MOCK) { mockReleaseHold(token); return; }
	const url = `${API}/api/public/holds/${encodeURIComponent(token)}/release`;
	try {
		if (!navigator.sendBeacon?.(url)) void fetch(url, { method: 'POST', credentials: 'omit', keepalive: true });
	} catch { /* the hold ends on its own */ }
}
const body0 = (res: Response) => res.json().catch(() => null) as Promise<Record<string, unknown> | null>;

/** Batch 11: the booking's status, for the "Booked" page (waits for Stripe's webhook). Throws on any failure. */
export async function getPaymentStatus(reference: string): Promise<PaymentState> {
	if (USE_MOCK) return mockPaymentStatus(reference);
	const res = await call(`/api/public/payments/status?reference=${encodeURIComponent(reference)}`);
	const b = await body(res);
	if (!res.ok || !b) throw new Error(`status ${res.status}`);
	return b as unknown as PaymentState;
}

/** Batch 11: back from Stripe with "cancel": free the held booking now. True when it was cancelled. */
export async function cancelPayment(reference: string, token: string): Promise<boolean> {
	if (USE_MOCK) return mockCancelPayment(reference, token);
	try {
		const res = await call('/api/public/payments/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reference, token }) });
		return res.ok;
	} catch {
		return false;
	}
}

export const isSendError = (e: unknown): e is SendError => typeof e === 'object' && e !== null && 'kind' in e;

/** Batch 17: the server's reason a code doesn't work ({error: reason} or {error: "promo_invalid", reason}), with what
 *  the message needs (min, until, appliesTo, when the server sends them). */
export function promoError(b: Record<string, unknown> | null, code: string, email?: string | null): PromoError {
	const REASONS = ['unknown', 'inactive', 'not_started', 'expired', 'used_up', 'not_for_this_trip', 'minimum_not_reached', 'already_used'] as const;
	const raw = String(b?.error === 'promo_invalid' ? b?.reason : b?.error ?? '');
	const reason = (REASONS as readonly string[]).includes(raw) ? (raw as PromoError['reason']) : raw ? 'unknown' : 'failed';
	const min = Number(b?.min ?? b?.minimum ?? b?.minOrderTotal);
	// Final API (23 Dec): {reason, min?}; validUntil / validFrom when Backend adds them.
	const until = typeof (b?.validUntil ?? b?.until) === 'string' ? String(b?.validUntil ?? b?.until) : null;
	const from = typeof (b?.validFrom ?? b?.from) === 'string' ? String(b?.validFrom ?? b?.from) : null;
	const appliesTo = typeof b?.appliesTo === 'string' ? String(b.appliesTo).slice(0, 80) : null;
	return { reason, code: String(b?.code ?? code).toUpperCase(), min: Number.isFinite(min) && min > 0 ? min : null, until, from, appliesTo, email: email ?? null };
}

/** Batch 17: POST /api/public/promo/check?brand=… → the promo (its type and value) or why it doesn't work. */
export async function checkPromo(brandId: string, body: PromoCheck): Promise<{ ok: true; promo: Promo } | { ok: false; error: PromoError }> {
	if (USE_MOCK) { if (mockOff('side', body.holdToken ?? null)) return { ok: false, error: { reason: 'failed', code: body.code } }; return mockCheckPromo(body); }
	let res: Response;
	try {
		res = await call(`/api/public/promo/check?brand=${encodeURIComponent(brandId)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
	} catch {
		return { ok: false, error: { reason: 'failed', code: body.code } };
	}
	const b = await body0(res);
	if (res.ok && b && (b.type === 'percent' || b.type === 'fixed') && Number(b.value) > 0) {
		return { ok: true, promo: { code: String(b.code ?? body.code).toUpperCase(), type: b.type, value: Number(b.value), ...(Number.isFinite(Number(b.discount)) ? { discount: Number(b.discount), forTotal: body.total } : {}) } };
	}
	if (isOff(res, b)) { offNow(mapFormOff(b, API), 'side'); return { ok: false, error: { reason: 'failed', code: body.code } }; }
	if (res.status === 429) return { ok: false, error: { reason: 'too_many', code: body.code } };
	if (res.status === 409 || res.status === 400 || res.status === 404) return { ok: false, error: promoError(b, body.code, body.email) };
	return { ok: false, error: { reason: 'failed', code: body.code } };
}

// ---------------------------------------------------------------- batch 21: unfinished bookings (leads)
// Silent: never throws, never blocks the booking. A 429 (60 / IP / 10 min) stops sending for 10 minutes.
let leadsPausedUntil = 0;
const leadsPaused = () => Date.now() < leadsPausedUntil;

/** POST /api/public/leads?brand=… → the lead's token (the same visitor + product + date gets the same token back), or
 *  null on any failure. */
export async function createLead(brandId: string, body: LeadBody): Promise<string | null> {
	if (USE_MOCK) return mockLead('POST', null, body);
	if (leadsPaused()) return null;
	try {
		const res = await call(`/api/public/leads?brand=${encodeURIComponent(brandId)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
		if (res.status === 429) { leadsPausedUntil = Date.now() + 10 * 60_000; return null; }
		const b = await body0(res);
		return res.ok && typeof b?.token === 'string' ? b.token : null;
	} catch {
		return null;
	}
}
/** PUT /api/public/leads/{token} (partial). true = saved; false = gone (404: make a new one); null = any other failure. */
export async function updateLead(token: string, body: LeadBody): Promise<boolean | null> {
	if (USE_MOCK) return mockLead('PUT', token, body).then(() => true);
	if (leadsPaused()) return null;
	try {
		const res = await call(`/api/public/leads/${encodeURIComponent(token)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
		if (res.status === 429) { leadsPausedUntil = Date.now() + 10 * 60_000; return null; }
		if (res.status === 404) return false;
		return res.ok ? true : null;
	} catch {
		return null;
	}
}
