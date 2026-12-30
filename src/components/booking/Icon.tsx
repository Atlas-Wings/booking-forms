// Iconsax icons, imported one by one (only these end up in the bundle).
// v3 (owner approved, 9 Dec 2026): the Headout-style layout uses small icons for the trust lines, the summary
// lines and the payment rows, as in design/booking-form/v3-headout-style.
import {
	Add, AddSquare, Apple, ArrowDown2, ArrowLeft, ArrowLeft2, ArrowRight2, ArrowUp2, Calendar, Card, Building, Car, Clock, CloseCircle, Coffee, Copy, Danger, Edit2, Gallery, Global, InfoCircle, Layer, Location, Lock1, MagicStar, Map1,
	Messages3, Minus, Moneys, People, SearchNormal1, Send2, ShieldTick, Star1, Ticket, TicketDiscount, TickCircle, TickSquare, Timer1, Refresh2, Unlock, Verify, Wallet2, Whatsapp,
} from 'iconsax-react';
import type { ComponentType, CSSProperties } from 'react';

type IconProps = { variant?: string; size?: number | string; color?: string; className?: string; style?: CSSProperties; 'aria-hidden'?: boolean };
/** Owner, 30 Dec (design/guide-icon, option A): our own local guide icon, a guide with a flag, drawn like the Iconsax
 *  Bulk icons (currentColor, the second shape at 40 %). Not mirrored in Arabic. */
function GuideFlag({ size = 24, color = 'currentColor', className, style }: IconProps) {
	return (
		<svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill={color} className={className} style={style} aria-hidden>
			<path opacity=".4" d="M2.6 21.2c0-4.6 2.5-7.4 5.9-7.4s5.9 2.8 5.9 7.4c0 .5-.4.8-.9.8H3.5c-.5 0-.9-.3-.9-.8z" />
			<circle cx="8.5" cy="8.6" r="3.3" />
			<path d="M17.2 2.2c.5 0 .9.4.9.9v18c0 .5-.4.9-.9.9s-.9-.4-.9-.9v-18c0-.5.4-.9.9-.9z" />
			<path d="M18.1 3.1l3.9 1.7c.6.3.6 1.1 0 1.4l-3.9 1.7z" />
			<path d="M11.6 14.9l4.7-3.1v2.1l-3.8 2.5z" />
		</svg>
	);
}
const ICONS = {
	Add, AddSquare, Apple, ArrowDown2, ArrowLeft, ArrowLeft2, ArrowRight2, ArrowUp2, Calendar, Card, Building, Car, Clock, CloseCircle, Coffee, Copy, Danger, Edit2, Gallery, Global, InfoCircle, Layer, Location, Lock1, MagicStar, Map1,
	Messages3, Minus, Moneys, People, SearchNormal1, Send2, ShieldTick, Star1, Ticket, TicketDiscount, TickCircle, TickSquare, Timer1, Refresh2, Unlock, Verify, Wallet2, Whatsapp,
	GuideFlag,
} as unknown as Record<string, ComponentType<IconProps>>;
export type IconName = keyof typeof ICONS;

/** `size` = the size at 90 % (the call sites give the 90% sizes); CSS scales it with the form's size (--ic × --u,
 *  booking.css `svg.ic`), so 100 % and 110 % are real sizes too (batch 16c). */
const DIR = new Set<string>(['ArrowLeft', 'ArrowLeft2', 'ArrowRight2', 'Send2']);

export function Ic({ n, size = 14.5, v = 'Bulk', className }: { n: IconName; size?: number; v?: 'Bulk' | 'Bold' | 'Linear'; className?: string }) {
	const C = ICONS[n];
	// Owner, 26 Dec: icons that point a direction are mirrored in right-to-left (Arabic): CSS flips .ic-dir there.
	const cls = ['ic', DIR.has(n) ? 'ic-dir' : '', className ?? ''].filter(Boolean).join(' ');
	return <C variant={v} size={size} color="currentColor" className={cls} style={{ '--ic': size } as CSSProperties} aria-hidden />;
}
