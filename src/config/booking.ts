// Form-side choices. The booking rules and contact options now come from the back office
// (Form settings v2, GET /api/public/form); DEFAULT_SETTINGS are their defaults, used by the mock,
// the loader and any field the server leaves out.
import type { Brand, FormSettings, MessagingApp } from '../lib/types';

/** The messaging apps: a fixed list (owner decision). The server checks the app against the same list. */
export const MESSAGING_APPS: MessagingApp[] = ['whatsapp', 'telegram', 'signal', 'other'];

/** The back office's defaults for the final Form settings (owner decision). */
export const DEFAULT_SETTINGS: FormSettings = {
	minNoticeHours: 24,
	bookAheadMonths: 6,
	firstSlot: '08:00',
	lastSlot: '20:00',
	timeStepMinutes: 15,
	maxTickets: 15,
	infantsCountTowardMax: true,
	languages: ['en', 'fr', 'ar', 'es'],
	allowPasteConfirmEmail: true,
	helpWhatsapp: null,
};

export const BOOKING_CONFIG = {
	/** Payment fields ("When to pay", "Payment method") are shown disabled with "Coming soon". */
	paymentComingSoon: true,
	/** OWNER DECIDES: read a readable product name from the link (aw_product_name, max 120, unverified).
	 *  false: the page title says "Your booking" until Module 3 sends real products. */
	productNameFromLink: true,
	/** OWNER DECIDES (default brand): the server answers 400 brand_required when the link has no aw_brand.
	 *  A default brand, if wanted, is the PUBLIC_BRAND_ID env value (set it in Vercel). */
	/** Accent colour: "atlas" (our accent) or "brand" (the brand's colour). The logo tile always keeps its colour. */
	accent: 'atlas' as 'atlas' | 'brand',
	/** How long the product, brand and channel are kept after arrival. */
	arrivalTtlDays: 30,
	/** Footer links. */
	termsUrl: '#',
	privacyUrl: '#',
};

/** Used when no aw_brand is given, and in the top bar when the brand is not available. */
export const DEFAULT_BRAND: Brand = {
	id: 'brd_ATLAS',
	name: 'Atlas Wings',
	logoUrl: null,
	initials: 'AW',
	color: '#18181b',
	active: true,
	website: 'https://atlaswings.ma',
};
