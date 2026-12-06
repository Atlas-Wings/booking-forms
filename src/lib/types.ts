// Shapes of the back-office public API (booking form v2 SPEC §5). Keep in sync with backoffice-backend.

/** Configuration › Brands */
export interface Brand {
	id: string; // aw_brand, e.g. "brd_M4TR81"
	name: string;
	logoUrl: string | null; // null: a tile with the initials on the brand colour
	initials: string;
	color: string; // the logo tile colour (and the accent if ACCENT = "brand")
	active: boolean;
	whatsapp: string; // digits only, for wa.me links
	website: string; // "Back to the website" on the product-not-available page
}

export interface CategoryRef {
	id: string;
	name: string;
}

/** Module 3 Products. The client clicks a product on the brand's website; the link carries aw_product. */
export interface Product {
	id: string; // aw_product, e.g. "prd_RAK_AIRPORT"
	name: string;
	category: CategoryRef;
	subCategory: CategoryRef | null;
}

/** Configuration › Form settings */
export interface FormSettings {
	minNoticeHours: number;
	bookAheadDays: number;
	timeStepMinutes: number;
	maxTickets: number; // passengers per booking
}

/** GET /api/public/form?product=…&brand=… */
export interface FormConfig {
	brand: Brand;
	product: Product;
	settings: FormSettings;
}

/** Tracking saved on arrival (never shown). */
export interface Channel {
	utm_source?: string;
	utm_medium?: string;
	utm_campaign?: string;
	utm_term?: string;
	utm_content?: string;
	aw_ch?: string;
	firstSeenAt?: string; // ISO date of the first arrival
}

export type MessagingApp = 'whatsapp' | 'telegram' | 'signal' | 'other';

export interface Tickets {
	infant: number;
	child: number;
	adult: number;
}

/** POST /api/public/requests. "When to pay" and "Payment method" are not sent yet. */
export interface BookingRequest {
	productId: string;
	brandId: string;
	channel: Channel;
	date: string; // yyyy-mm-dd
	time: string; // HH:mm
	tickets: Tickets;
	fullName: string;
	phone: { country: string; e164: string };
	email: string;
	messaging: { app: MessagingApp; handle: string };
	language: string;
	browser: { language: string; timeZone: string };
}
export interface BookingResult {
	reference: string;
}

export type LoadResult =
	| { status: 'ok'; config: FormConfig }
	| { status: 'inactive' } // unknown or inactive brand
	| { status: 'noProduct'; brand: Brand } // missing, unknown or inactive product
	| { status: 'error' };
