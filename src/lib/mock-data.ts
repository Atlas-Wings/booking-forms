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
//   aw_product=prd_ourika: a product with 2 options and 3 paid add-ons (batch 12: one required); its gardens option has
//   opening hours (2 windows; ?mock_hours=1: one)
//   aw_product=prd_shuttle: option 1 by vehicle with price rows (batch 18: Car 1–4 €70; Van 1–4 €100, 5–7 €130;
//     Minibus 10–16 €200; 8–9 people: no vehicle), option 2 travelers with price ranges (batch 15: 1–2 €15, 3–6 €12,
//     7–12 €10), option 3 by vehicle, one price each (Car 4, Van 8, Minibus 16).
//   Batch 13 drop-off by radius: every shuttle option, and prd_ourika's group tour (after its pickup).
//   ?mock_ui=dropfree | drop10 | dropout: a drop-off pin about 3, 8 and 20 km north of the center.
//   Batch 11 payments: prd_ourika = 30 % deposit (full allowed), prd_rak_airport = €10 deposit (no full).
//   ?mock_pay=off (online payment off), ?mock_pay=none (rule none). "Pay" goes straight to ?paid=REF (a stand-in for
//   Stripe's page); the status turns CONFIRMED on the 3rd ask.
import { DEFAULT_BRAND, DEFAULT_SETTINGS } from '../config/booking';
import { mapVehicles } from './api-shapes';
import { DEFAULT_LOOK } from './appearance';
import { bookingWindow, fromKey, toKey } from './dates';
import type { Brand, FormOff, BookingRequest, BookingResult, DayAvailability, FormSettings, Hold, HoldBody, HoldError, LoadResult, MonthAvailability, PaymentRule, PaymentState, PeopleType, PickupRule, Product, ProductOption, Promo, PromoCheck, PromoError, SendError, LeadBody, Itinerary } from './types';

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
/** Pickup zones like the live product: rings around Jemaa El-Fna (5 km free, 10 km +€10, 15 km +€15), or places. */
const PICKUP_RINGS: PickupRule = {
	mode: 'radius', note: 'Free pickup in the Medina and Gueliz (5 km). Further out, a small fee by zone.', places: [],
	center: { lat: 31.6258, lng: -7.9891, label: 'Jemaa El-Fna' },
	rings: [{ id: 'r5', radiusKm: 5, price: 0 }, { id: 'r10', radiusKm: 10, price: 10 }, { id: 'r15', radiusKm: 15, price: 15 }],
};
/** Batch 13: drop-off zones by radius (the pickup shape): free up to 5 km, €8 up to 10 km. */
const DROPOFF_RINGS: PickupRule = {
	mode: 'radius', note: 'Free drop-off in the Medina and Gueliz (5 km), €8 up to 10 km.', places: [],
	center: { lat: 31.6258, lng: -7.9891, label: 'Jemaa El-Fna' },
	rings: [{ id: 'd5', radiusKm: 5, price: 0 }, { id: 'd10', radiusKm: 10, price: 8 }],
};
const PICKUP_PLACES: PickupRule = {
	mode: 'places', note: 'Your private driver meets you at one of these points.', center: null, rings: [],
	places: [
		{ id: 'pl_medina', name: 'Medina, Bab Doukkala car park', lat: 31.6347, lng: -7.9983, price: 0 },
		{ id: 'pl_gueliz', name: 'Gueliz, Place du 16 Novembre', lat: 31.6337, lng: -8.0101, price: 0 },
		{ id: 'pl_palm', name: 'Palmeraie, your hotel', lat: 31.6738, lng: -7.9663, price: 8 },
	],
};
// Owner, 23 Dec: two options with different itineraries (the half-day option has none: no map). Owner, 31 Dec (real
// roads): the group option has a winding stand-in road through its stops (like a stored OSRM road); the private option
// has none (pins only, never a straight line). ?mock_road=off: no road on either.
const roadVia = (st: { lat: number; lng: number }[]): [number, number][] => st.slice(1).flatMap((b, i) => {
	const a = st[i];
	return Array.from({ length: 24 }, (_, k) => { const t = k / 24, w = Math.sin(t * Math.PI * 3) * 0.012; return [a.lat + (b.lat - a.lat) * t + w, a.lng + (b.lng - a.lng) * t - w] as [number, number]; });
}).concat([[st[st.length - 1].lat, st[st.length - 1].lng]]);
const IT_GROUP: Itinerary = { route: null, stops: [
	{ name: 'Marrakech (pickup)', lat: 31.6295, lng: -7.9811 }, { name: 'Tahanaout market', lat: 31.3536, lng: -7.9516 },
	{ name: 'Berber house, Aghbalou', lat: 31.3283, lng: -7.7487 }, { name: 'Setti Fatma waterfalls', lat: 31.2257, lng: -7.675 }] };
if (!(typeof location !== 'undefined' && new URLSearchParams(location.search).get('mock_road') === 'off')) IT_GROUP.route = roadVia(IT_GROUP.stops);
const IT_PRIVATE: Itinerary = { route: null, stops: [
	{ name: 'Marrakech (pickup)', lat: 31.6295, lng: -7.9811 }, { name: "Women's Argan Oil Cooperative, Agafay", lat: 31.4529, lng: -8.1676 },
	{ name: 'Asni village', lat: 31.2465, lng: -7.98 }, { name: 'Imlil', lat: 31.1367, lng: -7.9196 }, { name: 'Lunch by the river, Ourika', lat: 31.3283, lng: -7.7487 }] };
/** Owner, 24 Dec: stand-in vehicle class images, drawn like the real ones (the cut-out on the green rounded panel
 *  that the back office bakes into every upload). The minibus has none, to show a class without an image. */
const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
// Owner, 25 Dec (Local guide): the half-day option's guide; ?mock_guide=included (part of the trip) or off (none).
const GUIDE_LANGS = [{ code: 'en', label: 'English' }, { code: 'fr', label: 'French' }, { code: 'es', label: 'Spanish' }, { code: 'ar', label: 'Arabic' }, { code: 'other', label: 'Berber' }];
const GUIDE_SALE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mock_guide') === 'off' ? null
	: { included: typeof location !== 'undefined' && new URLSearchParams(location.search).get('mock_guide') === 'included', price: typeof location !== 'undefined' && new URLSearchParams(location.search).get('mock_guide') === 'included' ? null : 25, type: 'local', languages: GUIDE_LANGS };
// Owner, 30 Dec (design/multiple-guides): ?mock_guides=1 | 3 | 10 | incl (3 guides, two of them included) on the
// half-day option, as a server with `guides` (ids). The made-up guides of the design: an unnamed local guide, Salma,
// Youssef with an extra, a 60-letter name, an 80-letter extra, Nadia with 6 languages.
const GL = (codes: string[], other?: string) => codes.map((c) => ({ code: c, label: c === 'other' ? other ?? 'Other' : ({ en: 'English', fr: 'French', es: 'Spanish', it: 'Italian', ar: 'Arabic' } as Record<string, string>)[c] }));
const MG = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('mock_guides') : null;
// Owner, 31 Dec: ?mock_langs=en,de,it,pt,nl = the languages switched on in Form settings (in that order).
const MLANGS = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mock_langs') ? new URLSearchParams(location.search).get('mock_langs')!.split(',').map((x) => x.trim().toLowerCase()).filter((x) => /^[a-z]{2}$/.test(x)) : null;
const MMIN = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mock_min') === 'off';
const MRIB = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('mock_rib') : null;
const MOCK_GUIDES = (() => {
	if (!MG) return null;
	const local = { id: 'g-local', name: null, extra: null, type: 'local', included: false, price: 25, languages: GL(['en']) };
	const salma = { id: 'g-salma', name: 'Salma', extra: null, type: 'certified', included: false, price: 40, languages: GL(['en', 'fr', 'es', 'ar']) };
	const youssef = { id: 'g-youssef', name: 'Youssef', extra: 'Teaches you how to cook a tagine', type: 'local', included: false, price: 55, languages: GL(['fr', 'ar']) };
	if (MG === '1') return [youssef];
	if (MG === 'incl') return [{ ...local, included: true, price: null }, { ...salma, included: true, price: null }, youssef];
	if (MG === '10') return [local, salma, youssef,
		{ id: 'g-long', name: 'Abdelkarim Benjelloun, mountain and valley guide since 1998', extra: 'Knows every Berber village of the valley and the families who still live in them', type: 'certified', included: false, price: 60, languages: GL(['fr', 'en']) },
		{ id: 'g-nadia', name: 'Nadia', extra: null, type: 'certified', included: false, price: 45, languages: GL(['en', 'fr', 'es', 'it', 'ar', 'other'], 'German') },
		{ id: 'g-omar', name: 'Omar', extra: null, type: 'driver', included: false, price: 30, languages: GL(['ar', 'fr']) },
		{ id: 'g-leila', name: 'Leila', extra: 'Herbalist: the plants of the Atlas', type: 'local', included: false, price: 35, languages: GL(['fr']) },
		{ id: 'g-hassan', name: 'Hassan', extra: null, type: 'certified', included: false, price: 50, languages: GL(['en', 'es']) },
		{ id: 'g-chef', name: null, extra: 'A cooking class in a Berber house', type: 'cookingInstructor', included: false, price: 65, languages: GL(['en', 'fr']) },
		{ id: 'g-amina', name: 'Amina', extra: null, type: 'local', included: false, price: 28, languages: GL(['ar']) }];
	return [local, salma, youssef];
})();
const GUIDES_OPT = MOCK_GUIDES ? { guides: MOCK_GUIDES, guidesApi: true, guide: MOCK_GUIDES.find((g) => g.included) ?? MOCK_GUIDES[0] } : { guide: GUIDE_SALE };
// Owner, 25 Dec: plain car drawings (the form draws the panel behind them, as the back office does).
const IMG_CAR = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 150'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#d9efe7'/><stop offset='1' stop-color='#a9d8c6'/></linearGradient></defs><g transform='translate(0 22)'><ellipse cx='120' cy='100' rx='108' ry='6' fill='#000' opacity='.18'/><path d='M14 78c0-12 6-19 18-21l38-6 30-22c6-4 12-6 20-6h46c9 0 16 3 22 9l20 20 16 3c8 2 12 7 12 15v10c0 4-3 7-7 7H21c-4 0-7-3-7-7z' fill='#f4f5f7' stroke='#c7ccd3' stroke-width='2'/><path d='M80 52l26-19c4-3 9-4 14-4h22v23zM150 29h18c6 0 11 2 15 6l17 17h-50z' fill='#2b3440'/><circle cx='62' cy='88' r='16' fill='#23272e'/><circle cx='62' cy='88' r='7' fill='#aab1bb'/><circle cx='186' cy='88' r='16' fill='#23272e'/><circle cx='186' cy='88' r='7' fill='#aab1bb'/><rect x='214' y='62' width='10' height='6' rx='2' fill='#f2c94c'/></g></svg>");
const IMG_VAN = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 150'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#d9efe7'/><stop offset='1' stop-color='#a9d8c6'/></linearGradient></defs><g transform='translate(0 22)'><ellipse cx='120' cy='100' rx='110' ry='6' fill='#000' opacity='.18'/><path d='M12 84V30c0-9 6-15 15-15h132c8 0 14 3 19 9l26 30 16 4c7 2 10 7 10 14v12c0 4-3 7-7 7H19c-4 0-7-3-7-7z' fill='#f4f5f7' stroke='#c7ccd3' stroke-width='2'/><path d='M26 26h34v24H26zM68 26h34v24H68zM110 26h34v24h-34zM152 26h10c5 0 9 2 12 6l17 18h-39z' fill='#2b3440'/><circle cx='58' cy='88' r='15' fill='#23272e'/><circle cx='58' cy='88' r='6.5' fill='#aab1bb'/><circle cx='190' cy='88' r='15' fill='#23272e'/><circle cx='190' cy='88' r='6.5' fill='#aab1bb'/><rect x='216' y='64' width='10' height='6' rx='2' fill='#f2c94c'/></g></svg>");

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
	prd_shuttle: {
		id: 'prd_shuttle', name: 'Shared airport shuttle — Marrakech Menara Airport (RAK) to the Medina', category: { id: 'transport', name: 'Transport' },
		subCategory: { id: 'airport', name: 'Airport transfer' }, verified: true, currency: 'EUR', priceFrom: 10,
		options: [
			// Batch 18: by vehicle with price rows (the whole vehicle for the group size).
			{ id: 'opt_allseats', name: 'Private shuttle — price by group size', description: 'Your own vehicle; the price follows the size of your group.',
				durationMinutes: 40, startTimes: ['08:00', '10:00', '14:00', '18:00'], prices: {}, included: ['Meet and greet at arrivals', 'Bags included'], notIncluded: ['Tips'],
				vehicles: mapVehicles(SHUTTLE()) },
			// Batch 15: travelers price ranges: the range holding the ticket count prices every ticket.
			{ id: 'opt_group', name: 'Shared shuttle — group price', description: 'Book for more people and every ticket costs less.',
				durationMinutes: 40, startTimes: ['08:00', '10:00', '14:00', '18:00'], prices: { traveler: 10 }, included: ['Meet and greet at arrivals', 'Bags included'], notIncluded: ['Tips'],
				vehicles: null, priceRanges: [{ from: 1, to: 2, price: 15, oldPrice: null }, { from: 3, to: 6, price: 12, oldPrice: 14 }, { from: 7, to: 12, price: 10, oldPrice: null }] },
			{ id: 'opt_whole', name: 'Private vehicle', description: 'The whole vehicle for your group, one price.',
				durationMinutes: 35, startTimes: ['08:00', '10:00', '14:00', '18:00'], prices: {}, included: ['Meet and greet at arrivals', 'Private driver'], notIncluded: ['Tips'],
				vehicles: mapVehicles({ mode: 'byVehicle', vehicles: [
					// owner, 31 Dec (min passengers): the spec's example, a minibus for 8 to 14 people (?mock_min=off: no minimum)
					{ vehicleClassId: 'vc_car', name: 'Car', maxPeople: 4, price: 40, imageUrl: IMG_CAR },
					{ vehicleClassId: 'vc_van', name: 'Van', maxPeople: 7, price: 80, imageUrl: IMG_VAN },
					{ vehicleClassId: 'vc_bus', name: 'Minibus', maxPeople: 14, minCapacity: MMIN ? null : 8, price: 140 }] }) },
			// Owner, 31 Dec (min passengers): only a minibus for 8 to 14: under 8 people, "This trip is for 8 people or more."
			{ id: 'opt_bus', name: 'Group minibus', description: 'One minibus for your group of 8 to 14.',
				durationMinutes: 35, startTimes: ['08:00', '10:00', '14:00'], prices: {}, included: ['Meet and greet at arrivals', 'Private driver'], notIncluded: ['Tips'],
				vehicles: mapVehicles({ mode: 'byVehicle', vehicles: [{ vehicleClassId: 'vc_bus', name: 'Minibus', maxPeople: 14, minCapacity: MMIN ? null : 8, price: 160 }] }) },
		].map((o) => ({ ...o, dropoff: DROPOFF_RINGS, prices: (o.vehicles ? Object.fromEntries(o.vehicles.vehicles.map((v) => [v.id, v.price])) : o.prices) as Record<string, number> })) as ProductOption[],
		peopleTypes: [{ code: 'traveler', label: 'Traveler', minAge: null, maxAge: null, minCount: 1, maxCount: 16, countsInSeats: true }], capacity: { minPeople: 1, maxPeople: 16 }, freeCancellationHours: 24, pickup: { available: true, note: null }, imageUrl: null, addOns: [],
	},
	prd_ourika: {
		id: 'prd_ourika', name: 'Ourika valley day trip — waterfalls, a Berber village and lunch by the river', category: { id: 'tours', name: 'Tours' }, subCategory: { id: 'day', name: 'Day trips' }, verified: true,
		currency: 'EUR', priceFrom: 20,
		options: [
			{ id: 'opt_group', itinerary: IT_GROUP, safety: [{ kind: 'child_seat', name: 'Child seat', price: 5, maxQuantity: 3 }, { kind: 'booster', name: 'Booster seat', price: 0, maxQuantity: 2 }], pickup: PICKUP_RINGS, dropoff: DROPOFF_RINGS, name: 'Guided group tour + lunch', description: 'Small group, up to 15 people. Shared air-conditioned minivan.', durationMinutes: 480,
				startTimes: ['08:00', '09:30'], prices: { adult: 20, child: 12, infant: 0 },
				included: ['Hotel or riad pickup and drop-off', 'English or French speaking guide', 'Lunch in a Berber house'], notIncluded: ['Drinks at lunch', 'Tips'] },
			{ id: 'opt_private', itinerary: IT_PRIVATE, safety: [{ kind: 'booster', name: 'Booster seat', price: 3, maxQuantity: 4 }, { kind: 'child_seat', name: 'Child seat', price: 6, maxQuantity: 2 }], pickup: PICKUP_PLACES, name: 'Guided private tour + lunch', description: 'Only your group, your own driver and guide. Leave when you want.', durationMinutes: 480,
				startTimes: ['08:00', '09:00', '10:00'], prices: { adult: 45, child: 30, infant: 0 },
				ribbon: 'Most popular', // owner, 25 Dec: the option's ribbon (back office text)
				ribbonColor: '#f4d35e', ribbonFont: 'playfair', // owner, 30 Dec: a light colour (dark words) and its own font
				included: ['Private vehicle and driver', 'Private guide', 'Lunch in a Berber house'], notIncluded: ['Drinks at lunch'] },
			{ id: 'opt_half', pickup: PICKUP_RINGS, name: 'Half-day tour, no lunch', description: 'Back in Marrakech by 14:00. Shared minivan.', durationMinutes: 300,
				startTimes: ['08:00', '09:30'], prices: { adult: 15, child: 9, infant: 0 },
				// owner, 31 Dec: its own text colour (gold words on the purple); ?mock_rib=green = no ribbon colour (the text colour on the default green)
				ribbon: 'Best value', ribbonColor: MRIB === 'green' ? null : '#7c3aed', ribbonTextColor: '#fde68a', ribbonFont: 'montserrat',
				...GUIDES_OPT, // owner, 25 Dec (Local guide): a guide for sale, 5 languages; ?mock_guide=included | off; 30 Dec: ?mock_guides=1|3|10|incl
				included: ['Hotel or riad pickup and drop-off', 'English or French speaking guide'], notIncluded: ['Lunch', 'Tips'] },
			// Sync with the back office (22 Dec): open hours (no start times): come any time in the windows.
			{ id: 'opt_gardens', name: 'Gardens of the valley — entry ticket', description: 'Walk the gardens at your own pace.', durationMinutes: 120,
				// ?mock_hours=1: one window only.
				startTimes: [], windows: [{ from: '09:00', to: '13:00' }, ...(typeof location !== 'undefined' && new URLSearchParams(location.search).get('mock_hours') === '1' ? [] : [{ from: '15:00', to: '18:30' }])], prices: { adult: 9, child: 5, infant: 0 },
				included: ['Entry ticket', 'Garden map'], notIncluded: ['Transport'] },
			// Owner, 30 Dec (option times): a Time slot window past midnight, and "No time" (a date only).
			{ id: 'opt_night', name: 'Night under the stars — Agafay camp', description: 'Dinner, music and stargazing. Come any time in the evening.', durationMinutes: null,
				startTimes: [], windows: [{ from: '18:00', to: '03:00' }], prices: { adult: 35, child: 20, infant: 0 }, included: ['Dinner', 'Fire show'], notIncluded: ['Transport'] },
			// Owner, 30 Dec (Backend 7927b10): start times after midnight belong to the evening's day.
			{ id: 'opt_party', name: 'Desert night party', description: 'Music under the stars; the last shuttle leaves at 01:00.', durationMinutes: 180,
				startTimes: ['21:00', '23:00', '00:00', '01:00'], nextDayTimes: ['00:00', '01:00'], prices: { adult: 25, child: 15, infant: 0 }, included: ['Shuttle', 'Show'], notIncluded: [] },
			{ id: 'opt_pass', name: 'Hammam day pass', description: 'Valid all day on the date you choose.', durationMinutes: null, noTime: true,
				startTimes: [], prices: { adult: 18, child: 10, infant: 0 }, included: ['Hammam and scrub'], notIncluded: [] },
		],
		peopleTypes: PEOPLE, capacity: { minPeople: 1, maxPeople: 15 }, freeCancellationHours: 24, pickup: { available: true, note: null }, imageUrl: MOCK_IMG,
		// Batch 12: "Experience add-ons"; the park ticket is required (already added, locked).
		addOns: [
			{ id: 'ext_park', name: 'Nature park entry ticket', type: 'fees', pricing: 'perPerson', price: 4, required: true },
			{ id: 'ext_camel', name: 'Camel ride by the river', type: 'experience', pricing: 'perPerson', price: 10, required: false },
			{ id: 'ext_tea', name: 'Mint tea with a Berber family', type: 'food_drinks', pricing: 'perPerson', price: 5, required: false },
			{ id: 'ext_lux', name: 'Luxury 4x4 instead of the minivan', type: 'transport', pricing: 'perGroup', price: 30, required: false },
			{ id: 'ext_photo', name: 'Private photographer for your group', type: 'other', pricing: 'perGroup', price: 40, required: false },
			{ id: 'ext_water', name: 'Bottled water', type: 'food_drinks', pricing: 'included', price: null, required: false },
		],
	},
};

/** Batch 18: the shuttle's vehicles (server shape, mapped like the real API): Car 1–4 €70; Van (7 seats) 1–4 €100, 5–7
 *  €130 (old €150); Minibus (16) 10–16 €200. 8 and 9 people: no vehicle. */
function SHUTTLE() {
	return { mode: 'byVehicle', vehicles: [
		{ vehicleClassId: 'vc_car', name: 'Car', maxPeople: 4, price: 70, imageUrl: IMG_CAR, priceRanges: [{ from: 1, to: 4, price: 70 }] },
		{ vehicleClassId: 'vc_van', name: 'Van', maxPeople: 7, price: 100, imageUrl: IMG_VAN, priceRanges: [{ from: 1, to: 4, price: 100 }, { from: 5, to: 7, price: 130, oldPrice: 150 }] },
		{ vehicleClassId: 'vc_bus', name: 'Minibus', maxPeople: 16, price: 200, priceRanges: [{ from: 10, to: 16, price: 200 }] }] };
}

const isDev = import.meta.env.DEV;
const sp = () => (typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search));
/** Owner, 30 Dec (form off): ?mock_off=1 = turned off from the start; ?mock_off=later = loads, then the next call the
 *  client starts is refused; ?mock_off=hold = turned off right after the client's first hold: a call with a live hold
 *  token (promo check, request) still goes through, everything else is refused. ?mock_wa=0: no help number saved. */
let offLoaded = false;
let offHoldMade = false;
export const mockHoldLive = (token: string | null | undefined) => { const h = token ? mockHolds.get(token) : null; return !!h && !h.released && h.expiresAt > Date.now(); };
export function mockFormOff(onLoad: boolean, holdToken: string | null = null): FormOff | null {
	const m = isDev ? sp().get('mock_off') : null;
	if (m === 'hold' && (onLoad || !offHoldMade || mockHoldLive(holdToken))) return null;
	if (m !== '1' && m !== 'later' && m !== 'hold') return null;
	if (m === 'later' && (onLoad || !offLoaded)) { if (onLoad) offLoaded = true; return null; }
	return { brand: BRANDS.find((b) => b.id === (sp().get('aw_brand') ?? 'brd_ATLAS')) ?? DEFAULT_BRAND, look: DEFAULT_LOOK, languages: MLANGS ?? ['en', 'fr', 'es', 'ar'], helpWhatsapp: sp().get('mock_wa') === '0' ? null : '212600000000' };
}
/** Dev-only switches. Always empty in a production build. */
export const mockScenario = (): string => (isDev ? sp().get('mock') ?? '' : '');
export const mockValue = (k: string): string => (isDev ? sp().get(k) ?? '' : '');
export const mockUi = (): string[] => (isDev ? (sp().get('mock_ui') ?? '').split(',').filter(Boolean) : []);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Owner, 30 Dec (option notice): ?mock_notice=opt_group:2,opt_private:72 = those options' own notice in hours (the
 *  server sends the effective value; the others use the general 24). */
const mockNotices = (): Record<string, number> => Object.fromEntries((isDev ? sp().get('mock_notice') ?? '' : '').split(',').map((x) => x.split(':')).filter(([k, v]) => k && /^\d+$/.test(v ?? '')).map(([k, v]) => [k, +v]));
const withNotices = (p: Product): Product => { const n = mockNotices(); return Object.keys(n).length ? { ...p, options: p.options.map((o) => (o.id in n ? { ...o, minNoticeHours: n[o.id] } : o)) } : p; };

export async function mockGetForm(productId: string | null, brandId: string | null, productName: string | null = null): Promise<LoadResult> {
	const s = mockScenario();
	if (s === 'loading') await new Promise(() => {}); // stays on the loader
	await wait(s === 'slow' ? 2500 : 450);
	if (s === 'error') return { status: 'error' };
	if (!brandId) return { status: 'inactive' }; // 400 brand_required
	const brand = BRANDS.find((b) => b.id === brandId);
	if (!brand || !brand.active) return { status: 'inactive' }; // 404 brand_not_found / 410 brand_inactive
	const found = (productId ? PRODUCTS[productId.toLowerCase()] : undefined);
	if (!found) return { status: 'noProduct', brand };
	const product = withNotices(found); // 404 product_not_found / 410 product_inactive
	const pay = mockPay();
	// ?mock_flag=off: no guide flag on the receipt (owner, 31 Dec)
	const settings: FormSettings = { ...DEFAULT_SETTINGS, ...(MLANGS ? { languages: MLANGS } : {}), ...(isDev && sp().get('mock_wa') === '1' ? { helpWhatsapp: '212600000000' } : {}), ...(isDev && sp().get('mock_flag') === 'off' ? { guideFlagOnReceipt: false } : {}), payment: pay === 'off' ? null : { available: true, timeToPayMinutes: 30, holdMinutes: 15, publishableKey: null, mode: 'test' } };
	const imageUrl = isDev && sp().get('mock_img') === '0' ? null : product.imageUrl;
	const payment: PaymentRule | null = pay === 'none' ? null : product.id === 'prd_ourika' ? { depositType: 'percent', depositValue: 30, allowFullPayment: true } : { depositType: 'fixed', depositValue: 10, allowFullPayment: false };
	return { status: 'ok', config: { brand, product: { ...product, name: product.name || productName || product.id, imageUrl, payment }, settings } };
}

/** Like the server: past days, days under the notice and after the last bookable day are closed;
 *  here every Monday is closed, the 21st is full, and weekends cost a bit more. */
export async function mockGetAvailability(productId: string, month: string): Promise<MonthAvailability> {
	await wait(350);
	if (mockScenario() === 'dayserr') throw new Error('mock');
	const product = PRODUCTS[productId] ? withNotices(PRODUCTS[productId]) : undefined;
	// Like the server: a day opens by the smallest notice of the options; an option is closed on days too soon for its own.
	const noticeOfMock = (o: { minNoticeHours?: number }) => o.minNoticeHours ?? DEFAULT_SETTINGS.minNoticeHours;
	const { minDay, max } = bookingWindow(product ? Math.min(...product.options.map(noticeOfMock)) : DEFAULT_SETTINGS.minNoticeHours, DEFAULT_SETTINGS.bookAheadMonths);
	const optMin = Object.fromEntries((product?.options ?? []).map((o) => [o.id, bookingWindow(noticeOfMock(o), DEFAULT_SETTINGS.bookAheadMonths).minDay]));
	const first = fromKey(`${month}-01`);
	const days: Record<string, DayAvailability> = {};
	for (let d = new Date(first); d.getMonth() === first.getMonth(); d.setDate(d.getDate() + 1)) {
		const k = toKey(d);
		if (d < minDay || d > max || d.getDay() === 1 || !product) { days[k] = { status: 'closed', priceFrom: null, prices: null }; continue; }
		if (d.getDate() === 21) { days[k] = { status: 'full', priceFrom: null, prices: null }; continue; }
		const up = d.getDay() === 0 || d.getDay() === 6 ? 1.2 : d.getDay() === 2 || d.getDay() === 3 ? 0.85 : 1;
		const r2 = (v: number) => Math.round(v * up * 100) / 100;
		// Vehicle options, like the server (batch 13): "<vehicleClassId>" = the card's cheapest price that day, and for
		// "<vehicleClassId>:<from>" = each row's day price (batch 18).
		const prices = Object.fromEntries(product.options.map((o) => [o.id, o.vehicles
			? Object.fromEntries(o.vehicles.vehicles.flatMap((v) => [[v.id, r2(v.price)], ...v.ranges.map((r) => [`${v.id}:${r.from}`, r2(r.price)])]))
			: Object.fromEntries([...Object.entries(o.prices).map(([c, v]) => [c, r2(v)]),
				// Batch 15: "traveler:<from>" = each price range's day price.
				...(o.priceRanges ?? []).map((r) => [`traveler:${r.from}`, r2(r.price)])])]));
		// Like the live bug (23 Dec): on the 23rd the first option of a product with several options is closed that day
		// (options[id].status "closed", no price for it); the others stay open.
		const shut = d.getDate() === 23 && product.options.length > 1 ? product.options[0].id : null;
		if (shut) delete prices[shut];
		// Sync with the back office (22 Dec): seats left per option; the first option has only 3 left on Sundays.
		const options = Object.fromEntries(product.options.map((o, i) => [o.id, o.id === shut || d < optMin[o.id] ? { status: 'closed' as const, seatsLeft: 0 } : { status: 'open' as const, seatsLeft: i === 0 && d.getDay() === 0 ? 3 : null }]));
		const leads = Object.entries(prices).map(([oid, p]) => (product.options.find((o) => o.id === oid)?.vehicles ? Math.min(...product.options.find((o) => o.id === oid)!.vehicles!.vehicles.map((v) => p[v.id])) : p.adult ?? p.traveler ?? Infinity));
		days[k] = { status: 'open', priceFrom: Math.min(...leads), prices, options };
	}
	return { month, currency: product?.currency ?? 'EUR', days };
}

const REF_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** The mock keeps the server's Idempotency-Key rule: the same key again gets the same booking back. */
const mockKeys = new Map<string, BookingResult>();
let mockSends = 0;
export async function mockSendRequest(req: BookingRequest, key: string): Promise<BookingResult> {
	mockSends++;
	if (isDev) console.info('[mock] POST /api/public/requests #' + mockSends + ' Idempotency-Key ' + key + (req.leadToken ? ' leadToken ' + req.leadToken : ''));
	// For checks: the keys sent, in order (window.__mockKeys).
	if (typeof window !== 'undefined') ((window as unknown as { __mockKeys?: string[] }).__mockKeys ??= []).push(key);
	await wait(1400);
	const seen = mockKeys.get(key);
	if (seen) return seen;
	// ?mock_send=duplicate: a 409 duplicate_request with no booking in it. ?mock_send=lostonce: the first answer
	// is lost (network), the retry gets through.
	const ms = mockValue('mock_send');
	if (ms === 'duplicate') throw { kind: 'duplicate' } satisfies SendError;
	// Batch 16: ?mock_send=holdexpired | holdmismatch (the first send only).
	if (ms === 'notelong') throw { kind: 'validation', fields: { note: 'Your note is too long. Keep it under 500 characters.' } } satisfies SendError;
	if (ms === 'holdexpired' && mockSends === 1) throw { kind: 'holdExpired' } satisfies SendError;
	if (ms === 'holdmismatch' && mockSends === 1) throw { kind: 'holdMismatch' } satisfies SendError;
	if (ms === 'lostonce' && mockSends === 1) throw { kind: 'failed' } satisfies SendError;
	const r = await mockSendNew(req);
	mockKeys.set(key, r);
	return r;
}
async function mockSendNew(req: BookingRequest): Promise<BookingResult> {
	const s = mockScenario();
	if (s === 'failed') throw { kind: 'failed' } satisfies SendError;
	if (s === 'ratelimited') throw { kind: 'rateLimited', retryAfterSeconds: 300 } satisfies SendError;
	if (s === 'servererr') throw { kind: 'validation', fields: { phone: 'Enter a valid phone number.' } } satisfies SendError;
	if (s === 'dayfull') throw { kind: 'validation', fields: { date: 'This day is now full. Please choose another day.' } } satisfies SendError;
	// ?mock=unknownreason: a 400 reason the form has no field for (shown in plain words, not "Could not send").
	if (s === 'unknownreason') throw { kind: 'reasons', text: 'Guide: not offered.' } satisfies SendError;
	// Like the server: an option with pickup zones needs a pickup point.
	const opt = Object.values(PRODUCTS).find((p) => p.id === req.productRef)?.options.find((o) => o.id === req.optionId);
	if (opt?.pickup && !req.pickup) throw { kind: 'validation', fields: { pickup: 'Choose your pickup point' } } satisfies SendError;
	// The server answers a filled honeypot or a send under 3 s with a fake 201 (nothing saved).
	if (req.website || Date.now() - Date.parse(req.startedAt) < 3000) console.info('[mock] would be dropped as spam (fake 201)');
	if (isDev) console.info('[mock] POST /api/public/requests', req);
	const reference = `AW-${Array.from({ length: 5 }, () => REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)]).join('')}`;
	if (!req.payment) return { reference };
	// The real server opens Stripe Checkout; here we go straight to the success return URL.
	sessionStorage.setItem(`mock_status_${reference}`, '0');
	// sessionStorage.mock_stripe = "cancel": come back as if the client pressed "back" on Stripe's page.
	// Pay on the page (a PaymentIntent's client secret), unless ?mock_checkout=redirect (the old way: Stripe's page).
	if (mockValue('mock_checkout') !== 'redirect') return { reference, payment: { checkoutUrl: '', clientSecret: `pi_mock_${reference}_secret`, amount: 0, currency: 'EUR', choice: req.payment, expiresAt: new Date(Date.now() + 30 * 60e3).toISOString() } };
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


// ---- Batch 16: spot holds (the server keeps them; here in memory). Dev switches:
//   ?mock_hold=short (2:10 left), =ending (3 s left: "Your time ran out"), =notenough (2 left), =full, =toomany.
// Owner, 30 Dec (reload keeps the step): kept in this tab's storage, as the server keeps them across a reload; the
// number of holds made is counted too (mock_hold_count), to check that a reload makes no new hold.
const mockHolds = new Map<string, { expiresAt: number; released: boolean }>((() => { try { return Object.entries(JSON.parse(sessionStorage.getItem('mock_holds') ?? '{}')); } catch { return []; } })());
const keepHolds = () => { try { sessionStorage.setItem('mock_holds', JSON.stringify(Object.fromEntries(mockHolds))); } catch { /* ignore */ } };
export async function mockCreateHold(body: HoldBody): Promise<Hold> {
	await wait(450);
	const m = mockValue('mock_hold');
	if (m === 'notenough') throw { kind: 'notEnough', seatsLeft: 2 } satisfies HoldError;
	if (m === 'full') throw { kind: 'full' } satisfies HoldError;
	if (m === 'toomany') throw { kind: 'tooMany' } satisfies HoldError;
	if (body.replaceToken) mockReleaseHold(body.replaceToken);
	const mins = 15;
	const left = m === 'short' && !body.replaceToken ? 130_000 : m === 'ending' && !body.replaceToken ? 3_000 : mins * 60_000;
	const token = `hold_${Math.random().toString(36).slice(2, 12)}`;
	mockHolds.set(token, { expiresAt: Date.now() + left, released: false });
	keepHolds();
	try { sessionStorage.setItem('mock_hold_count', String(Number(sessionStorage.getItem('mock_hold_count') ?? '0') + 1)); } catch { /* ignore */ }
	if (mockValue('mock_off') === 'hold') offHoldMade = true;
	return { token, expiresAt: new Date(Date.now() + left).toISOString(), serverNow: new Date().toISOString(), holdMinutes: mins, seatsLeft: 6 };
}
export async function mockGetHold(token: string): Promise<{ status: string; expiresAt: string; serverNow: string }> {
	await wait(250);
	const h = mockHolds.get(token);
	const status = !h ? 'EXPIRED' : h.released ? 'RELEASED' : h.expiresAt <= Date.now() ? 'EXPIRED' : 'ACTIVE';
	return { status, expiresAt: new Date(h?.expiresAt ?? Date.now()).toISOString(), serverNow: new Date().toISOString() };
}
export function mockReleaseHold(token: string): void {
	const h = mockHolds.get(token);
	if (h) { h.released = true; keepHolds(); }
}

/** Batch 17 (dev mock): the design's codes. SUMMER10 = −10 %, TENOFF = −€10; WINTER5 unknown, XMAS25 expired, DESERT15
 *  not for this trip, BIG20 minimum €100, WELCOME10 already used (once the email is known), FULL used up, PAUSED off.
 *  ?mock_promo=<reason> makes every code fail with that reason. */
export async function mockCheckPromo(b: PromoCheck): Promise<{ ok: true; promo: Promo } | { ok: false; error: PromoError }> {
	await wait(400);
	const code = b.code.trim().toUpperCase();
	const fail = (reason: PromoError['reason'], x: Partial<PromoError> = {}) => ({ ok: false as const, error: { reason, code, ...x } });
	const forced = mockValue('mock_promo');
	if (forced) return fail(forced as PromoError['reason'], { until: '2026-12-26', min: 100, appliesTo: 'desert tours', email: b.email ?? null });
	if (code === 'WINTER5') return fail('unknown');
	if (code === 'XMAS25') return fail('expired', { until: '2026-12-26' });
	if (code === 'DESERT15') return fail('not_for_this_trip', { appliesTo: 'desert tours' });
	if (code === 'BIG20' && b.total < 100) return fail('minimum_not_reached', { min: 100 });
	if (code === 'WELCOME10' && b.email) return fail('already_used', { email: b.email });
	if (code === 'FULL') return fail('used_up');
	if (code === 'PAUSED') return fail('inactive');
	if (code === 'NOTYET') return fail('not_started');
	// Like the server: the discount on the total sent (half-up to cents; a fixed amount at most the total).
	if (code === 'TENOFF') return { ok: true, promo: { code, type: 'fixed', value: 10, discount: Math.min(10, b.total), forTotal: b.total } };
	if (['SUMMER10', 'BIG20', 'WELCOME10'].includes(code)) return { ok: true, promo: { code, type: 'percent', value: 10, discount: Math.round(b.total * 10 + 1e-6) / 100, forTotal: b.total } };
	return fail('unknown');
}

/** Batch 21 (dev mock): the leads, logged to the console and kept on window.__mockLeads (for checks). */
export async function mockLead(method: 'POST' | 'PUT', token: string | null, body: LeadBody): Promise<string | null> {
	await wait(150);
	const w = typeof window !== 'undefined' ? (window as unknown as { __mockLeads?: { method: string; token: string; body: LeadBody }[] }) : null;
	const t = token ?? `lead_${(body.productId ?? '').slice(-4)}_${body.date ?? ''}`; // the same product + date = the same lead
	w && (w.__mockLeads ??= []).push({ method, token: t, body });
	if (isDev) console.info(`[mock] ${method} /api/public/leads${token ? '/' + token : ''}`, body);
	return t;
}
