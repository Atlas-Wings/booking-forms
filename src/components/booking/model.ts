// Form state, validation, the saved draft and the request body (booking form v2).
import { BOOKING_CONFIG } from '../../config/booking';
import { T } from '../../config/copy';
import { bookingWindow, pad, toKey } from '../../lib/dates';
import { detectCountry, formatIntl, toE164 } from '../../lib/phone';
import type { BookingRequest, Channel, FormSettings, MessagingApp, Product, Tickets } from '../../lib/types';

export interface Draft {
	date: string;
	time: string;
	tickets: Tickets;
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
export type FieldKey = 'date' | 'time' | 'tickets' | 'fullName' | 'phone' | 'email' | 'email2' | 'handle';
/** The order of the fields on the page (for "scroll to the first error"). */
export const FIELD_ORDER: FieldKey[] = ['date', 'time', 'tickets', 'fullName', 'phone', 'email', 'email2', 'handle'];

export function browserLanguage(): string {
	const langs = BOOKING_CONFIG.languages;
	if (typeof navigator === 'undefined') return langs[0];
	for (const l of navigator.languages ?? [navigator.language]) {
		const code = l.split('-')[0].toLowerCase();
		if (langs.includes(code)) return code;
	}
	return langs[0];
}

export const emptyDraft = (): Draft => ({
	date: '', time: '', tickets: { infant: 0, child: 0, adult: 1 },
	fullName: '', phoneCountry: detectCountry(), phone: '', email: '', email2: '',
	app: BOOKING_CONFIG.messagingApps[0], handle: '', handleEdited: false, language: browserLanguage(),
});

/** Dev only (?mock=filled): the sample data of the design mock. */
export function sampleDraft(s: FormSettings): Draft {
	const { minDay } = bookingWindow(s.minNoticeHours, s.bookAheadDays);
	const d = new Date(minDay);
	d.setDate(d.getDate() + 10);
	return {
		...emptyDraft(), date: toKey(d), time: '10:30', tickets: { infant: 0, child: 1, adult: 2 },
		fullName: 'Emma Johansson-Whitfield', phoneCountry: 'GB', phone: '7911 123456',
		email: 'emma.johansson@gmail.com', email2: 'emma.johansson@gmail.com', language: 'en',
	};
}

/** The handle shown for WhatsApp / Signal when the client has not edited it. */
export function autoHandle(d: Draft): string {
	return d.phone.trim() ? formatIntl(d.phoneCountry, d.phone) : '';
}
export const handleOf = (d: Draft) => (!d.handleEdited && (d.app === 'whatsapp' || d.app === 'signal') ? autoHandle(d) : d.handle);

export const ticketTotal = (t: Tickets) => t.infant + t.child + t.adult;
/** Tickets counted against the max per booking (open question 4). */
export const countedTickets = (t: Tickets) => (BOOKING_CONFIG.infantsCountTowardMax ? ticketTotal(t) : t.child + t.adult);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validate(d: Draft, s: FormSettings): Errors {
	const e: Errors = {};
	if (!d.date) e.date = T.errDate;
	if (!d.time) e.time = T.errTime;
	else if (d.date) {
		const w = bookingWindow(s.minNoticeHours, s.bookAheadDays);
		if (d.date === toKey(w.minDay) && d.time < `${pad(w.min.getHours())}:${pad(w.min.getMinutes())}`) e.time = T.errTimeSoon(s.minNoticeHours);
	}
	if (ticketTotal(d.tickets) < 1) e.tickets = T.errTickets;
	const name = d.fullName.trim();
	if (name.length < 2 || name.length > 80) e.fullName = T.errName;
	if (!toE164(d.phoneCountry, d.phone)) e.phone = T.errPhone;
	if (!EMAIL.test(d.email.trim())) e.email = T.errEmail;
	if (!e.email && d.email2.trim().toLowerCase() !== d.email.trim().toLowerCase()) e.email2 = T.errEmail2;
	else if (e.email && !d.email2.trim()) e.email2 = T.errEmail2;
	const h = handleOf(d).trim();
	const appName = T.appNames[d.app];
	if (d.app === 'telegram' ? !/^@?[A-Za-z0-9_]{5,32}$/.test(h) : d.app === 'other' ? h.length < 3 : h.replace(/\D/g, '').length < 6) {
		e.handle = d.app === 'other' ? T.errHandleOther : T.errHandle(appName);
	}
	return e;
}

export function buildRequest(d: Draft, product: Product, brandId: string, channel: Channel): BookingRequest {
	const e164 = toE164(d.phoneCountry, d.phone) ?? '';
	const h = handleOf(d).trim();
	return {
		productId: product.id,
		brandId,
		channel,
		date: d.date,
		time: d.time,
		tickets: d.tickets,
		fullName: d.fullName.trim(),
		phone: { country: d.phoneCountry, e164 },
		email: d.email.trim(),
		messaging: { app: d.app, handle: (d.app === 'whatsapp' || d.app === 'signal') ? (toE164(d.phoneCountry, h) ?? h) : h },
		language: d.language,
		browser: { language: navigator.language, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
	};
}

/** "2 adults, 1 child · 3 tickets" */
export function ticketsLine(t: Tickets): string {
	const parts = [
		t.adult ? `${t.adult} adult${t.adult === 1 ? '' : 's'}` : '',
		t.child ? `${t.child} ${t.child === 1 ? 'child' : 'children'}` : '',
		t.infant ? `${t.infant} infant${t.infant === 1 ? '' : 's'}` : '',
	].filter(Boolean);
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
