import { useEffect, useState, type ClipboardEvent, type CSSProperties, type DragEvent, type ReactNode } from 'react';
import { T } from '../../config/copy';
import type { Brand } from '../../lib/types';
import { Ic } from './Icon';

// Sizes are real px (owner: the form at 90%, done in the code; no root font-size trick).
export const Sk = ({ w = '100%', h = 9, r = 5.5, style }: { w?: number | string; h?: number; r?: number; style?: CSSProperties }) => (
	<span className="sk" aria-hidden style={{ width: w, height: h, borderRadius: r, ...style }} />
);

/** The brand logo from Module 2; the initials on the brand colour when there is none or it fails to load. */
export function Logo({ brand, size = 25 }: { brand: Brand; size?: number }) {
	const [broken, setBroken] = useState(false);
	useEffect(() => setBroken(false), [brand.logoUrl]);
	const img = brand.logoUrl && !broken;
	return (
		<span className={`b-logo${img ? ' has-img' : ''}`} aria-hidden style={{ width: size, height: size, background: img ? undefined : 'var(--accent)', /* owner, 25 Dec: the initials follow the form accent */ fontSize: Math.round(size * 0.72) / 2 }}>
			{img ? <img src={brand.logoUrl!} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : brand.initials}
		</span>
	);
}

export const Soon = () => <span className="soon">{T.soon}</span>;

/** A country flag (SVG from country-flag-icons, served from /flags; Windows has no emoji flags). */
export function Flag({ iso }: { iso: string }) {
	return <img className="flag" src={`/flags/${iso.toUpperCase()}.svg`} alt="" width={18} height={12.5} loading="lazy" decoding="async" />;
}

/** A field (v3): the label in bold with a small hint under it, the control, then the error line.
 *  `name` marks it for "scroll to the first error". */
export function Field({ id, label, children, note, noteTitle, err, soon, name, className = '' }: {
	id?: string; label: ReactNode; children: ReactNode; note?: ReactNode; noteTitle?: string; err?: string; soon?: boolean; name?: string; className?: string;
}) {
	return (
		<div className={`fl${err ? ' err' : ''}${soon ? ' soon-f' : ''} ${className}`} data-field={name}>
			<span className="lbl"><label htmlFor={id}>{label}{soon && <Soon />}</label>{note && <small id={id ? `${id}-note` : undefined} title={noteTitle ?? (typeof note === 'string' ? note : undefined)}>{note}</small>}</span>
			{children}
			{err && <span className="ferr" id={id ? `${id}-err` : undefined} role="alert"><Ic n="Danger" size={11.5} />{err}</span>}
		</div>
	);
}

/** A text input in the field style. Long values are cut with "…"; the full value shows in the tooltip. */
export function TextInput({ id, value, onChange, onBlur, placeholder, err, type = 'text', autoComplete, inputMode, describedBy, maxLength = 200, right, noPaste, noCopy, onBlocked, disabled }: {
	id: string; value: string; onChange: (v: string) => void; onBlur?: () => void; placeholder?: string; err?: boolean;
	type?: string; autoComplete?: string; inputMode?: 'text' | 'email' | 'tel'; describedBy?: string; maxLength?: number; right?: ReactNode; noPaste?: boolean; disabled?: boolean;
	/** Owner, 22 Dec: no copy / cut out of it (the email the client must type twice). */ noCopy?: boolean;
	/** A paste or drop was stopped (noPaste): the page shows a hint. */ onBlocked?: () => void;
}) {
	return (
		<div className={`in${err ? ' err' : ''}${disabled ? ' dis' : ''}`}>
			<input
				id={id} type={type} value={value} placeholder={placeholder} title={value || undefined} autoComplete={autoComplete} disabled={disabled}
				inputMode={inputMode} maxLength={maxLength} aria-invalid={err || undefined} aria-describedby={describedBy}
				onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
				onPaste={noPaste ? (e: ClipboardEvent) => { e.preventDefault(); onBlocked?.(); } : undefined}
				onDrop={noPaste ? (e: DragEvent) => { e.preventDefault(); onBlocked?.(); } : undefined}
				onCopy={noCopy ? (e: ClipboardEvent) => e.preventDefault() : undefined}
				onCut={noCopy ? (e: ClipboardEvent) => e.preventDefault() : undefined}
			/>
			{right}
		</div>
	);
}

export function StateCard({ title, text, red, children }: { title: string; text: string; red?: boolean; children?: ReactNode }) {
	return (
		<section className={`state${red ? ' err-s' : ''}`} role={red ? 'alert' : undefined}>
			{/* Owner, 30 Dec (message pages): the grey round icon above the title, as in transfer-forms. */}
			<span className="msg-ic" aria-hidden><Ic n="Danger" size={39.5} /></span>
			<b>{title}</b>
			<p>{text}</p>
			{children}
		</section>
	);
}

/** "Message us" on WhatsApp. Hidden when there is no number (BOOKING_CONFIG.helpWhatsapp, or the brand's). */
export function WaButton({ href }: { href: string | null }) {
	if (!href) return null;
	return <a className="btn-ghost2" href={href} target="_blank" rel="noopener noreferrer"><Ic n="Whatsapp" size={14.5} />{T.messageUs}</a>;
}

export const waLink = (num: string | null, text?: string) => (num ? `https://wa.me/${num}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null);

/** True below 768px (phone layout). False on the server. */
export function useIsPhone() {
	const [phone, setPhone] = useState(false);
	useEffect(() => {
		const m = matchMedia('(max-width: 767px)');
		const on = () => setPhone(m.matches);
		on();
		m.addEventListener('change', on);
		return () => m.removeEventListener('change', on);
	}, []);
	return phone;
}

/** A popover that closes on an outside click or Escape (desktop); the CSS turns it into a bottom sheet on phone. */
export function usePopover<T extends HTMLElement>() {
	const [open, setOpen] = useState(false);
	const [wrap, setWrap] = useState<HTMLDivElement | null>(null);
	const [trigger, setTrigger] = useState<T | null>(null);
	useEffect(() => {
		if (!open) return;
		const down = (e: MouseEvent) => { if (wrap && !wrap.contains(e.target as Node)) setOpen(false); };
		const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger?.focus(); } };
		document.addEventListener('mousedown', down);
		document.addEventListener('keydown', key);
		return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
	}, [open, wrap, trigger]);
	const close = () => { setOpen(false); trigger?.focus(); };
	return { open, setOpen, close, wrapRef: setWrap, triggerRef: setTrigger };
}
