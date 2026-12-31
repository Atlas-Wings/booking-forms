// Form state, validation, the saved draft and the request body (booking form v2).
import { DEFAULT_SETTINGS } from '../../config/booking';
import { intlLocale, T } from '../../config/copy';
import { bookingWindow, fromKey, pad, toKey } from '../../lib/dates';
import { detectCountry, toE164 } from '../../lib/phone';
import type { AddOn, BookingRequest, PeopleType, SeatRange, Channel, DayAvailability, FormSettings, PickupChoice, PickupRule, Product, Tickets, VehicleCard, VehicleRule, Promo, SafetyItem, OptionGuide, ProductOption } from '../../lib/types';

export interface Draft {
	date: string;
	optionId: string;
	time: string;
	tickets: Tickets; // people type code → count
	fullName: string;
	phoneCountry: string;
	phone: string;
	email: string;
	email2: string;
	language: string;
	/** Owner, 22 Dec: "Add a note" ticked, and the note (not sent until the booking request has a note field). */
	/** Batch 17: the applied promo code (kept across the steps; checked again when the trip changes). */
	promo?: Promo | null;
	noteOn?: boolean;
	note?: string;
	/** Batch 12: the optional add-ons the client added (ids). Required ones are always in, not listed here. */
	addOns: string[];
	/** The client switched on the option's guide for sale (an included guide is always on). */
	guide?: boolean;
	/** Owner, 25 Dec (Local guide): the guide's languages picked (codes, at most 2). */
	guideLangs?: string[];
	/** Owner, 30 Dec (multiple guides): the chosen guide's id; "" = "No guide" picked; left out = not chosen yet (the
	 *  first included guide, else none). `guidePrice`: its price when picked (to tell the client if it later changes). */
	guideId?: string;
	guidePrice?: number | null;
	/** The saved guide was turned off and that changed the price: told in the receipt and the guide section. */
	guideGone?: boolean;
	/** Owner, 30 Dec (from the website): the travellers the client chose on the trip page, used for the tickets when
	 *  an option is picked (adults → the adult type, children → the child type), while the group size is still theirs. */
	fromSite?: { adults: number; children: number };
	/** The website's children found no fitting ticket type: the client chooses theirs (told above the form). */
	kidsLeft?: boolean;
	/** Owner, 30 Dec (nothing chosen by itself): the client's own payment picks, kept with the trip (null = none yet). */
	payChoice?: 'deposit' | 'full' | null;
	payMethod?: string | null;
	/** The saved draft's shape: 2 = nothing preselected (older drafts may hold preselected choices: not restored). */
	v?: number;
	/** Batch 19: the safety items chosen: kind → quantity. */
	safety?: Record<string, number>;
	/** Owner, 23 Dec: "Decide later" chosen for the pickup (no point, no price now; sent as {mode: "later"}).
	 *  Owner, 24 Dec: nothing is chosen at first: undefined = neither row, false = "Choose my pickup now", true = later. */
	pickupLater?: boolean;
	/** The pickup point, for an option with pickup zones (null = not chosen yet). */
	pickup: PickupChoice | null;
	/** Batch 13: the drop-off point, for an option with drop-off zones by radius (null = not chosen yet). */
	dropoff: PickupChoice | null;
	/** byVehicle options: the vehicle the client picked, or the one the form preselected ('' = none yet). */
	vehicleId: string;
	/** Owner, 30 Dec (the client picks): the chosen car stopped fitting the group and was cleared; the form never
	 *  preselects again (also after a reload or a step back) until the client picks a car. */
	vehicleCleared?: boolean;
	/** Owner, 22 Dec: the group size, asked before the option ("How many people?"); the option's rows add up to it. */
	people: number;
}
export type Errors = Partial<Record<FieldKey, string>>;
export type FieldKey = 'date' | 'option' | 'time' | 'vehicle' | 'pickup' | 'dropoff' | 'tickets' | 'fullName' | 'phone' | 'email' | 'email2' | 'language' | 'note' | 'safety' | 'guide';
/** The order of the fields on the page (for "scroll to the first error"). */
// No Language field (owner, 17 Dec): the request sends the browser language if offered, else the first offered one.
export const FIELD_ORDER: FieldKey[] = ['date', 'tickets', 'option', 'time', 'vehicle', 'pickup', 'dropoff', 'safety', 'guide', 'fullName', 'phone', 'email', 'email2', 'note'];

/** Batch 12: the form is 3 pages. Owner, 22 Dec: 1 = date, option and its time, then the number of tickets;
 *  2 = pickup / drop-off and add-ons ("Pickup & extras"; skipped when the option has none); 3 = your details + pay/send. */
export type StepNo = 1 | 2 | 3;
export const STEP_FIELDS: Record<StepNo, FieldKey[]> = { 1: ['date', 'option', 'time', 'tickets'], 2: ['vehicle', 'pickup', 'dropoff', 'safety', 'guide'], 3: ['fullName', 'phone', 'email', 'email2'] };
export const stepOfField = (k: FieldKey): StepNo => (STEP_FIELDS[1].includes(k) ? 1 : STEP_FIELDS[2].includes(k) ? 2 : 3);
/** How much of a step is filled (0..1): its required fields with no error. Step 1 counts the date, the time and the
 *  tickets; step 2 the pickup / drop-off point when the option has such zones (none: it is filled). */
export function stepProgress(n: StepNo, errors: Errors, withPickup = false, withDropoff = false): number {
	const f = n === 1 ? (['date', 'time', 'tickets'] as FieldKey[]) : n === 2 ? ([...(withPickup ? ['pickup'] : []), ...(withDropoff ? ['dropoff'] : [])] as FieldKey[]) : STEP_FIELDS[n];
	return f.length ? f.filter((k) => !errors[k]).length / f.length : 1;
}
/** Step 2 ("Pickup & extras") has something to choose: a pickup or drop-off point, a guide or a paid add-on. None: skipped. */
export function hasExtras(d: Draft, product: Product): boolean {
	// Owner, 23 Dec: a vehicle option always has step 2 (its car is chosen there).
	return !!optionOf(d, product)?.vehicles || !!pickupRule(d, product) || !!dropoffRule(d, product) || !!optionOf(d, product)?.guide || !!optionOf(d, product)?.safety?.length || addOnsOf(product, d.optionId).some((a) => a.pricing !== 'included');
}
/** Owner, 30 Dec (multiple guides): the option's active guides, in order (an old server: its one guide). */
export const guidesOf = (d: Draft, product: Product): OptionGuide[] => { const o = optionOf(d, product); return o?.guides ?? (o?.guide ? [o.guide] : []); };
/** The chosen guide: the one picked (by id), the only guide when switched on, else the first INCLUDED one (an
 *  included guide is always chosen: the client can switch to another guide, never to none), else none. */
export const guideOf = (d: Draft, product: Product): OptionGuide | null => {
	const gs = guidesOf(d, product);
	if (!gs.length) return null;
	if (d.guideId) { const g = gs.find((x) => x.id && x.id === d.guideId); if (g) return g; }
	if (gs.length === 1) return gs[0].included || (d.guide && d.guideId !== '') ? gs[0] : null; // one guide: as before
	// Owner, 30 Dec ("select nothing"): with several guides nothing is chosen by itself (not even "No guide" or the
	// first included one); "" = the client picked "No guide" (only offered when none is included).
	return null;
};
/** Several guides and none picked yet ("No guide" counts as a pick when it is offered). */
export const guideUnpicked = (d: Draft, product: Product): boolean => {
	const gs = guidesOf(d, product);
	if (gs.length < 2) return false;
	if (d.guideId && gs.some((g) => g.id === d.guideId)) return false;
	return !(d.guideId === '' && !gs.some((g) => g.included));
};
/** Owner, 25 Dec: a client picks at most 2 of the guide's languages. */
/** Owner, 30 Dec: the client picks one language (was up to 2; the server still accepts 2, an old draft keeps the first). */
export const GUIDE_MAX_LANGS = 1;
/** The picked languages that the option's guide speaks (in the guide's order). */
// A guide who speaks one language needs no question: that language.
export const guideLangsOf = (d: Draft, product: Product) => { const g = guideOf(d, product); return !g ? [] : g.languages.length === 1 ? g.languages : g.languages.filter((l) => (d.guideLangs ?? []).includes(l.code)).slice(0, GUIDE_MAX_LANGS); };
function requestGuide(d: Draft, product: Product): { id?: string; languages?: string[] } | null {
	const g = guideOf(d, product);
	if (!g) return null;
	const languages = guideLangsOf(d, product).map((l) => l.code);
	return optionOf(d, product)?.guidesApi && g.id ? { id: g.id, languages } : { languages };
}
/** Owner, 30 Dec (from the website): the option's tickets for the trip page's adults and children, by the product's own
 *  rules: adults → the adult type, children → the child type (by its ages); one type for everyone = all in it; vehicles
 *  or travellers = the number of people. No fitting child type: the children are left for the client (never a wrong
 *  price). Each type's limits apply. null = nothing to set (no option, no types). */
export function siteTickets(product: Product, optionId: string, adults: number, children: number): { tickets: Tickets; kidsLeft: boolean } | null {
	const o = product.options.find((x) => x.id === optionId);
	if (!o) return null;
	const n = adults + children;
	const types = typesOf(product, optionId);
	if (o.vehicles || (types.length === 1 && types[0].code === TRAVELER)) return { tickets: { [TRAVELER]: n }, kidsLeft: false };
	if (!types.length) return null;
	const t: Tickets = Object.fromEntries(types.map((x) => [x.code, 0]));
	if (types.length === 1) { t[types[0].code] = Math.min(n, types[0].maxCount || n); return { tickets: t, kidsLeft: false }; }
	const adultT = types.find((x) => x.code === 'adult') ?? types.find((x) => (x.minAge ?? 0) >= 12 && x.maxAge === null) ?? types[0];
	const childT = types.find((x) => x !== adultT && x.code === 'child') ?? types.find((x) => x !== adultT && x.maxAge !== null && x.maxAge < 18 && (x.minAge ?? 0) >= 2) ?? null;
	t[adultT.code] = Math.min(adults, adultT.maxCount || adults);
	if (childT && children) t[childT.code] = Math.min(children, childT.maxCount || children);
	return { tickets: t, kidsLeft: children > 0 && !childT };
}
/** Owner, 30 Dec (option notice): an option's minimum notice in hours (its own if the server sends it, else the
 *  general one). */
export const noticeOf = (o: Pick<ProductOption, 'minNoticeHours'> | null | undefined, s: Pick<FormSettings, 'minNoticeHours'>): number =>
	(o && typeof o.minNoticeHours === 'number' ? o.minNoticeHours : s.minNoticeHours);
/** The notice that opens the days: the chosen option's; before a choice, the SMALLEST of all options (a day is open
 *  when one option is; each option's own day status still comes from the server). */
export const windowNotice = (d: Pick<Draft, 'optionId'>, product: Product, s: FormSettings): number => {
	const o = product.options.find((x) => x.id === d.optionId);
	if (o) return noticeOf(o, s);
	return product.options.length ? Math.min(...product.options.map((x) => noticeOf(x, s))) : s.minNoticeHours;
};
/** The day is before this option's first bookable day (its notice). */
export const tooSoonFor = (o: Pick<ProductOption, 'minNoticeHours'> | null | undefined, date: string, s: FormSettings): boolean =>
	!!o && !!date && fromKey(date) < bookingWindow(noticeOf(o, s), s.bookAheadMonths).minDay;
/** The date strip starts on the first bookable day; a date further on moves it (the date sits 4th). */
export function stripStartFor(date: string, minDay: Date): Date {
	if (!date) return minDay;
	const d = fromKey(date);
	// Owner, 30 Dec: the chosen day is always shown (a phone or a narrow window shows the first 4 days only): within the
	// first 4 the strip starts on the first bookable day, else the chosen day sits 4th.
	const last = new Date(minDay.getFullYear(), minDay.getMonth(), minDay.getDate() + 3);
	if (d <= last) return minDay;
	const st = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 3);
	return st < minDay ? minDay : st;
}

/** The browser language if it is offered, else the first offered language. */
export function browserLanguage(langs: string[] = DEFAULT_SETTINGS.languages): string {
	if (typeof navigator === 'undefined') return langs[0];
	for (const l of navigator.languages ?? [navigator.language]) {
		const code = l.split('-')[0].toLowerCase();
		if (langs.includes(code)) return code;
	}
	return langs[0];
}

/** The starting tickets of an option: its first people row at the option's minimum people (at least 1), the
 *  others at 0 (no counts per type: owner, 22 Dec). A vehicle option starts at {"traveler": that minimum}. */
export function startTickets(product: Product | null, optionId?: string): Tickets {
	if (!product) return {};
	const o = product.options.find((x) => x.id === optionId) ?? (product.options.length === 1 ? product.options[0] : null);
	const least = Math.max(1, capOf(product, o?.id ?? '').minPeople);
	if (o?.vehicles) return { [TRAVELER]: least };
	const types = typesOf(product, o?.id ?? '');
	const t: Tickets = Object.fromEntries(types.map((p) => [p.code, 0]));
	if (types[0]) t[types[0].code] = least;
	return t;
}

/** Owner, 22 Dec: N people (the group size) as the option's rows: travelers or seats = {"traveler": N}; age types =
 *  the current split when it still adds up to N (else the first type takes the difference, or all N). */
export function ticketsFor(product: Product, optionId: string, n: number, prev: Tickets = {}): Tickets {
	const o = product.options.find((x) => x.id === optionId);
	if (!o) return {};
	const types = typesOf(product, optionId);
	if (o.vehicles || (types.length === 1 && types[0].code === TRAVELER)) return { [TRAVELER]: n };
	if (!types.length) return {};
	const t: Tickets = Object.fromEntries(types.map((p) => [p.code, Math.max(0, Math.floor(prev[p.code] ?? 0))]));
	const diff = n - ticketTotal(t);
	if (diff === 0 && ticketTotal(t) > 0) return t;
	const first = (t[types[0].code] ?? 0) + diff;
	if (first >= 0 && ticketTotal(t) > 0) return { ...t, [types[0].code]: first };
	return Object.fromEntries(types.map((p, i) => [p.code, i === 0 ? n : 0]));
}
/** The most people an option takes (its capacity, the Form settings max, its last price range, its largest
 *  vehicle) and, with the day, its seats left. */
export function optionMax(product: Product, s: FormSettings, optionId: string, day: DayAvailability | null): number {
	const o = product.options.find((x) => x.id === optionId);
	if (!o) return 0;
	let m = maxSeats(product, s, optionId);
	if (o.priceRanges?.length) m = Math.min(m, o.priceRanges[o.priceRanges.length - 1].to);
	if (o.vehicles) m = Math.min(m, Math.max(...o.vehicles.vehicles.map((v) => seatsOf(o.vehicles!, v))));
	const left = seatsLeftOf(optionId, day);
	return left === null ? m : Math.min(m, left);
}
/** Why an option can't take N people (null = it can): fewer than its minimum, more than it takes, seats left. */
export function optionFit(product: Product, s: FormSettings, optionId: string, n: number, day: DayAvailability | null): string | null {
	const min = capOf(product, optionId).minPeople;
	if (n < min) return T.fitMin(min);
	const left = seatsLeftOf(optionId, day);
	if (left !== null && n > left) return T.seatsLeft(left);
	const max = optionMax(product, s, optionId, null);
	if (n > max) return T.fitMax(max);
	// Batch 18: a vehicle option with no vehicle row for N.
	const o = product.options.find((x) => x.id === optionId);
	if (o?.vehicles && !o.vehicles.vehicles.some((v) => rowOf(v, n))) return T.fitNoVehicle(n);
	return null;
}
/** Owner, 31 Dec (ticket error message): why an option can't be booked, as a SHORT phrase for the price part (one row),
 *  the longer reason for under its name (only when it says more), and the full one for screen readers. null = it can. */
export function optionWhy(product: Product, s: FormSettings, optionId: string, n: number, day: DayAvailability | null, date: string): { short: string; long: string | null; full: string } | null {
	const o = product.options.find((x) => x.id === optionId);
	if (!o) return null;
	const st = optionDay(optionId, day);
	// too soon first (the server also closes an option on the days too soon for it, and the hours are the real reason)
	if (tooSoonFor(o, date, s)) { const h = noticeOf(o, s); return { short: T.whySoon, long: T.whySoonLong(h), full: T.tooSoon(h) }; }
	if (st === 'closed') return { short: T.whyClosed, long: null, full: T.optionClosed };
	if (st === 'full') return { short: T.whyFull, long: null, full: T.optionFull };
	const min = capOf(product, optionId).minPeople;
	if (n < min) return { short: T.whyMin(min), long: null, full: T.fitMin(min) };
	const left = seatsLeftOf(optionId, day);
	if (left !== null && n > left) return { short: T.whySeats(left), long: null, full: T.seatsLeft(left) };
	const max = optionMax(product, s, optionId, null);
	if (n > max) return { short: T.whyMax(max), long: null, full: T.fitMax(max) };
	const mn = o.vehicles ? minNeeded(o.vehicles, n) : null;
	if (mn) return { short: T.whyMin(mn), long: null, full: T.minPeopleT(mn) };
	if (o.vehicles && !o.vehicles.vehicles.some((v) => rowOf(v, n))) return { short: T.whyNoCar, long: T.fitNoVehicle(n), full: T.fitNoVehicle(n) };
	return null;
}
/** The largest group the product takes (the options open that day, or all of them before a day is chosen). */
export function maxGroup(product: Product, s: FormSettings, day: DayAvailability | null): number {
	const open = product.options.filter((o) => optionDay(o.id, day) === 'open');
	return Math.max(1, ...(open.length ? open : product.options).map((o) => optionMax(product, s, o.id, day)));
}
/** An option's price for N people, at the day prices: travelers (and a single row) = unit × N (with price ranges);
 *  vehicles = the cheapest card that holds N; age types = the lead price × N, a "from" price (the ages come later). */
export function groupPrice(product: Product, optionId: string, n: number, day: DayAvailability | null): { price: number; from: boolean } | null {
	const o = product.options.find((x) => x.id === optionId);
	if (!o || n < 1 || (day && optionDay(o.id, day) !== 'open')) return null;
	if (o.vehicles) {
		const v = bestVehicle(o.vehicles, n, o.id, day);
		const t = v ? vehicleTotal(o.vehicles, v, n, o.id, day) : null;
		return t === null ? null : { price: t, from: false };
	}
	const types = typesOf(product, optionId);
	if (types.length === 1) {
		const u = unitPrice(product, o.id, types[0].code, day, n);
		return u === null ? null : { price: Math.round(u * n * 100) / 100, from: false };
	}
	const lead = dayLead(product, o.id, day).price;
	return lead === null ? null : { price: Math.round(lead * n * 100) / 100, from: true };
}

/** Sync with the back office (22 Dec): an option's people rows: its own (age types, or one "Travelers" row), the
 *  product's legacy list only when it sends none. A vehicle option has none (it asks "Seats: N"). */
export function typesOf(product: Product, optionId: string): PeopleType[] {
	const o = product.options.find((x) => x.id === optionId);
	if (o?.vehicles) return [];
	return o?.types?.length ? o.types : product.peopleTypes;
}
/** The option's people per booking (options[].capacity), else the product's. */
export const capOf = (product: Product, optionId: string) => product.options.find((x) => x.id === optionId)?.capacity ?? product.capacity;

// Sync with the back office (22 Dec): with several options none is picked at first, so the date strip shows every
// day the product runs; once an option is picked, the days and prices are that option's.
export const emptyDraft = (s: FormSettings = DEFAULT_SETTINGS, product: Product | null = null): Draft => ({
	people: 2,
	date: '', optionId: product?.options.length === 1 ? product.options[0].id : '', time: '', tickets: product?.options.length === 1 ? ticketsFor(product, product.options[0].id, 2) : {}, vehicleId: '',
	fullName: '', phoneCountry: detectCountry(), phone: '', email: '', email2: '',
	language: browserLanguage(s.languages),
	addOns: [],
	pickup: null,
	dropoff: null,
});

export const optionOf = (d: Draft, product: Product) => product.options.find((o) => o.id === d.optionId) ?? null;

function fitGuide(d: Draft, option: ProductOption | null, same: boolean): Pick<Draft, 'guide' | 'guideId' | 'guidePrice' | 'guideLangs'> {
	const gs = option?.guides ?? (option?.guide ? [option.guide] : []);
	if (!same || !gs.length) return { guide: false, guideId: undefined, guidePrice: undefined, guideLangs: [] };
	const keepId = d.guideId === '' || (!!d.guideId && gs.some((g) => g.id === d.guideId));
	// A dropped guide is not replaced by another one (the only one left, maybe paid): the guide is off then.
	const out: Draft = { ...d, guide: !!d.guide && (keepId || !d.guideId), guideId: keepId ? d.guideId : undefined };
	const g = guideOf(out, { options: [option!] } as unknown as Product);
	const langs = (Array.isArray(d.guideLangs) ? d.guideLangs : []).filter((c) => g?.languages.some((l) => l.code === c)).slice(0, GUIDE_MAX_LANGS);
	return { guide: out.guide, guideId: out.guideId, guidePrice: keepId ? d.guidePrice : undefined, guideLangs: langs };
}

/** Owner, 30 Dec (multiple guides): a saved guide that is now off was dropped, and the price changed by it: the client
 *  is told (else nothing is said). */
export function guideDropped(saved: Draft | null, fitted: Draft, product: Product): boolean {
	if (!saved?.guideId || fitted.guideId === saved.guideId || saved.optionId !== fitted.optionId) return false;
	const now = guideOf(fitted, product);
	const was = saved.guidePrice ?? null;
	return was !== null && (now && !now.included ? now.price ?? 0 : 0) !== was;
}

/** A saved draft may hold an app, a language, an option, a time or a people type that is no longer offered: reset those. */
export function fitDraft(d: Draft, s: FormSettings, product: Product): Draft {
	const option = product.options.find((o) => o.id === d.optionId) ?? (product.options.length === 1 ? product.options[0] : null);
	const codes = option?.vehicles ? [TRAVELER] : typesOf(product, option?.id ?? '').map((p) => p.code);
	const kept = Object.fromEntries(codes.map((c) => [c, Math.max(0, Math.floor(Number(d.tickets?.[c]) || 0))]));
	const sameOption = !!option && d.optionId === option.id;
	return {
		...d,
		language: s.languages.includes(d.language) ? d.language : browserLanguage(s.languages),
		optionId: option?.id ?? '',
		time: option && d.time && option.startTimes.includes(d.time) ? d.time : '',
		// No option yet: no rows (the group size is the count); else the saved rows, or the group size as its rows.
		tickets: !option ? {} : ticketTotal(kept) ? kept : ticketsFor(product, option.id, Math.max(1, Math.floor(Number(d.people) || 0) || 2)),
		people: Math.min(500, Math.max(1, Math.floor(Number(d.people) || 0) || ticketTotal(kept) || 2)),
		vehicleId: sameOption && option?.vehicles?.vehicles.some((v) => v.id === d.vehicleId) ? d.vehicleId : '',
		vehicleCleared: !!(sameOption && d.vehicleCleared),
		addOns: (Array.isArray(d.addOns) ? d.addOns : []).filter((id) => product.addOns.some((a) => a.id === id && a.pricing !== 'included')),
		// A saved pickup is kept only for the same option (another option has other zones).
		pickup: option && d.optionId === option.id && option.pickup && d.pickup ? d.pickup : null,
		dropoff: option && d.optionId === option.id && option.dropoff && d.dropoff ? d.dropoff : null,
		// Owner, 30 Dec (multiple guides): a guide that is now off (or of another option) is dropped; the guide then is
		// the option's default (its first included one, else none). The language follows the guide.
		...fitGuide(d, option, sameOption),
		// Batch 19: only the kinds the option offers, at most their limit.
		safety: option ? Object.fromEntries((option.safety ?? []).map((x) => [x.kind, Math.max(0, Math.min(x.maxQuantity, Math.floor(Number(d.safety?.[x.kind]) || 0)))]).filter(([, n]) => (n as number) > 0)) : {},
	};
}

/** An option's status on the chosen day (availability options[id]; left out = as the day). No day yet = open. */
export function optionDay(optionId: string, day: DayAvailability | null | undefined): 'open' | 'closed' | 'full' {
	if (!day) return 'open';
	return day.options?.[optionId]?.status ?? day.status;
}
/** Open hours (no start times, windows instead): the visitor comes any time in the windows; no time is sent. */
export const isOpenHours = (o: { windows?: { from: string; to: string }[]; startTimes: string[] } | null | undefined) => !!o?.windows?.length && !o.startTimes.length;
/** Owner, 30 Dec (design/option-times): no time is asked or sent: Time slot windows, or "No time" (a date only). */
/** Owner, 30 Dec: a start time on the next calendar day (nextDayTimes), its label, and its real moment. */
export const isNextDay = (o: { nextDayTimes?: string[] } | null | undefined, t: string) => !!t && !!o?.nextDayTimes?.includes(t);
export const timeLabel = (o: { nextDayTimes?: string[] } | null | undefined, t: string) => (isNextDay(o, t) ? T.nextDay(t) : t);
export function momentOf(date: string, t: string, nextDay: boolean): Date {
	const at = fromKey(date);
	if (nextDay) at.setDate(at.getDate() + 1);
	at.setHours(+t.slice(0, 2), +t.slice(3, 5), 0, 0);
	return at;
}
export const noTimeAsked = (o: { windows?: { from: string; to: string }[]; startTimes: string[]; noTime?: boolean } | null | undefined) => isOpenHours(o) || !!o?.noTime;

/** Sync with the back office (22 Dec): the option's seats left that day (null = no limit, or not known). */
export function seatsLeftOf(optionId: string, day: DayAvailability | null | undefined): number | null {
	return day?.options?.[optionId]?.seatsLeft ?? null;
}

/** The pickup zones of the chosen option (null = no pickup to choose). */
export const pickupRule = (d: Draft, product: Product): PickupRule | null => optionOf(d, product)?.pickup ?? null;
/** Batch 13: the drop-off zones by radius of the chosen option (null = no drop-off to choose).
 *  Owner, 24 Dec: with a pickup to choose, the drop-off only shows (and counts, and is checked) with "Choose my pickup
 *  now"; with nothing chosen or "Decide later" it is decided later with the pickup. What the client already put in
 *  stays on the draft. An option with a drop-off and no pickup always shows it. */
export const dropoffRule = (d: Draft, product: Product): PickupRule | null => {
	const o = optionOf(d, product);
	return o?.dropoff && (!o.pickup || pickupWhen(d) === 'now') ? o.dropoff : null;
};

/** The distance in km, like the server (haversine, mean Earth radius 6371.0088 km). */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
	const r = (x: number) => (x * Math.PI) / 180;
	const dLat = r(lat2 - lat1), dLng = r(lng2 - lng1);
	const a = Math.sin(dLat / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(dLng / 2) ** 2;
	return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The zone of the chosen pickup, like the server's PickupZones.match: a place, or the first ring (smallest first)
 *  that reaches the pin. undefined = nothing chosen yet; null = outside every zone. Price = per booking. */
export type PickupZone = { price: number; ringKm: number | null; place: string | null; km: number | null };
export function pickupZone(rule: PickupRule | null, c: PickupChoice | null): PickupZone | null | undefined {
	if (!rule || !c) return undefined;
	if (rule.mode === 'places') {
		if (!c.placeId) return undefined;
		const p = rule.places.find((x) => x.id === c.placeId);
		return p ? { price: p.price, ringKm: null, place: p.name, km: null } : null;
	}
	if (c.lat === undefined || c.lng === undefined || !rule.center) return undefined;
	const km = distanceKm(rule.center.lat, rule.center.lng, c.lat, c.lng);
	const ring = rule.rings.find((x) => km <= x.radiusKm);
	return ring ? { price: ring.price, ringKm: ring.radiusKm, place: null, km } : null;
}

/** Dev only (?mock=filled): sample data. */
export function sampleDraft(s: FormSettings, product: Product): Draft {
	const { minDay } = bookingWindow(Math.min(s.minNoticeHours, ...product.options.map((o) => noticeOf(o, s))), s.bookAheadMonths);
	const d = new Date(minDay);
	d.setDate(d.getDate() + 10);
	if (d.getDay() === 1) d.setDate(d.getDate() + 1); // the mock closes Mondays: keep the sample date open
	const option = product.options[0];
	const t = startTickets(product, option.id);
	const codes = typesOf(product, option.id).map((p) => p.code);
	if (option.vehicles) t[TRAVELER] = 6;
	else {
		if (codes.includes('adult')) t.adult = 2;
		if (codes.includes('child')) t.child = 1;
	}
	return {
		...emptyDraft(s, product), people: ticketTotal(t), date: toKey(d), optionId: option.id, time: option.startTimes[Math.min(1, option.startTimes.length - 1)], tickets: t,
		fullName: 'Emma Johansson-Whitfield', phoneCountry: 'GB', phone: '7911 123456',
		email: 'emma.johansson@gmail.com', email2: 'emma.johansson@gmail.com', language: 'en',
	};
}

export const ticketTotal = (t: Tickets) => Object.values(t).reduce((n, v) => n + (v || 0), 0);
/** People counted as seats (a people type with countsInSeats: false, like an infant, is not counted). */
export const countedTickets = (t: Tickets, product: Product, optionId = '') => typesOf(product, optionId).reduce((n, p) => n + (p.countsInSeats ? t[p.code] ?? 0 : 0), 0);
/** The most seats one booking can take: the option's max people (no option: the largest) and the Form settings max. */
export const maxSeats = (product: Product, s: FormSettings, optionId?: string) =>
	Math.min(optionId ? capOf(product, optionId).maxPeople : Math.max(...product.options.map((o) => capOf(product, o.id).maxPeople)), s.maxTickets);

/** Batch 15: the travelers price range holding N tickets (null = more than the last range, or no ranges). */
export const rangeOf = (ranges: SeatRange[] | null | undefined, n: number): SeatRange | null => ranges?.find((r) => n >= r.from && n <= r.to) ?? null;
/** The day price per person for a people type: the day's price (availability) if known, else the product price.
 *  Batch 15: with travelers price ranges, `n` (the tickets) picks the range, like the server: the day price
 *  "traveler:<from>", else the range price; null when N is past the last range. */
export function unitPrice(product: Product, optionId: string, code: string, day: DayAvailability | null, n = 1): number | null {
	const o = product.options.find((x) => x.id === optionId) ?? (product.options.length === 1 ? product.options[0] : null);
	if (!o) return null;
	if (code === TRAVELER && o.priceRanges?.length) {
		const r = rangeOf(o.priceRanges, Math.max(1, n));
		return r ? day?.prices?.[o.id]?.[`${TRAVELER}:${r.from}`] ?? r.price : null;
	}
	return day?.prices?.[o.id]?.[code] ?? o.prices[code] ?? null;
}
/** An estimate only: the server sets the price. null when a price is missing. */
/** Batch 11: what the client can pay online now, from the estimated total (the server sets the real amount).
 *  null = no online payment (off on the server, no rule, or no total yet) → "Send request". */
export function payNow(d: Draft, product: Product, day: DayAvailability | null, s: FormSettings): { deposit: number; full: number; fullOk: boolean; before: number | null } | null {
	const r = product.payment;
	if (!s.payment?.available || !r || r.depositType === 'none') return null;
	const t0 = estimateTotal(d, product, day);
	if (t0 === null || t0 <= 0) return null;
	// Batch 17: the deposit is worked out on the total after the promo.
	const t = afterPromo(t0, d.promo);
	if (t <= 0) return null;
	const deposit = r.depositType === 'fixed' ? Math.min(t, r.depositValue ?? 0) : Math.round(t * (r.depositValue ?? 0)) / 100;
	if (!(deposit > 0)) return null;
	return { deposit, full: t, fullOk: r.allowFullPayment && t > deposit, before: t !== t0 ? t0 : null };
}

/** Batch 17: what the promo takes off a total (percent of it, or a fixed amount; never below €0). Like the server: the
 *  whole total (tickets + extras), after the day price. */
export function promoOff(total: number, p: Promo | null | undefined): number {
	if (!p || !(total > 0)) return 0;
	// The server's discount while the total is the one it was checked with.
	if (p.discount != null && p.forTotal != null && Math.abs(p.forTotal - total) < 0.005) return Math.min(total, p.discount);
	// Else like the server: percent of the total, half-up to cents; a fixed amount, at most the total.
	const off = p.type === 'percent' ? Math.round(total * Math.min(100, Math.max(0, p.value)) + 1e-6) / 100 : Math.round(Math.max(0, p.value) * 100) / 100;
	return Math.min(total, off);
}
export const afterPromo = (total: number, p: Promo | null | undefined): number => Math.round((total - promoOff(total, p)) * 100) / 100;

/** Batch 19: the option's safety items (booster / child seat), in its order. */
export const safetyOf = (d: Draft, product: Product): SafetyItem[] => optionOf(d, product)?.safety ?? [];
/** Batch 19: the safety items in this booking (quantity ≥ 1, at most the item's limit), like the server: unit × quantity. */
export function chosenSafety(d: Draft, product: Product): { item: SafetyItem; n: number; amount: number }[] {
	return safetyOf(d, product).map((item) => {
		const n = Math.max(0, Math.min(item.maxQuantity, Math.floor(Number(d.safety?.[item.kind]) || 0)));
		return { item, n, amount: Math.round(item.price * n * 100) / 100 };
	}).filter((x) => x.n > 0);
}
/** Batch 12: the add-ons the chosen option offers (option `addOnIds`; left out = all). */
export function addOnsOf(product: Product, optionId: string): AddOn[] {
	const o = product.options.find((x) => x.id === optionId) ?? null;
	const ids = o?.addOnIds;
	// Owner, 23 Dec: in the option's own order (its perkIds); null = every add-on, in the product's order.
	return ids ? ids.map((id) => product.addOns.find((a) => a.id === id)).filter((a): a is AddOn => !!a) : product.addOns;
}
/** The paid add-ons in this booking: the required ones, and the ones the client added. */
export function chosenAddOns(d: Draft, product: Product): AddOn[] {
	return addOnsOf(product, d.optionId).filter((a) => a.pricing !== 'included' && (a.required || d.addOns.includes(a.id)));
}
/** Like the server (BookingPricing.extras): per person = price x all the people (an old meal: the price of each
 *  type x its people); per group = the price once (quantity 1). */
export function addOnAmount(a: AddOn, d: Draft): number {
	if (a.pricing === 'included') return 0;
	let sum: number;
	if (a.pricing === 'perGroup') sum = a.price ?? 0;
	else if (a.peoplePrices) sum = Object.entries(d.tickets).reduce((n, [code, count]) => n + (a.peoplePrices?.[code] ?? 0) * (count || 0), 0);
	else sum = (a.price ?? 0) * ticketTotal(d.tickets);
	return Math.round(sum * 100) / 100;
}

/** Owner, 24 Dec: the pickup row chosen on step 2: "now", "later", or null (none yet). A point already on the draft
 *  (a restored or test draft) counts as "now". */
export function pickupWhen(d: Draft): 'now' | 'later' | null {
	return d.pickupLater === true ? 'later' : d.pickupLater === false || d.pickup ? 'now' : null;
}

export function estimateTotal(d: Draft, product: Product, day: DayAvailability | null): number | null {
	// An option closed or sold out that day has no price (the form shows why and blocks Next).
	if (optionDay(d.optionId, day) !== 'open' && day?.status === 'open') return null;
	let sum = 0;
	// The pickup zone price is per booking, added once to the total (server BookingService: total + zone price).
	const z = d.pickupLater ? undefined : pickupZone(pickupRule(d, product), d.pickup);
	if (z) sum += z.price;
	// The drop-off ring price, per booking too (the server adds it like the pickup zone).
	const dz = pickupZone(dropoffRule(d, product), d.dropoff);
	if (dz) sum += dz.price;
	for (const a of chosenAddOns(d, product)) sum += addOnAmount(a, d);
	// Batch 19: the safety items, unit × quantity (no day price change).
	for (const x of chosenSafety(d, product)) sum += x.amount;
	// The guide, per booking (server BookingPricing: the option's guide price once).
	const g = guideOf(d, product);
	if (g && !g.included && g.price) sum += g.price;
	const rule = vehicleRule(d, product);
	if (rule) {
		const v = chosenVehicle(d, product, day);
		const t = v ? vehicleTotal(rule, v, seatCount(d), d.optionId, day) : null;
		if (t === null) return null;
		sum += t;
	} else for (const p of typesOf(product, d.optionId)) {
		const n = d.tickets[p.code] ?? 0;
		if (!n) continue;
		const u = unitPrice(product, d.optionId, p.code, day, n);
		if (u === null) return null;
		sum += u * n;
	}
	return ticketTotal(d.tickets) ? Math.round(sum * 100) / 100 : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validate(d: Draft, s: FormSettings, product: Product, day: DayAvailability | null): Errors {
	const e: Errors = {};
	if (!d.date) e.date = T.errDate;
	else if (day && day.status === 'full') e.date = T.errDayFull;
	else if (day && day.status === 'closed') e.date = T.errDayClosed;
	const option = optionOf(d, product);
	if (!option) e.option = T.errOption;
	// Owner, 30 Dec (option notice): the chosen day is too soon for this option (its own notice): as a closed option
	// that day, with its hours (the date is never changed by itself).
	else if (!e.date && tooSoonFor(option, d.date, s)) e.option = T.errOptionSoon(noticeOf(option, s));
	else if (!e.date && optionDay(option.id, day) !== 'open') e.option = optionDay(option.id, day) === 'full' ? T.errOptionFull : T.errOptionClosed;
	// Open hours: no time to choose (the visitor comes any time in the windows).
	if (noTimeAsked(option)) { /* no time (Time slot or "No time") */ }
	else if (!d.time) e.time = T.errTime;
	else if (option && !option.startTimes.includes(d.time)) e.time = T.errTimeList;
	else if (d.date) {
		const w = bookingWindow(noticeOf(option, s), s.bookAheadMonths);
		if (momentOf(d.date, d.time, isNextDay(option, d.time)) < w.min) e.time = T.errTimeSoon(noticeOf(option, s));
	}
	// Owner, 22 Dec: no minimum or maximum per people type (children-only bookings are fine); only the option's
	// people per booking, the seats left and the Form settings max apply.
	const seats = countedTickets(d.tickets, product, d.optionId);
	const cap = capOf(product, d.optionId);
	const left = seatsLeftOf(d.optionId, day);
	const rule = option?.pickup ?? null;
	// Owner, 23 Dec: "Decide later" needs no point now. Owner, 24 Dec: one of the two rows must be chosen.
	if (rule && !pickupWhen(d)) e.pickup = T.errPickupWhen;
	else if (rule && !d.pickupLater) {
		const z = pickupZone(rule, d.pickup);
		if (z === undefined) e.pickup = T.errPickup;
		else if (z === null) e.pickup = T.errPickupOut;
		else if ((d.pickup?.address ?? '').trim().length > 200) e.pickup = T.errPickupLong;
	}
	const drop = dropoffRule(d, product);
	if (drop) {
		const z = pickupZone(drop, d.dropoff);
		if (z === undefined) e.dropoff = T.errDropoff;
		else if (z === null) e.dropoff = T.errDropoffOut;
		else if ((d.dropoff?.address ?? '').trim().length > 200) e.dropoff = T.errPickupLong;
	}
	// Owner, 25 Dec (rule for now): a guide that is on (or included) needs at least one language.
	if (guideUnpicked(d, product)) e.guide = guidesOf(d, product).some((g) => g.included) ? T.errGuidePickIncl : T.errGuidePick;
	else if (guideOf(d, product) && !guideLangsOf(d, product).length) e.guide = T.errGuideLang;
	const vr = option?.vehicles ?? null;
	if (!option) { /* no option yet: its rows are not known; the option error asks for it */ }
	else if (vr) {
		const n = seatCount(d);
		if (n < 1) e.tickets = T.errTickets;
		else if (n < cap.minPeople) e.tickets = T.errPeopleMin(cap.minPeople);
		else if (n > maxSeats(product, s, d.optionId)) e.tickets = T.errTicketsMax;
		else if (left !== null && n > left) e.tickets = T.errSeats;
		else if (!vr.vehicles.some((v) => fits(vr, v, n))) { const mn = minNeeded(vr, n); e.tickets = mn ? T.minPeopleT(mn) : T.errNoVehicle; } // owner, 31 Dec: under the minimums, say how many
		// Owner, 24 Dec: the picked car is too small (or too big) for the group now: pick another (step 2).
		// Owner, 30 Dec (the client picks): no car chosen (cleared, or none yet): "Choose a car".
		else if (!chosenVehicle(d, product, day)) e.vehicle = T.errVehicle;
	} else if (ticketTotal(d.tickets) < 1) e.tickets = T.errTickets;
	else if (seats < cap.minPeople) e.tickets = T.errPeopleMin(cap.minPeople);
	else if (seats > maxSeats(product, s, d.optionId)) e.tickets = T.errTicketsMax;
	else if (left !== null && seats > left) e.tickets = T.errSeats;
	// Batch 15: more tickets than the last price range (the server answers over_max).
	else if (option?.priceRanges?.length && (d.tickets[TRAVELER] ?? 0) > option.priceRanges[option.priceRanges.length - 1].to) e.tickets = T.errTicketsMax;
	const name = d.fullName.trim();
	if (name.length < 2) e.fullName = T.errName;
	else if (name.length > 100) e.fullName = T.errNameLong;
	if (!toE164(d.phoneCountry, d.phone)) e.phone = T.errPhone;
	if (!EMAIL.test(d.email.trim())) e.email = T.errEmail;
	if (!e.email && d.email2.trim().toLowerCase() !== d.email.trim().toLowerCase()) e.email2 = T.errEmail2;
	else if (e.email && !d.email2.trim()) e.email2 = T.errEmail2;
	return e;
}

/** The tickets as the server takes them (the booking request and the spot hold): a vehicle option {"traveler": N},
 *  else each of the option's rows. */
export const requestTickets = (d: Draft, product: Product): Tickets =>
	vehicleRule(d, product) ? { [TRAVELER]: seatCount(d) } : Object.fromEntries(typesOf(product, d.optionId).map((p) => [p.code, d.tickets[p.code] ?? 0]));

/** The POST body. It never carries a price: the server calculates it. */
export function buildRequest(d: Draft, product: Product, brandId: string, channel: Channel, anti: { website: string; startedAt: string }, productName: string | null,
	day: DayAvailability | null = null): BookingRequest {
	const e164 = toE164(d.phoneCountry, d.phone) ?? '';
	const vehicle = vehicleRule(d, product) ? chosenVehicle(d, product, day) : null;
	return {
		productRef: product.id,
		...(productName ? { productName } : {}),
		brandId,
		...(d.optionId ? { optionId: d.optionId } : {}),
		channel,
		date: d.date,
		// Open hours: no time (the server takes none).
		...(noTimeAsked(optionOf(d, product)) ? {} : { time: d.time }),
		// A vehicle option: {"traveler": N} and the vehicle card shown as chosen (the cheapest that fits, or the client's pick).
		tickets: requestTickets(d, product),
		...(vehicle ? { vehicleClassId: vehicle.id } : {}),
		fullName: d.fullName.trim(),
		phone: { country: d.phoneCountry, e164 },
		email: d.email.trim(),
		language: d.language,
		browser: { language: navigator.language, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
		website: anti.website,
		startedAt: anti.startedAt,
		extras: chosenAddOns(d, product).map((a) => ({ id: a.id, quantity: 1 })),
		// Owner, 25 Dec: {languages} when the guide is on, null when the option's guide is off; left out without a guide.
		// Owner, 30 Dec (multiple guides, API.md): a server with `guides` gets {id, languages:[one]} (null = no guide).
		...(guidesOf(d, product).length ? { guide: requestGuide(d, product) } : {}),
		...(pickupFor(d, product) ? { pickup: pickupFor(d, product)! } : {}),
		...(zonePoint(dropoffRule(d, product), d.dropoff) ? { dropoff: zonePoint(dropoffRule(d, product), d.dropoff)! } : {}),
		// Batch 17: the promo code (the server checks it again and works out the price itself).
		...(d.promo ? { promoCode: d.promo.code } : {}),
		// Batch 19: the safety items chosen ([{kind, quantity}], in the option's order).
		...(chosenSafety(d, product).length ? { safety: chosenSafety(d, product).map((x) => ({ kind: x.item.kind, quantity: x.n })) } : {}),
		// The note only when "Add a note" is ticked and it has text (the server trims; blank = none).
		...(d.noteOn && d.note?.trim() ? { note: d.note.trim().slice(0, 500) } : {}),
	};
}

/** The pickup sent: {placeId} (places) or {lat, lng, address?} (radius); nothing when the option has no zones. */
function pickupFor(d: Draft, product: Product): PickupChoice | null {
	const rule = pickupRule(d, product);
	if (rule && d.pickupLater) return { mode: 'later' };
	if (!rule || !d.pickup) return null;
	if (rule.mode === 'places') return d.pickup.placeId ? { placeId: d.pickup.placeId } : null;
	return zonePoint(rule, d.pickup);
}
/** A point in a radius zone, as sent (pickup radius and drop-off): {lat, lng, address?}; null without a pin. */
function zonePoint(rule: PickupRule | null, c: PickupChoice | null): PickupChoice | null {
	if (!rule || rule.mode !== 'radius' || !c || c.lat === undefined || c.lng === undefined) return null;
	const address = (c.address ?? '').trim().slice(0, 200);
	return { lat: Math.round(c.lat * 1e6) / 1e6, lng: Math.round(c.lng * 1e6) / 1e6, ...(address ? { address } : {}) };
}

/** "2 adults" from the label "Adult" (A1 English plurals). */
export function peopleWord(n: number, label: string): string {
	const l = label.toLowerCase();
	if (n === 1) return `1 ${l}`;
	const plural = l === 'child' ? 'children' : l === 'person' ? 'people' : /(s|x|ch|sh)$/.test(l) ? `${l}es` : /[^aeiou]y$/.test(l) ? `${l.slice(0, -1)}ies` : `${l}s`;
	return `${n} ${plural}`;
}
/** "2 adults, 1 child · 3 tickets" */
export function ticketsLine(t: Tickets, product: Product, optionId = ''): string {
	const parts = typesOf(product, optionId).filter((p) => t[p.code]).map((p) => peopleWord(t[p.code], p.label));
	return `${parts.join(', ')} · ${T.ticketsN(ticketTotal(t))}`;
}

// The draft is kept in sessionStorage, per product, so an error, a failed send or a reload loses nothing.
const draftKey = (productId: string) => `aw_draft_${productId}`;
export function loadDraft(productId: string): Draft | null {
	try {
		const d = JSON.parse(sessionStorage.getItem(draftKey(productId)) ?? 'null');
		// Owner, 30 Dec: a draft from before "nothing chosen by itself" may hold a preselected car or payment: not restored.
		return d && d.v === 2 ? { ...emptyDraft(), ...d } : null;
	} catch { return null; }
}
export function saveDraft(productId: string, d: Draft) {
	try { sessionStorage.setItem(draftKey(productId), JSON.stringify({ ...d, v: 2 })); } catch { /* storage blocked */ }
}
export function clearDraft(productId: string) {
	try { sessionStorage.removeItem(draftKey(productId)); } catch { /* ignore */ }
}

/** The people row whose price is shown for an option ("€24 / adult", "€90 / traveler"): its first row with a price. */
export function leadType(product: Product, optionId = '') {
	const o = product.options.find((x) => x.id === optionId) ?? (product.options.length === 1 ? product.options[0] : null);
	const types = typesOf(product, o?.id ?? '');
	return types.find((p) => (o?.prices[p.code] ?? 0) > 0) ?? types[0];
}
/** The lead price of a day for an option (the day price), and whether it is lower than the product price. */
export function dayLead(product: Product, optionId: string, day: DayAvailability | null | undefined): { price: number | null; low: boolean; high: boolean } {
	const o = product.options.find((x) => x.id === optionId) ?? (product.options.length === 1 ? product.options[0] : null);
	// No option picked yet: the day's "from" price, as the server gives it (the cheapest open option).
	if (!o) return { price: day ? day.priceFrom : product.priceFrom, low: false, high: false };
	// Sync with the back office (22 Dec): the option is closed or full that day: no price.
	if (day && optionDay(o.id, day) !== 'open') return { price: null, low: false, high: false };
	if (o.vehicles) {
		// The cheapest vehicle that day: the day map's "<vehicleClassId>" = its cheapest row's day price.
		const vs = o.vehicles.vehicles;
		const base = Math.min(...vs.map((v) => v.price));
		const price = day ? Math.min(...vs.map((v) => day.prices?.[o.id]?.[v.id] ?? v.price)) : base;
		return { price, low: price < base, high: price > base };
	}
	const code = leadType(product, o.id)?.code;
	if (!code) return { price: null, low: false, high: false };
	const base = o.prices[code] ?? null;
	// The option's own day price (travelers: "traveler"), never the day's overall "from" price.
	const price = day ? (day.prices?.[o.id]?.[code] ?? null) : base;
	// The public availability sends the day price after calendar rules; the product price is the base (batch 12).
	return { price, low: price !== null && base !== null && price < base, high: price !== null && base !== null && price > base };
}
/** "11 Dec, 08:00": the last moment to cancel for free (date + time - hours). null without a date or time. */
export function freeUntil(d: Draft, product: Product): string | null {
	const h = product.freeCancellationHours;
	// Time slot: counted from the first window's start (a window past midnight starts that day). "No time": from the
	// start of the day.
	const opt = optionOf(d, product);
	const time = isOpenHours(opt) ? opt!.windows![0].from : opt?.noTime ? '00:00' : d.time;
	if (!h || !d.date || !time) return null;
	// A next-day start time (or a window's start, always on the chosen day) counts from its real moment.
	const at = momentOf(d.date, time, !isOpenHours(opt) && !opt?.noTime && isNextDay(opt, time));
	at.setTime(at.getTime() - h * 3600_000);
	const mon = new Intl.DateTimeFormat(intlLocale(), { month: 'short' }).format(at);
	return `${at.getDate()} ${mon}, ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

// ---------------------------------------------------------------- byVehicle (batch 13; batch 18: price rows)

/** The people code of a vehicle option: tickets {"traveler": N}. */
export const TRAVELER = 'traveler';
export const vehicleRule = (d: Draft, product: Product): VehicleRule | null => optionOf(d, product)?.vehicles ?? null;
export const seatCount = (d: Draft) => Math.max(0, Math.floor(Number(d.tickets[TRAVELER]) || 0));
/** Batch 18: the most people a vehicle takes (its last row; rows end inside its capacity). */
export const seatsOf = (_rule: VehicleRule, v: VehicleCard) => v.ranges[v.ranges.length - 1]?.to ?? v.maxPeople;
/** Batch 18: the vehicle's row for N people (null = not offered for N). */
export const rowOf = (v: VehicleCard, n: number) => (v.minCapacity && n < v.minCapacity ? null : v.ranges.find((r) => n >= r.from && n <= r.to) ?? null); // owner, 31 Dec: under its minimum the car is not offered
/** Owner, 31 Dec (min passengers): no car takes N only because of minimums: the smallest minimum of the cars that would
 *  hold N ("This trip is for 8 people or more."); null = no car is missing because of a minimum. */
export const minNeeded = (rule: VehicleRule, n: number): number | null => {
	if (rule.vehicles.some((v) => rowOf(v, n))) return null;
	const m = rule.vehicles.filter((v) => v.minCapacity && n < v.minCapacity && n <= seatsOf(rule, v)).map((v) => v.minCapacity!);
	return m.length ? Math.min(...m) : null;
};
export const fits = (_rule: VehicleRule, v: VehicleCard, n: number) => n >= 1 && !!rowOf(v, n);
/** The price unit shown on option cards and the calendar: "Vehicle", else the lead people type ("Adult"). */
export const leadLabel = (product: Product, optionId: string) => {
	const o = product.options.find((x) => x.id === optionId) ?? product.options[0];
	const lead = leadType(product, o?.id ?? '');
	// The travelers row is "Travelers"; its unit is one traveler ("€35 / traveler").
	return o?.vehicles ? T.vehiclePrice : lead?.code === TRAVELER ? T.travelerUnit : lead?.label ?? T.adult;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
/** One price line, like the server's price.people[] (code "traveler"). */
export interface VehicleLine { key: string; label: string; count: number; unit: number; amount: number; perVehicle: boolean }

/** Batch 18: the vehicle's price for N people, like the server: the row holding N, its day price
 *  (availability "<vehicleClassId>:<from>"), else the row price; old = the row's old price (struck). null = no row. */
export function vehicleRow(v: VehicleCard, n: number, optionId: string, day: DayAvailability | null): { price: number; old: number | null; from: number; to: number } | null {
	const r = rowOf(v, n);
	if (!r) return null;
	return { price: round2(day?.prices?.[optionId]?.[`${v.id}:${r.from}`] ?? r.price), old: r.oldPrice, from: r.from, to: r.to };
}
/** The price line of N people in a vehicle, like the server: "Travelers (Van)", the row price once. null = not offered. */
export function vehicleLines(_rule: VehicleRule, v: VehicleCard, n: number, optionId: string, day: DayAvailability | null): VehicleLine[] | null {
	const r = vehicleRow(v, n, optionId, day);
	// Owner, 23 Dec: the car line is the car ("Van · 5 people"), never a per-traveler ticket line.
	return r ? [{ key: `${v.id}:${r.from}`, label: v.name, count: n, unit: r.price, amount: r.price, perVehicle: true }] : null;
}
export function vehicleTotal(rule: VehicleRule, v: VehicleCard, n: number, optionId: string, day: DayAvailability | null): number | null {
	const lines = vehicleLines(rule, v, n, optionId, day);
	return lines ? round2(lines.reduce((s, l) => s + l.amount, 0)) : null;
}
/** The vehicle with the lowest price for N (the form always sends it, so the server books it). Two at the same
 *  price: the smaller one (the bigger one stays free). */
export function bestVehicle(rule: VehicleRule, n: number, optionId: string, day: DayAvailability | null): VehicleCard | null {
	let best: VehicleCard | null = null, bestTotal = Infinity;
	for (const v of rule.vehicles) {
		const t = vehicleTotal(rule, v, n, optionId, day);
		if (t === null) continue;
		if (t < bestTotal || (t === bestTotal && best && seatsOf(rule, v) < seatsOf(rule, best))) { best = v; bestTotal = t; }
	}
	return best;
}
/** The vehicle shown as chosen: the client's pick if it still has a row for N, else the cheapest for N. */
export function chosenVehicle(d: Draft, product: Product, day: DayAvailability | null): VehicleCard | null {
	const rule = vehicleRule(d, product);
	if (!rule) return null;
	const n = seatCount(d);
	const picked = rule.vehicles.find((v) => v.id === d.vehicleId);
	// Owner, 30 Dec ("select nothing"): only the client's own car, while it fits; nothing is ever chosen by itself,
	// also when only one car fits; one that stopped fitting = no car.
	if (picked) return vehicleRow(picked, n, d.optionId, day) ? picked : null;
	return null;
}
