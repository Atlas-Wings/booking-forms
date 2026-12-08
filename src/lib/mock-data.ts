// MOCK back office, for local dev only: PUBLIC_USE_MOCK=true in .env (a production build never uses it).
// It answers like the public API (design/bookings/public-api-contract.md):
//   GET  /api/public/form?brand=…&product=…              -> mockGetForm()
//   GET  /api/public/availability?product=…&month=…       -> mockGetAvailability()
//   POST /api/public/requests                             -> mockSendRequest()
//
// Dev helpers (only with `npm run dev`), added to the URL:
//   ?mock=loading|error|failed|slow   ?mock=filled (sample data)
//   ?mock=ratelimited (Send answers 429)   ?mock=servererr (Send answers 400 with field errors)
//   ?mock=dayfull (Send answers 400 date: full)   ?mock=dayserr (the open days do not load)
//   ?mock_ui=err|sending|failed|rate|success|time|cc   ?mock_app=telegram|signal|other
//   aw_brand=brand_old (or unknown): "This booking page is not available"
//   aw_product=prd_old (or unknown, or none): "This product is not available"
//   aw_product=prd_ourika: a product with 2 options
import { DEFAULT_BRAND, DEFAULT_SETTINGS } from '../config/booking';
import { bookingWindow, fromKey, toKey } from './dates';
import type { Brand, BookingRequest, BookingResult, DayAvailability, FormSettings, LoadResult, MonthAvailability, PeopleType, Product, SendError } from './types';

const BRANDS: Brand[] = [
	DEFAULT_BRAND,
	{ id: 'brd_M4TR81', name: 'Marrakech Transfers', logoUrl: null, initials: 'MT', color: '#c2410c', active: true, website: 'https://example.com' },
	{ id: 'brand_old', name: 'Old brand', logoUrl: null, initials: 'OB', color: '#475569', active: false, website: 'https://example.com' },
];

const PEOPLE: PeopleType[] = [
	{ code: 'adult', label: 'Adult', minAge: 18, maxAge: 99, minCount: 1, maxCount: 15, countsInSeats: true },
	{ code: 'child', label: 'Child', minAge: 4, maxAge: 17, minCount: 0, maxCount: 15, countsInSeats: true },
	{ code: 'infant', label: 'Infant', minAge: 0, maxAge: 3, minCount: 0, maxCount: 4, countsInSeats: false },
];

const PRODUCTS: Record<string, Product> = {
	prd_rak_airport: {
		id: 'prd_rak_airport', name: 'Private airport transfer — Marrakech Menara Airport (RAK) to your hotel or riad in the Medina',
		category: { id: 'transport', name: 'Transport' }, subCategory: { id: 'airport', name: 'Airport transfer' }, verified: true,
		currency: 'EUR', priceFrom: 15,
		options: [{ id: 'opt_private', name: 'Private car', description: null, durationMinutes: 45,
			startTimes: ['08:00', '09:30', '10:30', '12:00', '14:00', '16:00', '18:00', '20:00'], prices: { adult: 25, child: 15, infant: 0 } }],
		peopleTypes: PEOPLE, capacity: { minPeople: 1, maxPeople: 15 }, freeCancellationHours: 24,
	},
	prd_ourika: {
		id: 'prd_ourika', name: 'Ourika valley day trip', category: { id: 'tours', name: 'Tours' }, subCategory: { id: 'day', name: 'Day trips' }, verified: true,
		currency: 'EUR', priceFrom: 20,
		options: [
			{ id: 'opt_group', name: 'Group tour', description: null, durationMinutes: 480, startTimes: ['08:00', '09:30'], prices: { adult: 20, child: 12, infant: 0 } },
			{ id: 'opt_private', name: 'Private tour', description: null, durationMinutes: 480, startTimes: ['08:00', '09:00', '10:00'], prices: { adult: 45, child: 30, infant: 0 } },
		],
		peopleTypes: PEOPLE, capacity: { minPeople: 1, maxPeople: 15 }, freeCancellationHours: 48,
	},
};

const isDev = import.meta.env.DEV;
const sp = () => (typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search));
/** Dev-only switches. Always empty in a production build. */
export const mockScenario = (): string => (isDev ? sp().get('mock') ?? '' : '');
export const mockUi = (): string[] => (isDev ? (sp().get('mock_ui') ?? '').split(',').filter(Boolean) : []);
export const mockApp = (): string => (isDev ? sp().get('mock_app') ?? '' : '');

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function mockGetForm(productId: string | null, brandId: string | null, productName: string | null = null): Promise<LoadResult> {
	const s = mockScenario();
	if (s === 'loading') await new Promise(() => {}); // stays on the loader
	await wait(s === 'slow' ? 2500 : 450);
	if (s === 'error') return { status: 'error' };
	if (!brandId) return { status: 'inactive' }; // 400 brand_required
	const brand = BRANDS.find((b) => b.id === brandId);
	if (!brand || !brand.active) return { status: 'inactive' }; // 404 brand_not_found / 410 brand_inactive
	const product = productId ? PRODUCTS[productId.toLowerCase()] : undefined;
	if (!product) return { status: 'noProduct', brand }; // 404 product_not_found / 410 product_inactive
	const settings: FormSettings = { ...DEFAULT_SETTINGS, ...(isDev && sp().get('mock_wa') === '1' ? { helpWhatsapp: '212600000000' } : {}) };
	return { status: 'ok', config: { brand, product: { ...product, name: product.name || productName || product.id }, settings } };
}

/** Like the server: past days, days under the notice and after the last bookable day are closed;
 *  here every Monday is closed, the 21st is full, and weekends cost a bit more. */
export async function mockGetAvailability(productId: string, month: string): Promise<MonthAvailability> {
	await wait(350);
	if (mockScenario() === 'dayserr') throw new Error('mock');
	const product = PRODUCTS[productId];
	const { minDay, max } = bookingWindow(DEFAULT_SETTINGS.minNoticeHours, DEFAULT_SETTINGS.bookAheadMonths);
	const first = fromKey(`${month}-01`);
	const days: Record<string, DayAvailability> = {};
	for (let d = new Date(first); d.getMonth() === first.getMonth(); d.setDate(d.getDate() + 1)) {
		const k = toKey(d);
		if (d < minDay || d > max || d.getDay() === 1 || !product) { days[k] = { status: 'closed', priceFrom: null, prices: null }; continue; }
		if (d.getDate() === 21) { days[k] = { status: 'full', priceFrom: null, prices: null }; continue; }
		const up = d.getDay() === 0 || d.getDay() === 6 ? 1.2 : 1;
		const prices = Object.fromEntries(product.options.map((o) => [o.id, Object.fromEntries(Object.entries(o.prices).map(([c, v]) => [c, Math.round(v * up * 100) / 100]))]));
		days[k] = { status: 'open', priceFrom: Math.min(...Object.values(prices).map((p) => p.adult ?? Infinity)), prices };
	}
	return { month, currency: product?.currency ?? 'EUR', days };
}

const REF_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export async function mockSendRequest(req: BookingRequest): Promise<BookingResult> {
	await wait(1400);
	const s = mockScenario();
	if (s === 'failed') throw { kind: 'failed' } satisfies SendError;
	if (s === 'ratelimited') throw { kind: 'rateLimited', retryAfterSeconds: 300 } satisfies SendError;
	if (s === 'servererr') throw { kind: 'validation', fields: { phone: 'Enter a valid phone number.' } } satisfies SendError;
	if (s === 'dayfull') throw { kind: 'validation', fields: { date: 'This day is now full. Please choose another day.' } } satisfies SendError;
	// The server answers a filled honeypot or a send under 3 s with a fake 201 (nothing saved).
	if (req.website || Date.now() - Date.parse(req.startedAt) < 3000) console.info('[mock] would be dropped as spam (fake 201)');
	if (isDev) console.info('[mock] POST /api/public/requests', req);
	return { reference: `AW-${Array.from({ length: 5 }, () => REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)]).join('')}` };
}

