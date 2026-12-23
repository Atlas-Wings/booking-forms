// Iconsax icons, imported one by one (only these end up in the bundle).
// v3 (owner approved, 9 Dec 2026): the Headout-style layout uses small icons for the trust lines, the summary
// lines and the payment rows, as in design/booking-form/v3-headout-style.
import {
	Add, AddSquare, Apple, ArrowDown2, ArrowLeft, ArrowLeft2, ArrowRight2, ArrowUp2, Calendar, Card, Building, Car, Clock, CloseCircle, Coffee, Copy, Danger, Edit2, Gallery, InfoCircle, Layer, Location, Lock1, MagicStar, Map1,
	Messages3, Minus, Moneys, People, SearchNormal1, Send2, ShieldTick, Star1, Teacher, Ticket, TickCircle, Timer1, Refresh2, Unlock, Verify, Wallet2, Whatsapp,
} from 'iconsax-react';
import type { ComponentType } from 'react';

type IconProps = { variant?: string; size?: number | string; color?: string; className?: string; 'aria-hidden'?: boolean };
const ICONS = {
	Add, AddSquare, Apple, ArrowDown2, ArrowLeft, ArrowLeft2, ArrowRight2, ArrowUp2, Calendar, Card, Building, Car, Clock, CloseCircle, Coffee, Copy, Danger, Edit2, Gallery, InfoCircle, Layer, Location, Lock1, MagicStar, Map1,
	Messages3, Minus, Moneys, People, SearchNormal1, Send2, ShieldTick, Star1, Teacher, Ticket, TickCircle, Timer1, Refresh2, Unlock, Verify, Wallet2, Whatsapp,
} as unknown as Record<string, ComponentType<IconProps>>;
export type IconName = keyof typeof ICONS;

/** `size` in real px (owner: the form at 90%, done in the code: the call sites give the 90% sizes). */
export function Ic({ n, size = 14.5, v = 'Bulk', className }: { n: IconName; size?: number; v?: 'Bulk' | 'Bold' | 'Linear'; className?: string }) {
	const C = ICONS[n];
	return <C variant={v} size={size} color="currentColor" className={className} aria-hidden />;
}
