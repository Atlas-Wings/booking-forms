// MOCK back office. The only file to swap when the API is built (set USE_MOCK = false in api.ts).
// It answers like the backend calls:
//   GET  /api/public/form?product=…&brand=…   -> mockGetForm()
//   POST /api/public/requests                  -> mockSendRequest()
//
// Dev helpers (only with `npm run dev`), added to the URL:
//   ?mock=loading|error|failed|slow   ?mock=filled (sample data)
//   ?mock_ui=err|sending|failed|success|time|cc   ?mock_app=telegram|signal|other
//   aw_brand=brd_OLD (or unknown): "This booking page is not available"
//   aw_product=prd_OLD (or unknown, or none): "This product is not available"
import { DEFAULT_BRAND } from '../config/booking';
import type { Brand, BookingRequest, BookingResult, FormSettings, LoadResult, Product } from './types';

const BRANDS: Brand[] = [
	DEFAULT_BRAND,
	{ id: 'brd_M4TR81', name: 'Marrakech Transfers', logoUrl: null, initials: 'MT', color: '#c2410c', active: true, whatsapp: '212600000000', website: 'https://example.com' },
	{ id: 'brd_OLD', name: 'Old brand', logoUrl: null, initials: 'OB', color: '#475569', active: false, whatsapp: '212600000000', website: 'https://example.com' },
];

// Module 3 products (mock). Real products, with their category and sub-category, come from the back office.
const PRODUCTS: (Product & { active: boolean })[] = [
	{ id: 'prd_RAK_AIRPORT', active: true, name: 'Private airport transfer — Marrakech Menara Airport (RAK) to your hotel or riad in the Medina', category: { id: 'transport', name: 'Transport' }, subCategory: { id: 'airport', name: 'Airport transfer' } },
	{ id: 'prd_MERZOUGA_3D', active: true, name: '3-day Merzouga desert tour', category: { id: 'circuit', name: 'Circuit' }, subCategory: { id: 'desert', name: 'Desert tours' } },
	{ id: 'prd_OURIKA', active: true, name: 'Ourika Valley day trip', category: { id: 'daytrip', name: 'Day trip' }, subCategory: null },
	{ id: 'prd_OLD', active: false, name: 'Old product', category: { id: 'transport', name: 'Transport' }, subCategory: null },
];

const SETTINGS: FormSettings = { minNoticeHours: 12, bookAheadDays: 365, timeStepMinutes: 30, maxTickets: 16 };

const isDev = import.meta.env.DEV;
const sp = () => (typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search));
/** Dev-only switches. Always empty in a production build. */
export const mockScenario = (): string => (isDev ? sp().get('mock') ?? '' : '');
export const mockUi = (): string[] => (isDev ? (sp().get('mock_ui') ?? '').split(',').filter(Boolean) : []);
export const mockApp = (): string => (isDev ? sp().get('mock_app') ?? '' : '');

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function mockGetForm(productId: string | null, brandId: string | null): Promise<LoadResult> {
	const s = mockScenario();
	if (s === 'loading') await new Promise(() => {}); // stays on the loader
	await wait(s === 'slow' ? 2500 : 450);
	if (s === 'error') return { status: 'error' };
	const brand = BRANDS.find((b) => b.id === (brandId || DEFAULT_BRAND.id));
	if (!brand || !brand.active) return { status: 'inactive' };
	const found = PRODUCTS.find((p) => p.id === productId);
	if (!found || !found.active) return { status: 'noProduct', brand };
	const { active: _active, ...product } = found;
	return { status: 'ok', config: { brand, product, settings: SETTINGS } };
}

let refCount = 141;
export async function mockSendRequest(req: BookingRequest): Promise<BookingResult> {
	await wait(1400);
	if (mockScenario() === 'failed') throw new Error('mock: send failed');
	if (isDev) console.info('[mock] POST /api/public/requests', req);
	refCount += 1;
	return { reference: `AW-${new Date().getFullYear()}-${String(refCount).padStart(4, '0')}` };
}
