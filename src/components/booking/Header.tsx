// Owner, 26 Dec (Art direction's form header): the brand lockup with its provider ("by Atlas Wings", lockup A) and
// the language button that replaces "Secure booking".
import { useEffect, useRef, useState } from 'react';
import type { Brand } from '../../lib/types';
import type { Provider } from '../../lib/provider';
import { T } from '../../config/copy';
import { Ic } from './Icon';
import { Flag, Logo } from './ui';

/** Instagram-style verified rosette: a scalloped badge in the accent with a white check. */
export function Rosette({ className = 'lk-vb' }: { className?: string }) {
	return (
		<svg className={className} viewBox="0 0 24 24" aria-hidden>
			<polygon points="12,1.4 14.33,3.31 17.3,2.82 18.36,5.64 21.18,6.7 20.69,9.67 22.6,12 20.69,14.33 21.18,17.3 18.36,18.36 17.3,21.18 14.33,20.69 12,22.6 9.67,20.69 6.7,21.18 5.64,18.36 2.82,17.3 3.31,14.33 1.4,12 3.31,9.67 2.82,6.7 5.64,5.64 6.7,2.82 9.67,3.31" fill="var(--accent)" stroke="var(--accent)" strokeWidth="2.2" strokeLinejoin="round" />
			<path d="M7.6 12.3l3 3 5.8-6.2" fill="none" stroke="#fff" style={{ stroke: 'var(--on-accent, #fff)' }} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

/** Owner-approved lockup v3 (design/form-header/lockup-v3): the brand tile (its logo, round; else the initials on an
 *  accent tile), the brand name, a fading hairline, then "by {provider}" + the verified rosette. The provider's logo
 *  (the workspace logo, from /api/public/workspace) is a round seal on the tile's corner: hover (desktop), tap
 *  (phone) or keyboard focus opens "Operated by …". When the brand IS the provider: its logo is the tile, with no
 *  "by" line, rosette or seal. A long name is cut with … (full name in its title). */
export function BrandLockup({ brand, provider, size = 36 }: { brand: Brand; provider: Provider | null; size?: number }) {
	const [open, setOpen] = useState(false);
	const wrap = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		if (!open) return;
		const out = (e: Event) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
		const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
		document.addEventListener('pointerdown', out);
		document.addEventListener('keydown', k);
		return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', k); };
	}, [open]);
	const self = !!provider && provider.name.trim().toLowerCase() === brand.name.trim().toLowerCase();
	const by = provider && !self ? provider : null;
	return (
		<span className={`lk${by ? '' : ' solo'}${open ? ' open' : ''}`} ref={wrap}>
			<span className="lk-tile">
				{self && provider.logoUrl ? <span className="b-logo lk-lion" style={{ width: size, height: size }}><img src={provider.logoUrl} alt="" /></span> : <Logo brand={brand} size={size} />}
				{by?.logoUrl && (
					<button type="button" className="lk-seal" aria-label={T.operatedBy(by.name)} aria-expanded={open} aria-describedby="lk-tip" onClick={() => setOpen((o) => !o)}>
						<img src={by.logoUrl} alt="" />
					</button>
				)}
			</span>
			<span className="lk-t">
				<b className="lk-n" title={brand.name}>{brand.name}</b>
				{by && <><span className="lk-hr" aria-hidden /><small className="lk-by" title={`${T.by} ${by.name}`}>{T.by} <b>{by.name}</b><span className="lk-vbw" title={T.verified}><Rosette /></span></small></>}
			</span>
			{by?.logoUrl && (
				<span className="lk-tip" id="lk-tip" role="tooltip">
					<span className="lk-tip-h"><img src={by.logoUrl} alt="" />{T.operatedBy(by.name)}<Rosette className="lk-tip-vb" /></span>
					<span className="lk-tip-t">{T.operatorText(by.name)}</span>
				</span>
			)}
		</span>
	);
}

const LANG_NAMES: Record<string, string> = { en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', it: 'Italiano', ar: 'العربية', pt: 'Português', nl: 'Nederlands', ru: 'Русский', zh: '中文' };
export const langName = (c: string) => LANG_NAMES[c] ?? c.toUpperCase();
/** Owner, 26 Dec: the flag before each language (as the local guide's): Arabic → Morocco. */
const LANG_FLAG: Record<string, string> = { en: 'GB', fr: 'FR', es: 'ES', de: 'DE', it: 'IT', ar: 'MA', pt: 'PT', nl: 'NL', ru: 'RU', zh: 'CN' };
export const langFlag = (c: string) => LANG_FLAG[c] ?? null;

/** The globe (no box) + the language code; a small menu with the languages switched on in Form settings. A pick
 *  switches the form's text at once (and the language we contact the client in). */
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
				<Ic n="Global" /><span className="lang-c">{value.toUpperCase()}</span>
			</button>
			{open && (
				<div className="lang-m" role="menu">
					{options.map((c) => (
						<button type="button" key={c} role="menuitemradio" aria-checked={c === value} className={`lang-o${c === value ? ' on' : ''}`} onClick={() => { onChange(c); setOpen(false); }}>
							<span className="lang-l">{langFlag(c) && <Flag iso={langFlag(c)!} />}<span className="lang-t">{langName(c)}</span></span>{c === value && <Ic n="TickCircle" size={14} v="Bold" />}
						</button>
					))}
				</div>
			)}
		</span>
	);
}
