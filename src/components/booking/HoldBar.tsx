// Batch 16: the pink "Holding your spot" bar above the receipt (and at the top of the last step on phone), with an (i)
// that opens "How the hold works" (a small dark popover like the back office's calendar legend). States: making the
// hold, the countdown, "New hold started" (after a change), "Your time ran out" (Hold again), not enough spots / full,
// too many holds, and a failed hold (Try again).
import { useEffect, useId, useRef, useState } from 'react';
import { T } from '../../config/copy';
import { Ic, type IconName } from './Icon';
import { mmss, type HoldState } from './useHold';

export function HoldBar({ state, left, minutes, onAgain, className = '' }: { state: HoldState; left: number; minutes: number; onAgain: () => void; className?: string }) {
	if (state.s === 'off') return null;
	const m = state.s === 'active' || state.s === 'expired' ? state.minutes : minutes;
	if (state.s === 'expired' || state.s === 'failed') {
		const exp = state.s === 'expired';
		return (
			<div className={`hold hold-x ${className}`} role="alert">
				<span className="hold-i" aria-hidden><Ic n="Timer1" v="Bold" size={18} /></span>
				<span className="two grow"><b>{exp ? T.holdExpiredT : T.holdFailedT}</b><small>{exp ? T.holdExpiredP : T.holdFailedP}</small></span>
				<button type="button" className="hold-again" onClick={onAgain}><Ic n="Refresh2" size={14.5} />{exp ? T.holdAgain : T.tryAgain}</button>
			</div>
		);
	}
	if (state.s === 'notEnough' || state.s === 'full' || state.s === 'tooMany') {
		const t = state.s === 'tooMany' ? T.holdTooManyT : state.s === 'full' || state.left === 0 ? T.holdFullT : T.holdNotEnoughT(state.left);
		const p = state.s === 'tooMany' ? T.holdTooManyP : T.holdNotEnoughP;
		return (
			<div className={`hold hold-x ${className}`} role="alert">
				<span className="hold-i" aria-hidden><Ic n="Danger" v="Bold" size={18} /></span>
				<span className="two grow"><b>{t}</b><small>{p}</small></span>
			</div>
		);
	}
	const fresh = state.s === 'active' && state.fresh;
	const low = state.s === 'active' && left <= 120;
	return (
		<div className={`hold${fresh ? ' hold-new' : ''}${low ? ' hold-low' : ''} ${className}`} role="status" aria-live={fresh || state.s === 'holding' ? 'polite' : 'off'}>
			<span className="hold-i" aria-hidden><Ic n="Timer1" v="Bold" size={18} /></span>
			<span className="hold-t grow">
				{state.s === 'holding' ? <>{T.holdMaking}</>
					: fresh ? <><b>{T.holdNewT}</b> · {T.holdNewS} <b className="num">{mmss(left)}</b></>
					: <>{T.holdLead} <b className="num">{mmss(left)}</b> {T.holdTail}</>}
			</span>
			<HoldInfo minutes={m} />
		</div>
	);
}

const ROWS: IconName[] = ['Timer1', 'Refresh2', 'Card', 'Unlock'];

/** The (i): hover (mouse) or tap / click opens "How the hold works"; Escape, a click outside or leaving closes it. */
function HoldInfo({ minutes }: { minutes: number }) {
	const [open, setOpen] = useState(false);
	const box = useRef<HTMLSpanElement>(null);
	const id = useId();
	const hover = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(() => {
		if (!open) return;
		const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
		const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
		document.addEventListener('pointerdown', down);
		document.addEventListener('keydown', key);
		return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
	}, [open]);
	const mouse = (e: React.PointerEvent) => e.pointerType === 'mouse';
	const later = (v: boolean, ms: number) => { if (hover.current) clearTimeout(hover.current); hover.current = setTimeout(() => setOpen(v), ms); };
	return (
		<span className="hold-info" ref={box} onPointerEnter={(e) => mouse(e) && later(true, 120)} onPointerLeave={(e) => mouse(e) && later(false, 150)}>
			<button type="button" className="hold-btn" aria-label={T.holdHowT} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
				{/* Owner, 22 Dec: an "i" (Iconsax's InfoCircle draws a "!"). */}
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
					<circle cx="12" cy="12" r="9.25" /><path d="M12 11v5.5" strokeWidth="1.9" /><circle cx="12" cy="7.9" r=".6" fill="currentColor" strokeWidth="1.2" />
				</svg>
			</button>
			{open && (
				<span className="hold-pop" id={id} role="dialog" aria-label={T.holdHowT}>
					<b className="hold-pop-h">{T.holdHowT}</b>
					{T.holdHow(minutes).map((line, i) => (
						<span key={line} className="hold-row"><i aria-hidden><Ic n={ROWS[i]} size={15} /></i><span>{line}</span></span>
					))}
				</span>
			)}
		</span>
	);
}
