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
//   ?mock_ui=err|sending|failed|rate|success|cal|cc   ?mock_img=0 (no product photo: the tinted header)
//   aw_brand=brand_old (or unknown): "This booking page is not available"
//   aw_product=prd_old (or unknown, or none): "This product is not available"
//   aw_product=prd_ourika: a product with 2 options and 3 paid add-ons (batch 12: one required)
//   Batch 11 payments: prd_ourika = 30 % deposit (full allowed), prd_rak_airport = €10 deposit (no full).
//   ?mock_pay=off (online payment off), ?mock_pay=none (rule none). "Pay" goes straight to ?paid=REF (a stand-in for
//   Stripe's page); the status turns CONFIRMED on the 3rd ask.
import { DEFAULT_BRAND, DEFAULT_SETTINGS } from '../config/booking';
import { bookingWindow, fromKey, toKey } from './dates';
import type { Brand, BookingRequest, BookingResult, DayAvailability, FormSettings, LoadResult, MonthAvailability, PaymentRule, PaymentState, PeopleType, Product, SendError } from './types';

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

/** The day trip's "photo": a drawn landscape (inline SVG). The real API gives /api/public/products/{id}/image?brand=…&v=…. */
const MOCK_IMG = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 400"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6c78e"/><stop offset="1" stop-color="#e98d5a"/></linearGradient></defs><rect width="800" height="400" fill="url(#s)"/><circle cx="600" cy="120" r="46" fill="#fde7b5"/><path d="M0 260 L140 150 L260 230 L400 110 L560 240 L700 160 L800 220 V400 H0Z" fill="#9b5a3c"/><path d="M0 310 L180 230 L340 300 L520 220 L800 300 V400 H0Z" fill="#5d7f6a"/><path d="M0 360 C200 330 420 380 800 340 V400 H0Z" fill="#3f5c4b"/></svg>`)}`;
const PRODUCTS: Record<string, Product> = {
	prd_rak_airport: {
		id: 'prd_rak_airport', name: 'Private airport transfer — Marrakech Menara Airport (RAK) to your hotel or riad in the Medina',
		category: { id: 'transport', name: 'Transport' }, subCategory: { id: 'airport', name: 'Airport transfer' }, verified: true,
		currency: 'EUR', priceFrom: 15,
		options: [{ id: 'opt_private', name: 'Private car', description: null, durationMinutes: 45,
			startTimes: ['08:00', '09:30', '10:30', '12:00', '14:00', '16:00', '18:00', '20:00'], prices: { adult: 25, child: 15, infant: 0 },
			included: ['Meet and greet at arrivals', 'Private car with air conditioning', 'Help with your bags'], notIncluded: ['Tips'] }],
		peopleTypes: PEOPLE, capacity: { minPeople: 1, maxPeople: 15 }, freeCancellationHours: 24, pickup: { available: true, note: null }, imageUrl: null, addOns: [],
	},
	prd_ourika: {
		id: 'prd_ourika', name: 'Ourika valley day trip — waterfalls, a Berber village and lunch by the river', category: { id: 'tours', name: 'Tours' }, subCategory: { id: 'day', name: 'Day trips' }, verified: true,
		currency: 'EUR', priceFrom: 20,
		options: [
			{ id: 'opt_group', name: 'Guided group tour + lunch', description: 'Small group, up to 15 people. Shared air-conditioned minivan.', durationMinutes: 480,
				startTimes: ['08:00', '09:30'], prices: { adult: 20, child: 12, infant: 0 },
				included: ['Hotel or riad pickup and drop-off', 'English or French speaking guide', 'Lunch in a Berber house'], notIncluded: ['Drinks at lunch', 'Tips'] },
			{ id: 'opt_private', name: 'Guided private tour + lunch', description: 'Only your group, your own driver and guide. Leave when you want.', durationMinutes: 480,
				startTimes: ['08:00', '09:00', '10:00'], prices: { adult: 45, child: 30, infant: 0 },
				included: ['Private vehicle and driver', 'Private guide', 'Lunch in a Berber house'], notIncluded: ['Drinks at lunch'] },
			{ id: 'opt_half', name: 'Half-day tour, no lunch', description: 'Back in Marrakech by 14:00. Shared minivan.', durationMinutes: 300,
				startTimes: ['08:00', '09:30'], prices: { adult: 15, child: 9, infant: 0 },
				included: ['Hotel or riad pickup and drop-off', 'English or French speaking guide'], notIncluded: ['Lunch', 'Tips'] },
		],
		peopleTypes: PEOPLE, capacity: { minPeople: 1, maxPeople: 15 }, freeCancellationHours: 24, pickup: { available: true, note: null }, imageUrl: MOCK_IMG,
		// Batch 12: "Experience add-ons"; the park ticket is required (already added, locked).
		addOns: [
			{ id: 'ext_park', name: 'Nature park entry ticket', pricing: 'perPerson', price: 4, required: true },
			{ id: 'ext_camel', name: 'Camel ride by the river', pricing: 'perPerson', price: 10, required: false },
			{ id: 'ext_photo', name: 'Private photographer for your group', pricing: 'perGroup', price: 40, required: false },
			{ id: 'ext_water', name: 'Bottled water', pricing: 'included', price: null, required: false },
		],
	},
};

const isDev = import.meta.env.DEV;
const sp = () => (typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search));
/** Dev-only switches. Always empty in a production build. */
export const mockScenario = (): string => (isDev ? sp().get('mock') ?? '' : '');
export const mockUi = (): string[] => (isDev ? (sp().get('mock_ui') ?? '').split(',').filter(Boolean) : []);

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
	const pay = mockPay();
	const settings: FormSettings = { ...DEFAULT_SETTINGS, ...(isDev && sp().get('mock_wa') === '1' ? { helpWhatsapp: '212600000000' } : {}), payment: pay === 'off' ? null : { available: true, timeToPayMinutes: 30 } };
	const imageUrl = isDev && sp().get('mock_img') === '0' ? null : product.imageUrl;
	const payment: PaymentRule | null = pay === 'none' ? null : product.id === 'prd_ourika' ? { depositType: 'percent', depositValue: 30, allowFullPayment: true } : { depositType: 'fixed', depositValue: 10, allowFullPayment: false };
	return { status: 'ok', config: { brand, product: { ...product, name: product.name || productName || product.id, imageUrl, payment }, settings } };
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
		const up = d.getDay() === 0 || d.getDay() === 6 ? 1.2 : d.getDay() === 2 || d.getDay() === 3 ? 0.85 : 1;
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
	const reference = `AW-${Array.from({ length: 5 }, () => REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)]).join('')}`;
	if (!req.payment) return { reference };
	// The real server opens Stripe Checkout; here we go straight to the success return URL.
	sessionStorage.setItem(`mock_status_${reference}`, '0');
	// sessionStorage.mock_stripe = "cancel": come back as if the client pressed "back" on Stripe's page.
	const back = sessionStorage.getItem('mock_stripe') === 'cancel' ? `?cancelled=${reference}&token=mock-token` : `?paid=${reference}`;
	return { reference, payment: { checkoutUrl: `${location.origin}${location.pathname}${back}`, amount: 0, currency: 'EUR', choice: req.payment, expiresAt: new Date(Date.now() + 30 * 60e3).toISOString() } };
}

/** ?mock_pay=off | none (kept for the tab, so the way back from "Stripe" sees the same rule). */
function mockPay(): string | null {
	if (!isDev || typeof sessionStorage === 'undefined') return null;
	const m = sp().get('mock_pay');
	if (m) sessionStorage.setItem('mock_pay', m);
	return m ?? sessionStorage.getItem('mock_pay');
}

export async function mockPaymentStatus(reference: string): Promise<PaymentState> {
	await wait(400);
	const k = `mock_status_${reference}`;
	const n = Number(sessionStorage.getItem(k) ?? '2') + 1;
	sessionStorage.setItem(k, String(n));
	return { reference, status: n >= 3 ? 'CONFIRMED' : 'AWAITING_PAYMENT', paymentStatus: n >= 3 ? 'DEPOSIT_PAID' : 'UNPAID' };
}

export async function mockCancelPayment(_reference: string, _token: string): Promise<boolean> {
	await wait(400);
	return true;
}

