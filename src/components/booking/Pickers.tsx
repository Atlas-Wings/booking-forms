// The date strip, the "More dates" calendar, the time chips and the lists (popover on desktop, bottom sheet on phone).
import { lockScroll } from '../../lib/scroll-lock';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { intlLocale, T, uiLang } from '../../config/copy';
import { bookingWindow, fromKey, longDate, monthTitle, pad, startOfDay, toKey } from '../../lib/dates';
import { countries, countryOf } from '../../lib/phone';
import type { DayAvailability, FormSettings, MonthAvailability } from '../../lib/types';
import { Ic } from './Icon';
import { Flag, usePopover } from './ui';

/** One month's state in the date picker: loading, failed, or the days from GET /api/public/availability. */
export type MonthState = 'loading' | 'error' | MonthAvailability;

/** A fixed day for the loader: the first render (build time and the browser) must be the same. */
export const LOADER_NOW = new Date(2026, 0, 5, 12, 0);

// Owner, 26 Dec: in the form's language (read at each render, so a language switch shows at once).
const WD = { format: (d: Date) => new Intl.DateTimeFormat(intlLocale(), { weekday: 'short' }).format(d) };
/** Owner, 31 Dec: the calendar's weekday heads in the form's language, Monday first (fr "Lu Ma Me Je Ve Sa Di").
 *  Two letters; Portuguese three (two would repeat: "Qu Qu", "Se Se"); Arabic its one-letter forms. */
const weekHeads = (): string[] => {
	const loc = intlLocale(), ar = loc.startsWith('ar'), n = loc.startsWith('pt') ? 3 : 2;
	const f = new Intl.DateTimeFormat(loc, { weekday: ar ? 'narrow' : 'short' });
	return Array.from({ length: 7 }, (_, i) => { const t = f.format(new Date(2024, 0, 1 + i)).replace(/\.$/, ''); return ar ? t : t.charAt(0).toLocaleUpperCase(loc) + t.slice(1, n); });
};
const MO = { format: (d: Date) => new Intl.DateTimeFormat(intlLocale(), { month: 'short' }).format(d) };
/** "Jan 5" in English, "5 janv." elsewhere. */
const monthDay = (d: Date) => (uiLang() === 'en' ? `${MO.format(d)} ${d.getDate()}` : `${d.getDate()}${uiLang() === 'de' ? '.' : ''} ${MO.format(d)}`); // (German: "5. Jan")
const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** A day's state for the pickers: from the booking window and GET /api/public/availability. */
/** `low` / `high`: the day price is under / over the product price (a calendar rule lowered or raised it). */
export interface DayInfo { key: string; status: 'open' | 'closed' | 'full' | 'past' | null; price: number | null; low: boolean; high?: boolean; reason?: string }
export type DayLookup = (d: Date) => DayInfo;

/** Builds the day lookup used by the date strip and the calendar. `lead` gives the shown price of an open day. */
export function useDayLookup(settings: FormSettings, months: Record<string, MonthState>, now: Date,
	lead: (day: DayAvailability) => { price: number | null; low: boolean; high?: boolean },
	/** Sync with the back office (22 Dec): the chosen option's status that day; no option = the day's own. */
	statusOf: (day: DayAvailability) => DayAvailability['status'] = (day) => day.status,
	/** Owner, 30 Dec (option notice): the notice that opens the days (windowNotice: the chosen option's, else the smallest). */
	notice: number = settings.minNoticeHours): { look: DayLookup; win: ReturnType<typeof bookingWindow> } {
	const win = useMemo(() => bookingWindow(notice, settings.bookAheadMonths, now), [notice, settings.bookAheadMonths, now]);
	const look: DayLookup = (d) => {
		const key = toKey(d);
		if (d < win.minDay) return { key, status: 'past', price: null, low: false, reason: d < startOfDay(now) ? T.tooLate : T.tooSoon(notice) };
		if (d > win.max) return { key, status: 'closed', price: null, low: false, reason: T.tooFar(settings.bookAheadMonths) };
		const st = months[monthKey(d)];
		if (typeof st !== 'object') return { key, status: null, price: null, low: false };
		const day = st.days[key];
		const s = day ? statusOf(day) : 'closed';
		if (!day || s === 'closed') return { key, status: 'closed', price: null, low: false, reason: day && day.status !== 'closed' ? T.optionClosed : T.dayClosed };
		if (s === 'full') return { key, status: 'full', price: null, low: false, reason: day.status !== 'full' ? T.optionFull : T.dayFull };
		const l = lead(day);
		return { key, status: 'open', price: l.price, low: l.low, high: !!l.high };
	};
	return { look, win };
}

/** Batch 12: a day whose price a calendar rule changed: the back office's price tag (pointy left, round right, a
 *  small hole; backoffice calendar.css `.awc-tg`). Lower = green, raised = the accent. */
export function PriceTag({ price, low, sm }: { price: string; low: boolean; sm?: boolean }) {
	return <span className={`ptag num${low ? ' low' : ' high'}${sm ? ' sm' : ''}`} title={`${price} · ${low ? T.lowerPrice : T.higherPrice}`}>{price}</span>; // (the full price in the tooltip: a cut tag still says it)
}


/** The date strip: 7 days in a row (4 on phone, CSS) from the first bookable day, and a "More dates" tile. */
export function DateStrip({ value, onChange, look, start, months, onMonth, money, disabled, onMore }: {
	value: string; onChange: (v: string) => void; look: DayLookup; start: Date; months: Record<string, MonthState>; onMonth: (m: string) => void;
	money: (n: number) => string; disabled?: boolean; onMore: () => void;
}) {
	const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
	const needed = [...new Set(days.map(monthKey))];
	useEffect(() => { if (!disabled) needed.forEach((m) => { if (!months[m]) onMonth(m); }); }, [needed.join(), disabled]); // eslint-disable-line react-hooks/exhaustive-deps
	return (
		<div className="strip" role="group" aria-label={T.date}>
			{days.map((d) => {
				const x = look(d);
				const off = x.status !== 'open';
				const label = `${WD.format(d)} ${d.getDate()} ${MO.format(d)}`;
				return (
					<button type="button" key={x.key} className={`dchip${x.key === value ? ' on' : ''}${off && x.status !== null ? ' dis' : ''}${x.status === null ? ' wait' : ''}`}
						disabled={disabled || off} aria-pressed={x.key === value} title={x.reason} aria-label={`${label}${x.price !== null ? `, ${money(x.price)}` : x.reason ? `. ${x.reason}` : ''}`}
						onClick={() => onChange(x.key)}>
						<small>{WD.format(d)}</small><b>{monthDay(d)}</b>
						{/* Owner, 22 Dec: the chosen day shows its price as plain text, never a tag. */}
						{/* Owner, 23 Dec: the chosen day: its plain price only (no tag, no arrow). */}
						{x.status === 'open' ? (x.price !== null && (x.low || x.high) && x.key !== value ? <PriceTag price={money(x.price)} low={x.low} /> : <span className="dp num">{x.price !== null ? money(x.price) : '—'}</span>)
							: <span className={`dp off${x.status === 'full' ? ' full' : ''}`}>{x.status === 'full' ? T.dayFull : x.status === null ? '…' : '—'}</span>}
					</button>
				);
			})}
			{/* Owner, 22 Dec: not a date, so it doesn't look like one: tinted, accent border and text, a chevron. */}
			<button type="button" className="dchip more" disabled={disabled} onClick={onMore} aria-haspopup="dialog"><Ic n="Calendar" v="Bold" size={25} /><b>{T.moreDates}<Ic n="ArrowRight2" v="Bold" size={11} /></b></button>
		</div>
	);
}

/** "More dates": a 2-month calendar (1 month in a bottom sheet on phone) with the price under each day. */
export function CalendarModal({ value, onPick, onClose, look, win, months, onMonth, money, note }: {
	value: string; onPick: (v: string) => void; onClose: () => void; look: DayLookup; win: { minDay: Date; max: Date };
	months: Record<string, MonthState>; onMonth: (m: string) => void; money: (n: number) => string; note: string;
}) {
	const first = value ? fromKey(value) : win.minDay;
	const [view, setView] = useState({ y: first.getFullYear(), m: first.getMonth() });
	const box = useRef<HTMLDivElement>(null);
	const back = useRef<HTMLElement | null>(null);
	const ms = [new Date(view.y, view.m, 1), new Date(view.y, view.m + 1, 1)];
	const canPrev = ms[0] > win.minDay;
	const canNext1 = new Date(view.y, view.m + 1, 1) <= win.max; // phone (1 month)
	const canNext2 = new Date(view.y, view.m + 2, 1) <= win.max; // desktop (2 months)
	const move = (n: number) => setView(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
	useEffect(() => { ms.forEach((d) => { const k = monthKey(d); if (!months[k]) onMonth(k); }); }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		back.current = document.activeElement as HTMLElement | null;
		(box.current?.querySelector<HTMLElement>('.cmd.on:not([disabled])') ?? box.current?.querySelector<HTMLElement>('.cmd:not([disabled])') ?? box.current)?.focus();
		const unlock = lockScroll(); // the scroll bar stays: no content shift (owner, 22 Dec)
		return () => { unlock(); back.current?.focus?.({ preventScroll: true }); };
	}, []);
	const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
		if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
		if (e.key === 'Tab') { // keep the focus in the dialog
			const f = [...(box.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])].filter((el) => el.offsetParent !== null);
			if (!f.length) return;
			const i = f.indexOf(document.activeElement as HTMLElement);
			if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
		}
	};
	return (
		<>
			<div className="scrim" onClick={onClose} />
			<div className="calm" role="dialog" aria-modal="true" aria-label={T.chooseDate} ref={box} tabIndex={-1} onKeyDown={onKey}>
				<span className="grab" aria-hidden />
				<div className="calm-h"><b>{T.chooseDate}</b><button type="button" className="x" onClick={onClose} aria-label={T.close}><Ic n="CloseCircle" size={20} /></button></div>
				<div className="calm-ms">
					{ms.map((m0, mi) => {
						const y = m0.getFullYear(), m = m0.getMonth();
						const lead = (m0.getDay() + 6) % 7;
						const len = new Date(y, m + 1, 0).getDate();
						const st = months[monthKey(m0)];
						return (
							<div key={mi} className={`cm${mi === 1 ? ' cm2' : ''}`}>
								<div className="cm-h">
									{mi === 0 && <button type="button" className="nav l" disabled={!canPrev} onClick={() => move(-1)} aria-label={T.prevMonth}><Ic n="ArrowLeft2" size={13.5} /></button>}
									<b aria-live="polite">{monthTitle(y, m)}</b>
									{mi === 0 && <button type="button" className="nav r ph-only" disabled={!canNext1} onClick={() => move(1)} aria-label={T.nextMonth}><Ic n="ArrowRight2" size={13.5} /></button>}
									{mi === 1 && <button type="button" className="nav r" disabled={!canNext2} onClick={() => move(1)} aria-label={T.nextMonth}><Ic n="ArrowRight2" size={13.5} /></button>}
								</div>
								<div className={`cm-g${st === 'loading' ? ' wait' : ''}`}>
									{weekHeads().map((w, i) => <span key={i} className="cm-w" aria-hidden>{w}</span>)}
									{Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}
									{Array.from({ length: len }, (_, i) => {
										const d = new Date(y, m, i + 1);
										const x = look(d);
										const open = x.status === 'open';
										return (
											<button type="button" key={x.key} disabled={!open} onClick={() => onPick(x.key)} title={x.reason} aria-pressed={x.key === value}
												aria-label={`${longDate(x.key)}${open && x.price !== null ? `, ${money(x.price)}` : x.reason ? `. ${x.reason}` : ''}`}
												className={`cmd ${x.status ?? 'wait'}${x.key === value ? ' on' : ''}${x.low ? ' low' : ''}${x.high ? ' high' : ''}`}>
												<b className="num">{i + 1}</b>
												{open ? (x.price !== null && (x.low || x.high) && x.key !== value ? <PriceTag price={money(x.price)} low={x.low} sm /> : <small className="num">{x.price !== null ? money(x.price) : ''}</small>) : x.status === 'full' ? <small className="full-p">{T.dayFull}</small> : x.status === 'closed' ? <small>{T.dayClosed}</small> : null}
											</button>
										);
									})}
								</div>
								{st === 'error' && <p className="cal-msg" role="alert">{T.daysError} <button type="button" className="lnk" onClick={() => onMonth(monthKey(m0))}>{T.tryAgain}</button></p>}
							</div>
						);
					})}
				</div>
				<div className="calm-f"><span><i className="lg low" />{T.lowerPrice}</span><span><i className="lg high" />{T.higherPrice}</span><span><i className="lg full" />{T.dayFull}</span><span><i className="lg closed" />{T.dayClosed}</span><span className="muted">{note}</span></div>
			</div>
		</>
	);
}

/** The start times of the chosen option, as chips. On the first bookable day, times under the minimum notice are off. */
export function TimeChips({ value, onChange, times, date, win, settings, disabled, label = T.time, nextDay = [], notice = settings.minNoticeHours }: {
	value: string; onChange: (v: string) => void; times: string[]; date: string; win: { min: Date; minDay: Date }; settings: FormSettings; disabled?: boolean; label?: string; nextDay?: string[];
	/** Owner, 30 Dec: the option's own notice (its hours in the "too soon" text). */
	notice?: number;
}) {
	// Owner, 30 Dec: a next-day time ("01:00 (next day)") is on the following calendar day: too soon by its real moment.
	const soon = (t: string) => {
		if (!date) return false;
		const at = fromKey(date);
		if (nextDay.includes(t)) at.setDate(at.getDate() + 1);
		at.setHours(+t.slice(0, 2), +t.slice(3, 5), 0, 0);
		return at < win.min;
	};
	return (
		<div className="times" role="group" aria-label={label}>
			{times.map((t) => {
				const off = soon(t);
				return (
					<button type="button" key={t} className={`tchip${t === value ? ' on' : ''}`} disabled={disabled || off} aria-pressed={t === value}
						title={off ? (notice > 0 ? T.tooSoon(notice) : T.tooLate) : undefined} onClick={() => onChange(t)}>
						<b className="num">{nextDay.includes(t) ? T.nextDay(t) : t}</b>
					</button>
				);
			})}
		</div>
	);
}

export interface ListOption {
	value: string;
	label: string;
	disabled?: boolean;
	title?: string;
	left?: ReactNode;
	right?: ReactNode;
}

/** Index of the next enabled option from `from`, moving by `dir` (wraps at the ends if `wrap`). */
function step(opts: ListOption[], from: number, dir: number, wrap = false): number {
	const n = opts.length;
	let i = from;
	for (let k = 0; k < n; k++) {
		i += dir;
		if (i < 0 || i >= n) { if (!wrap) return from; i = (i + n) % n; }
		if (!opts[i].disabled) return i;
	}
	return from;
}

/**
 * The form's own select (no browser-default select): a button that opens a list.
 * Desktop: a popover under the field. Phone: a bottom sheet (CSS).
 * Keys: ↑ ↓ Home End PageUp PageDown move, Enter or Space choose, Esc closes, typing jumps to a match.
 */
export function ListSelect({ id, value, options, placeholder, heading, onChange, onClose, err, disabled, startOpen, describedBy }: {
	id: string; value: string; options: ListOption[]; placeholder: string; heading: string; onChange: (v: string) => void; onClose?: () => void;
	err?: boolean; disabled?: boolean; startOpen?: boolean; describedBy?: string;
}) {
	const p = usePopover<HTMLButtonElement>();
	const list = useRef<HTMLDivElement>(null);
	const uid = useId();
	const [active, setActive] = useState(-1);
	const typed = useRef({ text: '', at: 0 });
	const selIndex = options.findIndex((o) => o.value === value);
	const label = options[selIndex]?.label ?? '';
	const firstEnabled = () => options.findIndex((o) => !o.disabled);

	const open = (at?: number) => { setActive(at ?? (selIndex >= 0 && !options[selIndex].disabled ? selIndex : firstEnabled())); p.setOpen(true); };
	const close = (focusTrigger = true) => { if (focusTrigger) p.close(); else p.setOpen(false); onClose?.(); };
	const choose = (i: number) => { const o = options[i]; if (!o || o.disabled) return; onChange(o.value); close(); };

	useEffect(() => { if (startOpen) open(); }, [startOpen]); // eslint-disable-line react-hooks/exhaustive-deps
	// When the list opens, focus it (for the keys) and show the active option.
	useEffect(() => { if (p.open) list.current?.focus({ preventScroll: true }); }, [p.open]);
	useEffect(() => {
		if (!p.open || active < 0) return;
		const el = document.getElementById(`${uid}-o${active}`);
		const box = list.current;
		if (el && box) {
			if (el.offsetTop < box.scrollTop + 40) box.scrollTop = Math.max(0, el.offsetTop - 44);
			else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight + 6;
		}
	}, [active, p.open, uid]);

	/** Typing jumps to the first option that starts with what was typed (a pause of 0.7 s starts over). */
	const typeahead = (ch: string, from: number) => {
		const now = Date.now();
		const t = typed.current;
		t.text = now - t.at > 700 ? ch : t.text + ch;
		t.at = now;
		const q = t.text.toLowerCase();
		const start = t.text.length === 1 ? from + 1 : Math.max(from, 0);
		for (let k = 0; k < options.length; k++) {
			const i = (start + k) % options.length;
			if (!options[i].disabled && options[i].label.toLowerCase().startsWith(q)) return i;
		}
		return -1;
	};

	const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
		if (p.open) return;
		if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(); return; }
		if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
			const i = typeahead(e.key, selIndex);
			if (i >= 0) { e.preventDefault(); open(i); }
		}
	};
	const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
		const k = e.key;
		const go = (i: number) => { e.preventDefault(); setActive(i); };
		if (k === 'ArrowDown') go(active < 0 ? firstEnabled() : step(options, active, 1));
		else if (k === 'ArrowUp') go(active < 0 ? firstEnabled() : step(options, active, -1));
		else if (k === 'Home') go(step(options, -1, 1));
		else if (k === 'End') go(step(options, options.length, -1));
		else if (k === 'PageDown') { let i = active; for (let n = 0; n < 6; n++) i = step(options, i, 1); go(i); }
		else if (k === 'PageUp') { let i = active; for (let n = 0; n < 6; n++) i = step(options, i, -1); go(i); }
		else if (k === 'Enter' || k === ' ') { e.preventDefault(); choose(active); }
		else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
		else if (k === 'Tab') close(false);
		else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const i = typeahead(k, active); if (i >= 0) go(i); }
	};

	return (
		<div className="rel" ref={p.wrapRef}>
			<button type="button" id={id} ref={p.triggerRef} disabled={disabled} aria-haspopup="listbox" aria-expanded={p.open} aria-controls={p.open ? `${uid}-list` : undefined}
				aria-invalid={err || undefined} aria-describedby={describedBy}
				className={`in sel-btn${label ? '' : ' ph'}${p.open ? ' focus' : ''}${err ? ' err' : ''}${disabled ? ' dis' : ''}`}
				onClick={() => (p.open ? close() : open())} onKeyDown={onTriggerKey}>
				{options[selIndex]?.left}<span className="in-t ell">{label || placeholder}</span><Ic n="ArrowDown2" size={12.5} className="muted" />
			</button>
			{p.open && (
				<>
					<div className="sheet-bd" onClick={() => close(false)} />
					<div className="pop-t" id={`${uid}-list`} role="listbox" aria-label={heading} tabIndex={-1} ref={list}
						aria-activedescendant={active >= 0 ? `${uid}-o${active}` : undefined} onKeyDown={onListKey}>
						<div className="pt-top" aria-hidden><span className="grab" /><b className="pt-h">{heading}</b></div>
						{options.map((o, i) => (
							<div key={o.value} id={`${uid}-o${i}`} role="option" aria-selected={o.value === value} aria-disabled={o.disabled || undefined} title={o.title}
								className={`opt-r${o.value === value ? ' sel' : ''}${i === active ? ' act' : ''}${o.disabled ? ' off' : ''}`}
								onMouseMove={() => !o.disabled && i !== active && setActive(i)} onClick={() => choose(i)}>
								{o.left}<span className="ell">{o.label}</span>{o.right}
							</div>
						))}
					</div>
				</>
			)}
		</div>
	);
}

/** Popular countries, first in the list (owner, v4). */
const POPULAR = ['GB', 'FR', 'MA', 'ES', 'DE'];

/** The phone country code: flag + dial code; a list with search, Popular, then all countries.
 *  Keys: type to filter, ↑ ↓ PageUp PageDown to move, Enter to choose, Esc to close. Phone: a bottom sheet. */
export function CountrySelect({ value, onChange, disabled, startOpen }: { value: string; onChange: (iso: string) => void; disabled?: boolean; startOpen?: boolean }) {
	const p = usePopover<HTMLButtonElement>();
	const uid = useId();
	const [q, setQ] = useState('');
	const [active, setActive] = useState(0);
	const c = countryOf(value);
	useEffect(() => { if (startOpen) p.setOpen(true); }, [startOpen]); // eslint-disable-line react-hooks/exhaustive-deps
	const all = countries();
	const s = q.trim().toLowerCase();
	// Matches: the name, the dial code or the ISO code. Names that start with the text come first ("moro" → Morocco, then Comoros).
	const rank = (x: (typeof all)[number]) => {
		const n = x.name.toLowerCase();
		if (x.iso.toLowerCase() === s || n.startsWith(s)) return 0;
		if (n.split(/[\s,()-]+/).some((w) => w.startsWith(s))) return 1;
		if (n.includes(s)) return 2;
		return x.dial.startsWith(s.replace(/^\+?/, '+')) ? 3 : 9;
	};
	const found = s ? all.map((x) => [x, rank(x)] as const).filter(([, r]) => r < 9).sort((a, b) => a[1] - b[1]).map(([x]) => x) : all.filter((x) => !POPULAR.includes(x.iso));
	const top = s ? [] : POPULAR.map(countryOf);
	const rows = [...top, ...found]; // keyboard order
	useEffect(() => {
		if (!p.open) return;
		setActive(s ? 0 : Math.max(0, rows.findIndex((x) => x.iso === value)));
	}, [p.open, s]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => { if (p.open) document.getElementById(`${uid}-c${active}`)?.scrollIntoView({ block: 'nearest' }); }, [active, uid, p.open]);

	const choose = (i: number) => { const x = rows[i]; if (!x) return; onChange(x.iso); setQ(''); p.close(); };
	const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(rows.length - 1, a + 1)); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
		else if (e.key === 'PageDown') { e.preventDefault(); setActive((a) => Math.min(rows.length - 1, a + 6)); }
		else if (e.key === 'PageUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 6)); }
		else if (e.key === 'Enter') { e.preventDefault(); choose(active); }
		else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQ(''); p.close(); }
		else if (e.key === 'Tab') p.setOpen(false);
	};
	const Row = ({ x, i }: { x: (typeof all)[number]; i: number }) => (
		<div id={`${uid}-c${i}`} role="option" aria-selected={x.iso === value} className={`ccl-r${x.iso === value ? ' on' : ''}${i === active ? ' act' : ''}`}
			onMouseMove={() => i !== active && setActive(i)} onClick={() => choose(i)}>
			<Flag iso={x.iso} /><span className="ell">{x.name}</span><span className="num muted">{x.dial}</span>
			{x.iso === value && <Ic n="TickCircle" v="Bold" size={14.5} />}
		</div>
	);
	return (
		<div className="cc-w" ref={p.wrapRef}>
			<button type="button" ref={p.triggerRef} disabled={disabled} className={`cc${p.open ? ' on' : ''}`} aria-haspopup="listbox" aria-expanded={p.open}
				aria-label={`${T.country}: ${c.name} ${c.dial}`} onClick={() => p.setOpen(!p.open)}
				onKeyDown={(e) => { if (!p.open && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); p.setOpen(true); } }}>
				<Flag iso={c.iso} /><span className="num">{c.dial}</span><Ic n="ArrowDown2" size={11.5} />
			</button>
			{p.open && (
				<>
					<div className="sheet-bd" onClick={() => p.setOpen(false)} />
					<div className="ccl pop-t">
						<span className="grab" aria-hidden />
						<label className="ccl-s">
							<Ic n="SearchNormal1" v="Linear" size={14.5} />
							<input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={T.searchCountry} aria-label={T.searchCountry}
								role="combobox" aria-expanded="true" aria-controls={`${uid}-cl`} aria-autocomplete="list" aria-activedescendant={rows.length ? `${uid}-c${active}` : undefined} />
						</label>
						<div className="ccl-list" role="listbox" id={`${uid}-cl`} aria-label={T.country}>
							{top.length > 0 && <small className="ccl-h" aria-hidden>{T.popular}</small>}
							{top.map((x, i) => <Row key={`p${x.iso}`} x={x} i={i} />)}
							{top.length > 0 && <small className="ccl-h" aria-hidden>{T.allCountries}</small>}
							{found.map((x, n) => <Row key={x.iso} x={x} i={n + top.length} />)}
							{found.length === 0 && <small className="ccl-h">{T.noCountry}</small>}
						</div>
					</div>
				</>
			)}
		</div>
	);
}
