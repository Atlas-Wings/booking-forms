// Arrival params: ?aw_product=…&aw_product_name=…&aw_brand=…&utm_*=…&aw_ch=…
// The client clicks a product on a website, so the link always names the product (aw_product).
// Product, brand and channel are saved for 30 days (first-party localStorage). Owner, 26 Dec: the product and the brand
// STAY in the address (put back from this visit when the link had none), so a copied address opens the same product on
// any device; only the channel (utm_*, aw_ch), the readable name and `type` from older links are removed.
import { BOOKING_CONFIG } from '../config/booking';
import type { Channel } from './types';

const KEY = 'aw_arrival';
const CHANNEL_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'aw_ch'] as const;
/** Removed from the address once read (not needed to open the form). */
const DROP_KEYS = ['type', 'aw_product_name', ...CHANNEL_KEYS];

interface Saved {
	brand: string | null;
	product: string | null;
	productName: string | null;
	channel: Channel;
	expires: number;
}

export interface Arrival {
	brand: string | null;
	product: string | null;
	productName: string | null; // readable name from the link (unverified), if BOOKING_CONFIG.productNameFromLink
	channel: Channel;
}

function read(): Saved | null {
	try {
		const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
		return s && s.expires > Date.now() ? s : null;
	} catch {
		return null;
	}
}

export function captureArrival(): Arrival {
	const url = new URL(location.href);
	const p = url.searchParams;
	const saved = read();
	const newBrand = p.get('aw_brand');
	const newProduct = p.get('aw_product') ?? p.get('p'); // `p` is the SPEC's short name
	const rawName = BOOKING_CONFIG.productNameFromLink ? p.get('aw_product_name') : null;
	const newName = rawName ? rawName.replace(/\s+/g, ' ').trim().slice(0, 120) || null : null;
	const newChannel: Channel = {};
	for (const k of CHANNEL_KEYS) {
		const v = p.get(k);
		if (v) newChannel[k] = v.slice(0, 200);
	}
	const hasNewChannel = Object.keys(newChannel).length > 0;

	// A new link replaces what was saved (last click wins); otherwise keep the saved values.
	const brand = newBrand ?? saved?.brand ?? null;
	const product = newProduct ?? saved?.product ?? null;
	// A new product link without a name drops the old name (it belonged to another product).
	const productName = newProduct ? newName : newName ?? saved?.productName ?? null;
	const channel: Channel = hasNewChannel ? { ...newChannel, firstSeenAt: new Date().toISOString() } : saved?.channel ?? {};

	if (newBrand || newProduct || newName || hasNewChannel) {
		const ttl = BOOKING_CONFIG.arrivalTtlDays * 24 * 60 * 60 * 1000;
		try {
			localStorage.setItem(KEY, JSON.stringify({ brand, product, productName, channel, expires: Date.now() + ttl } satisfies Saved));
		} catch {
			/* storage blocked: we still use the values for this visit */
		}
	}

	// What opens the form stays in the address: the product (p, or aw_product as the link had it) and the brand.
	let changed = false;
	for (const k of DROP_KEYS) if (p.has(k)) { p.delete(k); changed = true; }
	if (product && !p.has('p') && !p.has('aw_product')) { p.set('p', product); changed = true; }
	if (brand && !p.has('aw_brand')) { p.set('aw_brand', brand); changed = true; }
	if (changed) history.replaceState(history.state, '', url.pathname + (p.toString() ? `?${p}` : '') + url.hash);
	return { brand, product, productName, channel };
}
