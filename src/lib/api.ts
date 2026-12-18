// The back-office calls (design/bookings/public-api-contract.md):
//   GET  /api/public/form?brand=…&product=…
//   GET  /api/public/availability?product=…&month=YYYY-MM&brand=…
//   POST /api/public/requests
// Server answers are read by the mappers in src/lib/api-shapes.ts, so a change in the Backend's
// shapes only touches that file. Errors: { error, message, ...extra }.
import { T } from '../config/copy';
import { mapAvailability, mapBrand, mapFormResponse, mapSendErrorFields } from './api-shapes';
import { mockCancelPayment, mockGetAvailability, mockGetForm, mockPaymentStatus, mockSendRequest } from './mock-data';
import type { BookingRequest, BookingResult, Brand, Checkout, LoadResult, MonthAvailability, PaymentState, SendError } from './types';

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
/** 404/410 product_* answers carry the brand, so "This product is not available" can still show it. */
const brandOf = (b: Record<string, unknown> | null): Brand | null => mapBrand(b?.brand as Parameters<typeof mapBrand>[0], API);

/** Load the brand, the product and the form settings. */
export async function getForm(productId: string | null, brandId: string | null, productName: string | null = null): Promise<LoadResult> {
	if (USE_MOCK) return mockGetForm(productId, brandId, productName);
	try {
		const q = new URLSearchParams();
		if (brandId) q.set('brand', brandId);
		if (productId) q.set('product', productId);
		const res = await call(`/api/public/form?${q}`);
		const b = await body(res);
		if (res.ok) return mapFormResponse(b, API, productName);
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
export async function getAvailability(productId: string, brandId: string, month: string): Promise<MonthAvailability> {
	if (USE_MOCK) return mockGetAvailability(productId, month);
	const q = new URLSearchParams({ product: productId, month, brand: brandId });
	const res = await call(`/api/public/availability?${q}`);
	if (!res.ok) throw new Error(`availability ${res.status}`);
	return mapAvailability(await body(res), month);
}

/** Send the request. Resolves with the server's reference, or throws a SendError. */
export async function sendRequest(req: BookingRequest): Promise<BookingResult> {
	if (USE_MOCK) return mockSendRequest(req);
	let res: Response;
	try {
		res = await call('/api/public/requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
	} catch {
		throw { kind: 'failed' } satisfies SendError;
	}
	const b = await body(res);
	if (res.ok) {
		// A spam send gets a fake reference too: the form cannot tell, and shows it the same way.
		const reference = typeof b?.reference === 'string' ? b.reference : '';
		if (!reference) throw { kind: 'failed' } satisfies SendError;
		const p = b?.payment as Checkout | null | undefined;
		return { reference, payment: p && typeof p.checkoutUrl === 'string' ? p : null };
	}
	const code = String(b?.error ?? '');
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
