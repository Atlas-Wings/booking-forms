// Owner, 26 Dec (Art direction's form header): the brand lockup with its provider ("by Atlas Wings", lockup A) and
// the language button that replaces "Secure booking".
import { useEffect, useRef, useState } from 'react';
import type { Brand } from '../../lib/types';
import { Ic } from './Icon';
import { Logo } from './ui';

/** Logo (or initials) + the brand name, "by {provider}" under it. No "by" line when the brand is the provider itself
 *  or the provider is not known. A long name is cut with … (full name in the tooltip). */
export function BrandLockup({ brand, provider, size = 34 }: { brand: Brand; provider: string | null; size?: number }) {
	const by = provider && provider.trim().toLowerCase() !== brand.name.trim().toLowerCase() ? provider : null;
	return (
		<span className="lk">
			<Logo brand={brand} size={size} />
			<span className="lk-t">
				<b className="lk-n" title={brand.name}>{brand.name}</b>
				{by && <small className="lk-by">by <b>{by}</b></small>}
			</span>
		</span>
	);
}

const LANG_NAMES: Record<string, string> = { en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', it: 'Italiano', ar: 'العربية', pt: 'Português', nl: 'Nederlands', ru: 'Русский', zh: '中文' };
export const langName = (c: string) => LANG_NAMES[c] ?? c.toUpperCase();

/** The globe (no box) + the language code; a small menu with the languages switched on in Form settings. The form
 *  text is English only for now, so a pick sets the language we contact the client in (the menu says so). */
export function LangButton({ value, options, onChange }: { value: string; options: string[]; onChange: (code: string) => void }) {
	const [open, setOpen] = useState(false);
	const wrap = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		if (!open) return;
		const out = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
		const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
		document.addEventListener('mousedown', out);
		document.addEventListener('keydown', k);
		return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', k); };
	}, [open]);
	if (options.length < 2) return null; // one language on: no button
	return (
		<span className="lang" ref={wrap}>
			<button type="button" className="lang-b" aria-haspopup="menu" aria-expanded={open} aria-label={`Language: ${langName(value)}`} onClick={() => setOpen((o) => !o)}>
				<Ic n="Global" size={18} v="Linear" /><span className="lang-c">{value.toUpperCase()}</span>
			</button>
			{open && (
				<div className="lang-m" role="menu">
					{options.map((c) => (
						<button type="button" key={c} role="menuitemradio" aria-checked={c === value} className={`lang-o${c === value ? ' on' : ''}`} onClick={() => { onChange(c); setOpen(false); }}>
							<span>{langName(c)}</span>{c === value && <Ic n="TickCircle" size={14} v="Bold" />}
						</button>
					))}
					<small className="lang-n">The form is in English for now. We contact you in the language you pick.</small>
				</div>
			)}
		</span>
	);
}
