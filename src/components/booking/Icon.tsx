// Iconsax icons, imported one by one (only these end up in the bundle).
// v3 (owner approved, 9 Dec 2026): the Headout-style layout uses small icons for the trust lines, the summary
// lines and the payment rows, as in design/booking-form/v3-headout-style.
import {
	Add, AddSquare, ArrowDown2, ArrowLeft, ArrowLeft2, ArrowRight2, ArrowUp2, Calendar, Card, Building, Car, Clock, CloseCircle, Coffee, Copy, Danger, Edit2, Gallery, InfoCircle, Layer, Location, Lock1, MagicStar, Map1,
	Messages3, Minus, Moneys, People, SearchNormal1, Send2, ShieldTick, Star1, Ticket, TickCircle, Verify, Wallet2, Whatsapp,
} from 'iconsax-react';
import type { ComponentType } from 'react';

type IconProps = { variant?: string; size?: number | string; color?: string; className?: string; 'aria-hidden'?: boolean };
const ICONS = {
	Add, AddSquare, ArrowDown2, ArrowLeft, ArrowLeft2, ArrowRight2, ArrowUp2, Calendar, Card, Building, Car, Clock, CloseCircle, Coffee, Copy, Danger, Edit2, Gallery, InfoCircle, Layer, Location, Lock1, MagicStar, Map1,
	Messages3, Minus, Moneys, People, SearchNormal1, Send2, ShieldTick, Star1, Ticket, TickCircle, Verify, Wallet2, Whatsapp,
} as unknown as Record<string, ComponentType<IconProps>>;
export type IconName = keyof typeof ICONS;

export function Ic({ n, size = 16, v = 'Bulk', className }: { n: IconName; size?: number; v?: 'Bulk' | 'Bold' | 'Linear'; className?: string }) {
	const C = ICONS[n];
	// In rem (size / 16), so icons follow the root font-size like the rest of the form (owner: form at 90%).
	return <C variant={v} size={`${size / 16}rem`} color="currentColor" className={className} aria-hidden />;
}
