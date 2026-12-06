// The one-page form (booking form v2): product header, the form card (When · Tickets · Your details · Payment),
// the summary with Send (sticky on desktop, under the form on phone) and the phone bottom bar.
import { BOOKING_CONFIG } from '../../config/booking';
import { LANGUAGE_NAMES, T } from '../../config/copy';
import { longDate, shortDate } from '../../lib/dates';
import type { Brand, FormSettings, MessagingApp, Product, Tickets } from '../../lib/types';
import { Ic } from './Icon';
import { countedTickets, handleOf, ticketTotal, ticketsLine, type Draft, type Errors, type FieldKey } from './model';
import { CountrySelect, InlineCalendar, TimeSelect } from './Pickers';
import { Field, TextInput } from './ui';

type Set = (fn: (d: Draft) => Draft) => void;

export function ProductHeader({ product, brand, loading }: { product: Product; brand: Brand; loading?: boolean }) {
	const crumb = [product.category.name, product.subCategory?.name].filter(Boolean).join(' › ');
	return (
		<div className={`prod${loading ? ' loadf' : ''}`}>
			<span className="crumb">{crumb}</span>
			<h1 className="p-n" title={product.name}>{product.name}</h1>
			<span className="p-b">{T.by} <b>{brand.name}</b> · <span className="ok-t"><Ic n="TickCircle" size={13} />{T.freeCancel}</span></span>
		</div>
	);
}

const APP_ICONS: Record<MessagingApp, string> = { whatsapp: 'Whatsapp', telegram: 'Send2', signal: 'MessageText1', other: 'Messages2' };

function TicketRow({ k, label, age, note, value, canAdd, onChange, disabled }: {
	k: keyof Tickets; label: string; age: string; note?: string; value: number; canAdd: boolean; onChange: (v: number) => void; disabled?: boolean;
}) {
	return (
		<div className="tk" data-k={k}>
			<span className="tk-l"><b>{label}</b><small>{age}{note && <> · <span className="tk-n">{note}</span></>}</small></span>
			<span className="tk-p muted">{T.priceLater}</span>
			<span className="cnt-c">
				<button type="button" className="icon-btn bd" disabled={disabled || value <= 0} aria-label={T.fewer(label)} onClick={() => onChange(value - 1)}><Ic n="Minus" v="Linear" size={14} /></button>
				<b className="num" aria-live="polite">{value}</b>
				<button type="button" className="icon-btn bd" disabled={disabled || !canAdd} aria-label={T.more(label)} onClick={() => onChange(value + 1)}><Ic n="Add" v="Linear" size={14} /></button>
			</span>
		</div>
	);
}

export function FormCard({ draft, set, settings, errors, alertCount, touch, locked, loading, ui }: {
	draft: Draft; set: Set; settings: FormSettings; errors: Errors; alertCount: number; touch: (k: FieldKey) => void;
	locked: boolean; loading?: boolean; ui?: { time?: boolean; cc?: boolean };
}) {
	const dis = locked || loading;
	const up = (p: Partial<Draft>) => set((d) => ({ ...d, ...p }));
	const t = draft.tickets;
	const canAdd = (k: keyof Tickets) => countedTickets({ ...t, [k]: t[k] + 1 }) <= settings.maxTickets || (k === 'infant' && !BOOKING_CONFIG.infantsCountTowardMax);
	const setTicket = (k: keyof Tickets, v: number) => { up({ tickets: { ...t, [k]: Math.max(0, v) } }); touch('tickets'); };
	const appName = T.appNames[draft.app];
	const handle = handleOf(draft);
	const emailsMatch = !errors.email && !errors.email2 && draft.email2.trim() !== '' && draft.email2.trim().toLowerCase() === draft.email.trim().toLowerCase() && /@.+\./.test(draft.email);

	return (
		<section className={`card fcard${loading ? ' loadf' : ''}`} aria-busy={loading || undefined}>
			{alertCount > 0 && <p className="alert" role="alert"><Ic n="Danger" size={16} /><span><b>{T.checkN(alertCount)}</b> {T.keptAll}</span></p>}
			<fieldset disabled={dis}>
				<div className="sec-h"><span className="n">1</span><span className="sh-t">{T.secWhen}</span></div>
				<div className="when-g">
					<Field label={T.date} name="date" err={errors.date} note={<><Ic n="InfoCircle" size={12} />{T.dateNote(settings.minNoticeHours, settings.bookAheadDays)}</>}>
						<InlineCalendar id="f-date" value={draft.date} settings={settings} disabled={dis} onChange={(v) => { up({ date: v }); touch('date'); }} />
					</Field>
					<Field id="f-time" label={T.time} name="time" err={errors.time}>
						<TimeSelect id="f-time" value={draft.time} date={draft.date} settings={settings} err={!!errors.time} disabled={dis} startOpen={ui?.time}
							onChange={(v) => up({ time: v })} onClose={() => touch('time')} />
					</Field>
				</div>

				<div className="sec-h"><span className="n">2</span><span className="sh-t">{T.secTickets}</span></div>
				<div data-field="tickets" className={errors.tickets ? 'has-err' : undefined}>
					<div className={`tks${errors.tickets ? ' err' : ''}`} role="group" aria-label={T.secTickets}>
						<TicketRow k="infant" label={T.infant} age={T.infantAge} value={t.infant} canAdd={canAdd('infant')} disabled={dis} onChange={(v) => setTicket('infant', v)} />
						<TicketRow k="child" label={T.child} age={T.childAge} note={T.childNote} value={t.child} canAdd={canAdd('child')} disabled={dis} onChange={(v) => setTicket('child', v)} />
						<TicketRow k="adult" label={T.adult} age={T.adultAge} value={t.adult} canAdd={canAdd('adult')} disabled={dis} onChange={(v) => setTicket('adult', v)} />
						<div className="tk-sum"><span>{T.total}</span><b className="num">{T.ticketsN(ticketTotal(t))}</b></div>
					</div>
					{errors.tickets ? <span className="ferr tk-err" role="alert"><Ic n="Danger" size={12} />{errors.tickets}</span>
						: countedTickets(t) >= settings.maxTickets && <span className="hint tk-err">{T.maxNote(settings.maxTickets)}</span>}
				</div>

				<div className="sec-h"><span className="n">3</span><span className="sh-t">{T.secDetails}</span></div>
				<Field id="f-name" label={T.fullName} name="fullName" note={T.fullNameNote} err={errors.fullName}>
					<TextInput id="f-name" value={draft.fullName} onChange={(v) => up({ fullName: v })} onBlur={() => touch('fullName')} placeholder={T.fullNamePh}
						err={!!errors.fullName} autoComplete="name" maxLength={80} describedBy={errors.fullName ? 'f-name-err' : 'f-name-note'} />
				</Field>
				<Field id="f-phone" label={T.phone} name="phone" err={errors.phone} note={<><Ic n="Whatsapp" size={12} className="wa" />{T.phoneNote}</>}>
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
					<Field id="f-email2" label={T.email2} name="email2" err={errors.email2}>
						<TextInput id="f-email2" type="email" inputMode="email" value={draft.email2} onChange={(v) => up({ email2: v })} onBlur={() => touch('email2')}
							err={!!errors.email2} autoComplete="off" maxLength={120} noPaste={!BOOKING_CONFIG.allowPasteConfirmEmail}
							right={emailsMatch && <Ic n="TickCircle" size={16} className="ok-i" />} />
					</Field>
				</div>
				<Field label={T.app} note={T.appNote}>
					<div className="apps" role="radiogroup" aria-label={T.app}>
						{BOOKING_CONFIG.messagingApps.map((id) => (
							<label key={id} className={`app${id === draft.app ? ' on' : ''}`}>
								<input type="radio" className="sr-only" name="app" value={id} checked={id === draft.app} disabled={dis}
									onChange={() => up({ app: id, handle: id === 'whatsapp' || id === 'signal' ? '' : id === draft.app ? draft.handle : '', handleEdited: false })} />
								<Ic n={APP_ICONS[id]} size={15} />{T.appNames[id]}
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
				<Field id="f-lang" label={T.language} note={T.languageNote}>
					<div className="in"><Ic n="Global" size={16} className="in-ic" />
						<select id="f-lang" value={draft.language} onChange={(e) => up({ language: e.target.value })}>
							{BOOKING_CONFIG.languages.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l] ?? l}</option>)}
						</select>
						<Ic n="ArrowDown2" size={14} className="muted" />
					</div>
				</Field>

				{BOOKING_CONFIG.paymentComingSoon && (
					<>
						<div className="sec-h"><span className="n">4</span><span className="sh-t">{T.secPayment}</span></div>
						<div className="grid2">
							<Field id="f-pay-when" label={T.whenPay} soon>
								<div className="in dis"><select id="f-pay-when" disabled><option>{T.whenPayValue}</option></select><Ic n="ArrowDown2" size={14} className="muted" /></div>
							</Field>
							<Field label={T.payMethod} soon>
								<div className="pm-row">
									<span className="pm dis" aria-disabled="true"><Ic n="Card" size={15} />{T.card}</span>
									<span className="pm dis" aria-disabled="true"><Ic n="MoneyRecive" size={15} />{T.cash}</span>
								</div>
							</Field>
						</div>
						<p className="note"><Ic n="InfoCircle" size={13} />{T.payNote}</p>
					</>
				)}
			</fieldset>
		</section>
	);
}

export function SummaryBody({ product, draft, loading }: { product: Product; draft: Draft; loading?: boolean }) {
	const n = ticketTotal(draft.tickets);
	return (
		<div className={`sm-b${loading ? ' loadf' : ''}`}>
			<b className="sm-pn ell2" title={product.name}>{product.name}</b>
			<ul className="sm-l">
				<li><Ic n="Calendar" size={14} />{draft.date ? <span className="ell">{longDate(draft.date)}</span> : <span className="muted">{T.noDate}</span>}</li>
				<li><Ic n="Clock" size={14} />{draft.time || <span className="muted">{T.noTime}</span>}</li>
				<li><Ic n="Ticket" size={14} />{n ? <span className="ell" title={ticketsLine(draft.tickets)}>{ticketsLine(draft.tickets)}</span> : <span className="muted">{T.noTickets}</span>}</li>
			</ul>
		</div>
	);
}

const Failed = () => <p className="alert sm" role="alert"><Ic n="Danger" size={15} /><span><b>{T.failedT}</b> {T.failedP}</span></p>;

export function Summary({ product, draft, loading, sending, failed, onSend }: {
	product: Product; draft: Draft; loading?: boolean; sending: boolean; failed: boolean; onSend: () => void;
}) {
	return (
		<aside className="sum" aria-label={T.summary}>
			<div className="sum-c">
				<h3>{T.summary}</h3>
				<SummaryBody product={product} draft={draft} loading={loading} />
				{failed && <Failed />}
				<button type="button" className="btn pri big" disabled={sending || loading} onClick={onSend}>
					{sending ? <><span className="spin" aria-hidden />{T.sending}</> : T.send}
				</button>
				<p className="sum-f">{T.sumNote}</p>
			</div>
		</aside>
	);
}

/** Phone: the summary under the form (the Send button is in the bottom bar). */
export function PhoneSummary({ product, draft, loading, failed }: { product: Product; draft: Draft; loading?: boolean; failed: boolean }) {
	return <div className="sum-c psum2"><h3>{T.summary}</h3><SummaryBody product={product} draft={draft} loading={loading} />{failed && <Failed />}</div>;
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
