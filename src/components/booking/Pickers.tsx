// The inline calendar, the time list and the country list (lists: popover on desktop, bottom sheet on phone).
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { T } from '../../config/copy';
import { bookingWindow, fromKey, longDate, monthTitle, nowInMorocco, pad, startOfDay, toKey } from '../../lib/dates';
import { countries, countryOf, detectCountry } from '../../lib/phone';
import type { FormSettings, MonthAvailability } from '../../lib/types';
import { Ic } from './Icon';
import { Flag, usePopover } from './ui';

/** One month's state in the date picker: loading, failed, or the days from GET /api/public/availability. */
export type MonthState = 'loading' | 'error' | MonthAvailability;

export function InlineCalendar({ value, onChange, settings, disabled, id, months, onMonth, money }: {
	value: string; onChange: (v: string) => void; settings: FormSettings; disabled?: boolean; id: string;
	months: Record<string, MonthState>; onMonth: (month: string) => void; money: (n: number) => string;
}) {
	const win = useMemo(() => bookingWindow(settings.minNoticeHours, settings.bookAheadMonths), [settings]);
	const first = value ? fromKey(value) : win.minDay;
	const [view, setView] = useState({ y: first.getFullYear(), m: first.getMonth() });
	const today = startOfDay(nowInMorocco());
	const lead = (new Date(view.y, view.m, 1).getDay() + 6) % 7; // Monday first
	const days = new Date(view.y, view.m + 1, 0).getDate();
	const canPrev = new Date(view.y, view.m, 1) > win.minDay;
	const canNext = new Date(view.y, view.m + 1, 1) <= win.max;
	const move = (n: number) => setView(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
	const monthKey = `${view.y}-${pad(view.m + 1)}`;
	const state = months[monthKey];
	useEffect(() => { if (!disabled && !state) onMonth(monthKey); }, [monthKey, state, disabled]); // eslint-disable-line react-hooks/exhaustive-deps
	const avail = typeof state === 'object' ? state : null;

	return (
		<div className="cal" id={id} role="group" aria-label={T.date} aria-busy={state === 'loading' || undefined}>
			<div className="cal-h">
				<button type="button" className="icon-btn bd" disabled={disabled || !canPrev} aria-label={T.prevMonth} onClick={() => move(-1)}><Ic n="ArrowLeft2" size={14} /></button>
				<b aria-live="polite">{monthTitle(view.y, view.m)}</b>
				<button type="button" className="icon-btn bd" disabled={disabled || !canNext} aria-label={T.nextMonth} onClick={() => move(1)}><Ic n="ArrowRight2" size={14} /></button>
			</div>
			<div className={`cal-g${state === 'loading' ? ' cal-load' : ''}`}>
				{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d} className="cw" aria-hidden>{d}</span>)}
				{Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}
				{Array.from({ length: days }, (_, i) => {
					const d = new Date(view.y, view.m, i + 1);
					const k = toKey(d);
					const soon = d < win.minDay, far = d > win.max;
					const day = avail?.days[k];
					const status = soon || far ? 'closed' : day?.status ?? (avail ? 'closed' : null); // null: not loaded yet
					const off = status !== 'open';
					const price = status === 'open' && day?.priceFrom != null ? money(day.priceFrom) : null;
					const reason = soon ? T.tooSoon(settings.minNoticeHours) : far ? T.tooFar(settings.bookAheadMonths)
						: status === 'full' ? T.dayFull : status === 'closed' ? T.dayClosed : status === 'open' ? T.dayOpen(price) : undefined;
					return (
						<button type="button" key={k} disabled={disabled || off} title={reason} aria-label={`${longDate(k)}${reason ? `. ${reason}` : ''}`} aria-pressed={k === value}
							className={`cd${off ? ' off' : ''}${status === 'full' ? ' full' : ''}${status === 'open' ? ' open' : ''}${k === value ? ' sel' : ''}${d.getTime() === today.getTime() ? ' today' : ''}`} onClick={() => onChange(k)}>
							<span className="cd-n">{i + 1}</span>
							{status === 'full' ? <small className="cd-p">{T.dayFull}</small> : price ? <small className="cd-p">{price}</small> : null}
						</button>
					);
				})}
			</div>
			{state === 'loading' && <p className="cal-msg muted" role="status">{T.daysLoading}</p>}
			{state === 'error' && (
				<p className="cal-msg" role="alert">{T.daysError} <button type="button" className="lnk" onClick={() => onMonth(monthKey)}>{T.tryAgain}</button></p>
			)}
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
				{options[selIndex]?.left}<span className="in-t ell">{label || placeholder}</span><Ic n="ArrowDown2" size={14} className="muted" />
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

/** The start times of the chosen option. On the first bookable day, times under the minimum notice are off. */
export function TimeSelect({ id, value, onChange, onClose, date, times, settings, err, disabled, startOpen }: {
	id: string; value: string; onChange: (v: string) => void; onClose: () => void; date: string; times: string[]; settings: FormSettings; err?: boolean; disabled?: boolean; startOpen?: boolean;
}) {
	const win = useMemo(() => bookingWindow(settings.minNoticeHours, settings.bookAheadMonths), [settings]);
	const minTime = date && date === toKey(win.minDay) ? `${pad(win.min.getHours())}:${pad(win.min.getMinutes())}` : '';
	const options = times.map((s) => {
		const off = !!minTime && s < minTime;
		return { value: s, label: s, disabled: off, title: off ? T.tooSoon(settings.minNoticeHours) : undefined };
	});
	return <ListSelect id={id} value={value} options={options} placeholder={T.timePh} heading={T.timeHead} onChange={onChange} onClose={onClose} err={err} disabled={disabled} startOpen={startOpen} />;
}

/** The phone country code: flag + dial code; a searchable list (type to filter, ↑ ↓ to move, Enter to choose, Esc to close). */
export function CountrySelect({ value, onChange, disabled, startOpen }: { value: string; onChange: (iso: string) => void; disabled?: boolean; startOpen?: boolean }) {
	const p = usePopover<HTMLButtonElement>();
	const uid = useId();
	const [q, setQ] = useState('');
	const [active, setActive] = useState(0);
	const box = useRef<HTMLDivElement>(null);
	const c = countryOf(value);
	const detected = useMemo(() => detectCountry(), []);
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
	const found = s ? all.map((x) => [x, rank(x)] as const).filter(([, r]) => r < 9).sort((a, b) => a[1] - b[1]).map(([x]) => x) : all;
	const top = s ? [] : [countryOf(detected)];
	const rows = [...top, ...found]; // keyboard order
	useEffect(() => {
		if (!p.open) return;
		const i = s ? 0 : Math.max(0, rows.findIndex((x, n) => n >= top.length && x.iso === value));
		setActive(i);
	}, [p.open, s]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => { document.getElementById(`${uid}-c${active}`)?.scrollIntoView({ block: 'nearest' }); }, [active, uid]);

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
		<div id={`${uid}-c${i}`} role="option" aria-selected={x.iso === value} className={`opt-r${x.iso === value ? ' sel-c' : ''}${i === active ? ' act' : ''}`}
			onMouseMove={() => i !== active && setActive(i)} onClick={() => choose(i)}>
			<Flag iso={x.iso} /><span className="ell">{x.name}</span><span className="muted push">{x.dial}</span>
		</div>
	);
	return (
		<div className="rel cc-w" ref={p.wrapRef}>
			<button type="button" ref={p.triggerRef} disabled={disabled} className={`cc${p.open ? ' focus' : ''}`} aria-haspopup="listbox" aria-expanded={p.open}
				aria-label={`${T.country}: ${c.name} ${c.dial}`} onClick={() => p.setOpen(!p.open)}
				onKeyDown={(e) => { if (!p.open && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); p.setOpen(true); } }}>
				<Flag iso={c.iso} />{c.dial}<Ic n="ArrowDown2" size={12} />
			</button>
			{p.open && (
				<>
					<div className="sheet-bd" onClick={() => p.setOpen(false)} />
					<div className="pop-t cc-pop">
						<span className="grab" />
						<label className="cc-s">
							<input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={T.searchCountry} aria-label={T.searchCountry}
								role="combobox" aria-expanded="true" aria-controls={`${uid}-cl`} aria-autocomplete="list" aria-activedescendant={rows.length ? `${uid}-c${active}` : undefined} />
						</label>
						<div className="cc-list" role="listbox" id={`${uid}-cl`} aria-label={T.country} ref={box}>
							{top.length > 0 && <><span className="muted small" aria-hidden>{T.detected}</span><Row x={top[0]} i={0} /><span className="muted small" aria-hidden>{T.allCountries}</span></>}
							{found.map((x, n) => <Row key={x.iso} x={x} i={n + top.length} />)}
							{found.length === 0 && <span className="muted small">{T.noCountry}</span>}
						</div>
					</div>
				</>
			)}
		</div>
	);
}
