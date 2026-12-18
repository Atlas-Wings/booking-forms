// Form state, validation, the saved draft and the request body (booking form v2).
import { DEFAULT_SETTINGS } from '../../config/booking';
import { T } from '../../config/copy';
import { bookingWindow, fromKey, pad, toKey } from '../../lib/dates';
import { detectCountry, toE164 } from '../../lib/phone';
import type { AddOn, BookingRequest, Channel, DayAvailability, FormSettings, Product, Tickets } from '../../lib/types';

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
	/** Batch 12: the optional add-ons the client added (ids). Required ones are always in, not listed here. */
	addOns: string[];
}
export type Errors = Partial<Record<FieldKey, string>>;
export type FieldKey = 'date' | 'option' | 'time' | 'tickets' | 'fullName' | 'phone' | 'email' | 'email2' | 'language';
/** The order of the fields on the page (for "scroll to the first error"). */
// No Language field (owner, 17 Dec): the request sends the browser language if offered, else the first offered one.
export const FIELD_ORDER: FieldKey[] = ['date', 'option', 'time', 'tickets', 'fullName', 'phone', 'email', 'email2'];

/** Batch 12: the form is 3 pages. 1 = date, time (and option), 2 = tickets + add-ons, 3 = your details + pay/send. */
export type StepNo = 1 | 2 | 3;
export const STEP_FIELDS: Record<StepNo, FieldKey[]> = { 1: ['date', 'option', 'time'], 2: ['tickets'], 3: ['fullName', 'phone', 'email', 'email2'] };
export const stepOfField = (k: FieldKey): StepNo => (STEP_FIELDS[1].includes(k) ? 1 : STEP_FIELDS[2].includes(k) ? 2 : 3);
/** How much of a step is filled (0..1): its required fields with no error. Step 1 counts the date and the time. */
export function stepProgress(n: StepNo, errors: Errors): number {
	const f = n === 1 ? (['date', 'time'] as FieldKey[]) : STEP_FIELDS[n];
	return f.filter((k) => !errors[k]).length / f.length;
}
/** The date strip starts on the first bookable day; a date further on moves it (the date sits 4th). */
export function stripStartFor(date: string, minDay: Date): Date {
	if (!date) return minDay;
	const d = fromKey(date);
	const last = new Date(minDay.getFullYear(), minDay.getMonth(), minDay.getDate() + 6);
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

/** The starting tickets: each people type at its minimum; if that is 0 people, 1 of the first type. */
export function startTickets(product: Product | null): Tickets {
	if (!product) return {};
	const t: Tickets = Object.fromEntries(product.peopleTypes.map((p) => [p.code, p.minCount]));
	if (ticketTotal(t) === 0 && product.peopleTypes[0]) t[product.peopleTypes[0].code] = 1;
	return t;
}

export const emptyDraft = (s: FormSettings = DEFAULT_SETTINGS, product: Product | null = null): Draft => ({
	date: '', optionId: product?.options[0]?.id ?? '', time: '', tickets: startTickets(product), // the first option is picked (v3: option cards)
	fullName: '', phoneCountry: detectCountry(), phone: '', email: '', email2: '',
	language: browserLanguage(s.languages),
	addOns: [],
});

export const optionOf = (d: Draft, product: Product) => product.options.find((o) => o.id === d.optionId) ?? null;

/** A saved draft may hold an app, a language, an option, a time or a people type that is no longer offered: reset those. */
export function fitDraft(d: Draft, s: FormSettings, product: Product): Draft {
	const option = product.options.find((o) => o.id === d.optionId) ?? product.options[0] ?? null;
	const codes = product.peopleTypes.map((p) => p.code);
	const kept = Object.fromEntries(codes.map((c) => [c, Math.max(0, Math.floor(Number(d.tickets?.[c]) || 0))]));
	return {
		...d,
		language: s.languages.includes(d.language) ? d.language : browserLanguage(s.languages),
		optionId: option?.id ?? '',
		time: option && d.time && option.startTimes.includes(d.time) ? d.time : '',
		tickets: ticketTotal(kept) ? kept : startTickets(product),
		addOns: (Array.isArray(d.addOns) ? d.addOns : []).filter((id) => product.addOns.some((a) => a.id === id && a.pricing !== 'included')),
	};
}

/** Dev only (?mock=filled): sample data. */
export function sampleDraft(s: FormSettings, product: Product): Draft {
	const { minDay } = bookingWindow(s.minNoticeHours, s.bookAheadMonths);
	const d = new Date(minDay);
	d.setDate(d.getDate() + 10);
	if (d.getDay() === 1) d.setDate(d.getDate() + 1); // the mock closes Mondays: keep the sample date open
	const option = product.options[0];
	const t = startTickets(product);
	const codes = product.peopleTypes.map((p) => p.code);
	if (codes.includes('adult')) t.adult = 2;
	if (codes.includes('child')) t.child = 1;
	return {
		...emptyDraft(s, product), date: toKey(d), optionId: option.id, time: option.startTimes[Math.min(1, option.startTimes.length - 1)], tickets: t,
		fullName: 'Emma Johansson-Whitfield', phoneCountry: 'GB', phone: '7911 123456',
		email: 'emma.johansson@gmail.com', email2: 'emma.johansson@gmail.com', language: 'en',
	};
}

export const ticketTotal = (t: Tickets) => Object.values(t).reduce((n, v) => n + (v || 0), 0);
/** People counted as seats (a people type with countsInSeats: false, like an infant, is not counted). */
export const countedTickets = (t: Tickets, product: Product) => product.peopleTypes.reduce((n, p) => n + (p.countsInSeats ? t[p.code] ?? 0 : 0), 0);
/** The most seats one booking can take: the product's max people and the Form settings max. */
export const maxSeats = (product: Product, s: FormSettings) => Math.min(product.capacity.maxPeople, s.maxTickets);

/** The day price per person for a people type: the day's price (availability) if known, else the product price. */
export function unitPrice(product: Product, optionId: string, code: string, day: DayAvailability | null): number | null {
	const o = product.options.find((x) => x.id === optionId) ?? (product.options.length === 1 ? product.options[0] : null);
	if (!o) return null;
	return day?.prices?.[o.id]?.[code] ?? o.prices[code] ?? null;
}
/** An estimate only: the server sets the price. null when a price is missing. */
/** Batch 11: what the client can pay online now, from the estimated total (the server sets the real amount).
 *  null = no online payment (off on the server, no rule, or no total yet) → "Send request". */
export function payNow(d: Draft, product: Product, day: DayAvailability | null, s: FormSettings): { deposit: number; full: number; fullOk: boolean } | null {
	const r = product.payment;
	if (!s.payment?.available || !r || r.depositType === 'none') return null;
	const t = estimateTotal(d, product, day);
	if (t === null || t <= 0) return null;
	const deposit = r.depositType === 'fixed' ? Math.min(t, r.depositValue ?? 0) : Math.round(t * (r.depositValue ?? 0)) / 100;
	if (!(deposit > 0)) return null;
	return { deposit, full: t, fullOk: r.allowFullPayment && t > deposit };
}

/** Batch 12: the add-ons the chosen option offers (option `addOnIds`; left out = all). */
export function addOnsOf(product: Product, optionId: string): AddOn[] {
	const o = product.options.find((x) => x.id === optionId) ?? null;
	const ids = o?.addOnIds;
	return ids ? product.addOns.filter((a) => ids.includes(a.id)) : product.addOns;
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

export function estimateTotal(d: Draft, product: Product, day: DayAvailability | null): number | null {
	let sum = 0;
	for (const a of chosenAddOns(d, product)) sum += addOnAmount(a, d);
	for (const p of product.peopleTypes) {
		const n = d.tickets[p.code] ?? 0;
		if (!n) continue;
		const u = unitPrice(product, d.optionId, p.code, day);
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
	if (!d.time) e.time = T.errTime;
	else if (option && !option.startTimes.includes(d.time)) e.time = T.errTimeList;
	else if (d.date) {
		const w = bookingWindow(s.minNoticeHours, s.bookAheadMonths);
		if (d.date === toKey(w.minDay) && d.time < `${pad(w.min.getHours())}:${pad(w.min.getMinutes())}`) e.time = T.errTimeSoon(s.minNoticeHours);
	}
	const seats = countedTickets(d.tickets, product);
	const under = product.peopleTypes.find((p) => (d.tickets[p.code] ?? 0) < p.minCount);
	const over = product.peopleTypes.find((p) => (d.tickets[p.code] ?? 0) > p.maxCount);
	if (ticketTotal(d.tickets) < 1) e.tickets = T.errTickets;
	else if (under) e.tickets = T.errTypeMin(under.minCount, under.label);
	else if (over) e.tickets = T.errTypeMax(over.maxCount, over.label);
	else if (seats < product.capacity.minPeople) e.tickets = T.errPeopleMin(product.capacity.minPeople);
	else if (seats > maxSeats(product, s)) e.tickets = T.errTicketsMax;
	const name = d.fullName.trim();
	if (name.length < 2) e.fullName = T.errName;
	else if (name.length > 100) e.fullName = T.errNameLong;
	if (!toE164(d.phoneCountry, d.phone)) e.phone = T.errPhone;
	if (!EMAIL.test(d.email.trim())) e.email = T.errEmail;
	if (!e.email && d.email2.trim().toLowerCase() !== d.email.trim().toLowerCase()) e.email2 = T.errEmail2;
	else if (e.email && !d.email2.trim()) e.email2 = T.errEmail2;
	return e;
}

/** The POST body. It never carries a price: the server calculates it. */
export function buildRequest(d: Draft, product: Product, brandId: string, channel: Channel, anti: { website: string; startedAt: string }, productName: string | null): BookingRequest {
	const e164 = toE164(d.phoneCountry, d.phone) ?? '';
	return {
		productRef: product.id,
		...(productName ? { productName } : {}),
		brandId,
		...(d.optionId ? { optionId: d.optionId } : {}),
		channel,
		date: d.date,
		time: d.time,
		tickets: Object.fromEntries(product.peopleTypes.map((p) => [p.code, d.tickets[p.code] ?? 0])),
		fullName: d.fullName.trim(),
		phone: { country: d.phoneCountry, e164 },
		email: d.email.trim(),
		language: d.language,
		browser: { language: navigator.language, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
		website: anti.website,
		startedAt: anti.startedAt,
		extras: chosenAddOns(d, product).map((a) => ({ id: a.id, quantity: 1 })),
	};
}

/** "2 adults" from the label "Adult" (A1 English plurals). */
export function peopleWord(n: number, label: string): string {
	const l = label.toLowerCase();
	if (n === 1) return `1 ${l}`;
	const plural = l === 'child' ? 'children' : l === 'person' ? 'people' : /(s|x|ch|sh)$/.test(l) ? `${l}es` : /[^aeiou]y$/.test(l) ? `${l.slice(0, -1)}ies` : `${l}s`;
	return `${n} ${plural}`;
}
/** "2 adults, 1 child · 3 tickets" */
export function ticketsLine(t: Tickets, product: Product): string {
	const parts = product.peopleTypes.filter((p) => t[p.code]).map((p) => peopleWord(t[p.code], p.label));
	return `${parts.join(', ')} · ${T.ticketsN(ticketTotal(t))}`;
}

// The draft is kept in sessionStorage, per product, so an error, a failed send or a reload loses nothing.
const draftKey = (productId: string) => `aw_draft_${productId}`;
export function loadDraft(productId: string): Draft | null {
	try {
		const d = JSON.parse(sessionStorage.getItem(draftKey(productId)) ?? 'null');
		return d ? { ...emptyDraft(), ...d } : null;
	} catch { return null; }
}
export function saveDraft(productId: string, d: Draft) {
	try { sessionStorage.setItem(draftKey(productId), JSON.stringify(d)); } catch { /* storage blocked */ }
}
export function clearDraft(productId: string) {
	try { sessionStorage.removeItem(draftKey(productId)); } catch { /* ignore */ }
}

/** The people type whose price is shown on dates and options ("€24 / adult"): the first one with a price. */
export function leadType(product: Product) {
	const o = product.options[0];
	return product.peopleTypes.find((p) => (o?.prices[p.code] ?? 0) > 0) ?? product.peopleTypes[0];
}
/** The lead price of a day for an option (the day price), and whether it is lower than the product price. */
export function dayLead(product: Product, optionId: string, day: DayAvailability | null | undefined): { price: number | null; low: boolean; high: boolean } {
	const o = product.options.find((x) => x.id === optionId) ?? product.options[0];
	const code = leadType(product)?.code;
	if (!o || !code) return { price: day?.priceFrom ?? null, low: false, high: false };
	const base = o.prices[code] ?? null;
	const price = day ? (day.prices?.[o.id]?.[code] ?? day.priceFrom) : base;
	// The public availability sends the day price after calendar rules; the product price is the base (batch 12).
	return { price, low: price !== null && base !== null && price < base, high: price !== null && base !== null && price > base };
}
/** "11 Dec, 08:00": the last moment to cancel for free (date + time - hours). null without a date or time. */
export function freeUntil(d: Draft, product: Product): string | null {
	const h = product.freeCancellationHours;
	if (!h || !d.date || !d.time) return null;
	const at = fromKey(d.date);
	at.setHours(+d.time.slice(0, 2), +d.time.slice(3, 5));
	at.setTime(at.getTime() - h * 3600_000);
	const mon = new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(at);
	return `${at.getDate()} ${mon}, ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}
