// The one-page form, v3 "Headout style" (design/booking-form/v3-headout-style, owner approved 9 Dec 2026):
// product header with trust lines, the sections (date strip, time, option, tickets, your details, payment, send),
// the summary card with the receipt shape (sticky on desktop), the phone hero card, bottom bar and details sheet.
import { useEffect, useState, type ReactNode } from 'react';
import { BOOKING_CONFIG } from '../../config/booking';
import { LANGUAGE_FLAGS, LANGUAGE_NAMES, T } from '../../config/copy';
import { fromKey, longDate } from '../../lib/dates';
import type { Brand, DayAvailability, FormSettings, PayChoice, PeopleType, Product } from '../../lib/types';
import { Ic } from './Icon';
import { countedTickets, estimateTotal, freeUntil, leadType, maxSeats, optionOf, peopleWord, ticketTotal, unitPrice, dayLead, type Draft, type Errors, type FieldKey } from './model';
import { CalendarModal, CountrySelect, DateStrip, ListSelect, TimeChips, type DayLookup, type MonthState } from './Pickers';
import { Field, Flag, TextInput } from './ui';

type Set = (fn: (d: Draft) => Draft) => void;

/** Money as the API gives it ("€27", "€27.50"). The server sets the real price. */
export const moneyFmt = (currency: string) => {
	// "€20" for whole amounts, "€16.50" otherwise.
	const make = (d: number) => { try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d }); } catch { return new Intl.NumberFormat('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }); } };
	const whole = make(0), cents = make(2);
	return (n: number) => (Number.isInteger(Math.round(n * 100) / 100) ? whole : cents).format(n);
};

const cap = (s: string) => s.replace(/^(\d+ )(\p{L})/u, (_, n: string, c: string) => n + c.toUpperCase());
const peopleLine = (d: Draft, product: Product) => product.peopleTypes.filter((p) => d.tickets[p.code]).map((p) => peopleWord(d.tickets[p.code], p.label)).join(', ');
const duration = (product: Product, d: Draft) => { const m = optionOf(d, product)?.durationMinutes; return m ? T.hours(m) : null; };

export function ProductHeader({ product, loading, payOnline }: { product: Product; loading?: boolean; payOnline?: boolean }) {
	const crumb = [product.category?.name, product.subCategory?.name].filter(Boolean).join(' · ');
	const h = product.freeCancellationHours;
	const trust: [string, string, string][] = [
		...(h ? [['ShieldTick', T.trustCancelT, T.trustCancelS(h)] as [string, string, string]] : []),
		payOnline ? ['Lock1', T.trustPayOnT, T.trustPayOnS] : ['Wallet2', T.trustPayT, T.trustPayS],
		['Messages3', T.trustReplyT, T.trustReplyS],
	];
	return (
		<div className={`ph1${loading ? ' loadf' : ''}`}>
			{crumb && <span className="crumb">{crumb}</span>}
			<h1 title={product.name}>{product.name}</h1>
			<div className="trust">
				{trust.map(([ic, t, s]) => <span key={t} className="tr"><span className="tr-i"><Ic n={ic} size={18} /></span><span className="two"><b>{t}</b><small>{s}</small></span></span>)}
			</div>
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
	const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', o).format(d).toUpperCase();
	return <span className="dtile"><small>{f({ weekday: 'short' })}</small><b className="num">{d.getDate()}</b><small>{f({ month: 'short' })}</small></span>;
}

function TicketRow({ type, value, price, old, canAdd, onChange, disabled }: {
	type: PeopleType; value: number; price: string | null; old: string | null; canAdd: boolean; onChange: (v: number) => void; disabled?: boolean;
}) {
	const age = T.ageRange(type.minAge, type.maxAge);
	const label = type.label;
	return (
		<div className="tkr" data-k={type.code}>
			<span className="two"><b>{label}</b><small>{age}{!type.countsInSeats && <>{age && ' · '}{T.notCounted}</>}</small></span>
			<span className="cnt">
				<button type="button" className="cb" disabled={disabled || value <= type.minCount} aria-label={T.fewer(label)} onClick={() => onChange(value - 1)}><Ic n="Minus" v="Linear" size={16} /></button>
				<b className="num" aria-live="polite">{value}</b>
				<button type="button" className="cb plus" disabled={disabled || !canAdd} aria-label={T.more(label)} onClick={() => onChange(value + 1)}><Ic n="Add" v="Linear" size={16} /></button>
			</span>
			<span className="tkp num">{price === null ? <span className="muted">{T.priceLater}</span> : <>{old && <s>{old}</s>}{price}</>}</span>
		</div>
	);
}

/** The box above Send when a send did not go through (connection, server, too many requests). */
export type SendNotice = { t: string; p: string } | null;
const Notice = ({ n }: { n: NonNullable<SendNotice> }) => <p className="alert sm" role="alert"><Ic n="Danger" size={18} /><span><b>{n.t}</b> {n.p}</span></p>;

const Legal = ({ brand, request }: { brand: Brand; request?: boolean }) => (
	<small className="legal">
		{T.legal1}<a href={BOOKING_CONFIG.termsUrl}>{T.legalTerms}</a>{T.legalAnd}<a href={BOOKING_CONFIG.privacyUrl}>{T.legalPrivacy}</a>{T.legalOf(brand.name)}{request && T.legalRequest}
	</small>
);

/** Batch 11: online payment for this booking (null = "Send request", as before). `now` = the amount of `choice`. */
export type PayInfo = { deposit: number; full: number; fullOk: boolean; choice: PayChoice; now: number; minutes: number; currency: string };

const SendButton = ({ sending, disabled, onSend, short, className = '', pay }: { sending: boolean; disabled?: boolean; onSend: () => void; short?: boolean; className?: string; pay?: PayInfo | null }) => (
	<button type="button" className={`btn-main ${className}`} disabled={sending || disabled} onClick={onSend}>
		{sending ? <><span className="spin" aria-hidden />{pay ? T.payOpening : T.sending}</>
			: pay ? <>{!short && <Ic n="Lock1" size={18} />}{T.payBtn(moneyFmt(pay.currency)(pay.now))}</>
			: <>{!short && <Ic n="Send2" size={18} />}{short ? T.sendShort : T.send}</>}
	</button>
);

/** Batch 11: the "Pay now" block (Deposit / Full choice, or one line), the hold time, and "Payment cancelled". */
function PaySection({ pay, onChoice, cancelled }: { pay: PayInfo; onChoice: (c: PayChoice) => void; cancelled: boolean }) {
	const money = moneyFmt(pay.currency);
	const rest = (amt: number) => Math.round((pay.full - amt) * 100) / 100;
	return (
		<section className="sec-b" id="s-pay">
			{cancelled && (
				<p className="pay-back" role="status"><Ic n="InfoCircle" size={20} /><span><b>{T.payBackT}</b> {T.payBackP}</span></p>
			)}
			<h2>{T.payT}</h2>
			<small className="note pay-s"><Ic n="Lock1" size={14} />{T.payS}</small>
			{pay.fullOk ? (
				<div className="paybox" role="radiogroup" aria-label={T.payT}>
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
					<span className="pr on"><Ic n="Wallet2" size={22} /><span className="two"><b>{T.payOne(money(pay.deposit), rest(pay.deposit) > 0 ? money(rest(pay.deposit)) : null)}</b><small>{T.payOneS}</small></span></span>
				</div>
			)}
			<small className="note"><Ic n="Clock" size={14} />{T.payHold(pay.minutes)}</small>
		</section>
	);
}

export interface ColumnProps {
	draft: Draft; set: Set; settings: FormSettings; product: Product; brand: Brand; day: DayAvailability | null;
	months: Record<string, MonthState>; onMonth: (month: string) => void; look: DayLookup; win: { min: Date; minDay: Date; max: Date }; stripStart: Date;
	errors: Errors; alertCount: number; touch: (k: FieldKey) => void; locked: boolean; loading?: boolean;
	ui?: { cal?: boolean; cc?: boolean }; honeypot: string; setHoneypot: (v: string) => void;
	sending: boolean; failed: SendNotice; onSend: () => void; helpWa: string | null;
	/** Batch 11 */
	pay?: PayInfo | null; onPayChoice?: (c: PayChoice) => void; payCancelled?: boolean;
}

/** The form: all sections in one column. */
export function FormColumn(props: ColumnProps) {
	const { draft, set, settings, product, brand, day, months, onMonth, look, win, stripStart, errors, alertCount, touch, locked, loading, ui, honeypot, setHoneypot, sending, failed, onSend, helpWa, pay, onPayChoice, payCancelled } = props;
	const dis = locked || loading;
	const up = (p: Partial<Draft>) => set((d) => ({ ...d, ...p }));
	const t = draft.tickets;
	const money = moneyFmt(product.currency);
	const max = maxSeats(product, settings);
	const canAdd = (p: PeopleType) => (t[p.code] ?? 0) < p.maxCount && (!p.countsInSeats || countedTickets(t, product) < max);
	const setTicket = (code: string, v: number) => { up({ tickets: { ...t, [code]: Math.max(0, v) } }); touch('tickets'); };
	const option = optionOf(draft, product);
	const lead = leadType(product);
	const [cal, setCal] = useState(false);
	useEffect(() => { if (ui?.cal) setCal(true); }, [ui?.cal]);
	const est = loading ? null : estimateTotal(draft, product, day);
	const emailsMatch = !errors.email && !errors.email2 && draft.email2.trim() !== '' && draft.email2.trim().toLowerCase() === draft.email.trim().toLowerCase() && /@.+\./.test(draft.email);
	const pickDate = (v: string) => { up({ date: v }); touch('date'); };

	return (
		<div className={`form${loading ? ' loadf' : ''}`} aria-busy={loading || undefined}>
			{alertCount > 0 && <p className="alert" role="alert"><Ic n="Danger" size={18} /><span><b>{T.checkN(alertCount)}</b> {T.keptAll}</span></p>}
			<fieldset disabled={dis}>
				{/* Anti-spam: hidden from people and screen readers; bots that fill every field fill this one. */}
				<div className="hp" aria-hidden="true">
					<label htmlFor="f-website">{T.honeypot}</label>
					<input id="f-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
				</div>

				<section className={`sec-b${errors.date ? ' has-err' : ''}`} id="s-date" data-field="date">
					<h2>{T.selectDate}</h2>
					<DateStrip value={draft.date} onChange={pickDate} look={look} start={stripStart} months={months} onMonth={onMonth} money={money} disabled={dis} onMore={() => setCal(true)} />
					{errors.date && <span className="ferr" role="alert"><Ic n="Danger" size={13} />{errors.date}</span>}
				</section>

				<section className={`sec-b${errors.time ? ' has-err' : ''}`} id="s-time" data-field="time">
					<h2>{T.selectTime}</h2>
					<TimeChips value={draft.time} times={option?.startTimes ?? []} date={draft.date} win={win} settings={settings} disabled={dis} onChange={(v) => { up({ time: v }); touch('time'); }} />
					{errors.time && <span className="ferr" role="alert"><Ic n="Danger" size={13} />{errors.time}</span>}
				</section>

				{product.options.length > 1 && (
					<section className={`sec-b${errors.option ? ' has-err' : ''}`} id="s-option" data-field="option">
						<h2>{T.chooseOption}</h2>
						<div className="opts" role="radiogroup" aria-label={T.chooseOption}>
							{product.options.map((o) => {
								const on = o.id === draft.optionId;
								const from = dayLead(product, o.id, day).price ?? o.prices[lead?.code ?? ''] ?? null;
								const list = o.included.length + o.notIncluded.length > 0;
								return (
									<label key={o.id} className={`ocard${on ? ' on' : ''}${list ? '' : ' one'}`}>
										<input type="radio" className="sr-only" name="option" value={o.id} checked={on} disabled={dis}
											onChange={() => { up({ optionId: o.id, time: o.startTimes.includes(draft.time) ? draft.time : '' }); touch('option'); }} />
										<span className="oc-l">
											<span className="oc-h"><span className={`radio${on ? ' on' : ''}`} /><b>{o.name}</b></span>
											{o.description && <span className="oc-d">{o.description}</span>}
											<span className="oc-m">
												{product.freeCancellationHours && <span className="free sm"><Ic n="ShieldTick" v="Bold" size={14} />{T.freeCancelShort}</span>}
												{o.durationMinutes && <span><Ic n="Clock" size={14} />{T.hours(o.durationMinutes)}</span>}
											</span>
											{from !== null && lead && <span className="oc-p"><small>{T.from}</small><b className="num">{money(from)}</b><small>{T.per(lead.label)}</small></span>}
										</span>
										{list && (
											<ul className="oc-inc" aria-label={T.included}>
												{o.included.map((x) => <li key={`i${x}`}><Ic n="TickCircle" size={15} className="ok" />{x}</li>)}
												{o.notIncluded.map((x) => <li key={`n${x}`} className="no"><Ic n="CloseCircle" size={15} /><span><span className="sr-only">{T.notIncluded}: </span>{x}</span></li>)}
											</ul>
										)}
									</label>
								);
							})}
						</div>
						{errors.option && <span className="ferr" role="alert"><Ic n="Danger" size={13} />{errors.option}</span>}
					</section>
				)}

				<section className="sec-b" id="s-tickets" data-field="tickets">
					<h2>{T.selectTickets}</h2>
					<div className={`tks${errors.tickets ? ' err' : ''}`} role="group" aria-label={T.secTickets}>
						{product.peopleTypes.map((p) => {
							const u = unitPrice(product, draft.optionId, p.code, day);
							const base = option?.prices[p.code] ?? null;
							return <TicketRow key={p.code} type={p} value={t[p.code] ?? 0} price={u === null ? null : u === 0 ? T.free : money(u)}
								old={u !== null && base !== null && u !== base && base > 0 ? money(base) : null} canAdd={canAdd(p)} disabled={dis} onChange={(v) => setTicket(p.code, v)} />;
						})}
					</div>
					{errors.tickets ? <span className="ferr" role="alert"><Ic n="Danger" size={13} />{errors.tickets}</span>
						: <small className="note"><Ic n="InfoCircle" size={14} />{T.pricesFor(draft.date ? longDate(draft.date) : null, max)}</small>}
				</section>

				<section className="sec-b" id="s-details">
					<h2>{T.secDetails}</h2>
					<p className="sub">{T.detailsSub}</p>
					<div className="grid">
						<Field id="f-name" label={T.fullName} name="fullName" note={T.fullNameNote} err={errors.fullName}>
							<TextInput id="f-name" value={draft.fullName} onChange={(v) => up({ fullName: v })} onBlur={() => touch('fullName')} placeholder={T.fullNamePh}
								err={!!errors.fullName} autoComplete="name" maxLength={80} describedBy={errors.fullName ? 'f-name-err' : 'f-name-note'} />
						</Field>
						<Field id="f-phone" label={T.phone} name="phone" err={errors.phone} note={T.phoneNote} className="has-drop">
							<div className={`in pre${errors.phone ? ' err' : ''}`}>
								<CountrySelect value={draft.phoneCountry} disabled={dis} startOpen={ui?.cc} onChange={(iso) => up({ phoneCountry: iso })} />
								<input id="f-phone" type="tel" inputMode="tel" value={draft.phone} onChange={(e) => up({ phone: e.target.value })} onBlur={() => touch('phone')}
									placeholder={T.phonePh} aria-invalid={!!errors.phone || undefined} autoComplete="tel-national" maxLength={20} aria-describedby={errors.phone ? 'f-phone-err' : 'f-phone-note'} />
							</div>
						</Field>
						<Field id="f-email" label={T.email} name="email" note={T.emailNote} err={errors.email}>
							<TextInput id="f-email" type="email" inputMode="email" value={draft.email} onChange={(v) => up({ email: v })} onBlur={() => touch('email')}
								placeholder={T.emailPh} err={!!errors.email} autoComplete="email" maxLength={120} describedBy={errors.email ? 'f-email-err' : 'f-email-note'} />
						</Field>
						<Field id="f-email2" label={T.email2} name="email2" note={T.email2Note} err={errors.email2}>
							<TextInput id="f-email2" type="email" inputMode="email" value={draft.email2} onChange={(v) => up({ email2: v })} onBlur={() => touch('email2')}
								err={!!errors.email2} autoComplete="off" maxLength={120} noPaste={!settings.allowPasteConfirmEmail}
								describedBy={errors.email2 ? 'f-email2-err' : 'f-email2-note'}
								right={emailsMatch ? <span className="ok" title={T.emailsMatch}><Ic n="TickCircle" v="Bold" size={18} /><span className="sr-only">{T.emailsMatch}</span></span> : undefined} />
						</Field>
						<Field id="f-lang" label={T.language} name="language" note={T.languageNote} err={errors.language}>
							<ListSelect id="f-lang" value={draft.language} heading={T.language} placeholder={T.language} disabled={dis} err={!!errors.language}
								options={settings.languages.map((l) => ({ value: l, label: LANGUAGE_NAMES[l] ?? l, left: LANGUAGE_FLAGS[l] ? <Flag iso={LANGUAGE_FLAGS[l]} /> : undefined }))}
								onChange={(v) => up({ language: v })} describedBy="f-lang-note" />
						</Field>
					</div>
				</section>

				{pay && onPayChoice && <PaySection pay={pay} onChoice={onPayChoice} cancelled={!!payCancelled} />}
				{!pay && payCancelled && <p className="pay-back" role="status"><Ic n="InfoCircle" size={20} /><span><b>{T.payBackT}</b> {T.payBackP}</span></p>}
				{/* "Card, online: coming soon" only while the server has no online payment (no Stripe or switched off). */}
				{!pay && BOOKING_CONFIG.paymentComingSoon && !settings.payment?.available && (
					<section className="sec-b" id="s-pay">
						<h2>{T.secPayment} <span className="soon"><Ic n="Clock" size={12} />{T.soon}</span></h2>
						<div className="paybox" role="radiogroup" aria-label={T.secPayment}>
							<span className="pr on" role="radio" aria-checked="true"><span className="radio on" /><span className="two"><b>{T.payDriver}</b><small>{T.payDriverS}</small></span><Ic n="Moneys" size={22} /></span>
							<span className="pr dis" role="radio" aria-checked="false" aria-disabled="true"><span className="radio" /><span className="two"><b>{T.cardOnline}</b><small>{T.soon}</small></span><Ic n="Card" size={22} /></span>
						</div>
						<small className="note"><Ic n="InfoCircle" size={14} />{T.payNoteV3}</small>
					</section>
				)}

				<section className="sec-b end" id="s-send">
					<div className="tot big"><span>{T.estTotal}</span><b className="num">{est !== null ? money(est) : '—'}</b></div>
					<Legal brand={brand} request={!pay} />
					{failed && <Notice n={failed} />}
					<SendButton sending={sending} disabled={loading} onSend={onSend} className="w desk-only" pay={pay} />
				</section>
			</fieldset>
			<Why brand={brand} product={product} settings={settings} helpWa={helpWa} className="phone-only" />
			{cal && !loading && (
				<CalendarModal value={draft.date} look={look} win={win} months={months} onMonth={onMonth} money={money} onClose={() => setCal(false)}
					onPick={(v) => { pickDate(v); setCal(false); }} note={T.calNote(lead?.label ?? T.adult, product.currency)} />
			)}
		</div>
	);
}

export function Why({ brand, product, settings, helpWa, className = '' }: { brand: Brand; product: Product; settings: FormSettings; helpWa: string | null; className?: string }) {
	const wa = helpWa ? `+${helpWa}` : null;
	const L: [string, string, string][] = [
		['Verify', T.whyTeamT, T.whyTeamS],
		['Messages3', T.whyReplyT, T.whyReplyS(wa)],
		['Star1', T.whyGroupT, T.whyGroupS(maxSeats(product, settings))],
	];
	return (
		<div className={`why ${className}`}>
			<b className="why-h">{T.whyT(brand.name)}</b>
			{L.map(([ic, t, s]) => <span key={t} className="why-r"><span className="tr-i"><Ic n={ic} size={17} /></span><span className="two"><b>{t}</b><small>{s}</small></span></span>)}
		</div>
	);
}

/** When lines: option, time · length, people, pickup. */
function WhenLines({ product, draft, short }: { product: Product; draft: Draft; short?: boolean }) {
	const option = optionOf(draft, product);
	const dur = duration(product, draft);
	const people = peopleLine(draft, product);
	const n = ticketTotal(draft.tickets);
	return (
		<ul className="ilines">
			{option && <li><Ic n="Map1" size={16} /><span className="ell" title={option.name}>{option.name}</span></li>}
			<li><Ic n="Clock" size={16} /><span className={draft.time ? '' : 'muted'}>{draft.time || T.noTime}{dur && ` · ${dur}`}</span></li>
			<li><Ic n="People" size={16} /><span className={`ell${n ? '' : ' muted'}`} title={people}>{n ? (short ? T.ticketsN(n) : people) : T.noTickets}</span></li>
			{!short && product.pickup.available && <li><Ic n="Location" size={16} /><span className="ell">{product.pickup.note ?? T.pickupLine}</span></li>}
		</ul>
	);
}

function FreeLine({ product, draft, short }: { product: Product; draft: Draft; short?: boolean }) {
	const h = product.freeCancellationHours;
	if (!h) return null;
	const until = freeUntil(draft, product);
	return <span className="free"><Ic n="ShieldTick" v="Bold" size={16} />{T.freeCancelShort} <span>{until ? T.until(short ? until.replace(/,.*$/, '') : until) : T.trustCancelS(h).toLowerCase()}</span></span>;
}

/** The summary card: the original card, with the receipt SHAPE (torn top and bottom, 2 notches; owner 9 Dec 2026).
 *  The header shows the product's main image (product.imageUrl), else a tint, with the name on it. */
export function Summary({ product, brand, draft, day, loading, sending, failed, onSend, inSheet, pay }: {
	product: Product; brand: Brand; draft: Draft; day: DayAvailability | null; loading?: boolean; sending?: boolean; failed?: SendNotice; onSend?: () => void; inSheet?: boolean; pay?: PayInfo | null;
}) {
	const money = moneyFmt(product.currency);
	const est = loading ? null : estimateTotal(draft, product, day);
	const lines = product.peopleTypes.filter((p) => draft.tickets[p.code]).map((p) => {
		const n = draft.tickets[p.code];
		const u = unitPrice(product, draft.optionId, p.code, day);
		return { k: p.code, label: cap(peopleWord(n, p.label)), each: u === null ? null : u === 0 ? T.free : money(u), sum: u === null ? null : money(u * n) };
	});
	return (
		<div className={`rshape${inSheet ? ' in-sheet' : ''}${loading ? ' loadf' : ''}`}>
			<aside className="sum" aria-label={T.summary}>
				{!inSheet && <div className={`sum-img${product.imageUrl ? ' photo' : ''}`}><Photo product={product} /><b className="sum-n" title={product.name}>{product.name}</b></div>}
				<div className="sum-b">
					<div className="sum-when"><DateTile date={draft.date} /><WhenLines product={product} draft={draft} /></div>
					<FreeLine product={product} draft={draft} />
					{lines.length > 0 && (
						<div className="lines">
							{lines.map((l) => <div key={l.k} className="ln"><span>{l.label} {l.each && <small>× {l.each}</small>}</span><span className="num">{l.sum ?? '—'}</span></div>)}
						</div>
					)}
					<div className="tot"><span>{T.estTotal}</span><b className="num">{est !== null ? money(est) : '—'}</b></div>
					<small className="tot-n">{pay ? T.paySum(money(pay.now), pay.full - pay.now > 0 ? money(Math.round((pay.full - pay.now) * 100) / 100) : null) : T.sumNote}</small>
					{!inSheet && failed && <Notice n={failed} />}
					{!inSheet && onSend && <SendButton sending={!!sending} disabled={loading} onSend={onSend} pay={pay} />}
					{!inSheet && <Legal brand={brand} />}
				</div>
			</aside>
		</div>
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
export function PhoneBar({ product, brand, draft, day, loading, sending, onSend, pay }: {
	product: Product; brand: Brand; draft: Draft; day: DayAvailability | null; loading?: boolean; sending: boolean; onSend: () => void; pay?: PayInfo | null;
}) {
	const [sheet, setSheet] = useState(false);
	const est = loading ? null : estimateTotal(draft, product, day);
	useEffect(() => {
		if (!sheet) return;
		const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheet(false); };
		document.addEventListener('keydown', k);
		return () => document.removeEventListener('keydown', k);
	}, [sheet]);
	return (
		<>
			<div className="pbar">
				<span className="two">
					<b className="num">{est !== null ? moneyFmt(product.currency)(est) : '—'}</b>
					<button type="button" className="vd" onClick={() => setSheet(true)} disabled={loading} aria-haspopup="dialog">{T.viewDetails}<Ic n="ArrowUp2" size={13} /></button>
				</span>
				<SendButton sending={sending} disabled={loading} onSend={onSend} short pay={pay} />
			</div>
			{sheet && (
				<>
					<div className="scrim" onClick={() => setSheet(false)} />
					<div className="sheet" role="dialog" aria-modal="true" aria-label={T.yourBooking}>
						<span className="grab" aria-hidden />
						<div className="sheet-h"><h3>{T.yourBooking}</h3><button type="button" className="x" onClick={() => setSheet(false)} aria-label={T.close} autoFocus><Ic n="CloseCircle" size={22} /></button></div>
						<Summary product={product} brand={brand} draft={draft} day={day} inSheet pay={pay} />
					</div>
				</>
			)}
		</>
	);
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`d-card ${className}`}>{children}</div>;
export { DateTile, WhenLines };
