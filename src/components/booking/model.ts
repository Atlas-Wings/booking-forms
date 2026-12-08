// Form state, validation, the saved draft and the request body (booking form v2).
import { DEFAULT_SETTINGS, MESSAGING_APPS } from '../../config/booking';
import { T } from '../../config/copy';
import { bookingWindow, pad, toKey } from '../../lib/dates';
import { detectCountry, formatIntl, toE164 } from '../../lib/phone';
import type { BookingRequest, Channel, DayAvailability, FormSettings, MessagingApp, Product, Tickets } from '../../lib/types';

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
	app: MessagingApp;
	handle: string;
	handleEdited: boolean; // false: the handle follows the phone number (WhatsApp, Signal)
	language: string;
}
export type Errors = Partial<Record<FieldKey, string>>;
export type FieldKey = 'date' | 'option' | 'time' | 'tickets' | 'fullName' | 'phone' | 'email' | 'email2' | 'app' | 'handle' | 'language';
/** The order of the fields on the page (for "scroll to the first error"). */
export const FIELD_ORDER: FieldKey[] = ['date', 'option', 'time', 'tickets', 'fullName', 'phone', 'email', 'email2', 'app', 'handle', 'language'];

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
	date: '', optionId: product?.options.length === 1 ? product.options[0].id : '', time: '', tickets: startTickets(product),
	fullName: '', phoneCountry: detectCountry(), phone: '', email: '', email2: '',
	app: MESSAGING_APPS[0], handle: '', handleEdited: false, language: browserLanguage(s.languages),
});

export const optionOf = (d: Draft, product: Product) => product.options.find((o) => o.id === d.optionId) ?? null;

/** A saved draft may hold an app, a language, an option, a time or a people type that is no longer offered: reset those. */
export function fitDraft(d: Draft, s: FormSettings, product: Product): Draft {
	const app = MESSAGING_APPS.includes(d.app) ? d.app : MESSAGING_APPS[0];
	const option = product.options.find((o) => o.id === d.optionId) ?? (product.options.length === 1 ? product.options[0] : null);
	const codes = product.peopleTypes.map((p) => p.code);
	const kept = Object.fromEntries(codes.map((c) => [c, Math.max(0, Math.floor(Number(d.tickets?.[c]) || 0))]));
	return {
		...d,
		app,
		...(app !== d.app ? { handle: '', handleEdited: false } : {}),
		language: s.languages.includes(d.language) ? d.language : browserLanguage(s.languages),
		optionId: option?.id ?? '',
		time: option && d.time && option.startTimes.includes(d.time) ? d.time : '',
		tickets: ticketTotal(kept) ? kept : startTickets(product),
	};
}

/** Dev only (?mock=filled): sample data. */
export function sampleDraft(s: FormSettings, product: Product): Draft {
	const { minDay } = bookingWindow(s.minNoticeHours, s.bookAheadMonths);
	const d = new Date(minDay);
	d.setDate(d.getDate() + 10);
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

/** The handle shown for WhatsApp / Signal when the client has not edited it. */
export function autoHandle(d: Draft): string {
	return d.phone.trim() ? formatIntl(d.phoneCountry, d.phone) : '';
}
export const handleOf = (d: Draft) => (!d.handleEdited && (d.app === 'whatsapp' || d.app === 'signal') ? autoHandle(d) : d.handle);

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
export function estimateTotal(d: Draft, product: Product, day: DayAvailability | null): number | null {
	let sum = 0;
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
	if (!MESSAGING_APPS.includes(d.app)) e.app = T.errAppOffered;
	if (!s.languages.includes(d.language)) e.language = T.errLanguage;
	const h = handleOf(d).trim();
	const appName = T.appNames[d.app];
	if (d.app === 'telegram' ? !/^@?[A-Za-z0-9_]{5,32}$/.test(h) : d.app === 'other' ? h.length < 3 : h.replace(/\D/g, '').length < 6) {
		e.handle = d.app === 'other' ? T.errHandleOther : T.errHandle(appName);
	}
	return e;
}

/** The POST body. It never carries a price: the server calculates it. */
export function buildRequest(d: Draft, product: Product, brandId: string, channel: Channel, anti: { website: string; startedAt: string }, productName: string | null): BookingRequest {
	const e164 = toE164(d.phoneCountry, d.phone) ?? '';
	const h = handleOf(d).trim();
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
		messaging: { app: d.app, handle: (d.app === 'whatsapp' || d.app === 'signal') ? (toE164(d.phoneCountry, h) ?? h) : h },
		language: d.language,
		browser: { language: navigator.language, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
		website: anti.website,
		startedAt: anti.startedAt,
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
