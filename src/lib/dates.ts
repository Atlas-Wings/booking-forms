// Date helpers. Dates are yyyy-mm-dd strings in local time.
import { intlLocale } from '../config/copy';
export const pad = (n: number) => String(n).padStart(2, '0');
export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k: string) => {
	const [y, m, d] = k.split('-').map(Number);
	return new Date(y, m - 1, d);
};
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intlLocale(), o); // owner, 26 Dec: the form's language
/** "Sat 12 Dec 2026" */
export const longDate = (k: string) => {
	const d = fromKey(k);
	return `${fmt({ weekday: 'short' }).format(d)} ${d.getDate()}${intlLocale().startsWith('de') ? '.' : ''} ${fmt({ month: 'short' }).format(d)} ${d.getFullYear()}`; // (German: "Di 5. Jan 2027")
};
/** "Sat 12 Dec" */
export const shortDate = (k: string) => longDate(k).replace(/ \d{4}$/, '');
export const monthTitle = (y: number, m: number) => fmt({ month: 'long', year: 'numeric' }).format(new Date(y, m, 1));

/** The booking rules run in Morocco time (the server checks them in Africa/Casablanca too).
 *  This returns "now" as a Date whose local fields show the time in Casablanca, whatever the visitor's time zone. */
export const BOOKING_TZ = 'Africa/Casablanca';
export function nowInMorocco(d = new Date()): Date {
	try {
		const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: BOOKING_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
			.formatToParts(d).map((x) => [x.type, x.value]));
		return new Date(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
	} catch {
		return d;
	}
}

/** `d` plus `n` calendar months; a day that does not exist moves to the month's last day (31 Aug + 6 → 28/29 Feb). */
export function addMonths(d: Date, n: number): Date {
	const y = d.getFullYear(), m = d.getMonth() + n;
	const last = new Date(y, m + 1, 0).getDate();
	return new Date(y, m, Math.min(d.getDate(), last));
}

/** Earliest pickup moment and the last bookable day (today + N months), in Morocco time. */
export function bookingWindow(noticeHours: number, aheadMonths: number, now = nowInMorocco()) {
	const min = new Date(now.getTime() + noticeHours * 3600_000);
	const max = startOfDay(addMonths(now, aheadMonths));
	return { min, minDay: startOfDay(min), max };
}

/** The pickup times: from first to last slot (inclusive), every `step` minutes. */
export function timeSlots(step: number, first = '00:00', last = '23:59') {
	const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
	const out: string[] = [];
	for (let m = toMin(first); m <= toMin(last); m += step) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
	return out;
}
