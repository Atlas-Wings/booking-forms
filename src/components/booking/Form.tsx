// The one-page form (booking form v2): product header, the form card (When · Tickets · Your details · Payment),
// the summary with Send (sticky on desktop, under the form on phone) and the phone bottom bar.
import { BOOKING_CONFIG, MESSAGING_APPS } from '../../config/booking';
import { LANGUAGE_FLAGS, LANGUAGE_NAMES, T } from '../../config/copy';
import { longDate, shortDate } from '../../lib/dates';
import type { Brand, DayAvailability, FormSettings, PeopleType, Product } from '../../lib/types';
import { Ic } from './Icon';
import { countedTickets, estimateTotal, handleOf, maxSeats, optionOf, ticketTotal, ticketsLine, unitPrice, type Draft, type Errors, type FieldKey } from './model';
import { CountrySelect, InlineCalendar, ListSelect, TimeSelect, type MonthState } from './Pickers';
import { Field, Flag, TextInput } from './ui';

type Set = (fn: (d: Draft) => Draft) => void;

/** Money as the API gives it ("€27", "€27.50"). The server sets the real price. */
export const moneyFmt = (currency: string) => {
	let f: Intl.NumberFormat;
	try { f = new Intl.NumberFormat('en-GB', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }); } catch { f = new Intl.NumberFormat('en-GB'); }
	return (n: number) => f.format(n);
};

export function ProductHeader({ product, brand, loading }: { product: Product; brand: Brand; loading?: boolean }) {
	const crumb = [product.category?.name, product.subCategory?.name].filter(Boolean).join(' › ');
	const money = moneyFmt(product.currency);
	return (
		<div className={`prod${loading ? ' loadf' : ''}`}>
			{crumb && <span className="crumb">{crumb}</span>}
			<h1 className="p-n" title={product.name}>{product.name}</h1>
			<span className="p-b">
				{T.by} <b>{brand.name}</b>
				{product.priceFrom !== null && <> · <span>{T.priceFrom(money(product.priceFrom))}</span></>}
				{product.freeCancellationHours !== null && <> · <span className="ok-t">{T.freeCancel(product.freeCancellationHours)}</span></>}
			</span>
		</div>
	);
}

function TicketRow({ type, value, price, canAdd, onChange, disabled }: {
	type: PeopleType; value: number; price: string | null; canAdd: boolean; onChange: (v: number) => void; disabled?: boolean;
}) {
	const age = T.ageRange(type.minAge, type.maxAge);
	const label = type.label;
	return (
		<div className="tk" data-k={type.code}>
			<span className="tk-l"><b>{label}</b><small>{age}{!type.countsInSeats && <>{age && ' · '}<span className="tk-n">{T.notCounted}</span></>}</small></span>
			<span className="tk-p muted">{price ? T.perPerson(price) : T.priceLater}</span>
			<span className="cnt-c">
				<button type="button" className="icon-btn bd" disabled={disabled || value <= type.minCount} aria-label={T.fewer(label)} onClick={() => onChange(value - 1)}><Ic n="Minus" v="Linear" size={14} /></button>
				<b className="num" aria-live="polite">{value}</b>
				<button type="button" className="icon-btn bd" disabled={disabled || !canAdd} aria-label={T.more(label)} onClick={() => onChange(value + 1)}><Ic n="Add" v="Linear" size={14} /></button>
			</span>
		</div>
	);
}

export function FormCard({ draft, set, settings, product, day, months, onMonth, errors, alertCount, touch, locked, loading, ui, honeypot, setHoneypot }: {
	draft: Draft; set: Set; settings: FormSettings; product: Product; day: DayAvailability | null;
	months: Record<string, MonthState>; onMonth: (month: string) => void; errors: Errors; alertCount: number; touch: (k: FieldKey) => void;
	locked: boolean; loading?: boolean; ui?: { time?: boolean; cc?: boolean }; honeypot: string; setHoneypot: (v: string) => void;
}) {
	const dis = locked || loading;
	const up = (p: Partial<Draft>) => set((d) => ({ ...d, ...p }));
	const t = draft.tickets;
	const money = moneyFmt(product.currency);
	const max = maxSeats(product, settings);
	const canAdd = (p: PeopleType) => (t[p.code] ?? 0) < p.maxCount && (!p.countsInSeats || countedTickets(t, product) < max);
	const setTicket = (code: string, v: number) => { up({ tickets: { ...t, [code]: Math.max(0, v) } }); touch('tickets'); };
	const option = optionOf(draft, product);
	const showOptions = product.options.length > 1;
	const appName = T.appNames[draft.app];
	const handle = handleOf(draft);
	const emailsMatch = !errors.email && !errors.email2 && draft.email2.trim() !== '' && draft.email2.trim().toLowerCase() === draft.email.trim().toLowerCase() && /@.+\./.test(draft.email);

	return (
		<section className={`card fcard${loading ? ' loadf' : ''}`} aria-busy={loading || undefined}>
			{alertCount > 0 && <p className="alert" role="alert"><span><b>{T.checkN(alertCount)}</b> {T.keptAll}</span></p>}
			<fieldset disabled={dis}>
				{/* Anti-spam: hidden from people and screen readers; bots that fill every field fill this one. */}
				<div className="hp" aria-hidden="true">
					<label htmlFor="f-website">{T.honeypot}</label>
					<input id="f-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
				</div>
				<div className="sec-h"><span className="n">1</span><span className="sh-t">{T.secWhen}</span></div>
				<div className="when-g">
					<Field label={T.date} name="date" err={errors.date} note={<>{T.dateNote(settings.minNoticeHours, settings.bookAheadMonths)}</>}>
						<InlineCalendar id="f-date" value={draft.date} settings={settings} disabled={dis} months={months} onMonth={onMonth} money={money}
							onChange={(v) => { up({ date: v }); touch('date'); }} />
					</Field>
					<div className="when-r">
						{showOptions && (
							<Field id="f-option" label={T.option} name="option" err={errors.option}>
								<ListSelect id="f-option" value={draft.optionId} heading={T.option} placeholder={T.optionPh} disabled={dis} err={!!errors.option}
									options={product.options.map((o) => ({ value: o.id, label: o.name }))}
									onChange={(v) => { const o = product.options.find((x) => x.id === v); up({ optionId: v, time: o?.startTimes.includes(draft.time) ? draft.time : '' }); }}
									onClose={() => touch('option')} />
							</Field>
						)}
						<Field id="f-time" label={T.time} name="time" err={errors.time} note={!option && showOptions ? T.errOption : undefined}>
							<TimeSelect id="f-time" value={draft.time} date={draft.date} times={option?.startTimes ?? []} settings={settings} err={!!errors.time} disabled={dis || !option} startOpen={ui?.time}
								onChange={(v) => up({ time: v })} onClose={() => touch('time')} />
						</Field>
					</div>
				</div>

				<div className="sec-h"><span className="n">2</span><span className="sh-t">{T.secTickets}</span></div>
				<div data-field="tickets" className={errors.tickets ? 'has-err' : undefined}>
					<div className={`tks${errors.tickets ? ' err' : ''}`} role="group" aria-label={T.secTickets}>
						{product.peopleTypes.map((p) => {
							const u = unitPrice(product, draft.optionId, p.code, day);
							return <TicketRow key={p.code} type={p} value={t[p.code] ?? 0} price={u !== null ? money(u) : null} canAdd={canAdd(p)} disabled={dis} onChange={(v) => setTicket(p.code, v)} />;
						})}
						<div className="tk-sum"><span>{T.total}</span><b className="num">{T.ticketsN(ticketTotal(t))}</b></div>
					</div>
					{errors.tickets ? <span className="ferr tk-err" role="alert">{errors.tickets}</span>
						: countedTickets(t, product) >= max && <span className="hint tk-err">{T.maxNote(max)}</span>}
				</div>

				<div className="sec-h"><span className="n">3</span><span className="sh-t">{T.secDetails}</span></div>
				<Field id="f-name" label={T.fullName} name="fullName" note={T.fullNameNote} err={errors.fullName}>
					<TextInput id="f-name" value={draft.fullName} onChange={(v) => up({ fullName: v })} onBlur={() => touch('fullName')} placeholder={T.fullNamePh}
						err={!!errors.fullName} autoComplete="name" maxLength={80} describedBy={errors.fullName ? 'f-name-err' : 'f-name-note'} />
				</Field>
				<Field id="f-phone" label={T.phone} name="phone" err={errors.phone} note={T.phoneNote}>
					<div className="phone-in">
						<CountrySelect value={draft.phoneCountry} disabled={dis} startOpen={ui?.cc} onChange={(iso) => { up({ phoneCountry: iso }); }} />
						<TextInput id="f-phone" type="tel" inputMode="tel" value={draft.phone} onChange={(v) => up({ phone: v })} onBlur={() => touch('phone')}
							placeholder={T.phonePh} err={!!errors.phone} autoComplete="tel-national" maxLength={20} describedBy={errors.phone ? 'f-phone-err' : 'f-phone-note'} />
					</div>
				</Field>
				<div className="grid2">
					<Field id="f-email" label={T.email} name="email" err={errors.email}>
						<TextInput id="f-email" type="email" inputMode="email" value={draft.email} onChange={(v) => up({ email: v })} onBlur={() => touch('email')}
							placeholder={T.emailPh} err={!!errors.email} autoComplete="email" maxLength={120} />
					</Field>
					<Field id="f-email2" label={T.email2} name="email2" err={errors.email2} note={emailsMatch ? <span className="ok-msg" id="f-email2-ok">{T.emailsMatch}</span> : undefined}>
						<TextInput id="f-email2" type="email" inputMode="email" value={draft.email2} onChange={(v) => up({ email2: v })} onBlur={() => touch('email2')}
							err={!!errors.email2} autoComplete="off" maxLength={120} noPaste={!settings.allowPasteConfirmEmail}
							describedBy={emailsMatch ? 'f-email2-ok' : undefined} />
					</Field>
				</div>
				<Field label={T.app} name="app" note={T.appNote} err={errors.app}>
					<div className="apps" role="radiogroup" aria-label={T.app}>
						{MESSAGING_APPS.map((id) => (
							<label key={id} className={`app${id === draft.app ? ' on' : ''}`}>
								<input type="radio" className="sr-only" name="app" value={id} checked={id === draft.app} disabled={dis}
									onChange={() => up({ app: id, handle: id === 'whatsapp' || id === 'signal' ? '' : id === draft.app ? draft.handle : '', handleEdited: false })} />
								{T.appNames[id]}
							</label>
						))}
					</div>
				</Field>
				<Field id="f-handle" name="handle" err={errors.handle}
					label={draft.app === 'other' ? T.handleOther : T.handleLabel(appName)}
					note={draft.app === 'whatsapp' || draft.app === 'signal' ? T.handleNote : undefined}>
					<TextInput id="f-handle" value={handle} onChange={(v) => up({ handle: v, handleEdited: true })} onBlur={() => touch('handle')} err={!!errors.handle}
						placeholder={draft.app === 'telegram' ? T.handleTelegramPh : draft.app === 'other' ? T.handleOtherPh : ''} maxLength={80} />
				</Field>
				<Field id="f-lang" label={T.language} name="language" note={T.languageNote} err={errors.language}>
					<ListSelect id="f-lang" value={draft.language} heading={T.language} placeholder={T.language} disabled={dis} err={!!errors.language}
						options={settings.languages.map((l) => ({ value: l, label: LANGUAGE_NAMES[l] ?? l, left: LANGUAGE_FLAGS[l] ? <Flag iso={LANGUAGE_FLAGS[l]} /> : undefined }))} onChange={(v) => up({ language: v })} describedBy="f-lang-note" />
				</Field>

				{BOOKING_CONFIG.paymentComingSoon && (
					<>
						<div className="sec-h"><span className="n">4</span><span className="sh-t">{T.secPayment}</span></div>
						<div className="grid2">
							<Field id="f-pay-when" label={T.whenPay} soon>
								<ListSelect id="f-pay-when" value="driver" heading={T.whenPay} placeholder={T.whenPayValue} disabled options={[{ value: 'driver', label: T.whenPayValue }]} onChange={() => {}} />
							</Field>
							<Field label={T.payMethod} soon>
								<div className="pm-row">
									<span className="pm dis" aria-disabled="true">{T.card}</span>
									<span className="pm dis" aria-disabled="true">{T.cash}</span>
								</div>
							</Field>
						</div>
						<p className="note">{T.payNote}</p>
					</>
				)}
			</fieldset>
		</section>
	);
}

export function SummaryBody({ product, draft, day, loading }: { product: Product; draft: Draft; day: DayAvailability | null; loading?: boolean }) {
	const n = ticketTotal(draft.tickets);
	const option = product.options.length > 1 ? optionOf(draft, product) : null;
	const est = loading ? null : estimateTotal(draft, product, day);
	return (
		<div className={`sm-b${loading ? ' loadf' : ''}`}>
			<b className="sm-pn ell2" title={product.name}>{product.name}</b>
			<ul className="sm-l">
				{option && <li><span className="ell">{option.name}</span></li>}
				<li>{draft.date ? <span className="ell">{longDate(draft.date)}</span> : <span className="muted">{T.noDate}</span>}</li>
				<li>{draft.time || <span className="muted">{T.noTime}</span>}</li>
				<li>{n ? <span className="ell" title={ticketsLine(draft.tickets, product)}>{ticketsLine(draft.tickets, product)}</span> : <span className="muted">{T.noTickets}</span>}</li>
			</ul>
			{est !== null && draft.date && <><div className="sm-est"><span>{T.estTotal}</span><b className="num">{moneyFmt(product.currency)(est)}</b></div><span className="sm-estn">{T.estNote}</span></>}
		</div>
	);
}

/** The box above Send when a send did not go through (connection, server, too many requests). */
export type SendNotice = { t: string; p: string } | null;
const Notice = ({ n }: { n: NonNullable<SendNotice> }) => <p className="alert sm" role="alert"><b>{n.t}</b> {n.p}</p>;

export function Summary({ product, draft, day, loading, sending, failed, onSend }: {
	product: Product; draft: Draft; day: DayAvailability | null; loading?: boolean; sending: boolean; failed: SendNotice; onSend: () => void;
}) {
	return (
		<aside className="sum" aria-label={T.summary}>
			<div className="sum-c">
				<h3>{T.summary}</h3>
				<SummaryBody product={product} draft={draft} day={day} loading={loading} />
				{failed && <Notice n={failed} />}
				<button type="button" className="btn pri big" disabled={sending || loading} onClick={onSend}>
					{sending ? <><span className="spin" aria-hidden />{T.sending}</> : T.send}
				</button>
				<p className="sum-f">{T.sumNote}</p>
			</div>
		</aside>
	);
}

/** Phone: the summary under the form (the Send button is in the bottom bar). */
export function PhoneSummary({ product, draft, day, loading, failed }: { product: Product; draft: Draft; day: DayAvailability | null; loading?: boolean; failed: SendNotice }) {
	return <div className="sum-c psum2"><h3>{T.summary}</h3><SummaryBody product={product} draft={draft} day={day} loading={loading} />{failed && <Notice n={failed} />}</div>;
}

export function PhoneBar({ draft, loading, sending, onSend }: { draft: Draft; loading?: boolean; sending: boolean; onSend: () => void }) {
	const n = ticketTotal(draft.tickets);
	const when = draft.date ? [shortDate(draft.date), draft.time].filter(Boolean).join(' · ') : T.barNoDate;
	return (
		<div className="pbar">
			<span className="two">
				{loading ? <><span className="sk" style={{ width: 120, height: 13, borderRadius: 6 }} /><span className="sk" style={{ width: 80, height: 9, marginTop: 6, borderRadius: 6 }} /></>
					: <><b>{T.ticketsN(n)}</b><small className="ell">{when}</small></>}
			</span>
			<button type="button" className="btn pri big" disabled={sending || loading} onClick={onSend}>
				{sending ? <><span className="spin" aria-hidden />{T.sending}</> : T.sendShort}
			</button>
		</div>
	);
}
