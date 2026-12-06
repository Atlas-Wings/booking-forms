// The back-office calls (booking form v2 SPEC §5). While the API is not built, the mock answers (src/lib/mock-data.ts).
import { mockGetForm, mockSendRequest } from './mock-data';
import type { BookingRequest, BookingResult, LoadResult } from './types';

/** Set to false when GET /api/public/form and POST /api/public/requests exist. */
const USE_MOCK = true;

const API = (import.meta.env.PUBLIC_BACKOFFICE_API_URL ?? 'https://api.atlaswings.ma').replace(/\/$/, '');

/**
 * Expected answers (to agree with backend):
 * 200 { brand, product, settings }; 404 { reason: "brand" } for an unknown or inactive brand;
 * 404 { reason: "product", brand } for a missing, unknown or inactive product.
 */
export async function getForm(productId: string | null, brandId: string | null): Promise<LoadResult> {
	if (USE_MOCK) return mockGetForm(productId, brandId);
	try {
		const q = new URLSearchParams();
		if (productId) q.set('product', productId);
		if (brandId) q.set('brand', brandId);
		const res = await fetch(`${API}/api/public/form?${q}`, { headers: { Accept: 'application/json' } });
		if (res.status === 404 || res.status === 410) {
			const body = await res.json().catch(() => null);
			return body?.reason === 'product' && body.brand ? { status: 'noProduct', brand: body.brand } : { status: 'inactive' };
		}
		if (!res.ok) return { status: 'error' };
		const config = await res.json();
		if (!config?.brand?.active) return { status: 'inactive' };
		if (!config.product) return { status: 'noProduct', brand: config.brand };
		return { status: 'ok', config };
	} catch {
		return { status: 'error' };
	}
}

export async function sendRequest(req: BookingRequest): Promise<BookingResult> {
	if (USE_MOCK) return mockSendRequest(req);
	const res = await fetch(`${API}/api/public/requests`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		body: JSON.stringify(req),
	});
	if (!res.ok) throw new Error(`send failed: ${res.status}`);
	return res.json();
}
