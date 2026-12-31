// Shapes of the back-office public API (booking form v2 SPEC §5). Keep in sync with backoffice-backend.
import type { FontKey, Look } from './appearance';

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
/** Batch 19 (design/batch-19/safety-section-contract.md): a safety item of an option (active ones, in the owner's order). */
export interface SafetyItem { kind: 'booster' | 'child_seat'; name: string; price: number; maxQuantity: number }

/** Owner, 23 Dec: an option's itinerary (server options[].itinerary): the stops in order and the stored road route
 *  (decoded polyline; null = no real road: pins only, never a straight line). */
export interface Itinerary { stops: { name: string; lat: number; lng: number }[]; route: [number, number][] | null }

export interface ProductOption {
	/** Owner, 30 Dec (option notice): the option's EFFECTIVE minimum notice in hours (its own, else the general one).
	 *  Missing (an older server) = settings.minNoticeHours. Use noticeOf(option, settings). */
	minNoticeHours?: number;
	/** Owner, 25 Dec: the ribbon strip on the option's card (server option.ribbon, plain text, at most 24); null = none. */
	ribbon?: string | null;
	/** Owner, 30 Dec: the ribbon's own colour "#rrggbb" (null = today's green) and font (one of the 16; null = the form's). */
	ribbonColor?: string | null;
	/** Owner, 31 Dec: the ribbon's text colour ("#rrggbb"); null = dark or light words by contrast with the ribbon. */
	ribbonTextColor?: string | null;
	ribbonFont?: FontKey | null;
	/** The itinerary map on step 1; null / left out = no stops with a place, no map. */
	itinerary?: Itinerary | null;
	/** Batch 19: booster / child seats for sale, in order (each kind once); none = []. */
	safety?: SafetyItem[];
	id: string;
	name: string;
	description: string | null;
	durationMinutes: number | null;
	startTimes: string[]; // "HH:mm", the times the client can pick
	prices: Record<string, number>; // people type code → product price (the day price comes from availability)
	/** The "was" price per code (options[].prices[].oldPrice), struck through next to the price. */
	oldPrices?: Record<string, number>;
	/** Sync with the back office (22 Dec): the option's own people (options[].people): its age types (byType), or one
	 *  "Travelers" row with code "traveler" (travelers). Empty for vehicle options. The product's peopleTypes are
	 *  legacy and only a fallback for an option that sends none. */
	types?: PeopleType[];
	/** Open hours (server scheduleMode "open", batch 6): no start times; the visitor comes any time in these
	 *  windows ("09:00"–"13:00"). The booking sends no time. Empty / left out = start times. */
	windows?: { from: string; to: string }[];
	/** Owner, 30 Dec (design/option-times): server scheduleMode "none": the client picks a date only; no time is asked,
	 *  shown or sent. A window may pass midnight ("18:00"–"03:00" ends the next day). */
	noTime?: boolean;
	/** Owner, 30 Dec (Backend 7927b10): start times that fall on the NEXT calendar day ("01:00" after the evening ones).
	 *  Shown "01:00 (next day)"; the date sent stays the chosen day; notice and free cancellation count from the real
	 *  moment. */
	nextDayTimes?: string[];
	/** A guide the client can add (options[].guide: provided and not included): its price per booking, its type
	 *  (driver, local, certified, cookingInstructor) and languages. null = none for sale (none, or included). */
	guide?: OptionGuide | null;
	/** Owner, 30 Dec (design/multiple-guides, API.md): the option's ACTIVE guides, in order (up to 10); the client picks
	 *  one, then one of its languages. Filled from the old `guide` (one guide, no id) when the server has no `guides`. */
	guides?: OptionGuide[];
	/** The server sent `guides` (ids): the request sends {id, languages:[one]}; else today's shape. */
	guidesApi?: boolean;
	/** The option's people per booking (options[].capacity); left out = the product's. */
	capacity?: { minPeople: number; maxPeople: number } | null;
	included: string[]; // "What is included" lines (may be empty)
	notIncluded: string[];
	/** Batch 12: the add-ons this option offers (server `perkIds`, in the option's order). Left out = every product add-on. */
	addOnIds?: string[] | null;
	/** The pickup zones of this option (null / left out = no pickup to choose). Server: options[].pickup. */
	pickup?: PickupRule | null;
	/** Batch 13: the drop-off zones (server options[].dropoff with mode "radius": a center and rings, priced per
	 *  booking like pickup). null = no drop-off to choose (modes none, samePickup, other). */
	dropoff?: PickupRule | null;
	/** Batch 12: the option's image on its ticket card. TODO: map it from the server once Backend adds it to
	 *  `product.options[]` (field name not decided yet, e.g. `imageUrl`); until then the card shows a placeholder. */
	imageUrl?: string | null;
	/** Batch 6/13: the option is booked by vehicle (server options[].people mode byVehicle / bySeat): the client
	 *  asks "Seats: N" (tickets {"traveler": N}) and picks one vehicle card that holds N. null = by people type. */
	vehicles?: VehicleRule | null;
	/** Batch 15: travelers price ranges (people.priceRanges, mode travelers). The range holding the TOTAL ticket count
	 *  prices all the tickets; null = one price (prices.traveler). Sorted, from 1, no gaps. */
	priceRanges?: SeatRange[] | null;
}

/** Batch 18 (design/batch-18/vehicle-ranges-contract.md): one "By vehicle" pricing. Each vehicle has rows "from X to Y
 *  people → one price for the whole vehicle"; a group size with no row = the vehicle is not offered for it. ("By seat"
 *  was removed: old data was moved to rows by the server.) */
export interface VehicleRule {
	mode: 'byVehicle';
	vehicles: VehicleCard[]; // cheapest first
}
export interface VehicleCard {
	id: string; // vehicleClassId
	name: string;
	maxPeople: number; // the vehicle class capacity
	/** Owner, 31 Dec: the fewest people the car takes (vehicle class "Min passengers"); null = no rule. Under it: hidden. */
	minCapacity?: number | null;
	/** Owner, 24 Dec: the vehicle class's cover image (Transfer settings › Vehicle classes); null = none. */
	imageUrl?: string | null;
	price: number; // the cheapest row (the whole vehicle)
	ranges: SeatRange[]; // the price rows: whole vehicle for that group size; sorted, no gaps (the first may start above 1)
}
export interface SeatRange { from: number; to: number; price: number; oldPrice: number | null }

/** Pickup zones (server PickupZones): "places" = a list of places, each with its price; "radius" = rings around a
 *  center, the first ring (smallest first) that reaches the point gives the price. Price = per booking, 0 = free. */
export interface PickupRule {
	mode: 'places' | 'radius';
	note: string | null;
	places: { id: string; name: string; lat: number | null; lng: number | null; price: number }[];
	center: { lat: number; lng: number; label: string | null } | null;
	rings: { id: string; radiusKm: number; price: number }[];
}
/** What the client chose: a place (places mode) or a pin + the address typed or found (radius mode). */
export interface PickupChoice { placeId?: string; lat?: number; lng?: number; address?: string;
	/** Owner, 23 Dec: "Decide later": the pickup point is added later (Backend's exact field to come). */
	mode?: 'later';
	/** Owner, 30 Dec (maps): form only, never sent (the request is built fresh): this pin came from a Google search.
	 *  On OpenStreetMap it loses its pin (Google results are never shown on another map); the address text stays. */
	google?: boolean }

/** Batch 12: an "Experience add-on" (server: the product's `extras`, called perks in the back office before).
 *  `required`: always added, the client can't remove it (never for "included", which is part of the trip). */
export interface AddOn {
	id: string;
	name: string;
	pricing: 'included' | 'perPerson' | 'perGroup';
	price: number | null; // null when included
	/** Old meals only: a price per people type (per person); like the server, it wins over `price`. */
	peoplePrices?: Record<string, number> | null;
	required: boolean;
	/** The perk type, as in the back office (food_drinks, accommodation, transport, experience, fees, other): its icon. */
	type?: string;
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
	/** Batch 12: the product's add-ons (may be empty). */
	addOns: AddOn[];
	/** Batch 11: the EFFECTIVE payment rule ("default" already resolved by the server). Left out = none. */
	payment?: PaymentRule | null;
}

/** Batch 11 (design/batch-11-payments/api-contract.md): what the client may pay online now. */
export interface PaymentRule {
	depositType: 'none' | 'fixed' | 'percent';
	depositValue: number | null;
	allowFullPayment: boolean;
}
export type PayChoice = 'deposit' | 'full';
/** The Stripe Checkout the server opened (201 of a request with `payment`). */
export interface Checkout {
	/** Stripe's page (the old way, and the fallback). Empty when the server answers with a PaymentIntent. */
	checkoutUrl: string;
	/** Pay on this page (owner, 22 Dec): the PaymentIntent's client secret, for stripe.confirmPayment. */
	clientSecret?: string | null;
	amount: number;
	currency: string;
	choice: PayChoice;
	expiresAt: string;
}
/** GET /api/public/payments/status */
export interface PaymentState {
	reference: string;
	status: string; // AWAITING_PAYMENT | CONFIRMED | CANCELLED | …
	paymentStatus: string;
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
	/** Owner, 31 Dec: formSettings.guideFlagOnReceipt: the chosen guide language's flag on the receipt (left out = true). */
	guideFlagOnReceipt?: boolean;
	/** Batch 11: online payment (Stripe) on and set up on the server. Left out = "Send request", as before. */
	/** Batch 14 (design/batch-14/onpage-payment-contract.md): `publishableKey` (pk_…) to pay on the page with Stripe's
	 *  Payment Element, and Stripe's `mode`. No key: the old way (Stripe's own page). */
	/** Batch 16: holdMinutes = the spot hold on the last step (5..60, default 15); on the booking form it is the time
	 *  to pay (timeToPayMinutes stays for the transfer form). */
	payment?: { available: boolean; timeToPayMinutes: number; holdMinutes?: number; publishableKey?: string | null; mode?: 'test' | 'live' | null } | null;
	/** Batch 16c: appearance {accent, size, font} (lib/appearance.ts); left out = today's look. */
	look?: Look;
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
	/** Per option that day (seats are per option): open, closed or full, and the seats left (null = no limit).
	 *  Left out = as the day. */
	options?: Record<string, { status: DayStatus; seatsLeft: number | null }> | null;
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
	time?: string; // HH:mm; left out for an open-hours option (the server takes none)
	tickets: Tickets;
	fullName: string;
	phone: { country: string; e164: string };
	email: string;
	language: string;
	browser: { language: string; timeZone: string };
	/** Anti-spam: a hidden field people never fill (bots do), and when the form was ready (ISO). */
	website: string;
	startedAt: string;
	/** Batch 11: pay online now ("deposit" | "full"); left out / null = "Send request", as before. */
	payment?: PayChoice | null;
	/** Batch 12: the chosen add-ons, required ones included (the server adds required ones anyway). */
	extras?: { id: string; quantity: number }[];
	/** The pickup point, when the option has pickup zones: {placeId} or {lat, lng, address?}. */
	pickup?: PickupChoice;
	/** byVehicle / bySeat options: the chosen vehicle card (left out = the server picks the cheapest that fits). */
	vehicleClassId?: string;
	/** Owner, 25 Dec (Local guide): the guide's languages the client picked (codes; "other" = the back office's free
	 *  text), or null when the option's guide is off. Left out when the option has no guide. */
	guide?: { id?: string; languages?: string[] } | null;
	/** Batch 16: the spot hold this booking turns into (POST /api/public/holds). */
	holdToken?: string;
	/** Owner, 22 Dec: the client's note ("Add a note"), trimmed, max 500; left out when empty or not ticked. */
	note?: string;
	/** Batch 19: the safety items chosen (quantity ≥ 1). */
	safety?: { kind: string; quantity: number }[];
	/** Batch 17: the promo code (the server checks it again and works out the price itself). */
	promoCode?: string;
	/** Batch 21: the unfinished-booking lead of this visit (the server marks it converted; a bad token is ignored). */
	leadToken?: string;
	/** Batch 13: the drop-off point, when the option's drop-off is by radius: {lat, lng, address?}. */
	dropoff?: PickupChoice;
}
export interface BookingResult {
	reference: string;
	/** Batch 11: set when the request asked to pay online; open `checkoutUrl` (Stripe). */
	payment?: Checkout | null;
}

/** Why a send failed, mapped from the server answer (see lib/api.ts). */
export type SendError =
	| { kind: 'validation'; fields: Partial<Record<string, string>> } // 400 validation_error, per field
	| { kind: 'rateLimited'; retryAfterSeconds: number | null } // 429
	| { kind: 'inactive' } // the brand was turned off since the page loaded
	| { kind: 'off' } // 410 form_off: the form was turned off (the page shows "not taking requests")
	| { kind: 'noProduct'; brand: Brand | null } // the product was turned off since the page loaded
	| { kind: 'paymentUnavailable' } // 502: Stripe could not open the payment (the booking was cancelled)
	| { kind: 'reasons'; text: string } // 400 with reasons the form has no field for: shown in plain words
	| { kind: 'duplicate' } // 409 duplicate_request without the booking in the body: "We already got your booking"
	| { kind: 'holdExpired' } // batch 16: 409 hold_expired: the spot hold ran out ("Your time ran out")
	| { kind: 'promo'; error: PromoError } // batch 17: 409 promo_invalid {reason}: the code no longer works
	| { kind: 'holdMismatch' } // batch 16: 409 hold_mismatch: the hold is of other choices (a new hold, then Pay again)
	| { kind: 'failed' }; // network, timeout, 5xx, anything else

/** Owner, 30 Dec (design/form-off): the form is turned off. The 410 form_off body carries only what this page needs. */
export interface FormOff { brand: Brand | null; look: Look; languages: string[]; helpWhatsapp: string | null }

export type LoadResult =
	| { status: 'ok'; config: FormConfig }
	| { status: 'off'; off: FormOff } // 410 form_off
	| { status: 'inactive' } // unknown or inactive brand
	| { status: 'noProduct'; brand: Brand } // missing, unknown or inactive product
	| { status: 'error' };

/** Batch 16 (design/batch-16/spot-hold-contract.md): a spot hold on the last step. */
export interface HoldBody { productId: string; optionId: string; date: string; time?: string; tickets: Record<string, number>; replaceToken?: string }
/** 201 of POST /api/public/holds. `serverNow` gives the clock offset (the countdown never trusts the device clock). */
export interface Hold { token: string; expiresAt: string; serverNow: string; holdMinutes: number; seatsLeft: number | null }
/** Why a hold was not made: 409 not_enough (seatsLeft) / full, 429 too_many_holds, or no answer. */
export type HoldError = { kind: 'notEnough'; seatsLeft: number } | { kind: 'full' } | { kind: 'tooMany' } | { kind: 'failed' } | { kind: 'off' };

/** Batch 17 (design/batch-17/promo-codes-contract.md): a promo code the server accepted for this trip. */
export interface Promo { code: string; type: 'percent' | 'fixed'; value: number;
	/** The server's discount for `forTotal` (used while the total is the one checked; else worked out like the server). */
	discount?: number; forTotal?: number }
/** POST /api/public/promo/check body (kind "booking"; the transfer form sends kind "transfer"). */
/** holdToken (Backend 6db8335): the client's active hold, so a code can still be checked while the form is off. */
export interface PromoCheck { code: string; kind: 'booking' | 'transfer'; productId?: string; total: number; email?: string; holdToken?: string }
/** Why a code doesn't work (the server's reason), with what the message needs. "failed" = no answer. */
export type PromoError = { reason: 'unknown' | 'inactive' | 'not_started' | 'expired' | 'used_up' | 'not_for_this_trip' | 'minimum_not_reached' | 'already_used' | 'too_many' | 'failed'; code: string; min?: number | null; until?: string | null; from?: string | null; appliesTo?: string | null; email?: string | null };

/** Batch 21 (design/batch-21/unfinished-bookings-contract.md): an unfinished booking, saved when the client leaves step 2
 *  and updated on step 3. POST /api/public/leads (the trip) and PUT /api/public/leads/{token} (partial). */
export interface LeadBody {
	productId?: string; optionId?: string; date?: string; time?: string; tickets?: Record<string, number>;
	vehicleClassId?: string; extras?: { id: string; quantity: number }[]; safety?: { kind: string; quantity: number }[]; pickup?: 'zone' | 'address' | 'later';
	estimatedTotal?: number; fullName?: string; email?: string; phone?: { country: string; e164: string }; language?: string; step?: 2 | 3;
}

/** Owner, 25 Dec (Local guide, design/local-guide FINAL2): the option's guide. Included = part of the trip (no price,
 *  always on); else sold per booking (`price`). `languages`: what the guide speaks, in the back office's order;
 *  the client picks 1 or 2 of them. */
export interface OptionGuide {
	/** Owner, 30 Dec (multiple guides): the server's id (null = an old server's single guide), the name (null = the
	 *  type's own name, in the client's language) and the optional extra ("Teaches you how to cook"). */
	id?: string | null;
	name?: string | null;
	extra?: string | null;
	included: boolean;
	price: number | null;
	type: string | null;
	languages: { code: string; label: string }[];
}
