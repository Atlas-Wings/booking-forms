// The only icons on the form are the ones needed to use a control (owner rule: no decorative icons):
// select chevrons, the calendar's month arrows and the ticket +/−. Iconsax, imported one by one.
import { Add, ArrowDown2, ArrowLeft2, ArrowRight2, Minus } from 'iconsax-react';
import type { ComponentType } from 'react';

type IconProps = { variant?: string; size?: number | string; color?: string; className?: string; 'aria-hidden'?: boolean };
const ICONS = { Add, ArrowDown2, ArrowLeft2, ArrowRight2, Minus } as unknown as Record<string, ComponentType<IconProps>>;
export type IconName = 'Add' | 'ArrowDown2' | 'ArrowLeft2' | 'ArrowRight2' | 'Minus';

export function Ic({ n, size = 16, v = 'Bulk', className }: { n: IconName; size?: number; v?: 'Bulk' | 'Bold' | 'Linear'; className?: string }) {
	const C = ICONS[n];
	return <C variant={v} size={size} color="currentColor" className={className} aria-hidden />;
}
