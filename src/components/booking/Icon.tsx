// Iconsax icons (Bulk by default), imported one by one to keep the bundle small.
import {
	Add, ArrowDown2, ArrowLeft2, ArrowRight2, Calendar, Card, Clock, CloudCross, Copy, Danger, Element3, Global,
	InfoCircle, MessageText1, Messages2, Minus, MoneyRecive, Refresh, SearchNormal1, Send2, ShieldTick, Ticket,
	TickCircle, Whatsapp,
} from 'iconsax-react';
import type { ComponentType } from 'react';

type IconProps = { variant?: string; size?: number | string; color?: string; className?: string; 'aria-hidden'?: boolean };
const ICONS: Record<string, ComponentType<IconProps>> = {
	Add, ArrowDown2, ArrowLeft2, ArrowRight2, Calendar, Card, Clock, CloudCross, Copy, Danger, Element3, Global,
	InfoCircle, MessageText1, Messages2, Minus, MoneyRecive, Refresh, SearchNormal1, Send2, ShieldTick, Ticket,
	TickCircle, Whatsapp,
} as unknown as Record<string, ComponentType<IconProps>>;

/** An icon name that is not in this list falls back to Element3. */
export function Ic({ n, size = 16, v = 'Bulk', className }: { n: string; size?: number; v?: 'Bulk' | 'Bold' | 'Linear'; className?: string }) {
	const C = ICONS[n] ?? ICONS.Element3;
	return <C variant={v} size={size} color="currentColor" className={className} aria-hidden />;
}
