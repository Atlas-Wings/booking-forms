// Iconsax icons, imported one by one (only these end up in the bundle).
// v3 (owner approved, 9 Dec 2026): the Headout-style layout uses small icons for the trust lines, the summary
// lines and the payment rows, as in design/booking-form/v3-headout-style.
import {
	Add, AddSquare, Apple, ArrowDown2, ArrowLeft, ArrowLeft2, ArrowRight2, ArrowUp2, Calendar, Card, Building, Car, Clock, CloseCircle, Coffee, Copy, Danger, Edit2, Gallery, Global, InfoCircle, Layer, Location, Lock1, MagicStar, Map1,
	Messages3, Minus, Moneys, People, SearchNormal1, Send2, ShieldTick, Star1, Teacher, Ticket, TicketDiscount, TickCircle, TickSquare, Timer1, Refresh2, Unlock, Verify, Wallet2, Whatsapp,
} from 'iconsax-react';
import type { ComponentType, CSSProperties } from 'react';

type IconProps = { variant?: string; size?: number | string; color?: string; className?: string; style?: CSSProperties; 'aria-hidden'?: boolean };
const ICONS = {
	Add, AddSquare, Apple, ArrowDown2, ArrowLeft, ArrowLeft2, ArrowRight2, ArrowUp2, Calendar, Card, Building, Car, Clock, CloseCircle, Coffee, Copy, Danger, Edit2, Gallery, Global, InfoCircle, Layer, Location, Lock1, MagicStar, Map1,
	Messages3, Minus, Moneys, People, SearchNormal1, Send2, ShieldTick, Star1, Teacher, Ticket, TicketDiscount, TickCircle, TickSquare, Timer1, Refresh2, Unlock, Verify, Wallet2, Whatsapp,
} as unknown as Record<string, ComponentType<IconProps>>;
export type IconName = keyof typeof ICONS;

/** `size` = the size at 90 % (the call sites give the 90% sizes); CSS scales it with the form's size (--ic × --u,
 *  booking.css `svg.ic`), so 100 % and 110 % are real sizes too (batch 16c). */
export function Ic({ n, size = 14.5, v = 'Bulk', className }: { n: IconName; size?: number; v?: 'Bulk' | 'Bold' | 'Linear'; className?: string }) {
	const C = ICONS[n];
	return <C variant={v} size={size} color="currentColor" className={className ? `ic ${className}` : 'ic'} style={{ '--ic': size } as CSSProperties} aria-hidden />;
}
