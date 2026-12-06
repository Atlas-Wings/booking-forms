import { useEffect, useState, type ClipboardEvent, type CSSProperties, type ReactNode } from 'react';
import { T } from '../../config/copy';
import type { Brand } from '../../lib/types';
import { Ic } from './Icon';

export const Sk = ({ w = '100%', h = 10, r = 6, style }: { w?: number | string; h?: number; r?: number; style?: CSSProperties }) => (
	<span className="sk" aria-hidden style={{ width: w, height: h, borderRadius: r, ...style }} />
);

export function Logo({ brand, size = 28 }: { brand: Brand; size?: number }) {
	return (
		<span className="b-logo" aria-hidden style={{ width: size, height: size, background: brand.color, fontSize: size * 0.36 }}>
			{brand.logoUrl ? <img src={brand.logoUrl} alt="" /> : brand.initials}
		</span>
	);
}

export const Soon = () => <span className="soon"><Ic n="Clock" size={11} />{T.soon}</span>;

/** A field: label, control, then the error line or the note. `name` marks it for "scroll to the first error". */
export function Field({ id, label, children, note, err, soon, name, className = '' }: {
	id?: string; label: ReactNode; children: ReactNode; note?: ReactNode; err?: string; soon?: boolean; name?: string; className?: string;
}) {
	return (
		<div className={`f${err ? ' has-err' : ''}${soon ? ' soon-f' : ''} ${className}`} data-field={name}>
			<label htmlFor={id}>{label}{soon && <Soon />}</label>
			{children}
			{err ? <span className="ferr" id={id ? `${id}-err` : undefined} role="alert"><Ic n="Danger" size={12} />{err}</span>
				: note && <span className="hint" id={id ? `${id}-note` : undefined}>{note}</span>}
		</div>
	);
}

/** A text input in the field style. Long values are cut with "…"; the full value shows in the tooltip. */
export function TextInput({ id, icon, value, onChange, onBlur, placeholder, err, type = 'text', autoComplete, inputMode, describedBy, maxLength = 200, right, noPaste, disabled }: {
	id: string; icon?: string; value: string; onChange: (v: string) => void; onBlur?: () => void; placeholder?: string; err?: boolean;
	type?: string; autoComplete?: string; inputMode?: 'text' | 'email' | 'tel'; describedBy?: string; maxLength?: number; right?: ReactNode; noPaste?: boolean; disabled?: boolean;
}) {
	return (
		<div className={`in${err ? ' err' : ''}${disabled ? ' dis' : ''}`}>
			{icon && <Ic n={icon} size={16} className="in-ic" />}
			<input
				id={id} type={type} value={value} placeholder={placeholder} title={value || undefined} autoComplete={autoComplete} disabled={disabled}
				inputMode={inputMode} maxLength={maxLength} aria-invalid={err || undefined} aria-describedby={describedBy}
				onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
				onPaste={noPaste ? (e: ClipboardEvent) => e.preventDefault() : undefined}
			/>
			{right}
		</div>
	);
}

export function StateCard({ icon, title, text, red, children }: { icon: string; title: string; text: string; red?: boolean; children?: ReactNode }) {
	return (
		<section className="card state" role={red ? 'alert' : undefined}>
			<span className={`s-ic${red ? ' red' : ''}`}><Ic n={icon} size={44} /></span>
			<b>{title}</b>
			<p>{text}</p>
			{children}
		</section>
	);
}

export function WaButton({ href }: { href: string }) {
	return <a className="btn out" href={href} target="_blank" rel="noopener noreferrer"><Ic n="Whatsapp" size={15} />{T.messageUs}</a>;
}

export const waLink = (num: string, text?: string) => `https://wa.me/${num}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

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
