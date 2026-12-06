// Choices for the SPEC's open questions (booking form v2 §6). Each one is ONE value here.
// Today: the designer's choices, until the owner decides.
import type { Brand, MessagingApp } from '../lib/types';

export const BOOKING_CONFIG = {
	/** Q1 Messaging app: the choices offered (as designed). */
	messagingApps: ['whatsapp', 'telegram', 'signal', 'other'] as MessagingApp[],
	/** Q4 Do infants count toward the max tickets per booking? */
	infantsCountTowardMax: true,
	/** Q3 Languages offered in "Language" (ISO codes). The first is the fallback. */
	languages: ['en', 'fr', 'ar', 'es'],
	/** Q5 Allow pasting into "Confirm email address". */
	allowPasteConfirmEmail: true,
	/** Payment fields ("When to pay", "Payment method") are shown disabled with "Coming soon". */
	paymentComingSoon: true,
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
	whatsapp: '212600000000', // placeholder until the real number is set in Module 2
	website: 'https://atlaswings.ma',
};
