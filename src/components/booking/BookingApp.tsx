// Atlas Wings public booking form, v3 layout (design: design/booking-form/v3-headout-style, owner approved 9 Dec 2026).
// ONE page, at the root, with the steps in the top bar following the scroll.
// The client clicks a product on the brand's website; the link carries aw_product (+ aw_brand, utm_*).
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject, useLayoutEffect } from 'react';
import { BOOKING_CONFIG, DEFAULT_BRAND, DEFAULT_SETTINGS } from '../../config/booking';
import { T } from '../../config/copy';
import { cancelPayment, checkPromo, createLead, getAvailability, getForm, getPaymentStatus, isSendError, onFormOff, releaseHold, sendRequest, updateLead } from '../../lib/api';
import { toE164 } from '../../lib/phone';
import { onPagePay } from '../../lib/stripe';
import type { HoldBody, LeadBody, PromoCheck, PromoError } from '../../lib/types';
import { HoldBar } from './HoldBar';
import { useHold, type HoldResume } from './useHold';
import { applyLook, DEFAULT_LOOK, devLook } from '../../lib/appearance';
import { minor, type CardPay, type PayMethod, type Wallet } from './PayOnPage';
import { captureArrival, type Arrival } from '../../lib/arrival';
import { bookingWindow, fromKey, longDate, nowInMorocco } from '../../lib/dates';
import { mockScenario, mockUi, mockValue } from '../../lib/mock-data';
import type { Brand, DayAvailability, FormConfig, FormOff, FormSettings, MonthAvailability, PayChoice, Product } from '../../lib/types';
import { ItineraryCard } from './ItineraryMap';
import { Card, DateTile, EditSheet, FooterLegal, FormColumn, moneyFmt, PhoneBar, PhoneHero, ProductHeader, Stepper, Summary, WhenLines, type EditKind, type PayInfo, type PromoUi, type SendNotice } from './Form';
import { Ic } from './Icon';
import { BrandLockup, LangButton } from './Header';
import { useProvider } from '../../lib/provider';
import { isUiLang, setUiLang, type UiLang } from '../../config/copy';
import { fitButtons } from '../../lib/fitButtons';

/** Owner, 26 Dec: this visit's interface language (sessionStorage). */
const LANG_KEY = 'aw_ui_lang';
/** The wished languages in order: ?lang=, this visit's saved one, then the browser's. */
function wishedLangs(): string[] {
	const out: string[] = [];
	const q = new URLSearchParams(location.search).get('lang');
	if (q) out.push(q.toLowerCase());
	try { const v = sessionStorage.getItem(LANG_KEY); if (v) out.push(v); } catch { /* ignore */ }
	for (const b of navigator.languages ?? [navigator.language]) out.push(String(b).slice(0, 2).toLowerCase());
	return out;
}
function startLang(): UiLang { return wishedLangs().find(isUiLang) ?? 'en'; }
/** Owner, 31 Dec: only a language switched on in Form settings: the first wished one that is on, else English if it is
 *  on, else the first one of Form settings (same rule as the transfer form). A saved language now off falls back so too. */
function pickLang(on: UiLang[]): UiLang { return (wishedLangs().find((c) => (on as string[]).includes(c)) as UiLang | undefined) ?? (on.includes('en') ? 'en' : on[0]); }
import { LOADER_NOW, useDayLookup, type MonthState } from './Pickers';
import { minNeeded, afterPromo, buildRequest, chosenAddOns, chosenSafety, chosenVehicle, clearDraft, vehicleRule, vehicleRow, seatCount, dayLead, dropoffRule, pickupRule, emptyDraft, estimateTotal, fitDraft, guideDropped, windowNotice, noticeOf, maxGroup, siteTickets, ticketTotal, tooSoonFor, FIELD_ORDER, freeUntil, hasExtras, noTimeAsked, loadDraft, optionDay, optionOf, payNow, requestTickets, sampleDraft, saveDraft, startTickets, STEP_FIELDS, ticketsFor, TRAVELER, stepOfField, stepProgress, stripStartFor, validate, type Draft, type Errors, type FieldKey, type StepNo } from './model';
import { Sk, StateCard, WaButton, waLink } from './ui';

type Load = 'loading' | 'ok' | 'error' | 'inactive' | 'noProduct' | 'off';

/** Our own text for a server field error that comes without a message. */
const FIELD_MSG: Record<FieldKey, string> = {
	date: T.errDate, option: T.errOption, time: T.errTime, vehicle: T.errVehicle, tickets: T.errTickets, fullName: T.errName, phone: T.errPhone, email: T.errEmail, email2: T.errEmail2,
	language: T.errLanguage, pickup: T.errPickup, dropoff: T.errDropoff, note: T.errNoteLong, safety: T.errSafety, guide: T.errGuideLang,
};

// Shapes drawn by the loader (the real page with its text hidden on bones, at the exact size). Owner, 22 Dec: no
// words at all: blank glyphs (U+2800) of the same length, in "words" so the lines wrap like text. Nothing that looks
// like a product is ever in the page, even for a moment, for a screen reader, a translator or if the styles come late.
const blank = (n: number) => Array.from({ length: Math.ceil(n / 6) }, (_, i) => '\u2800'.repeat(Math.min(5, n - i * 6) || 1)).join(' ');
const LOADING_PRODUCT: Product = {
	id: '', name: blank(110),
	category: { id: '', name: blank(9) }, subCategory: { id: '', name: blank(14) }, verified: false, currency: 'EUR', priceFrom: 20,
	options: [{ id: 'o', name: blank(8), description: null, durationMinutes: null, startTimes: ['09:00', '11:00'], prices: {}, included: [], notIncluded: [] }],
	peopleTypes: [
		{ code: 'adult', label: blank(5), minAge: 18, maxAge: 99, minCount: 1, maxCount: 16, countsInSeats: true },
		{ code: 'child', label: blank(5), minAge: 4, maxAge: 17, minCount: 0, maxCount: 16, countsInSeats: true },
	],
	capacity: { minPeople: 1, maxPeople: 16 }, freeCancellationHours: 24, pickup: { available: true, note: null }, imageUrl: null, addOns: [],
};
const LOADING_SETTINGS: FormSettings = DEFAULT_SETTINGS;
// The page is rendered once at build time, then hydrated in the visitor's browser. The first render must give
// the same text in both: no browser detection (country, language) and no "today" until the form has loaded.
const FIRST_DRAFT: Draft = { ...emptyDraft(DEFAULT_SETTINGS), phoneCountry: 'MA', language: DEFAULT_SETTINGS.languages[0] };
const BUILD_YEAR = 2026;

// Batch 11: the way back from Stripe. `?paid=REF` → the "Booked" page (waits for the webhook);
// `?cancelled=REF&token=…` → free the held seats, then the form again with "Payment cancelled — try again".
// The draft stays in sessionStorage while the client is on Stripe's page (cleared once the booking is confirmed).
const PAY_KEY = 'aw_booking_pay';
/** Owner, 25 Dec: set when a booking is finished. A page the browser brings back from its back/forward cache with
 *  the old booking still filled in sees it and loads again, empty (the saved draft is gone by then). */
const DONE_KEY = 'aw_booking_done';
/** Owner, 30 Dec (reload keeps the step): the step in the address, as the transfer form (?step=2 / ?step=3; step 1 has
 *  none). push = a new history entry (Next / Back); else the address is only corrected (a reload, a check). */
const urlStep = (): StepNo => { try { const n = new URLSearchParams(location.search).get('step'); return n === '2' ? 2 : n === '3' ? 3 : 1; } catch { return 1; } };
function setUrlStep(n: StepNo, push: boolean) {
	try {
		const u = new URL(location.href);
		if (n > 1) u.searchParams.set('step', String(n)); else u.searchParams.delete('step');
		const st = { ...(history.state ?? {}), awStep: n };
		if (push) history.pushState(st, '', u.pathname + u.search + u.hash); else history.replaceState(st, '', u.pathname + u.search + u.hash);
	} catch { /* ignore */ }
}
/** The last step's hold, saved with the trip in this tab (token + its choices; never card data). */
const holdKeyOf = (productId: string) => `aw_booking_hold:${productId}`;
const readHold = (productId: string): HoldResume | null => { try { const h = JSON.parse(sessionStorage.getItem(holdKeyOf(productId)) ?? 'null'); return h && typeof h.token === 'string' && typeof h.key === 'string' ? h : null; } catch { return null; } };
/** A booking is finished: nothing of it stays saved, so Back or a reload (even a hard one) starts an empty form. */
function finishBooking(productId: string) {
	clearDraft(productId);
	try { sessionStorage.removeItem(holdKeyOf(productId)); } catch { /* storage blocked */ }
	setUrlStep(1, false);
	try { sessionStorage.removeItem(PAY_KEY); sessionStorage.setItem(DONE_KEY, '1'); } catch { /* storage blocked */ }
}
// A payment link from the back office (or a "paid" return in another browser) has no draft here: it lands on
// `?paid=REF` or `?payment=cancelled&reference=REF` and gets a short page of its own ("other").
type Back = { kind: 'paid'; ref: string } | { kind: 'cancelled'; ref: string; token: string } | { kind: 'other'; ref: string; ok: boolean } | null;
type PaidState = 'wait' | 'ok' | 'late' | 'failed';
function readBack(): Back {
	if (typeof location === 'undefined') return null;
	const u = new URL(location.href), p = u.searchParams;
	const paid = p.get('paid'), cancelled = p.get('cancelled'), token = p.get('token');
	const linkOff = p.get('payment') === 'cancelled' ? p.get('reference') : null;
	if (!paid && !cancelled && !linkOff) return null;
	// payment_intent…: what Stripe adds to the way back after 3-D Secure.
	for (const k of ['paid', 'cancelled', 'token', 'payment', 'reference', 'payment_intent', 'payment_intent_client_secret', 'redirect_status']) p.delete(k);
	history.replaceState(history.state, '', u.pathname + (p.toString() ? `?${p}` : '') + u.hash);
	if (linkOff) return { kind: 'other', ref: linkOff.slice(0, 40), ok: false };
	if (paid) return readPending()?.reference === paid ? { kind: 'paid', ref: paid.slice(0, 40) } : { kind: 'other', ref: paid.slice(0, 40), ok: true };
	return { kind: 'cancelled', ref: (cancelled ?? '').slice(0, 40), token: (token ?? '').slice(0, 200) };
}
const readPending = (): { reference: string; amount: number | null; choice: PayChoice } | null => {
	try { return JSON.parse(sessionStorage.getItem(PAY_KEY) ?? 'null'); } catch { return null; }
};

/** A new Idempotency-Key (a UUID v4). */
function newKey(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
	const b = crypto.getRandomValues(new Uint8Array(16));
	b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
	const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export default function BookingApp() {
	const [load, setLoad] = useState<Load>('loading');
	const [cfg, setCfg] = useState<FormConfig | null>(null);
	const [stateBrand, setStateBrand] = useState<Brand | null>(null);
	// Owner, 30 Dec (design/form-off): the form is turned off (on load, or the next call the client starts is refused).
	const [off, setOff] = useState<FormOff | null>(null);
	// While the client's hold is active, a refused side call (days, promo check) keeps the last data: they can finish
	// (the server still takes their request). A refused new hold or request switches the page; so does any refused call
	// once the hold has ended.
	const holdLive = useRef(false);
	useEffect(() => {
		onFormOff((o, from) => {
			if (from === 'side' && holdLive.current) return;
			applyLook({ ...o.look, ...devLook() }, arrival.current.brand ?? null); setOff(o); setLoad('off');
		});
		return () => onFormOff(null);
	}, []);
	const [draft, setDraft] = useState<Draft>(FIRST_DRAFT);
	// Owner, 26 Dec: the provider under the brand ("by …"): the workspace's company name.
	const providerInfo = useProvider();
	const provider = providerInfo?.name ?? null;
	// Owner, 26 Dec: the interface language. English on the server; right after mount: ?lang=, else this visit's
	// choice, else the browser's language when we have it, else English. Checked against Form settings once loaded.
	const [lang, setLangState] = useState<UiLang>('en');
	const changeLang = useCallback((l: UiLang) => {
		setUiLang(l);
		setLangState(l);
		try { sessionStorage.setItem(LANG_KEY, l); } catch { /* storage blocked: this page only */ }
		try { const u = new URL(location.href); if (l === 'en') u.searchParams.delete('lang'); else u.searchParams.set('lang', l); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch { /* ignore */ }
	}, []);
	useEffect(() => { const l = startLang(); if (l !== 'en') changeLang(l); }, [changeLang]);
	useEffect(() => { const h = document.documentElement; h.lang = lang; h.dir = lang === 'ar' ? 'rtl' : 'ltr'; }, [lang]);
	const [touched, setTouched] = useState<Set<FieldKey>>(new Set());
	const [submitted, setSubmitted] = useState(false);
	// Owner, 31 Dec: every main button on one row (lib/fitButtons.ts): after each render, on resize, when the fonts are in.
	useLayoutEffect(() => { fitButtons(); });
	useEffect(() => {
		let raf = 0;
		const again = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => fitButtons()); };
		window.addEventListener('resize', again);
		document.fonts?.ready.then(again).catch(() => {});
		return () => { window.removeEventListener('resize', again); cancelAnimationFrame(raf); };
	}, []);
	// Owner, 31 Dec: what a new option, date or number of people changed by itself shows no error until the next click
	// on Next or Send (also after an earlier failed Next): those fields are quiet until then.
	const [quiet, setQuiet] = useState<Set<FieldKey>>(new Set());
	const [attempt, setAttempt] = useState(0); // bumps on each Send with errors, to scroll once
	// Batch 12: one page per step (1 date & time, 2 tickets & add-ons, 3 details & pay), and the receipt's "Edit".
	const [stepNo, setStepNo] = useState<StepNo>(1);
	const [editing, setEditing] = useState<EditKind | null>(null);
	const [sending, setSending] = useState(false);
	const [failed, setFailed] = useState<SendNotice>(null);
	const [serverErrors, setServerErrors] = useState<Errors>({}); // field errors sent back by the server
	const [honeypot, setHoneypot] = useState('');
	// Owner, 24 Dec (computer): the right column (hold box + receipt) is sticky under the header (CSS). When it is taller
	// than the window, it sticks by its bottom instead, 16px above the window's edge, so the Pay button stays in view.
	const sideStop = useRef<(() => void) | null>(null);
	const sideRef = useCallback((el: HTMLDivElement | null) => {
		sideStop.current?.();
		sideStop.current = null;
		if (!el) return;
		// Owner, 26 Dec: the column sticks exactly where it starts (under the header, after the page's top padding), so
		// it does not move at all from the first pixel of scroll. Taller than the window: it scrolls until its bottom
		// shows, then stays (else its lower part could never be seen).
		const fit = () => {
			const wrap = el.parentElement;
			if (!wrap) return;
			const start = wrap.getBoundingClientRect().top + window.scrollY + (parseFloat(getComputedStyle(wrap).paddingTop) || 0);
			const top = Math.min(start, window.innerHeight - el.offsetHeight - 16);
			el.style.top = `${Math.round(top * 100) / 100}px`;
		};
		fit();
		const ro = new ResizeObserver(fit);
		ro.observe(el);
		const head = document.querySelector('.top');
		if (head) ro.observe(head); // the header's height sets where the column starts
		window.addEventListener('resize', fit);
		sideStop.current = () => { ro.disconnect(); window.removeEventListener('resize', fit); };
	}, []);
	const startedAt = useRef<Date | null>(null); // when the form was ready to fill (anti-spam timing)
	const inFlight = useRef(false); // a send is on its way (or the page is leaving for Stripe)
	const cardRef = useRef<CardPay>(null); // the card fields on the page (owner, 22 Dec)
	const [cardError, setCardError] = useState<string | null>(null);
	// Batch 14: a booking whose card was refused: Pay again confirms the same PaymentIntent (no new request) until
	// it expires, as long as the booking data is the same.
	const held = useRef<{ sig: string; reference: string; clientSecret: string; amount: number; expiresAt: number } | null>(null);
	// "Back" from Stripe can restore this page as it was (back/forward cache), locked: unlock it.
	useEffect(() => {
		const show = (e: PageTransitionEvent) => {
			if (!e.persisted) return;
			// The booking was finished in this tab since this page was left: don't show (or save again) its data.
			let finished = false;
			try { finished = sessionStorage.getItem(DONE_KEY) === '1'; } catch { /* ignore */ }
			if (finished) { location.reload(); return; }
			inFlight.current = false; setSending(false);
		};
		window.addEventListener('pageshow', show);
		return () => window.removeEventListener('pageshow', show);
	}, []);
	const attemptKey = useRef<{ sig: string; key: string } | null>(null); // the Idempotency-Key of this booking attempt
	const [done, setDone] = useState<{ reference: string; draft: Draft; amount?: number | null } | null>(null);
	// Owner, 30 Dec ("select nothing"): no amount and no way to pay until the client picks them (kept with the trip).
	const [choice, setChoice] = useState<PayChoice | null>(null);
	const [payErr, setPayErr] = useState<{ choice: boolean; method: boolean }>({ choice: false, method: false });
	// Owner, 22 Dec: the way to pay on this page (card fields, or Google Pay with its own button).
	const [method, setMethod] = useState<PayMethod | null>(null);
	const gpayRef = useRef<CardPay>(null);
	const apayRef = useRef<CardPay>(null);
	const back = useRef<Back>(null);
	const [paid, setPaid] = useState<{ ref: string; state: PaidState } | null>(null);
	const [payCancelled, setPayCancelled] = useState(false);
	const [ui, setUi] = useState<{ cal?: boolean; cc?: boolean; pastehint?: boolean }>({});
	const arrival = useRef<Arrival>({ brand: null, product: null, productName: null, channel: {} });
	const [months, setMonths] = useState<Record<string, MonthState>>({}); // GET /api/public/availability, per month
	// Owner, 30 Dec (from the website): notes on what the trip page sent but can't be used, and the date / option still to
	// check against that day's availability.
	const [siteNotes, setSiteNotes] = useState<string[]>([]);
	const [siteCheck, setSiteCheck] = useState<{ date: string; option: string | null } | null>(null);
	// Owner, 30 Dec (reload keeps the step): the step of the address to reopen once the trip's day is known, the saved
	// hold to resume, and whether that hold is saved with the trip (then leaving the page doesn't free it).
	const restoreTo = useRef<StepNo | null>(null);
	const [holdResume, setHoldResume] = useState<HoldResume | null>(null);
	const holdSaved = useRef(false);
	const [year, setYear] = useState(BUILD_YEAR); // the real year after hydration
	useEffect(() => setYear(new Date().getFullYear()), []);

	const fetchForm = useCallback(async () => {
		setLoad('loading');
		// A fresh page: a finished booking's flag has done its job (its draft was cleared when it finished).
		try { sessionStorage.removeItem(DONE_KEY); } catch { /* ignore */ }
		// No aw_brand in the link (or saved): PUBLIC_BRAND_ID, else the back office's default brand.
		const r = await getForm(arrival.current.product, arrival.current.brand ?? (import.meta.env.PUBLIC_BRAND_ID || null), arrival.current.productName);
		if (r.status === 'noProduct') { setStateBrand(r.brand); setLoad('noProduct'); return; }
		if (r.status === 'off') { applyLook({ ...r.off.look, ...devLook() }, arrival.current.brand ?? null); setOff(r.off); setLoad('off'); return; }
		if (r.status !== 'ok') { setLoad(r.status); return; }
		const c = r.config;
		// Batch 16c: the brand's look (accent, size, font) on the page, and kept for the next visit (no flash).
		applyLook({ ...(c.settings.look ?? DEFAULT_LOOK), ...devLook() }, arrival.current.brand ?? null);
		setCfg(c);
		setMonths({});
		const saved = mockScenario() === 'filled' ? null : loadDraft(c.product.id);
		const fitted = mockScenario() === 'filled' ? sampleDraft(c.settings, c.product) : fitDraft(saved ?? emptyDraft(c.settings, c.product), c.settings, c.product);
		// Owner, 30 Dec (multiple guides): a saved guide that is now off is dropped; the client hears of it only when that
		// changes the price (in the receipt and the guide section, until a guide is picked).
		let d: Draft = { ...fitted, guideGone: guideDropped(saved, fitted, c.product) };
		// Owner, 30 Dec (from the website): the trip page's date, travellers and option win over an old draft of this
		// product (only the contact details are kept); the date and the option are checked once the day is known.
		const site = arrival.current.site;
		arrival.current = { ...arrival.current, site: null }; // read once (a reload keeps what the client changes later)
		if (site) {
			// A new trip from the website: the old trip's saved hold (if any) is freed now.
			const old = saved ? readHold(c.product.id) : null;
			if (old) { releaseHold(old.token); try { sessionStorage.removeItem(holdKeyOf(c.product.id)); } catch { /* ignore */ } }
			const notes: string[] = [];
			const base = emptyDraft(c.settings, c.product);
			d = { ...base, ...(saved ? { fullName: saved.fullName, phoneCountry: saved.phoneCountry, phone: saved.phone, email: saved.email, email2: saved.email2, language: fitted.language } : {}) };
			const a = site.adults ?? (site.children !== null ? 0 : null), k = site.children ?? 0;
			if (a !== null && a + k > 0) {
				const max = maxGroup(c.product, c.settings, null);
				const n = Math.min(a + k, max);
				if (a + k > max) notes.push(T.siteMax(max));
				d = { ...d, people: n, fromSite: n === a + k ? { adults: a, children: k } : undefined };
			}
			if (site.date) d = { ...d, date: site.date };
			const opt = site.option ? c.product.options.find((o) => o.id === site.option) : undefined;
			if (opt) {
				const st = d.fromSite ? siteTickets(c.product, opt.id, d.fromSite.adults, d.fromSite.children) : null;
				d = { ...d, optionId: opt.id, time: '', tickets: st?.tickets ?? ticketsFor(c.product, opt.id, d.people), kidsLeft: !!st?.kidsLeft };
				if (st) d = { ...d, people: ticketTotal(st.tickets) || d.people };
			}
			setSiteNotes(notes);
			setSiteCheck(site.date ? { date: site.date, option: opt?.id ?? null } : null);
		}
		setDraft(d);
		// Owner, 30 Dec ("select nothing"): the client's own payment picks come back with their trip (else none).
		setChoice(saved && !site ? d.payChoice ?? null : null);
		setMethod(saved && !site && (d.payMethod === 'card' || d.payMethod === 'gpay' || d.payMethod === 'apay') ? d.payMethod : null);
		// The saved trip's hold (any step): resumed on step 3 with the same choices, else freed before a new one.
		setHoldResume(saved && !site ? readHold(c.product.id) : null);
		// Reload keeps the step: reopen the address's step with the saved trip (checked once its day is known); without a
		// saved trip (a new tab, a shared link) or with new values from the website, step 1 and a clean address.
		if (restoreTo.current) {
			if (saved && !site) { setStepNo(restoreTo.current); setUrlStep(restoreTo.current, false); }
			else { restoreTo.current = null; setUrlStep(1, false); }
		}
		startedAt.current = new Date();
		setLoad('ok');
	}, []);

	useEffect(() => {
		arrival.current = captureArrival();
		back.current = readBack();
		const b = back.current;
		if (b?.kind === 'cancelled') {
			// Free the held seats now; the client pays again from the same form (the draft is kept).
			void cancelPayment(b.ref, b.token);
			setPayCancelled(true);
			const pend = readPending();
			if (pend?.choice) setChoice(pend.choice);
			sessionStorage.removeItem(PAY_KEY);
		}
		fetchForm();
	}, [fetchForm]);

	// Back from Stripe with "paid": show the "Booked" page for the kept draft, then wait for the webhook.
	useEffect(() => {
		const b = back.current;
		if (load !== 'ok' || b?.kind !== 'paid') return;
		back.current = null;
		// The "Booked" page keeps what it shows in memory; the saved draft and payment note go now (owner, 25 Dec).
		const pend = readPending();
		setDone({ reference: b.ref, draft, amount: pend?.reference === b.ref ? pend.amount : null });
		setPaid({ ref: b.ref, state: 'wait' });
		if (product) finishBooking(product.id);
	}, [load]); // eslint-disable-line react-hooks/exhaustive-deps
	const waitRef = paid?.state === 'wait' ? paid.ref : null;
	useEffect(() => {
		if (!waitRef) return;
		let live = true, n = 0;
		const tick = () => {
			n += 1;
			getPaymentStatus(waitRef).then(
				(r) => {
					if (!live) return;
					if (r.status === 'CONFIRMED') { setPaid({ ref: waitRef, state: 'ok' }); if (product) clearDraft(product.id); }
					else if (r.status === 'CANCELLED') setPaid({ ref: waitRef, state: 'failed' });
					else if (n >= 15) setPaid({ ref: waitRef, state: 'late' }); // every 2 s, up to about 30 s (batch 14)
					else setTimeout(tick, 2000);
				},
				() => { if (!live) return; if (n >= 15) setPaid({ ref: waitRef, state: 'late' }); else setTimeout(tick, 2000); }
			);
		};
		tick();
		return () => { live = false; };
	}, [waitRef]); // eslint-disable-line react-hooks/exhaustive-deps
	// "Payment cancelled": bring the payment block into view once the form is there.
	useEffect(() => {
		if (load === 'ok' && payCancelled) setTimeout(() => document.getElementById('s-pay')?.scrollIntoView({ block: 'center' }), 300);
	}, [load, payCancelled]);

	const settings = cfg?.settings;
	// Batch 14: pay on this page when the server gives a Stripe publishable key (or in the dev mock).
	const onPage = onPagePay(settings);
	// Only the languages switched on in Form settings (and that we have text for); a language that is off falls back.
	const langOptions = useMemo(() => (settings?.languages ?? []).filter(isUiLang), [settings]);
	useEffect(() => { if (langOptions.length && !langOptions.includes(lang)) changeLang(pickLang(langOptions)); }, [langOptions, lang, changeLang]);
	const product = cfg?.product;
	const brand = cfg?.brand ?? stateBrand ?? DEFAULT_BRAND;

	// The open, closed and full days, loaded one month at a time when the date picker shows it.
	const holdTokenRef = useRef<string | null>(null); // batch 16: availability leaves the client's own hold out
	const loadMonth = useCallback(async (month: string, quiet = false) => {
		if (!cfg) return;
		// quiet (batch 12, after an "Edit"): keep the shown days while the fresh ones load.
		if (!quiet) setMonths((m) => ({ ...m, [month]: 'loading' }));
		try {
			const a = await getAvailability(cfg.product.id, cfg.brand.id, month, holdTokenRef.current);
			setMonths((m) => ({ ...m, [month]: a }));
		} catch {
			if (!quiet) setMonths((m) => ({ ...m, [month]: 'error' }));
		}
	}, [cfg]);
	const monthOfDate = draft.date.slice(0, 7);
	const dayState = months[monthOfDate];
	const dayFor = useCallback((date: string): DayAvailability | null => {
		const st = date ? months[date.slice(0, 7)] : undefined;
		return date && typeof st === 'object' ? st.days[date] ?? { status: 'closed', priceFrom: null, prices: null } : null;
	}, [months]);
	const day: DayAvailability | null = draft.date && typeof dayState === 'object' ? dayState.days[draft.date] ?? { status: 'closed', priceFrom: null, prices: null } : null;
	// Owner, 30 Dec (the client picks): the form's first preselect becomes a real choice (so it counts as chosen); a
	// chosen car (picked or preselected) that stops fitting is cleared and remembered, so no other car is picked by
	// itself, also after a reload, until the client picks one. A car that fits again shows again, not chosen.
	useEffect(() => {
		const rule = product ? vehicleRule(draft, product) : null;
		if (!rule) return;
		const n = seatCount(draft);
		const picked = rule.vehicles.find((v) => v.id === draft.vehicleId);
		if (picked && !vehicleRow(picked, n, draft.optionId, day)) {
			setDraft((d) => (d.vehicleId === picked.id ? { ...d, vehicleId: '', vehicleCleared: true } : d));
			// No "Choose a car" until the client presses Next again (owner: no error message there before Next).
			setTouched((s) => { if (!s.has('vehicle')) return s; const x = new Set(s); x.delete('vehicle'); return x; });
		}
		// Owner, 30 Dec ("select nothing"): no car is ever chosen by itself, also when only one fits.
	}, [product, draft, day]);
	// A saved draft's date is checked too: load its month even if the picker shows another one.
	useEffect(() => { if (load === 'ok' && monthOfDate && !months[monthOfDate]) loadMonth(monthOfDate); }, [load, monthOfDate, months, loadMonth]);

	// The client's payment picks go with the trip (a reload, Back, a return from Stripe keep them); a pick clears its message.
	useEffect(() => {
		if (load !== 'ok') return;
		setDraft((d) => (d.payChoice === choice && d.payMethod === method ? d : { ...d, payChoice: choice, payMethod: method }));
		setPayErr((e) => ({ choice: e.choice && !choice, method: e.method && !method }));
	}, [choice, method, load]);
	// Keep a draft (sessionStorage) so an error, a failed send or a reload loses nothing.
	useEffect(() => { if (load === 'ok' && product && !done) saveDraft(product.id, draft); }, [draft, load, product, done]);

	// A server field error stays until that part of the form changes.
	const lastDraft = useRef(draft);
	useEffect(() => {
		if (lastDraft.current !== draft) { lastDraft.current = draft; setServerErrors((e) => (Object.keys(e).length ? {} : e)); }
	}, [draft]);
	const allErrors = useMemo<Errors>(() => ({ ...serverErrors, ...(settings && product ? validate(draft, settings, product, day) : {}) }), [draft, settings, product, day, serverErrors, lang]); // eslint-disable-line react-hooks/exhaustive-deps
	// Fields are checked when you leave them; all of them after a Send.
	const errors = useMemo(() => Object.fromEntries(Object.entries(allErrors).filter(([k]) => (submitted || touched.has(k as FieldKey)) && !quiet.has(k as FieldKey))), [allErrors, submitted, touched, quiet]);
	// A new option: everything that belongs to it starts clean (time, tickets, guide, car, pickup…). A new date or number
	// of people: the time and the option (they may stop working by themselves); the tickets' own limits stay immediate.
	const sel = useRef<{ o: string; d: string; p: number } | null>(null);
	useEffect(() => {
		const now = { o: draft.optionId, d: draft.date, p: draft.people }, was = sel.current;
		sel.current = now;
		if (!was || load !== 'ok') return;
		const f: FieldKey[] = [];
		if (was.o !== now.o) f.push('option', 'time', 'tickets', 'vehicle', 'pickup', 'dropoff', 'safety', 'guide');
		if (was.d !== now.d || was.p !== now.p) f.push('option', 'time');
		// Owner, 31 Dec (min passengers): no car left only because of the minimums: the calm box in the car section says it;
		// the receipt stays quiet until Next (no red block before Next).
		const vr = product ? vehicleRule(draft, product) : null;
		if (was.p !== now.p && vr && minNeeded(vr, seatCount(draft))) f.push('tickets');
		if (!f.length) return;
		setQuiet((q) => { const x = new Set(q); f.forEach((k) => x.add(k)); return x; });
		setTouched((t) => { const x = new Set(t); f.forEach((k) => x.delete(k)); return x; });
	}, [draft.optionId, draft.date, draft.people, load]);
	const alertCount = submitted ? Object.keys(errors).length : 0;
	const touch = useCallback((k: FieldKey) => setTouched((s) => (s.has(k) ? s : new Set(s).add(k))), []);

	// Batch 12: the steps are pages. Each Next is a browser history entry, so the phone's Back goes to the previous step.
	const pushed = useRef(0);
	const goStep = useCallback((n: StepNo, push = true) => {
		setStepNo(n);
		setEditing(null);
		setUrlStep(n, push);
		if (push) pushed.current += 1;
		window.scrollTo({ top: 0 });
	}, []);
	useEffect(() => {
		// Back from Stripe with "Payment cancelled": straight to step 3 (the draft is kept).
		const n0: StepNo = back.current?.kind === 'cancelled' ? 3 : 1;
		setStepNo(n0);
		// A reload on step 2 or 3 (?step=): reopened once the saved trip is loaded (fetchForm). Stripe's returns win.
		const u = back.current ? 1 : urlStep();
		if (u > 1 && n0 === 1) restoreTo.current = u; else setUrlStep(n0, false);
		const pop = (e: PopStateEvent) => {
			pushed.current = Math.max(0, pushed.current - 1);
			const n = ([1, 2, 3].includes(e.state?.awStep) ? e.state.awStep : urlStep()) as StepNo;
			if (n > 1) restoreTo.current = n; // checked like a reload (a step that no longer works goes back)
			setStepNo(n);
			setEditing(null);
			window.scrollTo({ top: 0 });
		};
		window.addEventListener('popstate', pop);
		return () => window.removeEventListener('popstate', pop);
	}, []);
	/** Next: check the fields of this step first (they show their errors), then the next page. */
	const next = () => {
		// Owner, 24 Dec: a drop-off still hidden (no "Choose my pickup now" yet) is not marked: it shows without an error.
		const f = STEP_FIELDS[stepNo].filter((k) => k !== 'dropoff' || !!(product && dropoffRule(draft, product)));
		// The cars are chosen on step 2 and the people can change there (the receipt): its Next checks the people too.
		if (stepNo === 2 && product && vehicleRule(draft, product)) f.push('tickets');
		setTouched((s) => { const x = new Set(s); f.forEach((k) => x.add(k)); return x; });
		setQuiet(new Set());
		if (f.some((k) => allErrors[k])) { setAttempt((a) => a + 1); return; }
		// Owner, 22 Dec: step 2 ("Pickup & extras") is skipped when the option has nothing to choose there.
		if (stepNo < 3) goStep((stepNo === 1 && skip2 ? 3 : stepNo + 1) as StepNo);
	};
	const backStep = () => {
		if (stepNo === 1) return;
		if (pushed.current > 0) history.back(); else goStep((stepNo === 3 && skip2 ? 1 : stepNo - 1) as StepNo, false);
	};
	// Only once an option is picked (step 2 depends on it).
	const skip2 = !!product && !!draft.optionId && !hasExtras(draft, product);
	const progress = stepProgress(stepNo, allErrors, !!(product && pickupRule(draft, product)), !!(product && dropoffRule(draft, product)));
	// Reload keeps the step: once the saved trip's day is known (availability and prices asked again), a step that no
	// longer works goes back to the step where the problem is, and says it there (day full, too soon, option, car or
	// guide gone, price changed).
	useEffect(() => {
		const to = restoreTo.current;
		if (!to || load !== 'ok' || !product || !settings) return;
		if (draft.date && typeof months[draft.date.slice(0, 7)] !== 'object') return;
		restoreTo.current = null;
		const show = (f: FieldKey[]) => setTouched((s0) => { const x = new Set(s0); f.forEach((k) => x.add(k)); return x; });
		const bad1 = STEP_FIELDS[1].filter((k) => allErrors[k]);
		if (bad1.length) { show(bad1); goStep(1, false); return; }
		if (to === 3 && !skip2) {
			const bad2 = STEP_FIELDS[2].filter((k) => allErrors[k] && (k !== 'dropoff' || !!dropoffRule(draft, product)));
			if (bad2.length) { show(bad2); goStep(2, false); return; }
		}
		if (to === 2 && skip2) goStep(3, false); // step 2 has nothing to choose any more
	}, [load, months, allErrors, stepNo]); // eslint-disable-line react-hooks/exhaustive-deps

	// After Send with errors: scroll to the first wrong field and focus it.
	useEffect(() => {
		if (!attempt) return;
		// The visible one (owner, 23 Dec: "tickets" is in the receipt on desktop and a card on phone, one of them hidden).
		const field = (k: string) => [...document.querySelectorAll<HTMLElement>(`[data-field="${k}"]`)].find((e) => e.offsetParent !== null) ?? null;
		const first = FIELD_ORDER.find((k) => allErrors[k] && field(k));
		const el = first ? field(first) : null;
		if (!el) return;
		el.scrollIntoView({ behavior: 'smooth', block: 'center' });
		el.querySelector<HTMLElement>('input:not([type=radio]), button:not([disabled]), select, textarea')?.focus({ preventScroll: true });
	}, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps

	// Batch 11: what the client pays online now (null = "Send request").
	const pn = settings && product && !done ? payNow(draft, product, day, settings) : null;
	// Owner, 23 Dec: online payment for this product (a deposit / full rule) even before there is a total.
	const onlinePay = !!settings?.payment?.available && !!product?.payment && product.payment.depositType !== 'none';
	const pay: PayInfo | null = pn && settings?.payment
		// One amount only (no full payment): it is information, not a choice. `now` = the picked amount (the deposit until
		// one is picked: the card field and wallets need an amount to start; nothing is sent without the client's pick).
		? (() => { const c: PayChoice | null = pn.fullOk ? choice : 'deposit'; return { ...pn, choice: c, now: c === 'full' ? pn.full : pn.deposit, minutes: settings.payment.holdMinutes ?? 15, currency: product?.currency ?? 'EUR' }; })()
		: null;

	// Batch 16: the spot hold, on the last step when the client pays online here (the hold is the time to pay).
	// Only once steps 1-2 are right (a hold of a wrong choice would fail); any change of them makes a new hold.
	const holdBody: HoldBody | null = product && draft.optionId && draft.date
		? { productId: product.id, optionId: draft.optionId, date: draft.date, ...(noTimeAsked(optionOf(draft, product)) ? {} : { time: draft.time }), tickets: requestTickets(draft, product) }
		: null;
	const holdOn = stepNo === 3 && !!pay && !done && !!holdBody && ![...STEP_FIELDS[1], ...STEP_FIELDS[2]].some((k) => allErrors[k]);
	const hold = useHold({ on: holdOn, brandId: brand.id, body: holdBody, minutes: settings?.payment?.holdMinutes ?? 15, keepFresh: mockUi().includes('newhold'), resume: holdResume, keepOnLeave: () => holdSaved.current });
	// Reload keeps the step: the hold is saved with the trip (this tab), so a reload goes on with it (no new hold).
	useEffect(() => {
		if (!product || done) return;
		// (an ended hold stays saved: a reload then shows "Your time ran out" as before, and makes no new hold)
		if (hold.token && hold.key) { try { sessionStorage.setItem(holdKeyOf(product.id), JSON.stringify({ token: hold.token, key: hold.key })); holdSaved.current = true; } catch { holdSaved.current = false; } }
	}, [hold.token, hold.key, product, done]);
	holdTokenRef.current = hold.token;
	holdLive.current = hold.state.s === 'active';
	// The hold line (owner, 24 Dec): a tinted box above the receipt (desktop and the "View details" sheet), above the Pay bar (phone).
	const holdLine = (up: boolean, className = '') => stepNo === 3 && <HoldBar state={hold.state} left={hold.left} minutes={settings?.payment?.holdMinutes ?? 15} onAgain={hold.again} className={className} up={up} />;
	// Pay waits for an active hold (online payment only; "Send request" has no hold).
	const payBlocked = !!pay && stepNo === 3 && hold.state.s !== 'active';
	// Google Pay: its sheet opens only when the form is right and the spot is held; its approval runs send().
	// Apple Pay / Google Pay: the wallet's sheet opens only when the form is right and the spot is held; its approval
	// runs send() (same request, hold token and Idempotency-Key as the card).
	const walletFor = (ref: RefObject<CardPay | null>): Wallet => ({
		ref,
		canStart: () => {
			if (!settings || !product || sending || inFlight.current || payBlocked) return false;
			if (Object.keys(allErrors).length) { void send(true); return false; } // shows the errors, as Pay does
			setCardError(null);
			return true;
		},
		pay: async () => (await send(true)) === true,
	});
	const wallets = { apay: walletFor(apayRef), gpay: walletFor(gpayRef) };

	// Batch 17: the promo code. Applied = draft.promo (kept across the steps and the way back from paying); checked
	// again (debounced) when the trip changes, and with the email on step 3 (one use per email). A code that no longer
	// works comes off, with why under the field.
	const [promoErr, setPromoErr] = useState<PromoError | null>(null);
	const promoBody = (code: string, d: Draft = draft): PromoCheck | null => {
		if (!product) return null;
		// Final API: {code, kind, productId, total (before the promo), email?}.
		const email = stepNo === 3 && !allErrors.email ? d.email.trim() : '';
		// Backend 6db8335: the active hold's token, so the code can still be checked while the form is off.
		return { code, kind: 'booking', productId: product.id, total: estimateTotal(d, product, day) ?? 0, ...(email ? { email } : {}), ...(hold.token ? { holdToken: hold.token } : {}) };
	};
	const applyPromo = async (code: string): Promise<PromoError | null> => {
		const body = promoBody(code);
		if (!body) return null;
		const r = await checkPromo(brand.id, body);
		if (r.ok) { setDraft((d) => ({ ...d, promo: r.promo })); setPromoErr(null); return null; }
		setPromoErr(r.error);
		return r.error;
	};
	const removePromo = () => { setDraft((d) => ({ ...d, promo: null })); setPromoErr(null); };
	// Checked again on any change of the total, and of the email on step 3.
	const promoKey = draft.promo && product ? JSON.stringify([draft.promo.code, estimateTotal(draft, product, day), stepNo === 3 && !allErrors.email ? draft.email.trim().toLowerCase() : '']) : '';
	useEffect(() => {
		if (!promoKey || !draft.promo) return;
		const code = draft.promo.code;
		const t = setTimeout(() => {
			const body = promoBody(code);
			if (!body) return;
			void checkPromo(brand.id, body).then((r) => {
				if (r.ok) { setDraft((d) => (d.promo?.code === code ? { ...d, promo: r.promo } : d)); return; }
				if (r.error.reason === 'failed') return; // no answer: keep it (the server checks it again on send)
				setDraft((d) => (d.promo?.code === code ? { ...d, promo: null } : d));
				setPromoErr(r.error);
			});
		}, 500);
		return () => clearTimeout(t);
	}, [promoKey]); // eslint-disable-line react-hooks/exhaustive-deps
	const promoUi: PromoUi | null = product && !done ? { promo: draft.promo ?? null, err: promoErr, onApply: applyPromo, onRemove: removePromo, disabled: sending } : null;

	// Batch 21 (design/batch-21/unfinished-bookings-contract.md): the unfinished booking ("lead"). Silent: no visible
	// change, failures ignored, never blocks the booking. Saved when the client leaves step 2 (the trip), sent again
	// when the trip changes (the server keeps one lead per visitor + product + date), updated on step 3 with the
	// contact fields once they are valid (1 s after typing stops); its token goes with the booking request.
	const leadToken = useRef<string | null>(null);
	const leadTripKey = useRef('');
	const leadContactKey = useRef('');
	const leadTrip = (): LeadBody | null => {
		if (!product || !draft.optionId || !draft.date) return null;
		const rule = pickupRule(draft, product);
		const pickup: LeadBody['pickup'] = !rule ? undefined : draft.pickupLater ? 'later' : rule.mode === 'radius' && draft.pickup?.address?.trim() ? 'address' : draft.pickup ? 'zone' : undefined;
		const est = estimateTotal(draft, product, day);
		const vehicle = vehicleRule(draft, product) ? chosenVehicle(draft, product, day) : null;
		return {
			productId: product.id, optionId: draft.optionId, date: draft.date,
			...(noTimeAsked(optionOf(draft, product)) || !draft.time ? {} : { time: draft.time }),
			tickets: requestTickets(draft, product),
			...(vehicle ? { vehicleClassId: vehicle.id } : {}), // a vehicle option: the car shown as chosen
			extras: chosenAddOns(draft, product).map((a) => ({ id: a.id, quantity: 1 })),
			safety: chosenSafety(draft, product).map((x) => ({ kind: x.item.kind, quantity: x.n })),
			...(pickup ? { pickup } : {}),
			...(est !== null ? { estimatedTotal: afterPromo(est, draft.promo) } : {}),
		};
	};
	const tripKey = stepNo === 3 && !done ? JSON.stringify(leadTrip()) : '';
	const e164 = toE164(draft.phoneCountry, draft.phone);
	const contact: LeadBody = stepNo === 3 && !done ? {
		...(!allErrors.fullName && draft.fullName.trim() ? { fullName: draft.fullName.trim().slice(0, 100) } : {}),
		...(!allErrors.email && draft.email.trim() ? { email: draft.email.trim() } : {}),
		...(!allErrors.phone && e164 ? { phone: { country: draft.phoneCountry, e164 } } : {}),
		...(draft.language ? { language: draft.language } : {}),
	} : {};
	const contactKey = contact.fullName || contact.email || contact.phone ? JSON.stringify(contact) : '';
	// The trip (again after a change on step 3: the server answers with the same lead). With valid contact details
	// already typed, they go along and the lead stays at step 3 (a step-2 save would move it back).
	useEffect(() => {
		if (!tripKey || tripKey === 'null' || tripKey === leadTripKey.current) return;
		const body = leadTrip();
		if (!body) return;
		leadTripKey.current = tripKey;
		leadContactKey.current = contactKey;
		void createLead(brand.id, { ...body, ...(contactKey ? { ...contact, step: 3 } : { step: 2 }) }).then((t) => { if (t) leadToken.current = t; });
	}, [tripKey]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		if (!contactKey || contactKey === leadContactKey.current) return;
		const t = setTimeout(() => {
			const token = leadToken.current;
			if (!token || contactKey === leadContactKey.current) return; // none yet, or already sent with the trip
			leadContactKey.current = contactKey;
			const trip = leadTrip();
			void updateLead(token, { ...contact, ...(trip?.estimatedTotal !== undefined ? { estimatedTotal: trip.estimatedTotal } : {}), step: 3 }).then((ok) => {
				if (ok === false) { leadToken.current = null; leadTripKey.current = ''; leadContactKey.current = ''; } // gone: a new one next time
			});
		}, 1000);
		return () => clearTimeout(t);
	}, [contactKey]); // eslint-disable-line react-hooks/exhaustive-deps

	const send = async (fromWallet = false): Promise<boolean> => {
		// One send at a time (owner, 22 Dec: one click made 2 bookings): a ref, not the state, so a second click or
		// a second button in the same moment can't get through before React shows the button as locked.
		if (!settings || !product || sending || inFlight.current || payBlocked) return false;
		// Google Pay chosen: the Pay buttons point to its button (only a tap on it may open Google Pay).
		const payRef = pay && method === 'gpay' ? gpayRef : pay && method === 'apay' ? apayRef : cardRef;
		// Owner, 30 Dec: never without the client's own amount and way to pay (the server books a request without
		// "payment" as paid on the day, silently): stop with the message at the right place.
		if (pay && (!pay.choice || (onPage && !method))) {
			setPayErr({ choice: !pay.choice, method: onPage && !method });
			setSubmitted(true);
			setQuiet(new Set());
			if (Object.keys(allErrors).length) { const first = FIELD_ORDER.find((k) => allErrors[k]); if (first && stepOfField(first) < 3) { goStep(stepOfField(first)); setAttempt((a) => a + 1); return false; } }
			window.setTimeout(() => document.getElementById(!pay.choice ? 'pay-choice' : 'pay-method')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30);
			return false;
		}
		if (pay && (method === 'gpay' || method === 'apay') && !fromWallet && !Object.keys(allErrors).length) {
			setCardError(method === 'apay' ? T.payApayUse : T.payGpayUse);
			document.getElementById('s-pay')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
			return false;
		}
		setSubmitted(true);
		setQuiet(new Set());
		if (Object.keys(allErrors).length) {
			const first = FIELD_ORDER.find((k) => allErrors[k]);
			if (first && stepOfField(first) < 3) goStep(stepOfField(first));
			setAttempt((a) => a + 1);
			return false;
		}
		inFlight.current = true;
		setSending(true);
		setFailed(null);
		setCardError(null);
		const started = startedAt.current ?? new Date();
		let leaving = false;
		let answered = true; // false when no answer came (network, timeout): a retry keeps the same key
		let keepKey = false; // the card was refused: Pay again is the same booking (same key)
		try {
			// Pay on this page: the card fields must be complete before the booking is sent.
			if (pay && onPage) {
				const msg = payRef.current ? await payRef.current.check() : T.cardNotReady;
				if (msg) { setCardError(msg); document.getElementById('s-pay')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return false; }
			}
			const req = { ...buildRequest(draft, product, brand.id, arrival.current.channel, { website: honeypot, startedAt: started.toISOString() }, arrival.current.productName, day), payment: pay ? pay.choice : null, ...(pay && hold.token ? { holdToken: hold.token } : {}), ...(leadToken.current ? { leadToken: leadToken.current } : {}) };
			// One Idempotency-Key per booking attempt: the same while the request is the same, a new one when it changes.
			const sig = JSON.stringify(req);
			if (attemptKey.current?.sig !== sig) attemptKey.current = { sig, key: newKey() };
			// The card was refused a moment ago for this same booking: pay the same PaymentIntent again (no new request).
			const h = held.current;
			const res = h && h.sig === sig && h.expiresAt > Date.now() + 15_000
				? { reference: h.reference, payment: { checkoutUrl: '', clientSecret: h.clientSecret, amount: h.amount, currency: product.currency, choice: req.payment as PayChoice, expiresAt: '' } }
				: await (async () => {
					// The last guard, right before the request: online payment on and no payment pick = never sent.
					if (onlinePay && !req.payment) { setPayErr({ choice: true, method: false }); throw { kind: 'payPick' }; }
					return sendRequest(req, attemptKey.current!.key);
				})();
			held.current = null;
			hold.done(); // the booking now has the spots (never released on leaving)
			if (res.payment?.clientSecret && payRef.current) {
				// Pay here (owner, 22 Dec). The way back (3-D Secure at the bank, or after paying) is this page with
				// ?paid=REF: the "Booked" page, which waits for the payment status, like the way back from Stripe's page.
				saveDraft(product.id, draft);
				try { sessionStorage.setItem(PAY_KEY, JSON.stringify({ reference: res.reference, amount: res.payment.amount || pay?.now || null, choice: pay?.choice })); } catch { /* storage blocked */ }
				const back = new URL(window.location.href);
				back.searchParams.set('paid', res.reference);
				const billing = { name: draft.fullName.trim(), email: draft.email.trim(), phone: toE164(draft.phoneCountry, draft.phone) ?? '', country: draft.phoneCountry };
				const msg = await payRef.current.confirm(res.payment.clientSecret, back.toString(), billing, minor(res.payment.amount || 0, res.payment.currency || product.currency));
				if (msg) {
					const exp = Date.parse(res.payment.expiresAt);
					held.current = { sig, reference: res.reference, clientSecret: res.payment.clientSecret, amount: res.payment.amount, expiresAt: Number.isFinite(exp) ? exp : Date.now() + (settings.payment?.timeToPayMinutes ?? 30) * 60_000 };
					// Declined (or another card error): shown under the card. The booking stays held; Pay again with the
					// same data sends the same key, so the server gives back this booking and its PaymentIntent.
					keepKey = true;
					setCardError(msg + T.cardHeld);
					document.getElementById('s-pay')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
					return false;
				}
				leaving = true;
				window.location.assign(back.toString());
				return true;
			}
			if (res.payment?.checkoutUrl) {
				// The key is kept: "Back" from Stripe and Pay again with the same data gets this booking (and its
				// checkout) back from the server, not a second booking.
				// Keep the draft (sessionStorage) for the way back, then go to Stripe's payment page.
				saveDraft(product.id, draft);
				try { sessionStorage.setItem(PAY_KEY, JSON.stringify({ reference: res.reference, amount: res.payment.amount || pay?.now || null, choice: pay?.choice })); } catch { /* storage blocked */ }
				// Stays locked while the browser leaves for Stripe (that can take seconds): no second booking.
				leaving = true;
				window.location.assign(res.payment.checkoutUrl);
				return false;
			}
			attemptKey.current = null; // booked: a next booking is a new attempt
			finishBooking(product.id);
			setPayCancelled(false);
			setDone({ reference: res.reference, draft });
			window.scrollTo({ top: 0 });
		} catch (e) {
			// The last guard stopped it (no payment pick): its message is under the amounts; nothing was sent.
			if ((e as { kind?: string })?.kind === 'payPick') { window.setTimeout(() => document.getElementById('pay-choice')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30); return false; }
			const err = isSendError(e) ? e : { kind: 'failed' as const };
			answered = err.kind !== 'failed';
			if (err.kind === 'validation') {
				// Server field errors land under their fields, like our own checks.
				const fields = Object.fromEntries(Object.entries(err.fields).map(([k, m]) => [k, m || FIELD_MSG[k as FieldKey] || T.failedT]));
				setServerErrors(fields as Errors);
				lastDraft.current = draft;
				const first = FIELD_ORDER.find((k) => fields[k]);
				if (first && stepOfField(first) < 3) goStep(stepOfField(first));
				setAttempt((a) => a + 1);
				// The day became full or closed since the page loaded: load its days again, so the picker shows it.
				if (err.fields.date || err.fields.tickets === T.errSeats) loadMonth(draft.date.slice(0, 7));
			} else if (err.kind === 'rateLimited') {
				setFailed({ t: T.rateT, p: T.rateP(err.retryAfterSeconds ? Math.ceil(err.retryAfterSeconds / 60) : null) });
			} else if (err.kind === 'reasons') {
				// A reason with no field on the form: said in plain words (never a bare "Could not send").
				setFailed({ t: T.checkT, p: err.text });
			} else if (err.kind === 'promo') {
				// Batch 17: the code no longer works: it comes off, the field says why, the client sends again.
				setDraft((d) => ({ ...d, promo: null }));
				setPromoErr(err.error);
				setFailed({ t: T.promoSendT, p: T.promoSendP });
			} else if (err.kind === 'holdExpired') {
				// The bar says "Your time ran out" with "Hold again"; the choices and details stay.
				hold.expire();
				document.querySelector('.hold')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
			} else if (err.kind === 'holdMismatch') {
				// A new hold of what the form shows now (it frees the old one), then the client pays again.
				hold.again();
				setFailed({ t: T.holdMismatchT, p: T.holdMismatchP });
			} else if (err.kind === 'duplicate') {
				setFailed({ t: T.dupT, p: T.dupP });
			} else if (err.kind === 'paymentUnavailable') {
				setFailed({ t: T.payUnavailableT, p: T.payUnavailableP });
			} else if (err.kind === 'inactive') {
				setLoad('inactive');
			} else if (err.kind === 'noProduct') {
				setStateBrand(err.brand ?? brand);
				setLoad('noProduct');
			} else {
				setFailed({ t: T.failedT, p: T.failedP });
			}
		} finally {
			// A clear answer (even an error) ends this attempt: the next send is a new booking with a new key.
			if (answered && !leaving && !keepKey) attemptKey.current = null;
			if (!leaving) { inFlight.current = false; setSending(false); }
		}
		return false;
	};
	const onSend = () => { void send(); };

	// Dev only: open a state straight from the URL (?mock_ui=…), for checks and screenshots.
	useEffect(() => {
		if (load !== 'ok' || !product) return;
		const m = mockUi();
		// ?mock_opt=<n> (the option, from 0), ?mock_seats=<n> (a vehicle option's seats), ?mock_date=YYYY-MM-DD: for checks and screenshots.
		const opt = mockValue('mock_opt') ? product.options[Number(mockValue('mock_opt'))] : undefined;
		const seats = Number(mockValue('mock_seats'));
		if (opt) setDraft((d) => ({ ...d, optionId: opt.id, vehicleId: '', vehicleCleared: false, time: opt.startTimes.includes(d.time) ? d.time : opt.startTimes[0] ?? '', tickets: ticketsFor(product, opt.id, d.people || 2), people: d.people || 2 }));
		if (seats > 0) setDraft((d) => ({ ...d, people: seats, tickets: ticketsFor(product, d.optionId, seats) }));
		if (/^\d{4}-\d{2}-\d{2}$/.test(mockValue('mock_date'))) setDraft((d) => ({ ...d, date: mockValue('mock_date') }));
		if (!m.length) return;
		if (m.includes('err')) { setDraft({ ...emptyDraft(settings, product), tickets: {}, email: 'emma.johansson@gmail', email2: 'emma.johanson@gmail.com', phoneCountry: 'GB', phone: '7911 123456', fullName: '' }); setSubmitted(true); }
		if (m.includes('failed')) setFailed({ t: T.failedT, p: T.failedP });
		if (m.includes('rate')) setFailed({ t: T.rateT, p: T.rateP(5) });
		if (m.includes('sending')) setSending(true);
		if (m.includes('success')) setDone({ reference: 'AW-7K3Q9', draft });
		// Batch 12: open a step or the receipt's Edit sheet (mock_ui=step2 | step3 | editwhen | edittickets).
		if (m.includes('step2')) setStepNo(2);
		if (m.includes('step3') || m.some((x) => x.startsWith('edit'))) setStepNo(3);
		if (m.includes('editwhen')) setEditing('when');
		if (m.includes('edittickets')) setEditing('tickets');
		// The pickup pin (mock_ui=pinfree | pin10 | pinout): about 3, 8 and 20 km north of the option's center.
		const c = pickupRule(draft, product)?.center;
		const pin = m.includes('pinfree') ? 0.027 : m.includes('pin10') ? 0.072 : m.includes('pinout') ? 0.18 : null;
		if (c && pin !== null) setDraft((d) => ({ ...d, pickup: { lat: c.lat + pin, lng: c.lng + 0.004, ...(m.includes('pin10') ? { address: 'Riad Dar Sara, route de Fes' } : {}) } }));
		// The drop-off pin (mock_ui=dropfree | drop10 | dropout), the same way.
		const dc = optionOf(draft, product)?.dropoff?.center; // (the drop-off may still be hidden on this draft)
		const dpin = m.includes('dropfree') ? 0.027 : m.includes('drop10') ? 0.072 : m.includes('dropout') ? 0.18 : null;
		if (dc && dpin !== null) setDraft((d) => ({ ...d, dropoff: { lat: dc.lat + dpin, lng: dc.lng - 0.004, ...(m.includes('drop10') ? { address: 'Hotel Les Jardins de la Palmeraie' } : {}) } }));
		setUi({ cal: m.includes('cal'), cc: m.includes('cc'), pastehint: m.includes('pastehint') });
		// The way to pay (mock_ui=gpay) and the optional note (mock_ui=note: ticked, with a note).
		if (m.includes('gpay')) setMethod('gpay');
		if (m.includes('apay')) setMethod('apay');
		if (m.includes('note')) setDraft((d) => ({ ...d, noteOn: true, note: 'We are staying at Riad Dar Sara. One of us is vegetarian, and we may be 10 minutes late.' }));
		// The card error under the card fields (mock_ui=carderr).
		if (m.includes('carderr')) setCardError(T.cardDeclined + T.cardHeld);
	}, [load]); // eslint-disable-line react-hooks/exhaustive-deps

	// Dev only: ?mock_loading=1 keeps the loading screen (to look at it).
	const [holdLoad, setHoldLoad] = useState(false);
	useEffect(() => { if (import.meta.env.DEV && new URLSearchParams(location.search).has('mock_loading')) setHoldLoad(true); }, []);
	const loading = load === 'loading' || holdLoad;
	// A wait on the way back from Stripe ("?paid=") shows the full-page state, never the form.
	const other = back.current?.kind === 'other' ? back.current : null;
	// The receipt keeps its own layout (it starts under the header); every other full page is a centred message page.
	const receipt = !other && load !== 'error' && load !== 'off' && load !== 'inactive' && load !== 'noProduct' && !!done && !!product && paid?.state !== 'wait' && paid?.state !== 'failed';
	const full = load === 'error' || load === 'inactive' || load === 'noProduct' || load === 'off' || !!done || !!other || (load === 'ok' && back.current?.kind === 'paid');
	const topBrand = load === 'inactive' ? DEFAULT_BRAND : load === 'off' ? off?.brand ?? brand : brand;
	// "Help on WhatsApp": the Form settings help number (the form-off body's when off). None: hidden.
	const helpWa = waLink((load === 'off' ? off?.helpWhatsapp : settings?.helpWhatsapp) ?? null);

	const p = product ?? LOADING_PRODUCT;
	const s = settings ?? LOADING_SETTINGS;
	// "Today": a fixed day on the loader (the first render must be the same at build time and in the browser).
	const now = useMemo(() => (loading ? LOADER_NOW : nowInMorocco()), [loading]);
	// Sync with the back office (22 Dec): once an option is picked, its own open / closed / full days and prices.
	// Owner, 30 Dec (option notice): the days open by the chosen option's notice, else the smallest of all options.
	const { look, win } = useDayLookup(s, months, now, (d) => dayLead(p, draft.optionId, d), (d) => (draft.optionId ? optionDay(draft.optionId, d) : d.status), windowNotice(draft, p, s));
	// The date strip starts on the first bookable day; a chosen date further on moves it (the date sits 4th).
	const stripStart = useMemo(() => stripStartFor(draft.date, win.minDay), [draft.date, win.minDay]);
	// Owner, 30 Dec (from the website): once the day's month is known, a date that can't be booked (full, closed, too
	// soon, past) is taken off with a note; an option closed or too soon that day is taken off quietly.
	useEffect(() => {
		if (!siteCheck || !product || !settings) return;
		const m = siteCheck.date.slice(0, 7);
		if (months[m] === undefined) { void loadMonth(m); return; }
		if (typeof months[m] !== 'object') return; // still loading (or failed: kept, as a date the client picked)
		const dayData = (months[m] as MonthAvailability).days[siteCheck.date] ?? null;
		// The day on its own (any option): its status, and the window by the smallest notice of the options.
		const w = bookingWindow(Math.min(settings.minNoticeHours, ...product.options.map((x) => noticeOf(x, settings))), settings.bookAheadMonths, now);
		const at = fromKey(siteCheck.date);
		const dayOk = at >= w.minDay && at <= w.max && dayData?.status === 'open';
		setSiteCheck(null);
		if (!dayOk) {
			setSiteNotes((n) => [...n, T.siteDateNo(longDate(siteCheck.date))]);
			setDraft((d) => ({ ...d, date: '', ...(siteCheck.option && d.optionId === siteCheck.option ? { optionId: '', time: '', tickets: {} } : {}) }));
			return;
		}
		const o = siteCheck.option ? product.options.find((x) => x.id === siteCheck.option) : null;
		if (o && (optionDay(o.id, dayData) !== 'open' || tooSoonFor(o, siteCheck.date, settings))) setDraft((d) => (d.optionId === o.id ? { ...d, optionId: '', time: '', tickets: {}, kidsLeft: false } : d));
	}, [siteCheck, months]); // eslint-disable-line react-hooks/exhaustive-deps

	let body;
	if (other) {
		body = (
			<section className="done" aria-live="polite">
				{other.ok ? <span className="d-ic"><Ic n="TickCircle" v="Bold" size={50.5} /></span> : <span className="d-ic off"><Ic n="InfoCircle" size={50.5} /></span>}
				<h1>{other.ok ? T.linkPaidT : T.linkOffT}</h1>
				<p>{other.ok ? T.linkPaidP : T.linkOffP}</p>
				<div className="ref"><small>{T.ref}</small><b className="mono">{other.ref}</b></div>
				<a className="btn-ghost2" href={brand.website}><Ic n="ArrowLeft" v="Linear" size={14.5} />{T.backToSite}</a>
			</section>
		);
	} else if (load === 'error') {
		body = (
			<StateCard red title={T.errLoadT} text={helpWa ? T.errLoadP : T.errLoadPNoWa}>
				<button type="button" className="btn-main" onClick={fetchForm}><span className="bt">{T.tryAgain}</span></button>
			</StateCard>
		);
	} else if (load === 'off') {
		// Owner, 30 Dec (design/form-off): a title, a line and the green WhatsApp button (a ready first message, with the
		// product's name when the link has a known one). No steps, receipt or retry.
		const name = product?.name ?? arrival.current.productName ?? null;
		const wa = waLink(off?.helpWhatsapp ?? null, T.offWaMsg(name));
		body = (
			<main className="form-off">
				<h1>{T.offT}</h1>
				<p>{wa ? T.offP : T.offPNoWa}</p>
				{wa && <a className="btn-wa" href={wa} target="_blank" rel="noopener noreferrer"><Ic n="Whatsapp" size={17} />{T.offWaBtn}</a>}
			</main>
		);
	} else if (load === 'inactive') {
		body = <StateCard title={T.inactiveT} text={helpWa ? T.inactiveP : T.inactivePNoWa}><WaButton href={helpWa} /></StateCard>;
	} else if (load === 'noProduct') {
		body = <StateCard title={T.noProductT} text={T.noProductP}><a className="btn-ghost2" href={brand.website}><Ic n="ArrowLeft" v="Linear" size={14.5} />{T.backToSite}</a></StateCard>;
	} else if (done && product) {
		body = <Success reference={done.reference} draft={done.draft} amount={done.amount ?? null} product={product} brand={brand} day={day} paid={paid?.state ?? null}
			onRetry={() => { setDone(null); setPaid(null); setPayCancelled(true); try { sessionStorage.removeItem(PAY_KEY); sessionStorage.removeItem(DONE_KEY); } catch { /* ignore */ } }} />;
	}

	// Owner, 26 Dec: while the form loads, only a small spinner in the accent, in the middle of the page (no header,
	// steps, receipt or footer). The no-flash script has already put the brand's accent on the page.
	if (loading) return <div className="page-load" role="status" aria-live="polite"><span className="page-spin" aria-hidden /><span className="sr-only">{T.legalLoading}</span></div>;

	return (
		<div className={full && !receipt ? 'bf is-full' : 'bf'}>
			<header className="top">
				<div className="top-in">
					{/* Owner, 26 Dec (Art direction's header): brand lockup ("by" the provider) · step dots · language + help.
					    Phone: a back arrow on steps 2–3, the lockup, then the globe and Help; the dots go under the header. */}
					{!full && stepNo > 1 && <button type="button" className="tb-ic phone-only" onClick={backStep} aria-label={T.back}><Ic n="ArrowLeft" v="Linear" size={18} /></button>}
					{loading ? <span className="lk" aria-hidden><Sk w={34} h={34} r={9} /><Sk w={135} h={11} /></span>
						: <BrandLockup brand={topBrand} provider={providerInfo} />}
					{!full && <div className="stp-wrap desk-only"><Stepper step={stepNo} progress={loading ? 0 : progress} onGo={goStep} skip2={skip2} /></div>}
					<span className="top-r">
						{!loading && s && <LangButton value={lang} options={load === 'off' ? (off?.languages ?? []).filter(isUiLang) : langOptions} onChange={(c) => { if (!isUiLang(c)) return; changeLang(c); if (s.languages.includes(c)) setDraft((d) => ({ ...d, language: c })); }} />}
						{helpWa ? (
							<a className="help" href={helpWa} target="_blank" rel="noopener noreferrer" aria-label={T.helpWa}>
								<Ic n="Whatsapp" size={15.5} /><span className="desk-only">{T.help}</span>
							</a>
						) : <span className="tb-ic phone-only" aria-hidden />}
					</span>
				</div>
				{!full && <div className="stp-ph phone-only"><Stepper step={stepNo} progress={loading ? 0 : progress} onGo={goStep} compact skip2={skip2} /></div>}
			</header>
			{full ? <main className="one">{body}</main> : (
				<>
					<PhoneHero product={p} draft={draft} loading={loading} />
					<main className="wrap">
						<div className="col">
							{stepNo === 1 && <ProductHeader product={p} loading={loading} />}
							{/* Owner, 30 Dec (from the website): what the trip page sent but couldn't be used, said once. */}
							{stepNo === 1 && !loading && (siteNotes.length > 0 || draft.kidsLeft) && (
								<div className="site-notes" role="status">
									{[...siteNotes, ...(draft.kidsLeft ? [T.siteKids] : [])].map((n) => <p key={n} className="site-note"><Ic n="InfoCircle" size={15} v="Bold" /><span>{n}</span></p>)}
								</div>
							)}
							<FormColumn draft={draft} set={setDraft} settings={s} product={p} brand={brand} day={day} months={months} onMonth={loadMonth} look={look} win={win} stripStart={stripStart}
								errors={errors} alertCount={alertCount} touch={touch} locked={sending} loading={loading} ui={ui} honeypot={honeypot} setHoneypot={setHoneypot}
								sending={sending} failed={failed} onSend={onSend} helpWa={settings?.helpWhatsapp ?? null}
								pay={pay} onPayChoice={setChoice} payErr={payErr} payCancelled={payCancelled} stepNo={stepNo} onNext={next} onBack={backStep} skip2={skip2} blocked={payBlocked}
								card={onPage ? { ref: cardRef, error: cardError, onError: setCardError, stripeKey: settings?.payment?.publishableKey ?? null, testMode: settings?.payment?.mode === 'test', method, onMethod: (m) => { setMethod(m); setCardError(null); }, wallets } : null} />
						</div>
						<div className="side" ref={sideRef}>
							{holdLine(false, 'desk-only')}
							<Summary product={p} brand={brand} draft={draft} day={day} guideFlag={settings?.guideFlagOnReceipt !== false} loading={loading} sending={sending} failed={failed} onSend={onSend} pay={pay} blocked={payBlocked}
								stepNo={stepNo} onNext={next} onEdit={setEditing} skip2={skip2}
								promo={promoUi} onlinePay={onlinePay}
								tickets={stepNo < 3 && s ? { up: (x) => setDraft((d) => ({ ...d, ...x })), touch, errors, settings: s, dis: !!(sending || loading) } : null} />
							{!loading && stepNo === 1 && p && <ItineraryCard product={p} draft={draft} phone={false} />}
						</div>
					</main>
					<PhoneBar product={p} brand={brand} draft={draft} day={day} guideFlag={settings?.guideFlagOnReceipt !== false} loading={loading} sending={sending} onSend={onSend} pay={pay} blocked={payBlocked} stepNo={stepNo} onNext={next} onEdit={setEditing} hold={holdLine} promo={promoUi} onlinePay={onlinePay} />
					{editing && product && settings && (
						<EditSheet kind={editing} draft={draft} product={product} settings={settings} months={months} onMonth={loadMonth} look={look} win={win} dayFor={dayFor}
							onClose={() => setEditing(null)}
							onSave={(d) => {
								// A new date or new tickets: ask the server for that month's days and prices again.
								const again = d.date !== draft.date || JSON.stringify(d.tickets) !== JSON.stringify(draft.tickets);
								setDraft(d);
								setEditing(null);
								if (again && d.date) loadMonth(d.date.slice(0, 7), true);
							}} />
					)}
				</>
			)}
			<footer className="bf-foot muted">
				{T.footer(year, provider ?? topBrand.name)}<FooterLegal brand={topBrand} />
			</footer>
		</div>
	);
}

function Success({ reference, draft, amount, product, brand, day, paid, onRetry }: { reference: string; draft: Draft; amount: number | null; product: Product; brand: Brand; day: DayAvailability | null; paid: PaidState | null; onRetry: () => void }) {
	const [copied, setCopied] = useState(false);
	const first = draft.fullName.trim().split(/\s+/)[0];
	const copy = async () => {
		try { await navigator.clipboard.writeText(reference); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ }
	};
	const est = estimateTotal(draft, product, day);
	const until = freeUntil(draft, product);
	const site = brand.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
	// Batch 11: back from Stripe. Wait for the webhook, then "Booked" (or "Payment not completed").
	if (paid === 'wait' || paid === 'failed') {
		return (
			<section className="done" aria-live="polite">
				{paid === 'wait' ? <span className="spin big" aria-hidden /> : <span className="d-ic off"><Ic n="CloseCircle" size={50.5} /></span>}
				<h1>{paid === 'wait' ? T.waitT : T.payFailT}</h1>
				<p>{paid === 'wait' ? T.waitP : T.payFailP}</p>
				<div className="ref"><small>{T.ref}</small><b className="mono">{reference}</b></div>
				{paid === 'failed' && <button type="button" className="btn-main" onClick={onRetry}><Ic n="ArrowLeft" v="Linear" size={16} /><span className="bt">{T.tryAgain}</span></button>}
			</section>
		);
	}
	const booked = paid === 'ok' || paid === 'late';
	const paidAmount = booked ? amount : null;
	const rest = paidAmount && est !== null ? Math.round((est - paidAmount) * 100) / 100 : 0;
	const restTxt = rest > 0 ? moneyFmt(product.currency)(rest) : null;
	return (
		<section className="done" aria-live="polite">
			<span className="d-ic"><Ic n="TickCircle" v="Bold" size={50.5} /></span>
			<h1>{booked ? T.bookedT : T.okTitle}</h1>
			<p>{booked ? T.bookedP(first, paidAmount ? moneyFmt(product.currency)(paidAmount) : null) : T.okThanks(first)}</p>
			<div className="ref">
				<small>{T.ref}</small><b className="mono">{reference}</b>
				<button type="button" className="copy" onClick={copy} aria-live="polite"><Ic n="Copy" size={14.5} />{copied ? T.copied : T.copy}</button>
			</div>
			<Card>
				<div className="sum-when"><DateTile date={draft.date} />
					<div className="two grow"><b className="ell2 d-pn" title={product.name}>{product.name}</b><WhenLines product={product} draft={draft} day={day} /></div>
				</div>
				{est !== null && <div className="tot"><span>{T.estTotal}</span><b className="num">{moneyFmt(product.currency)(est)}</b></div>}
				{booked && paidAmount ? <small className="tot-n paid"><Ic n="TickCircle" v="Bold" size={12.5} />{T.paidLine(moneyFmt(product.currency)(paidAmount))}</small> : null}
				<small className="tot-n">{booked ? (paidAmount ? T.paidRest(restTxt) : T.bookedNote) : T.okNote(until ? T.until(until) : null)}</small>
			</Card>
			<div className="d-next"><b>{T.nextT}</b><ol><li>{booked ? T.nextPaid1 : T.next1}</li><li>{T.next2}</li><li>{booked && paidAmount ? T.nextPaid3(restTxt) : T.next3}</li></ol></div>
			<a className="btn-ghost2" href={brand.website}><Ic n="ArrowLeft" v="Linear" size={14.5} />{T.backTo(site)}</a>
		</section>
	);
}
