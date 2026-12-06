// The inline calendar, the time list and the country list (lists: popover on desktop, bottom sheet on phone).
import { useEffect, useMemo, useRef, useState } from 'react';
import { T } from '../../config/copy';
import { bookingWindow, fromKey, longDate, monthTitle, pad, startOfDay, timeSlots, toKey } from '../../lib/dates';
import { countries, countryOf, detectCountry } from '../../lib/phone';
import type { FormSettings } from '../../lib/types';
import { Ic } from './Icon';
import { usePopover } from './ui';

export function InlineCalendar({ value, onChange, settings, disabled, id }: {
	value: string; onChange: (v: string) => void; settings: FormSettings; disabled?: boolean; id: string;
}) {
	const win = useMemo(() => bookingWindow(settings.minNoticeHours, settings.bookAheadDays), [settings]);
	const first = value ? fromKey(value) : win.minDay;
	const [view, setView] = useState({ y: first.getFullYear(), m: first.getMonth() });
	const today = startOfDay(new Date());
	const lead = (new Date(view.y, view.m, 1).getDay() + 6) % 7; // Monday first
	const days = new Date(view.y, view.m + 1, 0).getDate();
	const canPrev = new Date(view.y, view.m, 1) > win.minDay;
	const canNext = new Date(view.y, view.m + 1, 1) <= win.max;
	const move = (n: number) => setView(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });

	return (
		<div className="cal" id={id} role="group" aria-label={T.date}>
			<div className="cal-h">
				<button type="button" className="icon-btn bd" disabled={disabled || !canPrev} aria-label={T.prevMonth} onClick={() => move(-1)}><Ic n="ArrowLeft2" size={14} /></button>
				<b aria-live="polite">{monthTitle(view.y, view.m)}</b>
				<button type="button" className="icon-btn bd" disabled={disabled || !canNext} aria-label={T.nextMonth} onClick={() => move(1)}><Ic n="ArrowRight2" size={14} /></button>
			</div>
			<div className="cal-g">
				{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d} className="cw" aria-hidden>{d}</span>)}
				{Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}
				{Array.from({ length: days }, (_, i) => {
					const d = new Date(view.y, view.m, i + 1);
					const k = toKey(d);
					const soon = d < win.minDay, far = d > win.max;
					const off = soon || far;
					const reason = soon ? T.tooSoon(settings.minNoticeHours) : far ? T.tooFar(settings.bookAheadDays) : undefined;
					return (
						<button type="button" key={k} disabled={disabled || off} title={reason} aria-label={`${longDate(k)}${reason ? `. ${reason}` : ''}`} aria-pressed={k === value}
							className={`cd${off ? ' off' : ''}${k === value ? ' sel' : ''}${d.getTime() === today.getTime() ? ' today' : ''}`} onClick={() => onChange(k)}>
							{i + 1}
						</button>
					);
				})}
			</div>
		</div>
	);
}

export function TimeSelect({ id, value, onChange, onClose, date, settings, err, disabled, startOpen }: {
	id: string; value: string; onChange: (v: string) => void; onClose: () => void; date: string; settings: FormSettings; err?: boolean; disabled?: boolean; startOpen?: boolean;
}) {
	const p = usePopover<HTMLButtonElement>();
	const list = useRef<HTMLDivElement>(null);
	const win = useMemo(() => bookingWindow(settings.minNoticeHours, settings.bookAheadDays), [settings]);
	const slots = useMemo(() => timeSlots(settings.timeStepMinutes), [settings.timeStepMinutes]);
	const minTime = date && date === toKey(win.minDay) ? `${pad(win.min.getHours())}:${pad(win.min.getMinutes())}` : '';
	useEffect(() => { if (startOpen) p.setOpen(true); }, [startOpen]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		if (!p.open || !list.current) return;
		const t = list.current.querySelector<HTMLElement>('.opt-r.sel') ?? list.current.querySelector<HTMLElement>('[data-t="08:00"]');
		if (t) list.current.scrollTop = t.offsetTop - 40;
	}, [p.open]);
	const setOpen = (o: boolean) => { p.setOpen(o); if (!o) onClose(); };

	return (
		<div className="rel" ref={p.wrapRef}>
			<button type="button" id={id} ref={p.triggerRef} disabled={disabled} aria-haspopup="listbox" aria-expanded={p.open} aria-invalid={err || undefined}
				className={`in sel-btn${value ? '' : ' ph'}${p.open ? ' focus' : ''}${err ? ' err' : ''}`} onClick={() => setOpen(!p.open)}>
				<Ic n="Clock" size={16} className="in-ic" /><span className="in-t ell">{value || T.timePh}</span><Ic n="ArrowDown2" size={14} className="muted" />
			</button>
			{p.open && (
				<>
					<div className="sheet-bd" onClick={() => setOpen(false)} />
					<div className="pop-t" role="listbox" aria-label={T.timeHead} ref={list}>
						<div className="pt-top"><span className="grab" /><b className="pt-h">{T.timeHead}</b></div>
						{slots.map((s) => {
							const off = !!minTime && s < minTime;
							return (
								<button type="button" role="option" aria-selected={s === value} key={s} data-t={s} disabled={off} title={off ? T.tooSoon(settings.minNoticeHours) : undefined}
									className={`opt-r${s === value ? ' sel' : ''}`} onClick={() => { onChange(s); p.close(); onClose(); }}>
									{s}{s === value && <Ic n="TickCircle" size={15} />}
								</button>
							);
						})}
					</div>
				</>
			)}
		</div>
	);
}

export function CountrySelect({ value, onChange, disabled, startOpen }: { value: string; onChange: (iso: string) => void; disabled?: boolean; startOpen?: boolean }) {
	const p = usePopover<HTMLButtonElement>();
	const [q, setQ] = useState('');
	const c = countryOf(value);
	const detected = useMemo(() => detectCountry(), []);
	useEffect(() => { if (startOpen) p.setOpen(true); }, [startOpen]); // eslint-disable-line react-hooks/exhaustive-deps
	const all = countries();
	const s = q.trim().toLowerCase();
	const list = s ? all.filter((x) => x.name.toLowerCase().includes(s) || x.dial.includes(s.replace(/^\+?/, '+')) || x.iso.toLowerCase() === s) : all;
	const top = s ? [] : [countryOf(detected)];
	const Row = ({ x }: { x: (typeof all)[number] }) => (
		<button type="button" role="option" aria-selected={x.iso === value} className={`opt-r${x.iso === value ? ' sel-c' : ''}`} onClick={() => { onChange(x.iso); setQ(''); p.close(); }}>
			<span className="flag" aria-hidden>{x.flag}</span><span className="ell">{x.name}</span><span className="muted push">{x.dial}</span>
		</button>
	);
	return (
		<div className="rel cc-w" ref={p.wrapRef}>
			<button type="button" ref={p.triggerRef} disabled={disabled} className={`cc${p.open ? ' focus' : ''}`} aria-haspopup="listbox" aria-expanded={p.open}
				aria-label={`${T.country}: ${c.name} ${c.dial}`} onClick={() => p.setOpen(!p.open)}>
				<span className="flag" aria-hidden>{c.flag}</span>{c.dial}<Ic n="ArrowDown2" size={12} />
			</button>
			{p.open && (
				<>
					<div className="sheet-bd" onClick={() => p.setOpen(false)} />
					<div className="pop-t cc-pop">
						<span className="grab" />
						<label className="cc-s"><Ic n="SearchNormal1" v="Linear" size={14} />
							<input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={T.searchCountry} aria-label={T.searchCountry} />
						</label>
						<div className="cc-list" role="listbox" aria-label={T.country}>
							{top.length > 0 && <><span className="muted small">{T.detected}</span>{top.map((x) => <Row key={`d${x.iso}`} x={x} />)}<span className="muted small">{T.allCountries}</span></>}
							{list.map((x) => <Row key={x.iso} x={x} />)}
							{list.length === 0 && <span className="muted small">{T.noCountry}</span>}
						</div>
					</div>
				</>
			)}
		</div>
	);
}
