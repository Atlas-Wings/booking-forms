// The one-page form, v3 "Headout style" (design/booking-form/v3-headout-style, owner approved 9 Dec 2026):
// product header, the sections (date strip, option tickets with their times, tickets, pickup, add-ons, your details, payment, send),
// the summary card with the receipt shape (sticky on desktop), the phone hero card, bottom bar and details sheet.
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyEvent, type ReactNode, type Ref } from 'react';
import { PayOnPage, type CardPay, type PayMethod, type Wallet, type WalletKind } from './PayOnPage';
import { BOOKING_CONFIG } from '../../config/booking';
import { intlLocale, T, uiLang } from '../../config/copy';
import { fromKey, longDate } from '../../lib/dates';
import type { OptionGuide, Brand, DayAvailability, FormSettings, PayChoice, PeopleType, PickupRule, Product, Promo, PromoError, SeatRange, SafetyItem, VehicleCard } from '../../lib/types';
import { MIN_SEARCH, newSearch, resolvePlace, SEARCH_PAUSE, searchPlaces, useMapsMode, type Suggestion } from '../../lib/maps';
import { Ic, type IconName } from './Icon';
import { lockScroll } from '../../lib/scroll-lock';
import { calmTitle, cleanLegalHtml, footerPages, legalKind, getLegalList, getLegalPage, pickLegal, type LegalRef } from '../../lib/legal';
import { createPortal } from 'react-dom';
import { PickupMap, type PinMark } from './PickupMap';
import { ItineraryCard } from './ItineraryMap';
import { FONTS, inkOn } from '../../lib/appearance';
import { timeLabel, addOnAmount, addOnsOf, chosenAddOns, dropoffRule, pickupRule, pickupZone, countedTickets, estimateTotal, STEP_FIELDS, stripStartFor, validate, type StepNo, freeUntil, guideOf, guideLangsOf, guidesOf, isOpenHours, leadLabel, leadType, maxSeats, optionDay, seatsLeftOf, optionOf, peopleWord, ticketTotal, unitPrice, dayLead, type Draft, type Errors, type FieldKey,
	capOf, minNeeded, seatsOf, vehicleRow, chosenVehicle, groupPrice, maxGroup, optionFit, optionMax, rangeOf, seatCount, ticketsFor, typesOf, startTickets, TRAVELER, vehicleLines, vehicleRule, vehicleTotal, afterPromo, promoOff, chosenSafety, safetyOf, pickupWhen, noticeOf, tooSoonFor, siteTickets, optionWhy } from './model';
import { CalendarModal, CountrySelect, DateStrip, PriceTag, TimeChips, type DayLookup, type MonthState } from './Pickers';
import { Field, Flag, TextInput, useIsPhone, waLink } from './ui';

type Set = (fn: (d: Draft) => Draft) => void;

/** Money as the API gives it ("€27", "€27.50"). The server sets the real price. */
export const moneyFmt = (currency: string) => {
	// "€20" for whole amounts, "€16.50" otherwise.
	const make = (d: number) => { try { return new Intl.NumberFormat(intlLocale(), { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d }); } catch { return new Intl.NumberFormat(intlLocale(), { minimumFractionDigits: d, maximumFractionDigits: d }); } };
	const whole = make(0), cents = make(2);
	return (n: number) => (Number.isInteger(Math.round(n * 100) / 100) ? whole : cents).format(n);
};

const cap = (s: string) => s.replace(/^(\d+ )(\p{L})/u, (_, n: string, c: string) => n + c.toUpperCase());
const peopleLine = (d: Draft, product: Product, day: DayAvailability | null = null) => {
	const rule = vehicleRule(d, product);
	if (rule) {
		const n = seatCount(d), v = chosenVehicle(d, product, day);
		return `${T.travelersN(n)}${v ? ` · ${v.name}` : ''}`;
	}
	return typesOf(product, d.optionId).filter((p) => d.tickets[p.code]).map((p) => peopleWord(d.tickets[p.code], p.label)).join(', ');
};
const duration = (product: Product, d: Draft) => { const m = optionOf(d, product)?.durationMinutes; return m ? T.hours(m) : null; };

export function ProductHeader({ product, loading }: { product: Product; loading?: boolean }) {
	// Owner, 22 Dec: no "Free cancellation / Secure payment / Quick reply" badges under the name.
	const crumb = [product.category?.name, product.subCategory?.name].filter(Boolean).join(' · ');
	return (
		<div className={`ph1${loading ? ' loadf' : ''}`}>
			{crumb && <span className="crumb">{crumb}</span>}
			<h1 title={product.name}>{product.name}</h1>
		</div>
	);
}

/** The product's main image behind the header; nothing when there is none or it fails (the tint shows). */
function Photo({ product }: { product: Product }) {
	const [broken, setBroken] = useState(false);
	useEffect(() => setBroken(false), [product.imageUrl]);
	if (!product.imageUrl || broken) return null;
	return <img className="p-img" src={product.imageUrl} alt="" referrerPolicy="no-referrer" decoding="async" onError={() => setBroken(true)} />;
}

/** The date tile: "SAT / 12 / DEC". */
function DateTile({ date }: { date: string }) {
	if (!date) return <span className="dtile none"><small>{T.noDateTile}</small><b className="num">–</b><small>&nbsp;</small></span>;
	const d = fromKey(date);
	const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intlLocale(), o).format(d).toUpperCase();
	return <span className="dtile"><small>{f({ weekday: 'short' })}</small><b className="num">{d.getDate()}</b><small>{f({ month: 'short' })}</small></span>;
}

function TicketRow({ type, value, price, old, canAdd, onChange, disabled, canRemove = true }: {
	type: PeopleType; value: number; price: string | null; old: string | null; canAdd: boolean; onChange: (v: number) => void; disabled?: boolean; canRemove?: boolean;
}) {
	const age = T.ageRange(type.minAge, type.maxAge);
	// The travelers row reads "Travelers" (its people word stays "2 travelers").
	const label = type.code === TRAVELER ? T.travelersRow : type.label;
	return (
		<div className="tkr" data-k={type.code}>
			<span className="two"><b>{label}</b><small>{age}{!type.countsInSeats && <>{age && ' · '}{T.notCounted}</>}</small></span>
			<span className="cnt">
				<button type="button" className="cb" disabled={disabled || value <= 0 || !canRemove} aria-label={T.fewer(label)} onClick={() => onChange(value - 1)}><Ic n="Minus" v="Linear" size={14.5} /></button>
				<b className="num" aria-live="polite">{value}</b>
				<button type="button" className="cb plus" disabled={disabled || !canAdd} aria-label={T.more(label)} onClick={() => onChange(value + 1)}><Ic n="Add" v="Linear" size={14.5} /></button>
			</span>
			<span className="tkp num">{price === null ? <span className="muted">{T.priceLater}</span> : <>{old && <s>{old}</s>}<bdi>{price}</bdi></>}</span>
		</div>
	);
}

/** The box above Send when a send did not go through (connection, server, too many requests). */
export type SendNotice = { t: string; p: string } | null;
const Notice = ({ n }: { n: NonNullable<SendNotice> }) => <p className="alert sm" role="alert"><Ic n="Danger" size={16} /><span><b>{n.t}</b> {n.p}</span></p>;

/** Owner, 26 Dec: "Terms and Conditions" and "Privacy Policy" open the brand's Legal pages in a modal over the form
 *  (the booking stays as it is). A page that is missing or off: its name stays, without a link. */
function Legal({ brand, request }: { brand: Brand; request?: boolean }) {
	const [pages, setPages] = useState<ReturnType<typeof pickLegal> | null>(null);
	const [open, setOpen] = useState<LegalRef | null>(null);
	useEffect(() => { let live = true; void getLegalList(brand.id || null).then((l) => { if (live) setPages(pickLegal(l)); }); return () => { live = false; }; }, [brand.id]);
	const link = (ref: LegalRef | null | undefined, text: string) => (ref ? <button type="button" className="legal-l" onClick={() => setOpen(ref)}>{text}</button> : <span>{text}</span>);
	return (
		<small className="legal">
			{T.legal1}{link(pages?.terms, T.legalTerms)}{T.legalAnd}{link(pages?.privacy, T.legalPrivacy)}{T.legalOf(brand.name)}{request && T.legalRequest}
			{open && <LegalModal page={open} brandId={brand.id || null} onClose={() => setOpen(null)} />}
		</small>
	);
}

/** Owner, 30 Dec: the page footer lists every published legal page of the brand (nothing hard-coded): Terms, Privacy,
 *  Cancellation, Legal Notice by their short names, then any other by its own title (never in capitals). Each opens in
 *  the modal over the form. No list (empty or failed): nothing, so the footer is the © line alone. */
export function FooterLegal({ brand }: { brand: Brand }) {
	const [pages, setPages] = useState<ReturnType<typeof footerPages>>([]);
	const [open, setOpen] = useState<LegalRef | null>(null);
	useEffect(() => { let live = true; void getLegalList(brand.id || null).then((l) => { if (live) setPages(footerPages(l)); }); return () => { live = false; }; }, [brand.id]);
	return (
		<>
			{pages.map(({ ref, kind }) => (
				<Fragment key={ref.slug}> <span aria-hidden>·</span> <span className="foot-l"><button type="button" className="legal-l" onClick={() => setOpen(ref)}>{kind ? T.legalNames[kind] : calmTitle(ref.title)}</button></span></Fragment>
			))}
			{open && <LegalModal page={open} brandId={brand.id || null} onClose={() => setOpen(null)} />}
		</>
	);
}

/** One legal page over the form: its title, its (cleaned) content, a close button. Escape / the backdrop close it. */
function LegalModal({ page, brandId, onClose }: { page: LegalRef; brandId: string | null; onClose: () => void }) {
	const [doc, setDoc] = useState<{ title: string; html: string } | 'loading' | 'failed'>('loading');
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		let live = true;
		void getLegalPage(page.slug, brandId).then((p) => { if (live) setDoc(p ? { title: p.title || page.title, html: cleanLegalHtml(p.html) } : 'failed'); });
		const back = document.activeElement as HTMLElement | null;
		box.current?.focus();
		const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
		document.addEventListener('keydown', k);
		const unlock = lockScroll();
		return () => { live = false; document.removeEventListener('keydown', k); unlock(); back?.focus?.({ preventScroll: true }); };
	}, [page.slug]); // eslint-disable-line react-hooks/exhaustive-deps
	// Owner, 30 Dec: the same name as the footer (the short name of a known page, else its own title, never in capitals).
	const kind = legalKind(page);
	const title = kind ? T.legalNames[kind] : calmTitle(typeof doc === 'object' ? doc.title : page.title);
	return createPortal(
		<>
			<div className="scrim legal-scrim" onClick={onClose} />
			<div className="legal-m" role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1}>
				<span className="grab" aria-hidden />
				<div className="legal-mh"><h3>{title}</h3><button type="button" className="x" onClick={onClose} aria-label={T.close}><Ic n="CloseCircle" size={20} /></button></div>
				<div className="legal-mb">
					{doc === 'loading' ? <p className="legal-wait"><span className="spin sm" aria-hidden />{T.legalLoading}</p>
						: doc === 'failed' ? <p className="legal-wait">{T.legalFailed}</p>
							: <div className="legal-doc" dangerouslySetInnerHTML={{ __html: doc.html }} />}
				</div>
			</div>
		</>,
		document.body,
	);
}

/** Batch 11: online payment for this booking (null = "Send request", as before). `now` = the amount of `choice`. */
export type PayInfo = { deposit: number; full: number; fullOk: boolean; choice: PayChoice | null; now: number; minutes: number; currency: string;
	/** Batch 17: the total before the promo (null: no promo): the full price shows it struck. */
	before?: number | null };

const SendButton = ({ sending, disabled, onSend, short, className = '', pay }: { sending: boolean; disabled?: boolean; onSend: () => void; short?: boolean; className?: string; pay?: PayInfo | null }) => (
	<button type="button" className={`btn-main ${className}`} disabled={sending || disabled} onClick={onSend}>
		{sending ? <><span className="spin" aria-hidden /><span className="bt">{pay ? T.payOpening : T.sending}</span></>
			// Owner, 22 Dec: the text follows the pay choice ("Confirm Booking & Pay  Deposit €20"); the phone bar is narrow:
			// "Pay deposit €20" / "Pay full price €34".
			// Owner, 30 Dec ("select nothing"): no amount picked yet = "Pay", without an amount.
			: pay && !pay.choice ? <>{!short && <Ic n="Lock1" size={16} />}<span className="pb-t">{T.payPlain}</span></>
			: pay ? (() => { const full = pay.now >= pay.full, m = moneyFmt(pay.currency)(pay.now);
				// (owner, 31 Dec: one row always; the tiniest form keeps the amount and its price: "Deposit €20")
				const tiny = <span className="pb-t pb-tiny">{full ? T.payFull : T.payDeposit} <b className="num">{m}</b></span>;
				return short ? <><span className="pb-t pb-only">{T.payShortBtn(full, m)}</span>{tiny}</>
					: <><Ic n="Lock1" size={16} /><span className="pb-t pb-long">{T.payConfirm}{' '}<span className="pb-k">{full ? T.payFull : T.payDeposit} <b className="num">{m}</b></span></span>
						<span className="pb-t pb-short">{T.payShortBtn(full, m)}</span>{tiny}</>; })()
			: <>{!short && <Ic n="Send2" size={16} />}<span className="bt">{short ? T.sendShort : T.send}</span></>}
	</button>
);

/** Batch 11: the "Pay now" block (Deposit / Full choice, or one line), the hold time, and "Payment cancelled". */
function PaySection({ pay, onChoice, cancelled, err }: { pay: PayInfo; onChoice: (c: PayChoice) => void; cancelled: boolean; err?: { choice: boolean; method: boolean } }) {
	const money = moneyFmt(pay.currency);
	const rest = (amt: number) => Math.round((pay.full - amt) * 100) / 100;
	return (
		<section className="sec-b" id="s-pay">
			{cancelled && (
				<p className="pay-back" role="status"><Ic n="InfoCircle" size={18} /><span><b>{T.payBackT}</b> {T.payBackP}</span></p>
			)}
			<h2>{T.payHowT}</h2>
			{/* Batch 12, like Headout's "Select your payment method": the ways to pay (all on Stripe's page) and the lock line. */}
			<div className="paym">
				<span className="paym-l"><Ic n="Lock1" size={12.5} />{T.payS}</span>
				<span className="paym-c" aria-label={T.payMethodsT}>{['Visa', 'Mastercard', 'Amex', 'Apple Pay'].map((m) => <i key={m}>{m}</i>)}
					{/* Owner, 30 Dec (design/pay-logos): Google Pay's own logo, never in a frame. */}
					<img className="paym-g" src="/pay/gpay.svg" width={34} height={14} alt="Google Pay" /></span>
			</div>
			{pay.fullOk ? (
				<div className="paybox" id="pay-choice" role="radiogroup" aria-label={T.payT}>
					{(['deposit', 'full'] as const).map((k) => {
						const on = pay.choice === k, amt = k === 'full' ? pay.full : pay.deposit, r = rest(amt);
						return (
							<label key={k} className={`pr${on ? ' on' : ''}`}>
								<input type="radio" name="pay" className="sr-only" checked={on} onChange={() => onChoice(k)} />
								<span className={`radio${on ? ' on' : ''}`} />
								<span className="two"><b>{k === 'full' ? T.payFull : T.payDeposit}</b><small>{r > 0 ? T.payRest(money(r)) : T.payNoRest}</small></span>
								<b className="num pr-a">{money(amt)}</b>
							</label>
						);
					})}
				</div>
			) : (
				<div className="paybox one">
					<span className="pr on"><Ic n="Wallet2" size={20} /><span className="two"><b>{T.payOne(money(pay.deposit), rest(pay.deposit) > 0 ? money(rest(pay.deposit)) : null)}</b><small>{T.payOneS}</small></span></span>
				</div>
			)}
			{err?.choice && pay.fullOk && <span className="ferr" role="alert"><Ic n="Danger" size={11.5} />{T.errPayChoice}</span>}
			<small className="note"><Ic n="Clock" size={12.5} />{T.payHold(pay.minutes)}</small>
		</section>
	);
}

export interface ColumnProps {
	draft: Draft; set: Set; settings: FormSettings; product: Product; brand: Brand; day: DayAvailability | null;
	months: Record<string, MonthState>; onMonth: (month: string) => void; look: DayLookup; win: { min: Date; minDay: Date; max: Date }; stripStart: Date;
	errors: Errors; alertCount: number; touch: (k: FieldKey) => void; locked: boolean; loading?: boolean;
	ui?: { cal?: boolean; cc?: boolean; pastehint?: boolean }; honeypot: string; setHoneypot: (v: string) => void;
	/** Owner, 22 Dec: the card fields on the page (null = the old way, Stripe's page). */
	card?: { ref: Ref<CardPay>; error: string | null; onError: (m: string | null) => void; stripeKey: string | null; testMode: boolean; method: PayMethod | null; onMethod: (m: PayMethod | null) => void; wallets: Record<WalletKind, Wallet> } | null;
	sending: boolean; failed: SendNotice; onSend: () => void; helpWa: string | null;
	/** Batch 11 */
	pay?: PayInfo | null; onPayChoice?: (c: PayChoice) => void; payCancelled?: boolean;
	/** Owner, 30 Dec ("select nothing"): Pay pressed without an amount / a way to pay picked. */
	payErr?: { choice: boolean; method: boolean };
	/** Batch 12: the page shown (1 date & time, 2 tickets & add-ons, 3 details & pay) and the Next / Back buttons. */
	stepNo: StepNo; onNext: () => void; onBack: () => void;
	/** Owner, 22 Dec: step 2 has nothing to choose (no pickup, drop-off or paid add-on): Next goes 1 → 3, Back 3 → 1. */
	skip2?: boolean;
	/** Batch 16: Pay waits for an active spot hold. */
	blocked?: boolean;
}

/** The fields of step 1 (date, option and time, then the tickets): on the page, and in the receipt's "Edit" sheet. */
export interface StepFieldProps {
	draft: Draft; up: (p: Partial<Draft>) => void; touch: (k: FieldKey) => void; errors: Errors; product: Product; settings: FormSettings;
	day: DayAvailability | null; months: Record<string, MonthState>; onMonth: (month: string) => void; look: DayLookup;
	win: { min: Date; minDay: Date; max: Date }; stripStart: Date; dis: boolean; onMore: () => void;
}

export function WhenFields({ draft, up, touch, errors, product, settings, day, months, onMonth, look, win, stripStart, dis, onMore }: StepFieldProps) {
	const money = moneyFmt(product.currency);
	const option = optionOf(draft, product);
	const pickDate = (v: string) => { up({ date: v }); touch('date'); };
	// Owner, 23 Dec (phone): the option tickets side by side in a sideways scroller (one card and a quarter of the
	// next), each a ticket again: the parts stacked (option | included | times) with a dashed cut and two notches
	// between them. The cut heights differ per card, so they are measured here and given to the CSS (--y1, --y2).
	const phone = useIsPhone();
	const optsRef = useRef<HTMLDivElement>(null);
	const [optAt, setOptAt] = useState(0);
	useEffect(() => {
		const box = optsRef.current;
		if (!box) return;
		const cards = [...box.querySelectorAll<HTMLElement>('.ocard')];
		const measure = () => cards.forEach((c) => {
			const top = c.getBoundingClientRect().top;
			// Owner, 25 Dec: one cut on a phone, above the price row.
			const parts = ['.oc-a', '.oc-pr'].map((q) => c.querySelector<HTMLElement>(q)).filter((x): x is HTMLElement => !!x)
				.map((x) => x.getBoundingClientRect().top - top).sort((a, b) => a - b);
			const cuts = parts.slice(1);
			c.style.setProperty('--y1', phone && cuts[0] ? `${cuts[0]}px` : '-99px');
			c.style.setProperty('--y2', phone && cuts[1] ? `${cuts[1]}px` : '-99px');
			c.dataset.cuts = String(phone ? cuts.length : 0);
		});
		measure();
		const ro = new ResizeObserver(measure);
		cards.forEach((c) => ro.observe(c));
		return () => ro.disconnect();
	}, [phone, product.options.length, draft.optionId, draft.date, draft.people]);
	// Owner, 30 Dec: a ribbon's width depends on its text and own font: the option's name clears exactly that (phone).
	useEffect(() => {
		const box = optsRef.current;
		if (!box) return;
		const ribs = [...box.querySelectorAll<HTMLElement>('.oc-rib')];
		const measure = () => ribs.forEach((r) => r.closest<HTMLElement>('.oc-wrap')?.style.setProperty('--ribw', `${r.offsetWidth}px`));
		measure();
		document.fonts?.ready.then(measure);
		const ro = new ResizeObserver(measure);
		ribs.forEach((r) => ro.observe(r));
		return () => ro.disconnect();
	}, [product.options]);
	// Owner, 30 Dec: the tickets are small until chosen. A pick takes a snapshot (each ticket's height, the clicked one's
	// place on screen); after the render the heights move from the old to the new in about 200 ms (none with reduced
	// motion) and the page follows so the clicked ticket stays where it was (no jump under the finger).
	// Owner, 30 Dec: on a computer all small tickets have the same height (a ribbon needs room above the price): the
	// tallest small one sets it (--smh). Measured before the snapshot below, so the animation ends on the real height.
	const [vw, setVw] = useState(0);
	useEffect(() => { const on = () => setVw(window.innerWidth); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
	useLayoutEffect(() => {
		const box = optsRef.current;
		if (!box) return;
		const eq = () => {
			// (a ticket still moving to its new height is left out)
			const sm = [...box.querySelectorAll<HTMLElement>('.ocard.v2.sm')].filter((c) => !c.getAnimations?.().length);
			box.style.removeProperty('--smh');
			if (!sm.length) return; // (the phone too: a "too soon" ticket is as tall as its neighbours)
			box.style.setProperty('--smh', `${Math.ceil(Math.max(...sm.map((c) => c.getBoundingClientRect().height)))}px`);
		};
		eq();
		if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(eq);
	}, [phone, vw, product.options, draft.optionId, draft.people, day]);
	// Phone: a ticket slides fully into view, snapped to the start edge (the right one in Arabic), with only a bit of
	// the next one showing. Smooth, at once with reduced motion; only sideways (the page doesn't move).
	const slideTo = (id: string | undefined, smooth: boolean) => {
		const box = optsRef.current;
		const w = id ? box?.querySelector<HTMLElement>(`.oc-wrap[data-id="${CSS.escape(id)}"]`) : null;
		if (!phone || !box || !w) return;
		const cs = getComputedStyle(box), b = box.getBoundingClientRect(), r = w.getBoundingClientRect();
		const d = cs.direction === 'rtl' ? r.right - (b.right - parseFloat(cs.paddingRight || '0')) : r.left - (b.left + parseFloat(cs.paddingLeft || '0'));
		const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		if (Math.abs(d) > 1) box.scrollBy({ left: d, behavior: smooth && !calm ? 'smooth' : 'auto' });
	};
	// Owner, 30 Dec ("it scrolls the content down or up instead of staying put"): the tapped ticket stays where it is,
	// on every frame. A ticket ABOVE it closes at once (an animated close above would move it); only the tapped ticket and
	// those after it animate (a ticket growing down doesn't move its own top). The page is corrected before each paint:
	// in this layout effect, then by a ResizeObserver for 2 s (the itinerary map, prices, fonts that come later), until
	// the client scrolls. Where the page can't scroll up far enough (near its top), the tickets' heights move in one short
	// animation instead (no spacer, 31 Dec); at its end the page keeps its old height until that changes nothing on screen.
	const snap = useRef<{ h: Map<string, number>; id: string; top: number; doc: number } | null>(null);
	const keepers = useRef<{ stop: () => void; flush: () => void } | null>(null);
	// The tickets as they are at the very start of a click or key press (before anything of the form runs): the place
	// to keep is where the ticket was under the finger, even while an earlier tap's animation still moves it.
	const atInput = useRef<{ t: number; tops: Map<string, number>; h: Map<string, number>; doc: number } | null>(null);
	useEffect(() => {
		const rec = () => {
			const box = optsRef.current;
			if (!box) return;
			const tops = new Map<string, number>(), h = new Map<string, number>();
			box.querySelectorAll<HTMLElement>('.oc-wrap').forEach((w) => { const c = w.querySelector<HTMLElement>('.ocard'); if (c && w.dataset.id) { tops.set(w.dataset.id, w.getBoundingClientRect().top); h.set(w.dataset.id, c.getBoundingClientRect().height); } });
			atInput.current = { t: performance.now(), tops, h, doc: document.documentElement.scrollHeight };
		};
		document.addEventListener('click', rec, true);
		document.addEventListener('keydown', rec, true);
		return () => { document.removeEventListener('click', rec, true); document.removeEventListener('keydown', rec, true); };
	}, []);
	const takeSnap = (id: string) => {
		const box = optsRef.current;
		const wrap = box?.querySelector<HTMLElement>(`.oc-wrap[data-id="${CSS.escape(id)}"]`);
		if (!box || !wrap) return;
		const fresh = atInput.current && performance.now() - atInput.current.t < 100 ? atInput.current : null;
		atInput.current = null;
		const h = fresh?.h ?? new Map<string, number>();
		if (!fresh) box.querySelectorAll<HTMLElement>('.oc-wrap').forEach((w) => { const c = w.querySelector<HTMLElement>('.ocard'); if (c && w.dataset.id) h.set(w.dataset.id, c.getBoundingClientRect().height); });
		const top = fresh?.tops.get(id) ?? wrap.getBoundingClientRect().top;
		const doc = fresh?.doc ?? document.documentElement.scrollHeight;
		keepers.current?.flush(); // the last tap's held room goes (and its corrections stop)
		keepers.current = null;
		box.querySelectorAll<HTMLElement>('.ocard').forEach((c) => { c.getAnimations?.().forEach((a) => a.cancel()); c.style.overflow = ''; }); // a second quick tap: the first one's animations end here
		snap.current = { h, id, top, doc };
	};
	useLayoutEffect(() => {
		const s = snap.current;
		snap.current = null;
		const box = optsRef.current;
		if (!s || !box) return;
		const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		const wrap = box.querySelector<HTMLElement>(`.oc-wrap[data-id="${CSS.escape(s.id)}"]`);
		const page = box.closest<HTMLElement>('.bf');
		if (!wrap || !page) return;
		// The page keeps (at least) its height of the tap: a shorter page would pull it down at its end.
		const minH = Math.max(s.doc, parseFloat(page.style.minHeight) || 0);
		page.style.minHeight = `${minH}px`;
		// Owner, 31 Dec (option gap): never a spacer between tickets. Where the page can't scroll up far enough to keep the
		// ticket still (near its top), nothing is held: every ticket's height moves in one short animation (the ones above
		// too), so the tapped ticket glides up to its natural place, and the page doesn't scroll by itself.
		const d0 = wrap.getBoundingClientRect().top - s.top;
		const glide = !phone && d0 < -0.5 && window.scrollY < -d0 - 0.5;
		const hold = () => {
			if (glide) return;
			const d = wrap.getBoundingClientRect().top - s.top;
			if (Math.abs(d) > 0.5) window.scrollBy({ top: d, behavior: 'instant' });
		};
		const all = [...box.querySelectorAll<HTMLElement>('.oc-wrap')];
		const at = all.indexOf(wrap);
		if (!calm) all.forEach((w, i) => {
			if (!phone && !glide && i < at) return; // above the tapped ticket: no animation (it would move the ticket)
			const c = w.querySelector<HTMLElement>('.ocard');
			const from = w.dataset.id ? s.h.get(w.dataset.id) : undefined;
			if (!c || from === undefined) return;
			const to = c.getBoundingClientRect().height;
			if (Math.abs(to - from) < 0.5) return;
			// (min-height 0 while it moves: the equal-height rule would cut the animation short)
			c.style.overflow = 'hidden';
			c.animate([{ height: `${from}px`, minHeight: '0px' }, { height: `${to}px`, minHeight: '0px' }], { duration: 200, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => { c.style.overflow = ''; };
		});
		hold();
		slideTo(s.id, true);
		// Later changes (the option's map and prices, fonts, the price part's width): corrected after layout, before paint.
		const ro = new ResizeObserver(() => hold());
		[page, box, ...all, ...[...(page.querySelectorAll<HTMLElement>('.col > *, .side > *'))]].forEach((el) => ro.observe(el));
		const until = window.setTimeout(() => stop(), 2000);
		const intent = () => stop(); // the client scrolls: the page is theirs again
		const opts = { passive: true, capture: true } as const;
		const onKey = (e: KeyboardEvent) => { if (['PageDown', 'PageUp', 'Home', 'End', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key) && !(e.target as HTMLElement)?.closest?.('input, textarea, [role=radiogroup]')) stop(); };
		window.addEventListener('wheel', intent, opts);
		window.addEventListener('touchmove', intent, opts);
		window.addEventListener('keydown', onKey, true);
		let stopped = false;
		let onScroll: (() => void) | null = null;
		// The kept height goes when that changes nothing on screen (the page still reaches this point).
		const tidy = () => {
			if (page.style.minHeight) {
				const y2 = window.scrollY, held = page.style.minHeight;
				page.style.minHeight = '';
				if (y2 > document.documentElement.scrollHeight - window.innerHeight + 1) { page.style.minHeight = held; window.scrollTo({ top: y2, behavior: 'instant' }); }
			}
			return !page.style.minHeight;
		};
		function stop() {
			if (stopped) return;
			stopped = true;
			window.clearTimeout(until);
			ro.disconnect();
			window.removeEventListener('wheel', intent, opts);
			window.removeEventListener('touchmove', intent, opts);
			window.removeEventListener('keydown', onKey, true);
			if (tidy()) return;
			onScroll = () => { if (tidy() && onScroll) { window.removeEventListener('scroll', onScroll); onScroll = null; } };
			window.addEventListener('scroll', onScroll, { passive: true });
		}
		keepers.current = {
			stop,
			// A new tap: stop.
			flush: () => {
				stop();
				if (onScroll) { window.removeEventListener('scroll', onScroll); onScroll = null; }
				// the page's kept height stays: the new tap keeps the larger one, and lets it go the same way
			},
		};
		if (calm || glide) stop();
	}, [draft.optionId]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => () => keepers.current?.flush(), []);
	// Owner, 30 Dec: "Free cancellation" stays on one line: the price part is as wide as that line (in this language,
	// font and size) or the widest price, never narrower than before. The notches and the cut follow (--tw).
	const probeRef = useRef<HTMLSpanElement>(null);
	useLayoutEffect(() => {
		const box = optsRef.current;
		if (!box) return;
		const fit = () => {
			const pr = box.querySelector<HTMLElement>('.oc-pr');
			if (!pr) return;
			const cs = getComputedStyle(pr);
			const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
			// (owner, 31 Dec: and the short reason of a ticket that can't be booked, on one row: icon + gap + its text)
			const why = [...box.querySelectorAll<HTMLElement>('.oc-pr .oc-x')].map((x) => (x.querySelector<HTMLElement>('.oc-xt')?.scrollWidth ?? 0) + (x.querySelector('svg')?.getBoundingClientRect().width ?? 0) + (parseFloat(getComputedStyle(x).columnGap) || 0));
			const w = Math.max(probeRef.current?.offsetWidth ?? 0, ...[...box.querySelectorAll<HTMLElement>('.oc-big')].map((b) => b.offsetWidth), ...why);
			box.style.setProperty('--twf', `${Math.ceil(w + pad + 2)}px`);
		};
		fit();
		document.fonts?.ready.then(fit);
		const ro = new ResizeObserver(fit);
		if (probeRef.current) ro.observe(probeRef.current);
		ro.observe(box);
		return () => ro.disconnect();
	}, [product.options, draft.people, draft.optionId, draft.date, day]);
	// The position dots: the card nearest the scroller's left edge.
	const onOptsScroll = () => {
		const box = optsRef.current;
		const first = box?.querySelector<HTMLElement>('.oc-wrap');
		if (!box || !first) return;
		setOptAt(Math.round(Math.abs(box.scrollLeft) / (first.offsetWidth + parseFloat(getComputedStyle(box).columnGap || '0'))));
	};
	// On a phone, the chosen option's card is in view when the step opens (a saved choice), and again when "Choose a
	// time." appears on it.
	useEffect(() => { slideTo(draft.optionId, false); }, [phone]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => { if (errors.time) slideTo(draft.optionId, true); }, [errors.time]); // eslint-disable-line react-hooks/exhaustive-deps
	return (
		<>
			<section className={`sec-b${errors.date ? ' has-err' : ''}`} id="s-date" data-field="date">
				<h2>{T.selectDate}</h2>
				<DateStrip value={draft.date} onChange={pickDate} look={look} start={stripStart} months={months} onMonth={onMonth} money={money} disabled={dis} onMore={onMore} />
				{errors.date && <span className="ferr" role="alert"><Ic n="Danger" size={11.5} />{errors.date}</span>}
			</section>

			{/* Owner, 22 Dec: the group size comes before the option (date → people → option + time). Owner, 23 Dec: the
			    people are chosen in the receipt's Tickets (desktop); on phone the same Tickets block is a card here. */}
			<TicketsBox draft={draft} up={up} touch={touch} errors={errors} product={product} settings={settings} day={day} dis={dis} card />

			{/* Owner, 22 Dec: no "Select a time" section. Each option ticket has its start times on the right (under the
			    option on phone); a time of another option picks that option too. An option closed or sold out on the
			    chosen day is greyed and can't be picked. Shown for one option too (its times are here). */}
			<section className={`sec-b${errors.option ? ' has-err' : errors.time ? ' t-err' : ''}`} id="s-option" data-field="option">
				<h2>{product.options.length > 1 ? T.chooseOptionTime : T.selectTime}</h2>
				<div className="opts" role="radiogroup" aria-label={T.chooseOption} ref={optsRef} onScroll={onOptsScroll}>
					{product.options.map((o) => {
						const on = o.id === draft.optionId;
						const st = optionDay(o.id, day);
						// Owner, 22 Dec: an option closed that day, or that can't take the group (its people per booking,
						// seats left, last price range, largest vehicle), is greyed with the reason.
						// Owner, 31 Dec (ticket error message): why it can't be booked: a short phrase on one row in the price part,
						// the longer reason under the name when it says more, the full one for screen readers.
						const why = optionWhy(product, settings, o.id, draft.people, day, draft.date);
						const shut = st !== 'open' || !!why;
						// Its price for the group (a "from" price for age types: the ages come after).
						const gp = shut ? null : groupPrice(product, o.id, draft.people, day);
						const unit = leadLabel(product, o.id);
						const lead = shut ? null : dayLead(product, o.id, day).price;
						// The back office's "was" price of the option's lead row, struck through when higher (× the group).
						// With price ranges: the old price of the range that holds the group (none: nothing struck).
						const was = o.vehicles ? null : o.priceRanges?.length ? rangeOf(o.priceRanges, draft.people)?.oldPrice ?? null : o.oldPrices?.[leadType(product, o.id)?.code ?? ''] ?? null;
						const list = o.included.length + o.notIncluded.length > 0;
						const pick = (time?: string) => {
							if (o.id === draft.optionId) { if (time !== undefined) { up({ time }); touch('time'); } return; }
							// Each option has its own people rows (vehicle seats, travelers, its age types): when the rows differ
							// (or no option was picked yet), the count starts again for the new option.
							const rows = (id: string) => (product.options.find((x) => x.id === id)?.vehicles ? TRAVELER : typesOf(product, id).map((p) => p.code).join());
							const kind = !option || rows(o.id) !== rows(option.id);
							// The group size stays; the new option's rows add up to it.
							takeSnap(o.id);
							// Owner, 30 Dec (from the website): the trip page's adults and children, while the group size is still theirs.
							const site = kind && draft.fromSite && draft.people === draft.fromSite.adults + draft.fromSite.children ? siteTickets(product, o.id, draft.fromSite.adults, draft.fromSite.children) : null;
							up({ optionId: o.id, time: time ?? (o.startTimes.includes(draft.time) ? draft.time : ''), pickup: null, dropoff: null, vehicleId: '', vehicleCleared: false,
								tickets: site?.tickets ?? ticketsFor(product, o.id, draft.people, kind ? {} : draft.tickets), ...(site ? { people: ticketTotal(site.tickets) || draft.people, kidsLeft: site.kidsLeft } : {}) });
							touch('option');
							if (time !== undefined) touch('time');
						};
						const rid = `opt-${o.id}`;
						const open = isOpenHours(o);
						const times = o.startTimes.length > 0 || open;
						// Owner, 30 Dec: small until chosen (radio, name, price, ribbon); the chosen one (or the only option) opens to
						// the full ticket. The hidden parts are not rendered: no focus, nothing read.
						const big = on || product.options.length === 1;
						return (
							// The ribbon sticks out past the card's edge, so it sits beside the (masked) ticket in a wrapper.
							// Owner, 30 Dec: a click anywhere on the card (price side, list, times, ribbon, empty space) picks the
							// option; a time chip, a link or a button keeps its own action, selecting text doesn't pick, and a closed
							// or full card stays inert. Keyboard and screen readers keep the one radio (no second tab stop).
							<div key={o.id} data-id={o.id} className={`oc-wrap${o.ribbon ? ' has-rib' : ''}`} onClick={(e) => {
								if (dis || shut || o.id === draft.optionId) return;
								if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return;
								if (window.getSelection()?.toString()) return;
								pick();
							}}>
							<div className={`ocard v2${on ? ' on' : ''}${shut ? ' shut' : ''}${list ? '' : ' no-list'}${big ? '' : ' sm'}`}>
								{/* Owner, 25 Dec (reference mock): a ticket. Left: the radio, the name and description, then
								    "Choose start time:" and the chips. Middle: what's included. Right, after the dashed cut (two
								    notches): the price, "for 2 people", Free cancellation. Phone: the same parts stacked. */}
								<div className="tk-in">
									{/* Owner, 30 Dec: a click on the ticket's text or radio picks it here, and the radio gets the focus without
									    scrolling (the browser's own label click focused it and could scroll the page a few pixels first). */}
									<label className="oc-a" htmlFor={rid} onClick={(e) => {
										if ((e.target as HTMLElement).tagName === 'INPUT') return; // the radio's own click (keyboard: Space)
										e.preventDefault();
										if (dis || shut) return;
										pick();
										document.getElementById(rid)?.focus({ preventScroll: true });
									}}>
										<input id={rid} type="radio" className="sr-only" name="option" value={o.id} checked={on} disabled={dis || shut}
											aria-describedby={shut ? `${rid}-x` : undefined} onChange={() => pick()} />
										<span className={`oc-rd${on ? ' on' : ''}`} aria-hidden />
										<span className="oc-txt2">
											<b className="oc-n" title={big ? undefined : o.name}>{o.name}</b>
											{(why?.long || (phone && why)) && <small className="oc-why ell" title={why!.long ?? why!.short} aria-hidden>{why!.long ?? why!.short}</small>}
											{big && o.description && <span className="oc-d">{o.description}</span>}
										</span>
									</label>
									{big && times && (
										<div className="oc-times" data-field={on ? 'time' : undefined}>
											{open ? (
												// Time slot (was "Open hours"; owner, 30 Dec): no time to pick; the windows.
												<>
													<small className="oc-th">{T.openHoursT}</small>
													<ul className="oc-w" aria-label={`${T.openHoursT}: ${o.name}`}>
														{o.windows!.map((w) => <li key={w.from} className="num">{T.windowLine(w.from, w.to)}</li>)}
													</ul>
												</>
											) : (
												<>
													<small className="oc-th">{T.chooseStart}</small>
													<TimeChips value={on ? draft.time : ''} times={o.startTimes} nextDay={o.nextDayTimes} date={draft.date} win={win} settings={settings} disabled={dis || shut} notice={noticeOf(o, settings)}
														label={`${T.time}: ${o.name}`} onChange={(v) => pick(v)} />
												</>
											)}
										</div>
									)}
									{big && list && (
										<ul className="oc-list" aria-label={T.included}>
											{o.included.map((x) => <li key={`i${x}`}><Ic n="TickCircle" size={13.5} className="ok" />{x}</li>)}
											{o.notIncluded.map((x) => <li key={`n${x}`} className="no"><Ic n="Minus" size={13.5} v="Linear" /><span><span className="sr-only">{T.notIncluded}: </span>{x}</span></li>)}
										</ul>
									)}
									<div className="oc-pr">
										{shut ? <><span className="oc-x" title={why?.full ?? T.optionClosed} aria-hidden><Ic n="CloseCircle" size={12.5} /><span className="oc-xt">{why?.short ?? T.whyClosed}</span></span><span className="sr-only" id={`${rid}-x`}>{why?.full ?? T.optionClosed}</span></>
											: gp && <span className="oc-big" title={lead !== null ? `${money(lead)} ${T.per(unit)}` : undefined}>
												{gp.from && <small className="oc-from">{T.from}</small>}
												{was !== null && !gp.from && was * draft.people > gp.price && <s className="num">{money(Math.round(was * draft.people * 100) / 100)}</s>}
												<b className="num">{money(gp.price)}</b><small>{T.forPeople(draft.people)}</small></span>}
										{big && product.freeCancellationHours && !shut && <span className="free sm"><Ic n="ShieldTick" v="Bold" size={12.5} />{T.freeCancelShort}</span>}
									</div>
								</div>
								<span className="tk-perf" aria-hidden />
							</div>
							{/* Owner, 30 Dec: the option's own ribbon colour (words dark or white by contrast) and font; the form's
							    font stays behind it for the letters it lacks (Arabic). */}
							{o.ribbon && <span className="oc-rib" title={o.ribbon}
								style={{ ...(o.ribbonColor ? { '--rib': o.ribbonColor, '--rib-ink': inkOn(o.ribbonColor) } : {}), ...(o.ribbonTextColor ? { '--rib-ink': o.ribbonTextColor } : {}), ...(o.ribbonFont ? { fontFamily: `${FONTS[o.ribbonFont]}, var(--font-ar, var(--font))` } : {}) } as CSSProperties}>{o.ribbon}</span>}
							</div>
						);
					})}
				</div>
				{/* Measures the one-line "Free cancellation" for the price part's width (not shown, not read). */}
				{product.freeCancellationHours && <span className="free sm oc-probe" ref={probeRef} aria-hidden><Ic n="ShieldTick" v="Bold" size={12.5} />{T.freeCancelShort}</span>}
				{phone && product.options.length > 1 && (
					<div className="opt-dots" aria-hidden>{product.options.map((o, i) => <i key={o.id} className={i === Math.min(optAt, product.options.length - 1) ? 'on' : ''} />)}</div>
				)}
				{errors.option && <span className="ferr" role="alert"><Ic n="Danger" size={11.5} />{errors.option}</span>}
				{errors.time && !errors.option && <span className="ferr" role="alert"><Ic n="Danger" size={11.5} />{errors.time}</span>}
			</section>
			{/* Owner, 22 Dec: after the option: its ages (age types) or its vehicles. */}
		</>
	);
}

/** The words of the zone picker: pickup (places or radius) and drop-off (batch 13, radius only). */
// Read at render time: T follows the chosen language (a module-level copy stayed English).
const zoneText = (kind: 'pickup' | 'dropoff') => ({
	pickup: { t: T.pickupT, a: T.pickupPointT, s: T.pickupS, sNo: T.pickupSNoSearch, note: T.pickupAddressNote, map: T.pickupMap, free: T.pickupFree, outT: T.pickupOutT },
	dropoff: { t: T.dropoffT, a: T.dropoffT, s: T.dropoffS, sNo: T.dropoffSNoSearch, note: T.dropoffAddressNote, map: T.dropoffMap, free: T.dropoffFree, outT: T.dropoffOutT },
})[kind];

/** The pickup point (kind "pickup") or the drop-off point (kind "dropoff") of an option with zones: a list of
 *  places (pickup only), or an address search (Google key) and a map with the center and the rings where the
 *  client drops or drags a pin. Shows the zone and its price live. Nothing when the option has no such zones. */
export function ZoneBlock({ kind, draft, up, touch, errors, product, settings, dis }: { kind: 'pickup' | 'dropoff' } & Pick<StepFieldProps, 'draft' | 'up' | 'touch' | 'errors' | 'product' | 'settings' | 'dis'>) {
	const rule = kind === 'pickup' ? pickupRule(draft, product) : dropoffRule(draft, product);
	const value = draft[kind];
	const tx = zoneText(kind);
	// Owner, 31 Dec (map pins V1): the pin's label: what it is and its zone, the place, and the pickup time when chosen.
	const pz = rule ? pickupZone(rule, value) : undefined;
	const pinMark: PinMark = { end: kind === 'pickup' ? 'pick' : 'drop', icon: 'pin', time: kind === 'pickup' && draft.time ? draft.time : null,
		caption: `${kind === 'pickup' ? T.markPickup : T.markDropoff}${pz ? ` · ${T.pickupZoneKm(String(pz.ringKm))}` : ''}`, name: value?.address?.trim() || T.markPinned };
	const money = moneyFmt(product.currency);
	const [q, setQ] = useState(value?.address ?? '');
	const [sugs, setSugs] = useState<Suggestion[]>([]);
	const typed = useRef(false); // true while the client types (search); false after a pick or an outside change
	// The address can change from outside (the receipt's Edit sheet, a restored draft): show it.
	useEffect(() => { const a = value?.address ?? ''; if (!typed.current && a !== q) setQ(a); }, [value?.address]); // eslint-disable-line react-hooks/exhaustive-deps
	// Owner, 30 Dec (maps): Google first, OpenStreetMap as the fallback (lib/maps.ts). The key is asked only when the
	// address field shows; the search waits for a pause and 3 letters; one session per search (from the focus).
	const field = !!rule && rule.mode !== 'places' && (kind !== 'pickup' || pickupWhen(draft) === 'now');
	const mode = useMapsMode(field);
	const google = mode === true;
	// On OpenStreetMap (from the start, or Google dropped during the visit): no Google suggestions, and a pin that came
	// from a Google search loses its place on the map (the address text stays; the client drops the pin again).
	useEffect(() => {
		if (mode !== false) return;
		setSugs([]);
		if (value?.google) up({ [kind]: { address: value.address } });
	}, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		if (!google || !rule?.center || q.trim().length < MIN_SEARCH || !typed.current) { setSugs([]); return; }
		let live = true;
		const t = setTimeout(() => {
			const far = Math.max(...rule.rings.map((r) => r.radiusKm));
			searchPlaces(q, { lat: rule.center!.lat, lng: rule.center!.lng, radiusKm: far }).then((s) => live && setSugs(s), () => live && setSugs([]));
		}, SEARCH_PAUSE);
		return () => { live = false; clearTimeout(t); };
	}, [q, google]); // eslint-disable-line react-hooks/exhaustive-deps
	if (!rule) return null;
	const set = (p: Draft['pickup']) => { up({ [kind]: p }); touch(kind); };
	const z = pickupZone(rule, value);
	const wa = waLink(settings.helpWhatsapp, `${tx.outT}: ${product.name}`);
	const price = (n: number) => (n > 0 ? T.pickupPlus(money(n)) : tx.free);
	const id = `f-${kind}`;
	const when = kind === 'pickup' ? pickupWhen(draft) : null;
	const later = when === 'later';
	const now = when === 'now';
	return (
		<section className={`sec-b${errors[kind] ? ' has-err' : ''}${kind === 'dropoff' && pickupRule(draft, product) ? ' reveal' : ''}`} id={`s-${kind}`} data-field={kind}>
			<h2>{tx.t}</h2>
			{kind === 'pickup' ? (
				// Owner, 23 Dec: one card like "Pay with" (two rows, a divider); only the chosen row opens. "Now" = the pickup as before; "Decide later" = a note.
				<div className="pm pk-when" role="radiogroup" aria-label={tx.a}>
					<div className={`pm-r${now ? ' on' : ''}`}>
						<label className="pm-t">
							<input type="radio" name="pickup-when" className="sr-only" checked={now} disabled={dis} aria-describedby={errors[kind] && !when ? `${id}-when-err` : undefined} onChange={() => up({ pickupLater: false })} /* not marked: the point gets its own check later */ />
							<span className={`radio${now ? ' on' : ''}`} /><b>{T.pickupNowT}</b>
						</label>
						{now && <div className="pm-b">
							<p className="sub">{rule.mode === 'places' ? T.pickupPlacesS : google ? tx.s : tx.sNo}</p>
							{rule.mode === 'places' ? (
								<div className="pk-places" role="radiogroup" aria-label={tx.a}>
									{rule.places.map((p) => {
										const on = value?.placeId === p.id;
										return (
											<label key={p.id} className={`pr${on ? ' on' : ''}`}>
												<input type="radio" name={kind} className="sr-only" checked={on} disabled={dis} onChange={() => set({ placeId: p.id })} />
												<span className={`radio${on ? ' on' : ''}`} />
												<span className="two grow"><b className="ell" title={p.name}>{p.name}</b></span>
												<b className={`num pk-price${p.price > 0 ? '' : ' free'}`}>{price(p.price)}</b>
											</label>
										);
									})}
								</div>
							) : (
								<>
									<div className="lbl pk-addr">
										<label htmlFor={id}>{T.pickupAddress}<small>{tx.note}</small></label>
										<div className="in">
											<Ic n="Location" size={16} />
											<input id={id} value={q} maxLength={200} disabled={dis} placeholder={T.pickupAddressPh} autoComplete="off" aria-describedby={errors[kind] ? `${id}-err` : undefined}
												onFocus={() => newSearch()} onChange={(e) => { typed.current = true; setQ(e.target.value); up({ [kind]: { ...(value ?? {}), address: e.target.value } }); }} onBlur={() => { typed.current = false; }} />
										</div>
										{sugs.length > 0 && (
											<ul className="pk-sugs" role="listbox" aria-label={T.pickupAddress}>
												{sugs.map((s) => (
													<li key={s.id}><button type="button" onClick={async () => {
														const r = await resolvePlace(s).catch(() => null);
														setSugs([]);
														typed.current = false;
														if (!r) return;
														const address = `${r.label}${r.sub ? `, ${r.sub}` : ''}`.slice(0, 200);
														setQ(address);
														set({ lat: r.lat, lng: r.lng, address, google: true });
													}}><b>{s.name}</b><small>{s.sub}</small></button></li>
												))}
											</ul>
										)}
									</div>
									<PickupMap rule={rule} label={tx.map} mark={pinMark} point={value?.lat !== undefined && value?.lng !== undefined ? { lat: value.lat, lng: value.lng } : null}
										onPick={(lat, lng) => set({ ...(value ?? {}), lat, lng, google: undefined })} /* a pin the client placed is theirs */ />
									<div className={`pk-zone${z === null ? ' out' : z ? ' in' : ''}`} role="status" aria-live="polite">
										{z === undefined && <><Ic n="Location" size={14.5} />{T.pickupNone}</>}
										{z && <><Ic n="TickCircle" v="Bold" size={14.5} />{T.pickupIn(String(z.ringKm))} · <b className="num">{price(z.price)}</b></>}
										{z === null && (
											<span className="two"><b><Ic n="Danger" size={14.5} />{tx.outT}</b><small>{T.pickupOutP}</small>
												{wa && <a className="lnk" href={wa} target="_blank" rel="noopener noreferrer"><Ic n="Whatsapp" size={13.5} />{T.helpWa}</a>}</span>
										)}
									</div>
								</>
							)}
							{rule.note && <small className="note"><Ic n="InfoCircle" size={12.5} />{rule.note}</small>}
							{errors[kind] && z !== null && <span className="ferr" id={`${id}-err`} role="alert"><Ic n="Danger" size={11.5} />{errors[kind]}</span>}
						</div>}
					</div>
					<div className={`pm-r${later ? ' on' : ''}`}>
						<label className="pm-t">
							<input type="radio" name="pickup-when" className="sr-only" checked={later} disabled={dis} aria-describedby={errors[kind] && !when ? `${id}-when-err` : undefined} onChange={() => { up({ pickupLater: true }); touch(kind); }} />
							<span className={`radio${later ? ' on' : ''}`} /><b>{T.pickupLaterT}</b>
						</label>
						{later && <div className="pm-b"><p className="pk-later"><Ic n="Whatsapp" size={16} className="wa-i" />{T.pickupLaterP}</p></div>}
					</div>
				</div>
			) : null}
			{kind === 'pickup' && errors[kind] && !when && <span className="ferr" id={`${id}-when-err`} role="alert"><Ic n="Danger" size={11.5} />{errors[kind]}</span>}
			{kind === 'pickup' ? null : (
				<>
			<p className="sub">{rule.mode === 'places' ? T.pickupPlacesS : google ? tx.s : tx.sNo}</p>
			{rule.mode === 'places' ? (
				<div className="pk-places" role="radiogroup" aria-label={tx.a}>
					{rule.places.map((p) => {
						const on = value?.placeId === p.id;
						return (
							<label key={p.id} className={`pr${on ? ' on' : ''}`}>
								<input type="radio" name={kind} className="sr-only" checked={on} disabled={dis} onChange={() => set({ placeId: p.id })} />
								<span className={`radio${on ? ' on' : ''}`} />
								<span className="two grow"><b className="ell" title={p.name}>{p.name}</b></span>
								<b className={`num pk-price${p.price > 0 ? '' : ' free'}`}>{price(p.price)}</b>
							</label>
						);
					})}
				</div>
			) : (
				<>
					<div className="lbl pk-addr">
						<label htmlFor={id}>{T.pickupAddress}<small>{tx.note}</small></label>
						<div className="in">
							<Ic n="Location" size={16} />
							<input id={id} value={q} maxLength={200} disabled={dis} placeholder={T.pickupAddressPh} autoComplete="off" aria-describedby={errors[kind] ? `${id}-err` : undefined}
								onFocus={() => newSearch()} onChange={(e) => { typed.current = true; setQ(e.target.value); up({ [kind]: { ...(value ?? {}), address: e.target.value } }); }} onBlur={() => { typed.current = false; }} />
						</div>
						{sugs.length > 0 && (
							<ul className="pk-sugs" role="listbox" aria-label={T.pickupAddress}>
								{sugs.map((s) => (
									<li key={s.id}><button type="button" onClick={async () => {
										const r = await resolvePlace(s).catch(() => null);
										setSugs([]);
										typed.current = false;
										if (!r) return;
										const address = `${r.label}${r.sub ? `, ${r.sub}` : ''}`.slice(0, 200);
										setQ(address);
										set({ lat: r.lat, lng: r.lng, address, google: true });
									}}><b>{s.name}</b><small>{s.sub}</small></button></li>
								))}
							</ul>
						)}
					</div>
					<PickupMap rule={rule} label={tx.map} mark={pinMark} point={value?.lat !== undefined && value?.lng !== undefined ? { lat: value.lat, lng: value.lng } : null}
						onPick={(lat, lng) => set({ ...(value ?? {}), lat, lng, google: undefined })} /* a pin the client placed is theirs */ />
					<div className={`pk-zone${z === null ? ' out' : z ? ' in' : ''}`} role="status" aria-live="polite">
						{z === undefined && <><Ic n="Location" size={14.5} />{T.pickupNone}</>}
						{z && <><Ic n="TickCircle" v="Bold" size={14.5} />{T.pickupIn(String(z.ringKm))} · <b className="num">{price(z.price)}</b></>}
						{z === null && (
							<span className="two"><b><Ic n="Danger" size={14.5} />{tx.outT}</b><small>{T.pickupOutP}</small>
								{wa && <a className="lnk" href={wa} target="_blank" rel="noopener noreferrer"><Ic n="Whatsapp" size={13.5} />{T.helpWa}</a>}</span>
						)}
					</div>
				</>
			)}
			{rule.note && <small className="note"><Ic n="InfoCircle" size={12.5} />{rule.note}</small>}
			{errors[kind] && z !== null && <span className="ferr" id={`${id}-err`} role="alert"><Ic n="Danger" size={11.5} />{errors[kind]}</span>}
				</>
			)}
		</section>
	);
}

/** Owner, 22 Dec: step 2 "Pickup & extras": the pickup / drop-off point, then the Experience add-ons. */
export function ExtraFields({ draft, up, touch, errors, product, settings, dis, day }: Pick<StepFieldProps, 'draft' | 'up' | 'touch' | 'errors' | 'product' | 'settings' | 'dis' | 'day'>) {
	return (
		<>
			{/* Owner, 23 Dec: step 2 starts with the car of a vehicle option. */}
			{optionOf(draft, product)?.vehicles && <VehicleCards draft={draft} up={up} touch={touch} errors={errors} product={product} day={day} dis={dis} helpWa={settings.helpWhatsapp ?? null} />}
			<ZoneBlock kind="pickup" draft={draft} up={up} touch={touch} errors={errors} product={product} settings={settings} dis={dis} />
			<ZoneBlock kind="dropoff" draft={draft} up={up} touch={touch} errors={errors} product={product} settings={settings} dis={dis} />
			<Safety draft={draft} product={product} errors={errors} disabled={dis} onChange={(kind, n) => { up({ safety: { ...(draft.safety ?? {}), [kind]: n } }); touch('safety'); }} />
			<GuideSection draft={draft} product={product} errors={errors} disabled={dis}
				onPick={(g) => {
					// Owner, 30 Dec (multiple guides): the chosen guide (by id), or "" = no guide; a language the new guide speaks stays.
					const langs = g ? (draft.guideLangs ?? []).filter((c) => g.languages.some((l) => l.code === c)) : [];
					up({ guide: !!g, guideId: g ? g.id ?? undefined : '', guidePrice: g ? (g.included ? 0 : g.price ?? 0) : null, guideLangs: langs, guideGone: false });
					if (!g) touch('guide');
				}}
				onLangs={(codes) => { up({ guideLangs: codes }); touch('guide'); }} />
			<AddOns draft={draft} product={product} disabled={dis} onToggle={(id, on) => up({ addOns: on ? [...draft.addOns.filter((x) => x !== id), id] : draft.addOns.filter((x) => x !== id) })} />
		</>
	);
}

/** Owner, 22 Dec: step 1 asks the group size before the option ("How many people?", 1 to the largest group an
 *  option open that day takes). Once an option is picked, its limits apply and its rows follow the count. */
export function GroupSize({ draft, up, touch, errors, product, settings, day, dis }: Pick<StepFieldProps, 'draft' | 'up' | 'touch' | 'errors' | 'product' | 'settings' | 'day' | 'dis'>) {
	const money = moneyFmt(product.currency);
	const option = optionOf(draft, product);
	const n = draft.people;
	const max = option ? optionMax(product, settings, option.id, day) : maxGroup(product, settings, day);
	const least = option ? Math.max(1, capOf(product, option.id).minPeople) : 1;
	const ranges = option?.priceRanges?.length ? option.priceRanges : null;
	const gp = option ? groupPrice(product, option.id, n, day) : null;
	const set = (x: number) => {
		const people = Math.max(1, x);
		// Owner, 24 Dec: a picked car that no longer fits stays picked on the draft but shows unselected, with an error
		// on step 2 asking for another car (it was dropped silently for the cheapest one before).
		up({ people, ...(option ? { tickets: ticketsFor(product, option.id, people, draft.tickets) } : {}) });
		touch('tickets');
	};
	return (
		<section className="sec-b" id="s-people" data-field="tickets">
			<h2>{T.groupT}</h2>
			<div className={`tks${errors.tickets ? ' err' : ''}`} role="group" aria-label={T.groupT}>
				<div className="tkr grp">
					<span className="two"><b>{T.groupRow}</b><small>{T.groupS}</small></span>
					<span className="cnt">
						<button type="button" className="cb" disabled={dis || n <= least} aria-label={T.fewer(T.groupRow)} onClick={() => set(n - 1)}><Ic n="Minus" v="Linear" size={14.5} /></button>
						<b className="num" aria-live="polite">{n}</b>
						<button type="button" className="cb plus" disabled={dis || n >= max} aria-label={T.more(T.groupRow)} onClick={() => set(n + 1)}><Ic n="Add" v="Linear" size={14.5} /></button>
					</span>
					<span className="tkp num">{gp ? <>{gp.from && <small className="muted">{T.from} </small>}{money(gp.price)}</> : ''}</span>
				</div>
			</div>
			{ranges && <RangeHint ranges={ranges} n={n} optionId={draft.optionId} day={day} money={money} />}
			{option && <SeatsLeft left={seatsLeftOf(option.id, day)} />}
			{errors.tickets ? <span className="ferr" role="alert"><Ic n="Danger" size={11.5} />{errors.tickets}</span>
				: <small className="note"><Ic n="InfoCircle" size={12.5} />{T.pricesFor(draft.date ? longDate(draft.date) : null, max)}</small>}
		</section>
	);
}

/** Owner, 23 Dec: the people are chosen in the receipt's "Tickets" (steps 1–2), one − N + per row between the name
 *  and the line price; extras stay plain lines. Before an option: one "People" row (the group size comes first: it
 *  filters and prices the options); after: the option's rows (each age type, or one travelers row; a vehicle option:
 *  the people, then its vehicle lines). Same rules as before: min/max, seats left, price ranges, infants. Phone: the
 *  same block is a card in step 1 (`card`); the View details sheet shows the receipt read-only. */
export function TicketsBox({ draft, up, touch, errors, product, settings, day, dis, card, extra, cars }: Pick<StepFieldProps, 'draft' | 'up' | 'touch' | 'errors' | 'product' | 'settings' | 'day' | 'dis'> & { card?: boolean; extra?: ReactNode;
	/** Owner, 23 Dec: step 2 on (a vehicle option's car is chosen there): its car line shows; step 1: "from €X". */
	cars?: boolean }) {
	const money = moneyFmt(product.currency);
	const option = optionOf(draft, product);
	const n = draft.people;
	const max = option ? optionMax(product, settings, option.id, day) : maxGroup(product, settings, day);
	const least = option ? Math.max(1, capOf(product, option.id).minPeople) : 1;
	const setGroup = (x: number) => {
		const people = Math.max(1, x);
		// Owner, 24 Dec: a picked car that no longer fits stays picked on the draft but shows unselected, with an error
		// on step 2 asking for another car (it was dropped silently for the cheapest one before).
		up({ people, ...(option ? { tickets: ticketsFor(product, option.id, people, draft.tickets) } : {}) });
		touch('tickets');
	};
	const types = option && !option.vehicles ? typesOf(product, option.id) : [];
	const t = draft.tickets;
	const total = ticketTotal(t);
	const setTicket = (code: string, v: number) => {
		const next = { ...t, [code]: Math.max(0, v) };
		up({ tickets: next, people: Math.max(1, ticketTotal(next)) });
		touch('tickets');
	};
	const lines = priceLines(product, draft, day, settings.guideFlagOnReceipt !== false);
	const codes = new Set(types.map((p) => p.code));
	const ticketLine = lines.find((l) => codes.has(l.k));
	// The car line only once the car is chosen (step 2 on).
	const rest = lines.filter((l) => !codes.has(l.k) && (cars || !option?.vehicles?.vehicles.some((v) => l.k.startsWith(`${v.id}:`))));
	const gp = option ? groupPrice(product, option.id, n, day) : null;
	const rows: { k: string; label: string; each: string | null; sum: string | null; value: number; down: boolean; upOk: boolean; set: (v: number) => void; name: string }[] = [];
	if (option && types.length > 1) {
		for (const p of types) {
			const v = t[p.code] ?? 0;
			const u = unitPrice(product, option.id, p.code, day, v || 1);
			rows.push({ k: p.code, name: p.label, label: v ? cap(peopleWord(v, p.label)) : p.label, each: u === null ? null : u === 0 ? T.free : `× ${money(u)}`,
				sum: v ? (u === null ? null : u === 0 ? T.free : money(u * v)) : '—', value: v, down: v > 0 && total > 1,
				upOk: !p.countsInSeats || countedTickets(t, product, option.id) < max, set: (x) => setTicket(p.code, x) });
		}
	} else {
		// One row: the group (no option yet, a travelers option, a single type, or a vehicle option).
		// A vehicle option: "People" only (owner, 23 Dec), "from €X" on step 1; the car line follows from step 2.
		const label = option && ticketLine ? ticketLine.label : T.groupRow;
		const each = option && ticketLine ? ticketLine.each : null;
		const sum = option && ticketLine ? ticketLine.sum : option?.vehicles && cars ? '' : gp ? `${gp.from || option?.vehicles ? `${T.from} ` : ''}${money(gp.price)}` : '';
		rows.push({ k: 'people', name: T.groupRow, label, each, sum, value: n, down: n > least, upOk: n < max, set: setGroup });
	}
	const ranges = option?.priceRanges?.length ? option.priceRanges : null;
	return (
		<div className={`tbx${card ? ' tbx-card phone-only' : ' lines'}${errors.tickets ? ' err' : ''}`} data-field="tickets" role="group" aria-label={T.secTickets}>
			<div className="lines-h"><b>{T.secTickets}</b></div>
			{rows.map((r) => (
				<div key={r.k} className="ln tln" data-k={r.k}>
					<span className="tl"><bdi>{r.label}</bdi> {r.each && <small><bdi>{r.each}</bdi></small>}</span>
					<span className="cnt sm">
						<button type="button" className="cb" disabled={dis || !r.down} aria-label={T.fewer(r.name)} onClick={() => r.set(r.value - 1)}><Ic n="Minus" v="Linear" size={12.5} /></button>
						<b className="num" aria-live="polite">{r.value}</b>
						<button type="button" className="cb plus" disabled={dis || !r.upOk} aria-label={T.more(r.name)} onClick={() => r.set(r.value + 1)}><Ic n="Add" v="Linear" size={12.5} /></button>
					</span>
					<span className="num tls">{r.sum ?? '—'}</span>
				</div>
			))}
			{rest.map((l) => <div key={l.k} className="ln" data-k={l.k}><LineText l={l} /><span className="num">{l.sum ?? '—'}</span></div>)}
			{ranges && <RangeHint ranges={ranges} n={n} optionId={draft.optionId} day={day} money={money} />}
			{option && <SeatsLeft left={seatsLeftOf(option.id, day)} />}
			{extra}
			{errors.tickets ? <span className="ferr" role="alert"><Ic n="Danger" size={11.5} />{errors.tickets}</span>
				: !option && <small className="note"><Ic n="InfoCircle" size={12.5} />{T.pricesFor(draft.date ? longDate(draft.date) : null, max)}</small>}
		</div>
	);
}

/** Owner, 22 Dec: after the option, what it needs on top of the group size: the ages (an option priced by age
 *  types: the N people split into its types, all in the first at first), or the vehicle cards. Travelers: nothing. */
export function PeopleRows({ draft, up, touch, errors, product, settings, day, dis, vehiclesOnly }: Pick<StepFieldProps, 'draft' | 'up' | 'touch' | 'errors' | 'product' | 'settings' | 'day' | 'dis'> & { vehiclesOnly?: boolean }) {
	const option = optionOf(draft, product);
	if (!option) return null;
	// Owner, 23 Dec: the car is chosen on step 2 (ExtraFields), never here.
	if (option.vehicles) return null;
	// Step 1 (owner, 23 Dec): the ages are chosen in the Tickets block; this split stays for the Edit sheet.
	if (vehiclesOnly) return null;
	const types = typesOf(product, option.id);
	if (types.length <= 1) return null;
	const money = moneyFmt(product.currency);
	const t = draft.tickets;
	const max = optionMax(product, settings, option.id, day);
	const total = ticketTotal(t);
	const canAdd = (p: PeopleType) => !p.countsInSeats || countedTickets(t, product, option.id) < max;
	const setTicket = (code: string, v: number) => {
		const next = { ...t, [code]: Math.max(0, v) };
		// The group size follows the split.
		up({ tickets: next, people: Math.max(1, ticketTotal(next)) });
		touch('tickets');
	};
	return (
		<section className="sec-b" id="s-split">
			<h2>{T.splitT}</h2>
			<p className="sub">{T.splitS(total)}</p>
			<div className={`tks${errors.tickets ? ' err' : ''}`} role="group" aria-label={T.splitT}>
				{types.map((p) => {
					const u = unitPrice(product, option.id, p.code, day, t[p.code] ?? 0);
					// The struck "was" price: the back office's old price, else the product price when the day price is lower.
					const base = option.oldPrices?.[p.code] ?? option.prices[p.code] ?? null;
					return <TicketRow key={p.code} type={p} value={t[p.code] ?? 0} price={u === null ? null : u === 0 ? T.free : money(u)} canRemove={total > 1}
						old={u !== null && base !== null && u < base && base > 0 ? money(base) : null} canAdd={canAdd(p)} disabled={dis} onChange={(v) => setTicket(p.code, v)} />;
				})}
			</div>
		</section>
	);
}

/** Sync with the back office (22 Dec): few seats left for the option that day: "Only 3 seats left on this date". */
const SeatsLeft = ({ left }: { left: number | null }) => (left !== null && left <= SEATS_LOW ? <p className="seats-left" role="status"><Ic n="Danger" size={14.5} />{T.seatsLeft(left)}</p> : null);
const SEATS_LOW = 6;

/** Batch 15: under the travelers count: the next range's price ("From 3 tickets: €90 each"), or, in the last
 *  cheaper range, the group price now applied. Day prices ("traveler:<from>") when the day is known. */
function RangeHint({ ranges, n, optionId, day, money }: { ranges: SeatRange[]; n: number; optionId: string; day: DayAvailability | null; money: (x: number) => string }) {
	const price = (r: SeatRange) => day?.prices?.[optionId]?.[`${TRAVELER}:${r.from}`] ?? r.price;
	const cur = rangeOf(ranges, Math.max(1, n));
	const next = ranges.find((r) => r.from > Math.max(1, n) && price(r) < (cur ? price(cur) : Infinity));
	const text = next ? T.rangeNext(next.from, money(price(next))) : cur && cur.from > 1 ? T.rangeNow(cur.from, money(price(cur))) : null;
	if (!text) return null;
	return <p className="range-h" role="status"><Ic n="Verify" size={14.5} />{text}</p>;
}

/** byVehicle (batch 13; batch 18): the vehicles that have a price row for the group size (the people stepper in the
 *  receipt), cheapest first, each with that row's price for the whole vehicle: "€100 for 1–4 people" (old price
 *  struck if set). The cheapest is shown as chosen until the client picks another. No vehicle for N: says so. */
function VehicleCards({ draft, up, touch, errors, product, day, dis, helpWa }: Pick<StepFieldProps, 'draft' | 'up' | 'touch' | 'errors' | 'product' | 'day' | 'dis'> & { helpWa: string | null }) {
	const rule = optionOf(draft, product)!.vehicles!;
	const money = moneyFmt(product.currency);
	const n = seatCount(draft);
	const chosen = chosenVehicle(draft, product, day);
	// Owner, 30 Dec: only the cars that fit the group, in the back office's order (one that doesn't fit is hidden, and
	// comes back when the group changes). None fits: one line says so, with the WhatsApp help.
	const offered = rule.vehicles.map((v) => ({ v, r: vehicleRow(v, n, draft.optionId, day)! })).filter((x) => x.r);
	const pics = offered.some(({ v }) => v.imageUrl);
	// Owner, 31 Dec (min passengers): no car only because of their minimums: "This trip is for 8 people or more.",
	// with the number of people right here (and WhatsApp when there is a number). Never an empty list.
	const need = offered.length ? null : minNeeded(rule, n);
	const wa = waLink(helpWa, `${need ? T.minPeopleT(need) : T.noVehicleT(n)}: ${product.name}`);
	const most = Math.max(1, ...rule.vehicles.map((v) => seatsOf(rule, v)));
	const setN = (v: number) => { const k = Math.min(most, Math.max(1, v)); up({ tickets: { ...draft.tickets, [TRAVELER]: k }, people: k }); };
	const err = errors.vehicle;
	return (
		<section className={`sec-b${err ? ' has-err' : ''}`} id="s-vehicles" data-field="vehicle">
			<h2>{T.chooseVehicle}</h2>
			{need !== null && (
				<div className="minp" role="status">
					<Ic n="People" size={17} />
					<span><b>{T.minPeopleT(need)}</b> {T.minPeopleP}
						<span className="cnt sm minp-c">
							<button type="button" className="cb" disabled={dis || n <= 1} aria-label={T.fewer(T.groupRow)} onClick={() => setN(n - 1)}><Ic n="Minus" v="Linear" size={12.5} /></button>
							<b className="num" aria-live="polite">{n}</b>
							<button type="button" className="cb plus" disabled={dis || n >= most} aria-label={T.more(T.groupRow)} onClick={() => setN(n + 1)}><Ic n="Add" v="Linear" size={12.5} /></button>
						</span>
						{wa && <a className="lnk" href={wa} target="_blank" rel="noopener noreferrer"><Ic n="Whatsapp" size={13.5} />{T.helpWa}</a>}
					</span>
				</div>
			)}
			{!offered.length && need === null && <p className="seats-left novh" role="status"><Ic n="Danger" size={14.5} /><span><b>{T.noVehicleT(n)}</b> {T.noVehicleP}{wa && <> <a className="lnk" href={wa} target="_blank" rel="noopener noreferrer"><Ic n="Whatsapp" size={13.5} />{T.helpWa}</a></>}</span></p>}
			{offered.length > 0 && (
				<div className={`vehs${errors.tickets || err ? ' err' : ''}`} role="radiogroup" aria-label={T.chooseVehicle} aria-describedby={err ? 'veh-err' : undefined}>
					{offered.map(({ v, r }) => {
						const on = chosen?.id === v.id;
						return (
							<label key={v.id} className={`vcard${on ? ' on' : ''}`}>
								<input type="radio" className="sr-only" name="vehicle" value={v.id} checked={on} disabled={dis}
									aria-describedby={`veh-${v.id}`} onChange={() => up({ vehicleId: v.id, vehicleCleared: false })} /* owner, 30 Dec: "Choose a car" shows only after Next */ />
								<span className={`radio${on ? ' on' : ''}`} />
								{/* Owner, 24 Dec: the class's image as uploaded (its green panel is baked in); a class without one shows a
								    muted car mark while others have images; no images at all = no box. */}
								{pics && <span className={`vc-img${v.imageUrl ? '' : ' none'}`} aria-hidden>{v.imageUrl ? <img src={v.imageUrl} alt="" loading="lazy" decoding="async" /> : <Ic n="Car" size={22} />}</span>}
								<span className="two grow">
									<b className="ell" title={v.name}>{v.name}</b>
									<small><Ic n="People" size={11.5} />{v.minCapacity ? T.capRange(v.minCapacity, v.maxPeople) : T.upToSeats(v.maxPeople)}</small>
								</span>
								<span className="vc-p">
									<span className="num">{r.old !== null && <s>{money(r.old)}</s>}<b>{money(r.price)}</b></span>
									<small id={`veh-${v.id}`} className="vc-t num">{T.rowFor(Math.max(r.from, v.minCapacity ?? 1), r.to)}</small>
								</span>
							</label>
						);
					})}
				</div>
			)}
			{err && <span className="ferr" id="veh-err" role="alert"><Ic n="Danger" size={11.5} />{err}</span>}
		</section>
	);
}

/** The form: one page per step (batch 12). Step 3 ends like Headout's checkout: details, how to pay, the price
 *  details, trust lines and one big button. */
export function FormColumn(props: ColumnProps) {
	const { draft, set, settings, product, brand, day, months, onMonth, look, win, stripStart, errors, alertCount, touch, locked, loading, ui, honeypot, setHoneypot, sending, failed, onSend, helpWa, pay, onPayChoice, payErr, payCancelled, stepNo, onNext, onBack, card, skip2, blocked } = props;
	const dis = !!(locked || loading);
	const up = (p: Partial<Draft>) => set((d) => ({ ...d, ...p }));
	const money = moneyFmt(product.currency);
	const [cal, setCal] = useState(false);
	useEffect(() => { if (ui?.cal) setCal(true); }, [ui?.cal]);
	const emailsMatch = !errors.email && !errors.email2 && draft.email2.trim() !== '' && draft.email2.trim().toLowerCase() === draft.email.trim().toLowerCase() && /@.+\./.test(draft.email);
	const fp = { draft, up, touch, errors, product, settings, day, months, onMonth, look, win, stripStart, dis, onMore: () => setCal(true) };
	// Owner, 22 Dec: "Please type it again" for a moment after a paste (or drop) into "Confirm email address".
	const [typeAgain, setTypeAgain] = useState(false);
	const typeAgainT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const blockedPaste = () => { setTypeAgain(true); clearTimeout(typeAgainT.current); typeAgainT.current = setTimeout(() => setTypeAgain(false), 3200); };
	useEffect(() => () => clearTimeout(typeAgainT.current), []);
	useEffect(() => { if (ui?.pastehint) setTypeAgain(true); }, [ui?.pastehint]);

	return (
		<div className={`form${loading ? ' loadf' : ''}`} aria-busy={loading || undefined}>
			{alertCount > 0 && <p className="alert" role="alert"><Ic n="Danger" size={16} /><span><b>{T.checkN(alertCount)}</b> {T.keptAll}</span></p>}
			<fieldset disabled={dis}>
				{/* Anti-spam: hidden from people and screen readers; bots that fill every field fill this one. */}
				<div className="hp" aria-hidden="true">
					<label htmlFor="f-website">{T.honeypot}</label>
					<input id="f-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
				</div>

				{stepNo === 1 && <WhenFields {...fp} />}
				{stepNo === 2 && <ExtraFields {...fp} />}

				{stepNo === 3 && (
					<>
						<section className="sec-b" id="s-details">
							<h2>{T.secDetails}</h2>
							<p className="sub">{T.detailsSub}</p>
							<div className="grid">
								<Field id="f-name" label={T.fullName} name="fullName" note={T.fullNameNote} err={errors.fullName}>
									<TextInput id="f-name" value={draft.fullName} onChange={(v) => up({ fullName: v })} onBlur={() => touch('fullName')} placeholder={T.fullNamePh}
										err={!!errors.fullName} autoComplete="name" maxLength={80} describedBy={errors.fullName ? 'f-name-err' : 'f-name-note'} />
								</Field>
								<Field id="f-phone" label={T.phone} name="phone" err={errors.phone} note={<><Ic n="Whatsapp" size={12} className="wa-i" />{T.phoneNote}</>} noteTitle={T.phoneNote} className="has-drop">
									<div className={`in pre${errors.phone ? ' err' : ''}`}>
										<CountrySelect value={draft.phoneCountry} disabled={dis} startOpen={ui?.cc} onChange={(iso) => up({ phoneCountry: iso })} />
										<input id="f-phone" type="tel" inputMode="tel" value={draft.phone} onChange={(e) => up({ phone: e.target.value })} onBlur={() => touch('phone')}
											placeholder={T.phonePh} aria-invalid={!!errors.phone || undefined} autoComplete="tel-national" maxLength={20} aria-describedby={errors.phone ? 'f-phone-err' : 'f-phone-note'} />
									</div>
								</Field>
								<Field id="f-email" label={T.email} name="email" note={T.emailNote} err={errors.email}>
									<TextInput id="f-email" type="email" inputMode="email" value={draft.email} onChange={(v) => up({ email: v })} onBlur={() => touch('email')}
										placeholder={T.emailPh} err={!!errors.email} autoComplete="email" maxLength={120} noCopy describedBy={errors.email ? 'f-email-err' : 'f-email-note'} />
								</Field>
								<Field id="f-email2" label={T.email2} name="email2" note={T.email2Note} err={errors.email2}>
									<TextInput id="f-email2" type="email" inputMode="email" value={draft.email2} onChange={(v) => { up({ email2: v }); setTypeAgain(false); }} onBlur={() => touch('email2')}
										err={!!errors.email2} autoComplete="off" maxLength={120} noPaste onBlocked={blockedPaste} placeholder={T.email2Ph}
										describedBy={errors.email2 ? 'f-email2-err' : 'f-email2-note'}
										right={emailsMatch ? <span className="ok" title={T.emailsMatch}><Ic n="TickCircle" v="Bold" size={16} /><span className="sr-only">{T.emailsMatch}</span></span> : undefined} />
									{typeAgain && !errors.email2 && <span className="type-again" role="status"><Ic n="Edit2" size={11.5} />{T.email2TypeAgain}</span>}
								</Field>
							</div>
							{BOOKING_CONFIG.noteBox && (
								<div className={`note-f${draft.noteOn ? ' on' : ''}${errors.note ? ' err' : ''}`} data-field="note">
									<label className="note-c">
										<input type="checkbox" className="sr-only" checked={!!draft.noteOn} disabled={dis} onChange={(e) => up({ noteOn: e.target.checked })} aria-controls="f-note-w" />
										<span className={`ncb${draft.noteOn ? ' on' : ''}`} aria-hidden><svg viewBox="0 0 12 12" width="11" height="11" className="ic" style={{ '--ic': 11 } as CSSProperties}><path d="M2.5 6.2 5 8.6l4.6-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
										<b>{T.noteAdd}</b>
										<small className="note-d" title={T.noteHint}>· {T.noteHint}</small>
									</label>
									{draft.noteOn && (
										<div className="note-w" id="f-note-w">
											<label htmlFor="f-note" className="note-l">{T.noteLabel}</label>
											<textarea id="f-note" rows={3} value={draft.note ?? ''} maxLength={BOOKING_CONFIG.noteMax} placeholder={T.notePh} disabled={dis}
												onChange={(e) => up({ note: e.target.value.slice(0, BOOKING_CONFIG.noteMax) })} aria-invalid={!!errors.note || undefined} aria-describedby={errors.note ? 'f-note-err f-note-n' : 'f-note-n'} />
											{errors.note && <span className="ferr" id="f-note-err" role="alert"><Ic n="Danger" size={11.5} />{errors.note}</span>}
											<small id="f-note-n" className={`note-n${(draft.note ?? '').length >= BOOKING_CONFIG.noteMax ? ' max' : (draft.note ?? '').length >= BOOKING_CONFIG.noteMax * 0.9 ? ' near' : ''}`} aria-live="polite">{T.noteCount((draft.note ?? '').length, BOOKING_CONFIG.noteMax)}</small>
										</div>
									)}
								</div>
							)}
						</section>

						{pay && onPayChoice && (card
							? <PayOnPage pay={pay} onChoice={onPayChoice} cancelled={!!payCancelled} cardError={card.error} onCardError={card.onError} cardRef={card.ref} disabled={dis} stripeKey={card.stripeKey} testMode={card.testMode} method={card.method} onMethod={card.onMethod} wallets={card.wallets} err={payErr} />
							: <PaySection pay={pay} onChoice={onPayChoice} cancelled={!!payCancelled} err={payErr} />)}
						{!pay && payCancelled && <p className="pay-back" role="status"><Ic n="InfoCircle" size={18} /><span><b>{T.payBackT}</b> {T.payBackP}</span></p>}
						{/* "Card, online: coming soon" only while the server has no online payment (no Stripe or switched off). */}
						{!pay && BOOKING_CONFIG.paymentComingSoon && !settings.payment?.available && (
							<section className="sec-b" id="s-pay">
								<h2>{T.secPayment} <span className="soon"><Ic n="Clock" size={11} />{T.soon}</span></h2>
								<div className="paybox" role="radiogroup" aria-label={T.secPayment}>
									<span className="pr on" role="radio" aria-checked="true"><span className="radio on" /><span className="two"><b>{T.payDriver}</b><small>{T.payDriverS}</small></span><Ic n="Moneys" size={20} /></span>
									<span className="pr dis" role="radio" aria-checked="false" aria-disabled="true"><span className="radio" /><span className="two"><b>{T.cardOnline}</b><small>{T.soon}</small></span><Ic n="Card" size={20} /></span>
								</div>
								<small className="note"><Ic n="InfoCircle" size={12.5} />{T.payNoteV3}</small>
							</section>
						)}

						<section className="sec-b end" id="s-send">
							<Legal brand={brand} request={!pay} />
							{failed && <Notice n={failed} />}
						</section>
						{/* Owner, 25 Dec: the same buttons as steps 1–2: ← Back (outline) on the left, the main button on the right. */}
						<div className="stepnav desk-only">
							<button type="button" className="btn-ghost2" onClick={onBack} disabled={dis}><Ic n="ArrowLeft" v="Linear" size={14.5} />{T.back}</button>
							<SendButton sending={sending} disabled={loading || blocked} onSend={onSend} pay={pay} />
						</div>
					</>
				)}

				{stepNo < 3 && !loading && (
					<div className="stepnav desk-only">
						{stepNo > 1 ? <button type="button" className="btn-ghost2" onClick={onBack} disabled={dis}><Ic n="ArrowLeft" v="Linear" size={14.5} />{T.back}</button> : <span />}
						<button type="button" className="btn-main" onClick={onNext} disabled={dis}><span className="bt">{T.nextTo(T.steps[stepNo === 1 && skip2 ? 2 : stepNo])}</span><span className="bt bt-alt">{T.next}</span><Ic n="ArrowRight2" size={14.5} /></button>
					</div>
				)}
			</fieldset>
			{stepNo === 1 && !loading && <ItineraryCard product={product} draft={draft} phone />}
			{cal && !loading && (
				<CalendarModal value={draft.date} look={look} win={win} months={months} onMonth={onMonth} money={money} onClose={() => setCal(false)}
					onPick={(v) => { up({ date: v }); touch('date'); setCal(false); }} note={T.calNote(leadLabel(product, draft.optionId), product.currency)} />
			)}
		</div>
	);
}

type Line = { k: string; label: string; each: string | null; sum: string | null; langs?: { code: string; label: string }[] };
/** A receipt line's label and its small part ("× €10 / person", or the guide's language flags), on one row: the name is
 *  cut with … first (all of it in the tooltip). A language without a flag keeps the globe and its name. */
function LineText({ l }: { l: Line }) {
	const name = (x: { code: string; label: string }) => (x.code === 'other' ? x.label : T.guideLangName(x.code));
	return (
		<span className="ln-t">
			<bdi className="ln-n" title={l.label}>{l.label}</bdi>
			{l.langs ? <small className="ln-fl">{l.langs.map((x) => (GUIDE_FLAG[x.code]
				? <span key={x.code} className="ln-f" title={name(x)}><Flag iso={GUIDE_FLAG[x.code]} /><span className="sr-only">{name(x)}</span></span>
				: <span key={x.code} className="ln-f ln-g" title={name(x)}><Ic n="Global" size={11} v="Linear" /><bdi>{name(x)}</bdi></span>))}</small>
				: l.each && <small className="ln-e"><bdi>{l.each}</bdi></small>}
		</span>
	);
}

/** The price lines (people, then the paid add-ons): the receipt and the price details of step 3. */
function priceLines(product: Product, draft: Draft, day: DayAvailability | null, flags = true) {
	// An option closed or sold out that day: no price lines (step 1 says why).
	if (day?.status === 'open' && optionDay(draft.optionId, day) !== 'open') return [];
	const money = moneyFmt(product.currency);
	const rule = vehicleRule(draft, product);
	const v = rule ? chosenVehicle(draft, product, day) : null;
	// No option yet: no price lines (the option cards show the prices for the group).
	if (!optionOf(draft, product) && product.options.length > 1) return [];
	// A vehicle option: the server's lines ("Seats (Van)" 6 × €12, "Travelers (Van)").
	const ranged = !rule && !!optionOf(draft, product)?.priceRanges?.length;
	const lines: Line[] = rule
		? (v ? vehicleLines(rule, v, seatCount(draft), draft.optionId, day) ?? [] : []).map((l) => ({
			k: l.key, label: l.label, each: l.perVehicle ? T.peopleN(l.count) : `${l.count} × ${money(l.unit)}`, sum: money(l.amount) }))
		: typesOf(product, draft.optionId).filter((p) => draft.tickets[p.code]).map((p) => {
			const n = draft.tickets[p.code];
			const u = unitPrice(product, draft.optionId, p.code, day, n);
			// Batch 15: a price range: "Travelers × 4 (€90 each)", like the back office.
			if (ranged && p.code === TRAVELER) return { k: p.code, label: T.lineTravelersX(n), each: u === null ? null : T.eachPrice(money(u)), sum: u === null ? null : money(u * n) };
			return { k: p.code, label: cap(peopleWord(n, p.label)), each: u === null ? null : u === 0 ? T.free : `× ${money(u)}`, sum: u === null ? null : money(u * n) };
		});
	if (lines.length) {
		const z = draft.pickupLater ? undefined : pickupZone(pickupRule(draft, product), draft.pickup);
		// Owner, 23 Dec: the pickup point comes later (no price now).
		if (draft.pickupLater && pickupRule(draft, product)) lines.push({ k: 'pickup', label: T.pickupLaterLine, each: null, sum: '' });
		if (z) lines.push({ k: 'pickup', label: T.pickupPriceLine(z.place ?? T.pickupZoneKm(String(z.ringKm))), each: null, sum: z.price > 0 ? money(z.price) : T.free });
		const dz = pickupZone(dropoffRule(draft, product), draft.dropoff);
		if (dz) lines.push({ k: 'dropoff', label: T.dropoffPriceLine(T.upToKm(String(dz.ringKm))), each: null, sum: dz.price > 0 ? money(dz.price) : T.free });
		const g = guideOf(draft, product);
		// Batch 19: the safety items, before the guide and the add-ons: "Child seat × 2  €10".
		for (const x of chosenSafety(draft, product)) lines.push({ k: `s-${x.item.kind}`, label: x.item.name, each: `× ${x.n}`, sum: x.amount > 0 ? money(x.amount) : T.free });
		// Owner, 25 Dec: "Local guide EN · FR  €25" (or "· Included").
		// Owner, 31 Dec: the chosen language's flag (the guide tiles' SVG flags), unless the settings turn it off.
		const gl = guideLangsOf(draft, product);
		if (g) lines.push({ k: 'guide', label: T.guideLine(g.name || T.guideT(g.type)), each: flags && gl.length ? null : gl.map((l) => (l.code === 'other' ? l.label : l.code.toUpperCase())).join(' · ') || null, langs: flags && gl.length ? gl : undefined, sum: g.included ? T.guideIncluded : money(g.price ?? 0) });
		// Owner, 31 Dec: a per-person extra says so ("Lunch × €10 / person"); per booking / group: no tag.
		for (const a of chosenAddOns(draft, product)) lines.push({ k: `a-${a.id}`, label: a.name, each: a.pricing === 'perPerson' && !a.peoplePrices && a.price !== null ? `× ${money(a.price)} ${T.perPersonTag}` : null, sum: money(addOnAmount(a, draft)) });
	}
	return lines;
}

/** The pickup line of the receipt: the chosen place or address, "pin on the map", or the product's pickup note. */
function pickupText(product: Product, draft: Draft): string {
	const rule = pickupRule(draft, product);
	if (rule && draft.pickupLater) return T.pickupLaterLine;
	const z = pickupZone(rule, draft.pickup);
	if (rule && z) return z.place ?? (draft.pickup?.address?.trim() || T.pickupOnMap(String(z.ringKm)));
	// Owner, 24 Dec: a pickup to choose and none chosen yet (like the drop-off's "not chosen yet").
	if (rule) return T.pickupNotYet;
	return product.pickup.note ?? T.pickupLine;
}

/** The drop-off line of the receipt: "Drop-off: <address>" or "Drop-off: pin on the map (10 km zone)". */
function dropoffText(draft: Draft, rule: PickupRule): string {
	const z = pickupZone(rule, draft.dropoff);
	if (!z) return T.dropoffLine(T.dropoffNone);
	return T.dropoffLine(draft.dropoff?.address?.trim() || lower1(T.pickupOnMap(String(z.ringKm))));
}

/** When lines: option, time · length, people, pickup, drop-off. */
function WhenLines({ product, draft, short, day = null }: { product: Product; draft: Draft; short?: boolean; day?: DayAvailability | null }) {
	const option = optionOf(draft, product);
	const dur = duration(product, draft);
	const people = peopleLine(draft, product, day);
	const n = ticketTotal(draft.tickets);
	// Owner, 22 Dec: no option yet: the group size ("2 people").
	const group = !option && draft.people ? T.peopleN(draft.people) : null;
	return (
		<ul className="ilines">
			{option && <li><Ic n="Map1" size={14.5} /><span className="ell" title={option.name}><bdi>{option.name}</bdi></span></li>}
			{isOpenHours(option)
				? <li><Ic n="Clock" size={14.5} /><span className="ell" title={option!.windows!.map((w) => T.windowLine(w.from, w.to)).join(', ')}>{T.openHoursLine(option!.windows!.map((w) => T.windowLine(w.from, w.to)).join(', '))}{dur && ` · ${dur}`}</span></li>
				: option?.noTime ? (dur && <li><Ic n="Clock" size={14.5} /><span>{dur}</span></li>) /* "No time": the length only, if any */
				: <li><Ic n="Clock" size={14.5} /><span className={draft.time ? '' : 'muted'}>{draft.time ? timeLabel(option, draft.time) : T.noTime}{dur && ` · ${dur}`}</span></li>}
			{group ? <li><Ic n="People" size={14.5} /><span className="ell">{group}</span></li>
				: <li><Ic n="People" size={14.5} /><span className={`ell${n ? '' : ' muted'}`} title={people}>{n ? (short ? (option?.vehicles ? T.travelersN(n) : T.ticketsN(n)) : <bdi>{people}</bdi>) : T.noTickets}</span></li>}
			{!short && (product.pickup.available || option?.pickup) && <li><Ic n="Location" size={14.5} /><span className="ell" title={pickupText(product, draft)}>{pickupText(product, draft)}</span></li>}
			{!short && dropoffRule(draft, product) && <li><Ic n="Map1" size={14.5} /><span className={`ell${draft.dropoff ? '' : ' muted'}`} title={dropoffText(draft, dropoffRule(draft, product)!)}>{dropoffText(draft, dropoffRule(draft, product)!)}</span></li>}
		</ul>
	);
}


/** The receipt's notes (owner, 24 Dec): "Lower price on this day [price tag]" under the estimated total (part "low");
 *  "Free cancellation until …" under the Pay button, left (part "free"; the end of the sheet on a phone). */
function Perks({ product, draft, day, part }: { product: Product; draft: Draft; day: DayAvailability | null; part: 'low' | 'free' }) {
	if (part === 'free') return product.freeCancellationHours ? <div className="perks"><FreeLine product={product} draft={draft} /></div> : null;
	const lead = draft.optionId ? dayLead(product, draft.optionId, day) : null;
	if (!lead || !lead.low || lead.price === null) return null;
	return (
		<div className="perks">
			<span className="free lowday"><Ic n="Verify" v="Bold" size={14.5} />{T.dayDiscount}<PriceTag price={moneyFmt(product.currency)(lead.price)} low /></span>
		</div>
	);
}

/** Batch 17: the promo code UI the page gives the receipt (desktop) and the "Your booking" sheet (phone). */
export interface PromoUi {
	promo: Promo | null;
	/** Why the code didn't work (Apply, or a check after the trip changed): shown under the field. */
	err: PromoError | null;
	onApply: (code: string) => Promise<PromoError | null>;
	onRemove: () => void;
	disabled?: boolean;
}
/** Owner, 31 Dec (languages): a text that continues a sentence starts in lower case, but German nouns keep their
 *  capital letter (lower-casing the whole text broke "Stunden"). */
const lower1 = (t: string) => (uiLang() === 'de' ? t : t.charAt(0).toLocaleLowerCase(intlLocale()) + t.slice(1));
const promoDate = (iso: string) => { const d = new Date(`${iso.slice(0, 10)}T12:00:00`); return Number.isNaN(+d) ? iso : d.toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short', year: 'numeric' }); }; // owner, 31 Dec: in the form's language

/** Batch 17 (f23): the applied promo, one of the receipt's lines: "Promo SUMMER10 −10%  ×   −€7.44". */
function PromoLine({ promo, off, money, onRemove, disabled }: { promo: Promo; off: number; money: (n: number) => string; onRemove: () => void; disabled?: boolean }) {
	return (
		<div className="ln pc-ln">
			<span className="pc-tag"><Ic n="TicketDiscount" size={16} />{T.promoLine} <b>{promo.code}</b> <small>{promo.type === 'percent' ? `−${promo.value}%` : `−${money(promo.value)}`}</small>
				<button type="button" className="pc-x" aria-label={T.promoRemove} title={T.promoRemove} disabled={disabled} onClick={onRemove}>×</button></span>
			<span className="num pc-amt">−{money(off)}</span>
		</div>
	);
}

/** Batch 17 (f21, f22, f24–f28): "Have a promo code?" → the field and Apply (Cancel closes it); why a code doesn't
 *  work under it. The code is kept as typed in upper case (letters, numbers, "-", up to 20). */
function PromoField({ ui, money, total }: { ui: PromoUi; money: (n: number) => string; total: number | null }) {
	const [open, setOpen] = useState(!!ui.err);
	const [code, setCode] = useState(ui.err?.code ?? '');
	const [busy, setBusy] = useState(false);
	const [shown, setShown] = useState<PromoError | null>(ui.err);
	useEffect(() => { setShown(ui.err); if (ui.err) { setOpen(true); setCode(ui.err.code); } }, [ui.err]);
	const apply = async () => {
		const c = code.trim().toUpperCase();
		if (c.length < 1 || busy) return;
		setBusy(true);
		const e = await ui.onApply(c);
		setBusy(false);
		setShown(e);
		if (!e) { setOpen(false); setCode(''); }
	};
	if (!open) return <div className="pc"><button type="button" className="pc-link" disabled={ui.disabled} onClick={() => setOpen(true)}><Ic n="TicketDiscount" size={16} />{T.promoAsk}</button></div>;
	const [pre, post] = shown ? T.promoErr(shown.reason, { until: shown.until ? promoDate(shown.until) : null, from: shown.from ? promoDate(shown.from) : null, min: shown.min ? money(shown.min) : null, total: total !== null ? money(total) : null, appliesTo: shown.appliesTo, email: shown.email }) : ['', ''];
	return (
		<div className="pc">
			<div className="pc-l"><label htmlFor="pc-in">{T.promoLabel}</label><button type="button" className="lnk" onClick={() => { setOpen(false); setShown(null); setCode(''); }}>{T.promoCancel}</button></div>
			<div className="pc-row">
				<input id="pc-in" className={`pc-in${shown ? ' err' : ''}`} value={code} autoFocus={!shown} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder={T.promoPh}
					aria-invalid={!!shown || undefined} aria-describedby={shown ? 'pc-err' : undefined} disabled={ui.disabled || busy}
					onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')); setShown(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void apply(); } }} />
				<button type="button" className={`pc-apply${busy ? ' busy' : ''}`} disabled={ui.disabled || busy || !code.trim()} onClick={() => void apply()}>{busy ? <span className="spin sm" aria-hidden /> : T.promoApply}</button>
			</div>
			{shown && <p className="pc-err" id="pc-err" role="alert"><Ic n="Danger" size={15} /><span>{pre}<b>{shown.code}</b>{post}</span></p>}
		</div>
	);
}

function FreeLine({ product, draft, short }: { product: Product; draft: Draft; short?: boolean }) {
	const h = product.freeCancellationHours;
	if (!h) return null;
	const until = freeUntil(draft, product);
	return <span className="free"><Ic n="ShieldTick" v="Bold" size={14.5} />{T.freeCancelShort} <span>{until ? T.until(short ? until.replace(/,.*$/, '') : until) : lower1(T.trustCancelS(h))}</span></span>;
}

/** Batch 19: the safety items' icons (fixed per kind): a car child seat with its harness, a booster cushion. */
const SafetyIcon = ({ kind }: { kind: SafetyItem['kind'] }) => (
	<svg viewBox="0 0 24 24" width="20" height="20" className="ic" style={{ '--ic': 20 } as CSSProperties} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
		{kind === 'child_seat' ? <>
			<path d="M8 13V6a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3v7" fill="currentColor" fillOpacity=".25" />
			<path d="M5.5 13h13a1 1 0 0 1 1 1v2.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V14a1 1 0 0 1 1-1Z" />
			<path d="M10.5 6.5 12 10l1.5-3.5M12 10v3M7.5 21h9" />
		</> : <>
			<g transform="translate(12 13) scale(1.2) translate(-12 -14.5)">
				<path d="M5 15.5h14a1.5 1.5 0 0 1 1.5 1.5v1a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-1A1.5 1.5 0 0 1 5 15.5Z" fill="currentColor" fillOpacity=".25" />
				<path d="M4 15.5V11a1.5 1.5 0 0 1 3 0v4.5M17 15.5V11a1.5 1.5 0 0 1 3 0v4.5M7 13.5h10" />
			</g>
		</>}
	</svg>
);

/** Batch 19 (design/batch-19/safety-section-contract.md): "Safety" before the add-ons, in the option's order: icon, name,
 *  price ("Free" at 0), "up to N", and − N + (up to the item's limit). Chosen ones are receipt lines, paid like add-ons. */
function Safety({ draft, product, errors, disabled, onChange }: { draft: Draft; product: Product; errors: Errors; disabled: boolean; onChange: (kind: string, n: number) => void }) {
	const list = safetyOf(draft, product);
	if (!list.length) return null;
	const money = moneyFmt(product.currency);
	return (
		<section className={`sec-b${errors.safety ? ' has-err' : ''}`} id="s-safety" data-field="safety">
			<h2>{T.safetyT}</h2>
			<p className="sub">{T.safetyS}</p>
			<div className="adds safe" role="group" aria-label={T.safetyT}>
				{list.map((x) => {
					const n = Math.max(0, Math.min(x.maxQuantity, Math.floor(Number(draft.safety?.[x.kind]) || 0)));
					return (
						<div key={x.kind} className={`add sfy${n ? ' on' : ''}`}>
							<span className="add-i" aria-hidden><SafetyIcon kind={x.kind} /></span>
							<span className="two grow">
								<b className="ell" title={x.name}>{x.name}</b>
								<small>{x.price > 0 ? T.safetyEach(money(x.price)) : T.free} · {T.safetyUpTo(x.maxQuantity)}</small>
							</span>
							<span className="cnt sm">
								<button type="button" className="cb" disabled={disabled || n <= 0} aria-label={T.fewer(x.name)} onClick={() => onChange(x.kind, n - 1)}><Ic n="Minus" v="Linear" size={12.5} /></button>
								<b className="num" aria-live="polite">{n}</b>
								<button type="button" className="cb plus" disabled={disabled || n >= x.maxQuantity} aria-label={T.more(x.name)} onClick={() => onChange(x.kind, n + 1)}><Ic n="Add" v="Linear" size={12.5} /></button>
							</span>
							<span className="num add-p">{n ? (x.price > 0 ? money(Math.round(x.price * n * 100) / 100) : T.free) : x.price > 0 ? money(x.price) : T.free}</span>
						</div>
					);
				})}
			</div>
			{errors.safety && <span className="ferr" role="alert"><Ic n="Danger" size={11.5} />{errors.safety}</span>}
		</section>
	);
}

/** The guide languages' flags, as the back office (GUIDE_LANGUAGES, country-flag-icons 3x2): Arabic = Morocco;
 *  "other" = a globe with the back office's free text. */
const GUIDE_FLAG: Record<string, string> = { en: 'GB', fr: 'FR', es: 'ES', it: 'IT', ar: 'MA' };

/** Owner, 25 Dec (design/local-guide FINAL2): the guide section between Safety and "Enhance your experience".
 *  Owner, 30 Dec (design/multiple-guides): ONE guide = the live switch row (its name, else its type; the type under a
 *  name; its extra; "Speaks English" for one language, else the language tiles when on). TWO or more = pick one, as
 *  the car rows (no lines, a 4u gap, rounded rows, the whole row clicks, one native radio group): "No guide" first
 *  when none is included, else the first included guide is chosen (another guide, never none); the chosen guide's
 *  language tiles open inside its row; more than 4: "Show all N guides". No guide on the option: nothing. */
function GuideSection({ draft, product, errors, disabled, onPick, onLangs }: { draft: Draft; product: Product; errors: Errors; disabled: boolean;
	onPick: (g: OptionGuide | null) => void; onLangs: (codes: string[]) => void }) {
	const [all, setAll] = useState(false);
	const gs = guidesOf(draft, product);
	if (!gs.length) return null;
	const money = moneyFmt(product.currency);
	const chosen = guideOf(draft, product);
	const picked = guideLangsOf(draft, product);
	const langName = (l: { code: string; label: string }) => (l.code === 'other' ? l.label : T.guideLangName(l.code));
	const title = (g: OptionGuide) => g.name || T.guideT(g.type);
	const flag = (l: { code: string }) => (GUIDE_FLAG[l.code] ? <Flag key={l.code} iso={GUIDE_FLAG[l.code]} /> : <span key={l.code} className="gd-globe" aria-hidden><Ic n="Global" size={12.5} v="Linear" /></span>);
	// The extra: a small sparkle (a four-point star), then the text, cut with … (all of it in the tooltip).
	const extra = (g: OptionGuide) => g.extra && <small className="gd-x ell" title={g.extra}><svg className="gd-sp" viewBox="0 0 12 12" aria-hidden><path d="M6 .8c.4 2.6 1.6 3.8 4.2 4.2v.2C7.6 5.6 6.4 6.8 6 9.4h-.1C5.6 6.8 4.4 5.6 1.8 5.2V5C4.4 4.6 5.6 3.4 5.9.8z" fill="currentColor" /><path d="M10 8.2c.15.9.55 1.3 1.45 1.45v.1c-.9.15-1.3.55-1.45 1.45h-.05c-.15-.9-.55-1.3-1.45-1.45v-.1c.9-.15 1.3-.55 1.45-1.45z" fill="currentColor" /></svg>{g.extra}</small>;
	const langLine = (g: OptionGuide) => (g.languages.length === 1
		? <small className="gd-l">{flag(g.languages[0])}{T.guideSpeaks(langName(g.languages[0]))}</small>
		: <small className="gd-l" title={g.languages.map(langName).join(' · ')}>
			<span className="gd-fl">{g.languages.slice(0, 3).map(flag)}{g.languages.length > 3 && <i className="gd-more-n">+{g.languages.length - 3}</i>}</span>
			<span className="ell">{g.languages.map(langName).join(' · ')}</span>
		</small>);
	const price = (g: OptionGuide) => (g.included
		? <span className="gd-inc"><Ic n="TickCircle" size={12.5} v="Bold" />{T.guideIncluded}</span>
		: <span className="gd-p"><b className="num">{money(g.price ?? 0)}</b><small>{T.guidePerBooking}</small></span>);
	// The language tiles of the chosen guide (2+ languages): one language, as radios with arrow keys.
	const tiles = (g: OptionGuide) => {
		const cur = Math.max(0, g.languages.findIndex((l) => l.code === picked[0]?.code));
		const pick = (code: string) => { if (picked[0]?.code !== code) onLangs([code]); };
		const onKey = (e: ReactKeyEvent<HTMLDivElement>) => {
			const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
			if (!d || disabled) return;
			e.preventDefault();
			const rtl = document.documentElement.dir === 'rtl' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft');
			const n = g.languages.length, i = (cur + (rtl ? -d : d) + n) % n;
			pick(g.languages[i].code);
			(e.currentTarget.children[i] as HTMLElement | undefined)?.focus();
		};
		return (
			<>
				<div className="gd-h"><b id="gd-h">{T.guideLangsT}</b><span className="gd-hint"><Ic n="InfoCircle" size={12.5} v="Bold" />{T.guidePick}</span></div>
				<div className="gd-tiles" role="radiogroup" aria-labelledby="gd-h" onKeyDown={onKey}>
					{g.languages.map((l, i) => {
						const sel = picked[0]?.code === l.code;
						return (
							<button type="button" key={l.code} role="radio" aria-checked={sel} tabIndex={i === cur ? 0 : -1} disabled={disabled} className={`gd-t${sel ? ' on' : ''}`} onClick={() => pick(l.code)}>
								{flag(l)}
								<span className="gd-n ell">{langName(l)}</span>
								<span className={`gd-rd${sel ? ' on' : ''}`} aria-hidden /> {/* owner, 30 Dec: one language = the form's round radio */}
							</button>
						);
					})}
				</div>
			</>
		);
	};
	const err = <>{errors.guide && <span className="ferr" role="alert"><Ic n="Danger" size={11.5} />{errors.guide}</span>}{draft.guideGone && <Notice n={{ t: T.guideGoneT, p: T.guideGoneP }} />}</>;

	if (gs.length === 1) {
		const g = gs[0];
		const on = !!chosen;
		const names = picked.map(langName).join(', ');
		return (
			<section className={`sec-b gd-sec${errors.guide ? ' has-err' : ''}`} id="s-guide" data-field="guide">
				<h2>{g.included ? T.guideSecTIncl : T.guideSecT}</h2>
				<label className={`add gd-row${on ? ' on' : ''}${g.included ? ' req' : ''}`}>
					<span className="add-i" aria-hidden><Ic n="GuideFlag" size={16} /></span>
					<span className="two grow">
						<b className="ell" title={title(g)}>{title(g)}</b>
						<small>{g.name ? T.guideT(g.type) : g.included ? T.guideSubIncl : on ? T.guideSubOn : T.guideSubOff}</small>
						{g.languages.length > 0 && langLine(g)}
						{extra(g)}
					</span>
					{g.included ? <>{price(g)}<span className="gd-lock" aria-hidden><Ic n="Lock1" size={12.5} /></span></> : price(g)}
					<input type="checkbox" role="switch" className="sr-only" checked={on} disabled={disabled} aria-disabled={g.included || undefined}
						aria-label={title(g)} onChange={(e) => { if (!g.included) onPick(e.target.checked ? g : null); }} />
					<span className={`sw${on ? ' on' : ''}`} aria-hidden><span /></span>
				</label>
				{on && g.languages.length > 1 && (
					<div className="gd-body">
						{tiles(g)}
						<div className="gd-f">
							{picked.length > 0 && <span className="gd-ok"><Ic n="TickCircle" size={13.5} v="Bold" />{g.included ? T.guideYours(names) : T.guideAdded(names)}</span>}
							{!g.included && picked.length > 0 && <b className="num gd-plus">+{money(g.price ?? 0)}</b>}
						</div>
					</div>
				)}
				{err}
			</section>
		);
	}

	const incl = gs.some((g) => g.included);
	// More than 4 guides: the first 4 (and the chosen one) until "Show all".
	const shown = all || gs.length <= 4 ? gs : gs.filter((g, i) => i < 4 || g === chosen);
	const row = (g: OptionGuide | null) => {
		// "No guide" is chosen only when the client picked it ("" ), never because nothing is chosen yet.
		const on = g ? g === chosen : draft.guideId === '';
		const key = g?.id ?? (g ? `g${gs.indexOf(g)}` : 'none');
		return (
			<div key={key} className={`gd-opt${on ? ' on' : ''}`}>
				<label className="gd-oa">
					<input type="radio" className="sr-only" name="guide-pick" value={key} checked={on} disabled={disabled} onChange={() => onPick(g)} />
					<span className="gd-ti" aria-hidden>{g ? <Ic n="GuideFlag" size={17} /> : <Ic n="Minus" size={15} v="Linear" />}</span>
					<span className="gd-tx">
						<b className="gd-nm ell" title={g ? title(g) : undefined}>{g ? title(g) : T.guideNone}</b>
						{!g && <small>{T.guideNoneSub}</small>}
						{g?.name && <small>{T.guideT(g.type)}</small>}
						{g && g.languages.length > 0 && langLine(g)}
						{g && extra(g)}
					</span>
					{g ? price(g) : <span className="gd-p gd-dash" aria-hidden>—</span>}
					<span className={`gd-rd gd-ord${on ? ' on' : ''}`} aria-hidden />
				</label>
				{on && g && g.languages.length > 1 && <div className="gd-body gd-in">{tiles(g)}</div>}
			</div>
		);
	};
	return (
		<section className={`sec-b gd-sec${errors.guide ? ' has-err' : ''}`} id="s-guide" data-field="guide">
			<h2>{incl ? T.guideSecTIncl : T.guideSecT}</h2>
			<p className="sub">{T.guideSubPick}</p>
			<div className="gd-list" role="radiogroup" aria-label={incl ? T.guideSecTIncl : T.guideSecT}>
				{!incl && row(null)}
				{shown.map(row)}
			</div>
			{shown.length < gs.length && (
				<button type="button" className="gd-all" onClick={() => setAll(true)}>{T.guideShowAll(gs.length)}<Ic n="ArrowDown2" size={13} v="Linear" /></button>
			)}
			{err}
		</section>
	);
}

/** The add-on's perk type → its icon, the same as the back office (product-perks TYPE_ICON, Iconsax Bulk). */
const PERK_ICON: Record<string, IconName> = { food_drinks: 'Coffee', accommodation: 'Building', transport: 'Car', experience: 'MagicStar', fees: 'Ticket', other: 'AddSquare' };

/** Batch 12 (design/batch-12/PLAN.md §2-3): "Experience add-ons" of the chosen option. A paid one is a plain row
 *  with a switch on the right (owner, 17 Dec); a required one is switched on and locked, with a small "Required" tag. Included ones are part of the
 *  trip (the option card lists them), so they are not shown here. */
function AddOns({ draft, product, disabled, onToggle }: { draft: Draft; product: Product; disabled: boolean; onToggle: (id: string, on: boolean) => void }) {
	const list = addOnsOf(product, draft.optionId).filter((a) => a.pricing !== 'included');
	// Owner, 25 Dec: the option's guide has its own section (GuideSection), no longer a row here.
	if (!list.length) return null;
	const money = moneyFmt(product.currency);
	return (
		<section className="sec-b" id="s-addons">
			<h2>{T.addOnsTitle}</h2>
			<p className="sub">{T.addOnsS}</p>
			<div className="adds" role="group" aria-label={T.addOnsT}>
				{list.map((a) => {
					const on = a.required || draft.addOns.includes(a.id);
					const each = a.peoplePrices ? T.addOnByType : a.price === null ? '' : a.pricing === 'perPerson' ? T.addOnPerPerson(money(a.price)) : T.addOnPerGroup(money(a.price));
					return (
						<label key={a.id} className={`add${on ? ' on' : ''}${a.required ? ' req' : ''}`}>
							<span className="add-i" aria-hidden><Ic n={PERK_ICON[a.type ?? 'other'] ?? 'AddSquare'} size={16} /></span>
							<span className="two grow">
								<b className="ell" title={a.name}>{a.name}</b>
								<small>{each}{a.required && <span className="req-n" id={`req-${a.id}`}><Ic n="Lock1" size={11} />{T.addOnRequired}</span>}</small>
							</span>
							<span className="num add-p">{money(addOnAmount(a, draft))}</span>
							<input type="checkbox" role="switch" className="sr-only" checked={on} disabled={disabled || a.required} aria-describedby={a.required ? `req-${a.id}` : undefined}
								onChange={(e) => onToggle(a.id, e.target.checked)} />
							<span className={`sw${on ? ' on' : ''}`} aria-hidden><span /></span>
						</label>
					);
				})}
			</div>
		</section>
	);
}

/** The summary card: the original card, with the receipt SHAPE (torn top and bottom, 2 notches; owner 9 Dec 2026).
 *  The header shows the product's main image (product.imageUrl), else a tint, with the name on it.
 *  Batch 12: steps 1-2 end with "Next"; on step 3, "Edit" next to the step-1 part and the step-2 part opens those
 *  fields in a sheet (no going back), and a lower day price shows the old total struck through. */
export function Summary({ product, brand, draft, day, loading, sending, failed, onSend, inSheet, pay, stepNo = 3, onNext, onEdit, skip2, blocked, tickets, promo, onlinePay, guideFlag = true }: {
	/** Owner, 31 Dec: formSettings.guideFlagOnReceipt (the guide language's flag on the receipt). */
	guideFlag?: boolean;
	product: Product; brand: Brand; draft: Draft; day: DayAvailability | null; loading?: boolean; sending?: boolean; failed?: SendNotice; onSend?: () => void; inSheet?: boolean; pay?: PayInfo | null;
	stepNo?: StepNo; onNext?: () => void; onEdit?: (k: EditKind) => void; skip2?: boolean; blocked?: boolean;
	/** Owner, 23 Dec: steps 1–2 (desktop): the people are chosen here (the Tickets block with − N +). */
	tickets?: Pick<StepFieldProps, 'up' | 'touch' | 'errors' | 'settings' | 'dis'> | null;
	/** Batch 17: the promo code (desktop receipt and the phone sheet). */
	promo?: PromoUi | null;
	/** Owner, 23 Dec: online payment is on for this product (no total yet: "Choose an option…", not the driver line). */
	onlinePay?: boolean;
}) {
	const money = moneyFmt(product.currency);
	const est = loading ? null : estimateTotal(draft, product, day);
	const base = loading ? null : estimateTotal(draft, product, null);
	const lines = loading ? [] : priceLines(product, draft, day, guideFlag);
	const edit = stepNo === 3 && onEdit && !loading;
	// Batch 17: the applied promo: what it takes off the total, and its line among the receipt's lines.
	const off = est !== null && draft.promo ? promoOff(est, draft.promo) : 0;
	const promoLine = promo?.promo && est !== null ? <PromoLine promo={promo.promo} off={off} money={money} onRemove={promo.onRemove} disabled={promo.disabled} /> : null;
	return (
		<div className={`rshape${inSheet ? ' in-sheet' : ''}${loading ? ' loadf' : ''}`}>
			<aside className="sum" aria-label={T.summary}>
				{!inSheet && <div className={`sum-img${product.imageUrl ? ' photo' : ''}`}><Photo product={product} /><b className="sum-n" title={product.name}>{product.name}</b></div>}
				<div className="sum-b">
					<div className="sum-when"><DateTile date={draft.date} /><WhenLines product={product} draft={draft} day={day} />
						{edit && <button type="button" className="sum-edit" onClick={() => onEdit('when')} aria-label={T.editWhen}><Ic n="Edit2" size={12.5} />{T.edit}</button>}
					</div>
					{tickets && !inSheet && stepNo < 3 && !loading ? <TicketsBox draft={draft} product={product} day={day} {...tickets} extra={promoLine} cars={stepNo >= 2} /> : lines.length > 0 && (
						<div className="lines">
							{edit && <div className="lines-h"><b>{T.secTickets}</b><button type="button" className="sum-edit" onClick={() => onEdit('tickets')} aria-label={T.editTickets}><Ic n="Edit2" size={12.5} />{T.edit}</button></div>}
							{lines.map((l) => <div key={l.k} className="ln" data-k={l.k}><LineText l={l} /><span className="num">{l.sum ?? '—'}</span></div>)}
							{promoLine}
						</div>
					)}
					{promo && !promo.promo && !loading && <PromoField ui={promo} money={money} total={est} />}
					<div className="tot"><span>{T.estTotal}</span><b className="num">{off > 0 && est !== null ? <><s>{money(base !== null && base > est ? base : est)}</s><bdi>{money(afterPromo(est, draft.promo))}</bdi></> : <>{est !== null && base !== null && base > est && <s>{money(base)}</s>}{est !== null ? money(est) : '—'}</>}</b></div>
					{/* Owner, 24 Dec: the lower day price right under the estimated total. */}
					{!loading && <Perks product={product} draft={draft} day={day} part="low" />}
					<small className="tot-n">{loading ? '\u2800\u2800\u2800\u2800\u2800 '.repeat(9).trim() : pay && pay.choice ? T.paySum(money(pay.now), pay.full - pay.now > 0 ? money(Math.round((pay.full - pay.now) * 100) / 100) : null) : pay ? null /* no amount picked yet: nothing to say here (the message is under the amounts) */ : onlinePay ? (!optionOf(draft, product) ? T.payChooseFirst : vehicleRule(draft, product) && !chosenVehicle(draft, product, day) ? T.payChooseCar : null /* owner, 31 Dec: an option is chosen: say what's missing, or nothing */) : T.sumNote}</small>
					{!inSheet && failed && stepNo === 3 && <Notice n={failed} />}
					{!inSheet && draft.guideGone && <Notice n={{ t: T.guideGoneT, p: T.guideGoneP }} />}
					{!inSheet && stepNo < 3 && onNext && <button type="button" className="btn-main" disabled={loading} onClick={onNext}><span className="bt">{T.nextTo(T.steps[stepNo === 1 && skip2 ? 2 : stepNo])}</span><span className="bt bt-alt">{T.next}</span><Ic n="ArrowRight2" size={14.5} /></button>}
					{!inSheet && stepNo === 3 && onSend && <SendButton sending={!!sending} disabled={loading || blocked} onSend={onSend} pay={pay} />}
					{/* Owner, 24 Dec: free cancellation always under the Pay button again, left (as before). */}
					{!loading && <Perks product={product} draft={draft} day={day} part="free" />}
					{!inSheet && <Legal brand={brand} />}
				</div>
			</aside>
		</div>
	);
}

/** Batch 12: what the receipt's "Edit" opens. */
export type EditKind = 'when' | 'tickets';

/** Batch 12: "Edit" from the receipt (step 3): the step-1 or step-2 fields in a sheet (bottom sheet on phone,
 *  a dialog on desktop), on a copy of the draft; "Save" keeps it (the price and total follow), "Cancel" drops it. */
export function EditSheet({ kind, draft, onSave, onClose, product, settings, months, onMonth, look, win, dayFor }: {
	kind: EditKind; draft: Draft; onSave: (d: Draft) => void; onClose: () => void; product: Product; settings: FormSettings;
	months: Record<string, MonthState>; onMonth: (m: string) => void; look: DayLookup; win: { min: Date; minDay: Date; max: Date };
	dayFor: (date: string) => DayAvailability | null;
}) {
	const [tmp, setTmp] = useState(draft);
	const [tried, setTried] = useState(false);
	const [cal, setCal] = useState(false);
	const day = dayFor(tmp.date);
	const all = validate(tmp, settings, product, day);
	const mine = Object.fromEntries(Object.entries(all).filter(([k]) => (kind === 'when' ? STEP_FIELDS[1] : ['tickets', ...STEP_FIELDS[2]]).includes(k as FieldKey))) as Errors;
	const errors = tried ? mine : {};
	const money = moneyFmt(product.currency);
	const est = estimateTotal(tmp, product, day);
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const back = document.activeElement as HTMLElement | null;
		box.current?.focus();
		const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !cal) onClose(); };
		document.addEventListener('keydown', k);
		const unlock = lockScroll(); // the scroll bar stays: no content shift (owner, 22 Dec)
		return () => { document.removeEventListener('keydown', k); unlock(); back?.focus?.({ preventScroll: true }); };
	}, [cal]); // eslint-disable-line react-hooks/exhaustive-deps
	const up = (p: Partial<Draft>) => setTmp((d) => ({ ...d, ...p }));
	const save = () => { setTried(true); if (Object.keys(mine).length) return; onSave(tmp); };
	const fp = { draft: tmp, up, touch: () => {}, errors, product, settings, day, months, onMonth, look, win, stripStart: stripStartFor(tmp.date, win.minDay), dis: false, onMore: () => setCal(true) };
	return (
		<>
			<div className="scrim" onClick={onClose} />
			<div className="sheet edit-sheet" role="dialog" aria-modal="true" aria-label={kind === 'when' ? T.editWhen : T.editTickets} ref={box} tabIndex={-1}>
				<span className="grab" aria-hidden />
				<div className="sheet-h"><h3>{kind === 'when' ? T.editWhen : T.editTickets}</h3><button type="button" className="x" onClick={onClose} aria-label={T.close}><Ic n="CloseCircle" size={20} /></button></div>
				<div className="edit-b">{kind === 'when' ? <WhenFields {...fp} /> : <><GroupSize {...fp} /><PeopleRows {...fp} /><ExtraFields {...fp} /></>}</div>
				<div className="edit-f">
					<span className="two"><small>{T.estTotal}</small><b className="num">{est !== null ? <>{tmp.promo && promoOff(est, tmp.promo) > 0 && <s>{money(est)}</s>}<bdi>{money(afterPromo(est, tmp.promo))}</bdi></> : '—'}</b></span>
					<button type="button" className="btn-ghost2" onClick={onClose}>{T.cancel}</button>
					<button type="button" className="btn-main" onClick={save}><span className="bt">{T.save}</span></button>
				</div>
			</div>
			{cal && (
				<CalendarModal value={tmp.date} look={look} win={win} months={months} onMonth={onMonth} money={money} onClose={() => setCal(false)}
					onPick={(v) => { up({ date: v }); setCal(false); }} note={T.calNote(leadLabel(product, tmp.optionId), product.currency)} />
			)}
		</>
	);
}

/** Batch 12: the stepper at the top (centred): numbered dots joined by a line. The line after the current step
 *  fills as its required fields are filled; a done step shows a check and can be opened again. */
export function Stepper({ step, progress, onGo, compact, skip2 }: { step: StepNo; progress: number; onGo: (n: StepNo) => void; compact?: boolean; skip2?: boolean }) {
	return (
		// Owner, 26 Dec (Art direction's option 1): numbered dots; the label only on the current step; a done step is a
		// check (click = back to it), a next step its number. The same on desktop and phone (under the header there).
		<ol className={`s1${compact ? ' compact' : ''}`} aria-label={T.stepsLabel}>
			{T.steps.map((label, i) => {
				const n = (i + 1) as StepNo;
				const done = n < step, on = n === step;
				return (
					<li key={label} className={`s1-i${done ? ' is-done' : ''}${on ? ' is-on' : ''}`}>
						{i > 0 && <span className={`s1-ln${n <= step ? ' is-done' : ''}`} aria-hidden />}
						<button type="button" className="s1-b" disabled={!done || (n === 2 && skip2)} onClick={() => onGo(n)} aria-current={on ? 'step' : undefined} title={label}>
							<span className="s1-d" aria-hidden>{done ? <svg viewBox="0 0 16 16" width="12" height="12"><path d="M3.5 8.4l2.9 2.9 6.1-6.3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg> : n}</span>
							{on ? <b className="s1-l">{label}</b> : <span className="sr-only">{label}</span>}
							<span className="sr-only">{done ? `, ${T.stepDone}` : on ? `, ${T.stepNow(Math.round(progress * 100))}` : ''}</span>
						</button>
					</li>
				);
			})}
		</ol>
	);
}

/** Phone: the product image (else a tint) with the summary card floating on it. */
export function PhoneHero({ product, draft, loading }: { product: Product; draft: Draft; loading?: boolean }) {
	return (
		<div className={`ph-hero${loading ? ' loadf' : ''}`}>
			<span className="ph-tint" aria-hidden><Photo product={product} /></span>
			<div className="ph-sumcard">
				<b className="ell2" title={product.name}>{product.name}</b>
				<div className="sum-when"><DateTile date={draft.date} /><WhenLines product={product} draft={draft} short /></div>
				<FreeLine product={product} draft={draft} short />
			</div>
		</div>
	);
}

/** Phone: the sticky bottom bar (total, "View details", Send) and the details sheet. */
export function PhoneBar({ product, brand, draft, day, loading, sending, onSend, pay, blocked, stepNo = 3, onNext, onEdit, hold, promo, onlinePay, guideFlag = true }: {
	guideFlag?: boolean;
	product: Product; brand: Brand; draft: Draft; day: DayAvailability | null; loading?: boolean; sending: boolean; onSend: () => void; pay?: PayInfo | null; blocked?: boolean;
	stepNo?: StepNo; onNext?: () => void; onEdit?: (k: EditKind) => void;
	/** Batch 16: the spot hold line (up = its popover opens upward). */
	hold?: (up: boolean) => ReactNode;
	/** Batch 17: the promo code lives in the "Your booking" sheet on phone. */
	promo?: PromoUi | null;
	onlinePay?: boolean;
}) {
	const [sheet, setSheet] = useState(false);
	const est = loading ? null : estimateTotal(draft, product, day);
	useEffect(() => {
		if (!sheet) return;
		const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheet(false); };
		document.addEventListener('keydown', k);
		const unlock = lockScroll();
		return () => { document.removeEventListener('keydown', k); unlock(); };
	}, [sheet]);
	return (
		<>
			<div className="pbar">
				{hold?.(true)}
				<span className="two">
					{/* Batch 17: after the promo, the old total struck above the new one (f23). */}
					<b className="num">{est !== null ? <>{draft.promo && promoOff(est, draft.promo) > 0 && <s>{moneyFmt(product.currency)(est)}</s>}<bdi>{moneyFmt(product.currency)(afterPromo(est, draft.promo))}</bdi></> : '—'}</b>
					<button type="button" className="vd" onClick={() => setSheet(true)} disabled={loading} aria-haspopup="dialog">{T.viewDetails}<Ic n="ArrowUp2" size={11.5} /></button>
				</span>
				{stepNo < 3 && onNext ? <button type="button" className="btn-main" disabled={loading} onClick={onNext}><span className="bt">{T.next}</span><Ic n="ArrowRight2" size={14.5} /></button>
					: <SendButton sending={sending} disabled={loading || blocked} onSend={onSend} short pay={pay} />}
			</div>
			{sheet && (
				<>
					<div className="scrim" onClick={() => setSheet(false)} />
					<div className="sheet" role="dialog" aria-modal="true" aria-label={T.yourBooking}>
						<span className="grab" aria-hidden />
						<div className="sheet-h"><h3>{T.yourBooking}</h3><button type="button" className="x" onClick={() => setSheet(false)} aria-label={T.close} autoFocus><Ic n="CloseCircle" size={20} /></button></div>
						{hold?.(false)}
						<Summary product={product} brand={brand} draft={draft} day={day} inSheet guideFlag={guideFlag} pay={pay} stepNo={stepNo} onEdit={onEdit ? (k) => { setSheet(false); onEdit(k); } : undefined} promo={promo} onlinePay={onlinePay} />
					</div>
				</>
			)}
		</>
	);
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`d-card ${className}`}>{children}</div>;
export { DateTile, WhenLines };
