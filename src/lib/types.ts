// Shapes of the back-office public API (booking form v2 SPEC §5). Keep in sync with backoffice-backend.

/** Configuration › Brands */
export interface Brand {
	id: string; // aw_brand, e.g. "brd_M4TR81"
	name: string;
	logoUrl: string | null; // null: a tile with the initials on the brand colour
	initials: string;
	color: string; // the logo tile colour (the API has no brand colour: terracotta for all)
	active: boolean;
	website: string; // brand.websiteUrl: "Back to the website" on the product-not-available page
}

export interface CategoryRef {
	id: string;
	name: string;
}

/** One way to book the product (e.g. "Group tour"), with its start times and product prices. */
export interface ProductOption {
	id: string;
	name: string;
	description: string | null;
	durationMinutes: number | null;
	startTimes: string[]; // "HH:mm", the times the client can pick
	prices: Record<string, number>; // people type code → product price (the day price comes from availability)
	included: string[]; // "What is included" lines (may be empty)
	notIncluded: string[];
}

/** A people type (adult, child, infant…). Only enabled ones are sent. */
export interface PeopleType {
	code: string;
	label: string;
	minAge: number | null;
	maxAge: number | null;
	minCount: number;
	maxCount: number;
	countsInSeats: boolean; // false: an infant that does not count toward the max
}

/** The product the client clicked on (the link carries aw_product = the product id). */
export interface Product {
	id: string; // product.ref (UUID)
	name: string;
	category: CategoryRef | null; // the top category
	subCategory: CategoryRef | null; // the product's own category (null when it sits on a top category)
	verified: boolean;
	currency: string; // "EUR"
	priceFrom: number | null;
	options: ProductOption[];
	peopleTypes: PeopleType[];
	capacity: { minPeople: number; maxPeople: number };
	freeCancellationHours: number | null;
	pickup: { available: boolean; note: string | null };
	imageUrl: string | null; // the product's main image (public). null: a tinted header with the name
}

/** Configuration › Form settings */
/** Configuration › Form settings (version 2). Defaults: DEFAULT_SETTINGS in src/config/booking.ts. */
export interface FormSettings {
	minNoticeHours: number; // dates.minNoticeHours
	bookAheadMonths: number; // dates.maxMonthsAhead: the last bookable day is today + N months (Casablanca)
	firstSlot: string; // dates.firstSlot "HH:mm"
	lastSlot: string; // dates.lastSlot "HH:mm"
	timeStepMinutes: 15 | 30 | 60; // dates.slotStepMinutes
	maxTickets: number; // tickets.maxPerBooking
	infantsCountTowardMax: boolean; // tickets.infantsCountTowardMax
	languages: string[]; // contact.languages (ISO codes); the first is the fallback
	allowPasteConfirmEmail: boolean; // contact.allowPasteConfirmEmail
	helpWhatsapp: string | null; // help.whatsappNumber (digits). null: no WhatsApp buttons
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

/** People type code → count, e.g. { adult: 2, child: 1 }. */
export type Tickets = Record<string, number>;

/** GET /api/public/availability: one day. */
export type DayStatus = 'open' | 'closed' | 'full';
export interface DayAvailability {
	status: DayStatus;
	priceFrom: number | null;
	prices: Record<string, Record<string, number>> | null; // optionId → people type → day price
}
/** GET /api/public/availability: one month. */
export interface MonthAvailability {
	month: string; // "YYYY-MM"
	currency: string;
	days: Record<string, DayAvailability>; // "YYYY-MM-DD" → day
}

/** POST /api/public/requests. "When to pay" and "Payment method" are not sent yet. */
export interface BookingRequest {
	productRef: string; // the product id (UUID)
	productName?: string; // the name from the link, if any (unverified)
	brandId: string;
	optionId?: string; // left out when the product has one option
	// No price: the server calculates it. Any price in the body would be ignored.
	channel: Channel;
	date: string; // yyyy-mm-dd
	time: string; // HH:mm
	tickets: Tickets;
	fullName: string;
	phone: { country: string; e164: string };
	email: string;
	language: string;
	browser: { language: string; timeZone: string };
	/** Anti-spam: a hidden field people never fill (bots do), and when the form was ready (ISO). */
	website: string;
	startedAt: string;
}
export interface BookingResult {
	reference: string;
}

/** Why a send failed, mapped from the server answer (see lib/api.ts). */
export type SendError =
	| { kind: 'validation'; fields: Partial<Record<string, string>> } // 400 validation_error, per field
	| { kind: 'rateLimited'; retryAfterSeconds: number | null } // 429
	| { kind: 'inactive' } // the brand was turned off since the page loaded
	| { kind: 'noProduct'; brand: Brand | null } // the product was turned off since the page loaded
	| { kind: 'failed' }; // network, timeout, 5xx, anything else

export type LoadResult =
	| { status: 'ok'; config: FormConfig }
	| { status: 'inactive' } // unknown or inactive brand
	| { status: 'noProduct'; brand: Brand } // missing, unknown or inactive product
	| { status: 'error' };
