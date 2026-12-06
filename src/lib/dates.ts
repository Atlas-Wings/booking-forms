// Date helpers. Dates are yyyy-mm-dd strings in local time.
export const pad = (n: number) => String(n).padStart(2, '0');
export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k: string) => {
	const [y, m, d] = k.split('-').map(Number);
	return new Date(y, m - 1, d);
};
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', o);
/** "Sat 12 Dec 2026" */
export const longDate = (k: string) => {
	const d = fromKey(k);
	return `${fmt({ weekday: 'short' }).format(d)} ${d.getDate()} ${fmt({ month: 'short' }).format(d)} ${d.getFullYear()}`;
};
/** "Sat 12 Dec" */
export const shortDate = (k: string) => longDate(k).replace(/ \d{4}$/, '');
export const monthTitle = (y: number, m: number) => fmt({ month: 'long', year: 'numeric' }).format(new Date(y, m, 1));

/** Earliest pickup moment and the last bookable day, from Form settings. */
export function bookingWindow(noticeHours: number, aheadDays: number, now = new Date()) {
	const min = new Date(now.getTime() + noticeHours * 3600_000);
	const max = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + aheadDays));
	return { min, minDay: startOfDay(min), max };
}

export function timeSlots(step: number) {
	const out: string[] = [];
	for (let m = 0; m < 24 * 60; m += step) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
	return out;
}
