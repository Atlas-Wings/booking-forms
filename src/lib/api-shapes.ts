// The public API's shapes, and the mappers between them and the form's own types (src/lib/types.ts).
// Contract: design/bookings/public-api-contract.md. The mappers are lenient: a missing field falls back
// to a safe default, so a small change on the server does not break the page.
import { FONTS, parseLook, type FontKey } from './appearance';
import { DEFAULT_BRAND, DEFAULT_SETTINGS } from '../config/booking';
import { T } from '../config/copy';
import type { AddOn, Brand, DayAvailability, PickupRule, FormSettings, LoadResult, MonthAvailability, PeopleType, Product, ProductOption, SeatRange, VehicleCard, VehicleRule, SafetyItem, Itinerary, OptionGuide } from './types';

/** The back office's guide languages (GUIDE_LANGUAGES): code → English name. "other" carries its own text. */
const GUIDE_LANG: Record<string, string> = { en: 'English', fr: 'French', es: 'Spanish', it: 'Italian', ar: 'Arabic' };

type ServerGuide = { provided?: boolean | null; type?: string | null; languages?: string[] | null; otherLanguage?: string | null; included?: boolean | null; price?: number | null };
/** A guide, included (no price) or for sale (its price per booking); one for sale with no price is left out. Languages
 *  keep their code ("other" = the free text as its label), at most 6 (en, fr, es, it, ar, other). */
function mapGuide(g: (ServerGuide & { id?: string; name?: string | null; extra?: string | null }) | null | undefined, withId: boolean): OptionGuide | null {
	if (!g || !(g.included === true || money(g.price) !== null)) return null;
	return { id: withId ? str(g.id) || null : null, name: str(g.name).trim().slice(0, 60) || null, extra: str(g.extra).trim().slice(0, 80) || null,
		included: g.included === true, price: g.included === true ? null : money(g.price), type: str(g.type) || null,
		languages: (g.languages ?? []).map((l) => ({ code: str(l).toLowerCase(), label: l === 'other' ? str(g.otherLanguage).slice(0, 40) : GUIDE_LANG[str(l).toLowerCase()] ?? '' })).filter((l) => l.code && l.label).slice(0, 6) };
}

/** Owner, 30 Dec (multiple guides): `guides` when the server sends it (ids; up to 10; `guide` = the default one: the
 *  first included, else the first), else the old single `guide` as a list of one (no id: today's request shape). */
function guidesOfServer(old: ServerGuide | null | undefined, list: Parameters<typeof mapGuide>[0][] | null | undefined): { guide: OptionGuide | null; guides: OptionGuide[]; guidesApi: boolean } {
	if (Array.isArray(list)) {
		const guides = list.map((g) => mapGuide(g, true)).filter((g): g is OptionGuide => !!g && !!g.id && g.languages.length > 0).slice(0, 10);
		return { guide: guides.find((g) => g.included) ?? guides[0] ?? null, guides, guidesApi: true };
	}
	const g = old?.provided === true ? mapGuide(old, false) : null;
	return { guide: g, guides: g ? [g] : [], guidesApi: false };
}

type ServerBrand = { id?: string; name?: string; logoUrl?: string | null; websiteUrl?: string; color?: string };

/** GET /api/public/form?brand=…&product=… → 200. */
export interface ServerForm {
	brand?: ServerBrand;
	formSettings?: {
		dates?: { minNoticeHours?: number; maxMonthsAhead?: number; firstSlot?: string; lastSlot?: string; slotStepMinutes?: number };
		tickets?: { maxPerBooking?: number; infantsCountTowardMax?: boolean };
		contact?: { languages?: string[]; allowPasteConfirmEmail?: boolean };
		help?: { whatsappNumber?: string | null };
		/** Owner, 31 Dec: the guide language's flag on the receipt, at the top level (missing = on). */
		guideFlagOnReceipt?: boolean | null;
		payment?: { available?: boolean; timeToPayMinutes?: number; holdMinutes?: number; publishableKey?: string | null; mode?: string | null } | null;
		/** Batch 16c: {accent "#RRGGBB", size 50..150 (steps of 5), font}. */
		appearance?: { accent?: string; size?: number; font?: string } | null;
	};
	/** Batch 11: the contract calls it `settings.payment`; read from either place. */
	settings?: { payment?: { available?: boolean; timeToPayMinutes?: number; holdMinutes?: number; publishableKey?: string | null; mode?: string | null } | null };
	product?: {
		ref?: string | null;
		name?: string | null;
		verified?: boolean;
		category?: { id?: string; name?: string } | null;
		subCategory?: { id?: string; name?: string } | null;
		currency?: string;
		priceFrom?: number | null;
		options?: { id?: string; name?: string; description?: string | null; durationMinutes?: number | null; startTimes?: string[]; nextDayTimes?: string[] | null;
			minNoticeHours?: number | null;
			scheduleMode?: string | null; windows?: { from?: string; to?: string }[] | null;
			included?: string[]; notIncluded?: string[];
			prices?: { peopleType?: string; price?: number; oldPrice?: number | null }[];
			capacity?: { minPeople?: number; maxPeople?: number } | null;
			guide?: ServerGuide | null;
			/** Owner, 30 Dec (multiple guides, API.md): the ACTIVE guides, in order, with ids. Missing = an older server. */
			guides?: (ServerGuide & { id?: string; name?: string | null; extra?: string | null })[] | null;
			perkIds?: string[] | null;
			/** Batch 19: the active safety items, in order. */
			safety?: { kind?: string; name?: string | null; price?: number | null; maxQuantity?: number | null }[] | null;
			pickup?: { mode?: string; note?: string | null; places?: { id?: string; name?: string; lat?: number | null; lng?: number | null; price?: number | null }[] | null;
				center?: { lat?: number; lng?: number; label?: string | null } | null; rings?: { id?: string; radiusKm?: number; price?: number | null }[] | null } | null;
				people?: ServerPeople | null;
				/** Batch 13: drop-off; only mode "radius" (center + rings, the pickup shape) is read. */
				dropoff?: { mode?: string; note?: string | null; center?: { lat?: number; lng?: number; label?: string | null } | null;
					rings?: { id?: string; radiusKm?: number; price?: number | null }[] | null } | null;
				/** Owner, 23 Dec: the stops (name, lat, lng; the rest unused here) and the stored road route (encoded polyline). */
				itinerary?: unknown;
				/** Owner, 25 Dec: the ribbon text on the option's card (back office switch + text, at most 24); null = none. */
				ribbon?: string | null; ribbonColor?: string | null; ribbonTextColor?: string | null; ribbonFont?: string | null }[];
		/** Batch 12: the product's add-ons (server name: extras). `required` is new; left out = false. */
		extras?: { id?: string; name?: string; type?: string | null; pricing?: string; price?: number | null; required?: boolean;
			peopleTypePrices?: { peopleType?: string; price?: number }[] | null }[] | null;
		peopleTypes?: { code?: string; label?: string; minAge?: number | null; maxAge?: number | null; minCount?: number; maxCount?: number; countsInSeats?: boolean }[];
		capacity?: { minPeople?: number; maxPeople?: number };
		freeCancellationHours?: number | null;
		pickup?: { available?: boolean; note?: string | null } | null;
		imageUrl?: string | null;
	} | null;
}

/** options[].people (V42, batch 6, batch 13): only the vehicle modes are read here. */
type ServerPeople = { mode?: string;
	types?: { code?: string; label?: string | null; minAge?: number | null; maxAge?: number | null; countsInSeats?: boolean }[] | null;
	priceRanges?: { from?: number; to?: number; price?: number; oldPrice?: number | null }[] | null;
	vehicles?: { vehicleClassId?: string; name?: string | null; maxPeople?: number | null; minCapacity?: number | null; price?: number | null;
		/** Owner, 24 Dec: the class's cover image, a same-site path (/api/public/vehicle-classes/{classId}/images/{imageId}) or null. */
		imageUrl?: string | null;
		priceRanges?: { from?: number; to?: number; price?: number; oldPrice?: number | null }[] | null }[] | null };

/** A vehicle class image: Backend sends a same-site path (/api/public/vehicle-classes/{id}/images/{id}), put on the
 *  API base like the brand logo; also an http(s) link, or an inline image (the mock). Anything else: null. */
const imageUrl = (v: unknown, apiBase: string): string | null => {
	const u = typeof v === 'string' ? v.trim() : '';
	return /^data:image\/(svg\+xml|png|webp|jpeg);/i.test(u) ? u : safeUrl(u, apiBase);
};
const str = (v: unknown, d = '') => (typeof v === 'string' && v.trim() ? v.trim() : d);
const num = (v: unknown, d: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
const money = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || 'AW';
/** Only http(s) links are used (logo, product image, website). A same-site path like /api/…(?query) is allowed too, put on `apiBase`. */
const safeUrl = (v: unknown, apiBase: string | null = null) => {
	const s = str(v);
	if (apiBase !== null && /^\/api\/[\w\-./]+(\?[\w\-.=&%]*)?$/.test(s)) return `${apiBase}${s}`;
	try { return s && /^https?:$/.test(new URL(s).protocol) ? s : null; } catch { return null; }
};
const ref = (c: { id?: string; name?: string } | null | undefined) => (c && str(c.name) ? { id: str(c.id), name: str(c.name) } : null);
/** A short list of text lines (included / not included): strings only, at most 12. */
const lines = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean).slice(0, 12) : []);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Owner, 30 Dec: the 410 form_off body: brand, appearance, languages, the help WhatsApp number (digits). */
export function mapFormOff(b: Record<string, unknown> | null, apiBase = ''): import('./types').FormOff {
	const langs = Array.isArray(b?.languages) ? (b!.languages as unknown[]).filter((x): x is string => typeof x === 'string') : [];
	const wa = String(b?.helpWhatsapp ?? '').replace(/\D/g, '');
	return { brand: mapBrand(b?.brand as ServerBrand | undefined, apiBase), look: parseLook(b?.appearance), languages: langs, helpWhatsapp: wa || null };
}

export function mapBrand(b: ServerBrand | undefined | null, apiBase = ''): Brand | null {
	if (!b || !str(b.id)) return null;
	const name = str(b.name, DEFAULT_BRAND.name);
	return {
		id: str(b.id),
		name,
		// /api/public/brands/{publicId}/logo; a 404 (no logo) shows the initials instead.
		logoUrl: safeUrl(b.logoUrl, apiBase),
		initials: initials(name),
		color: /^#[0-9a-f]{3,8}$/i.test(str(b.color)) ? str(b.color) : DEFAULT_BRAND.color,
		active: true, // an inactive brand is a 410, not a 200
		website: safeUrl(b.websiteUrl) ?? DEFAULT_BRAND.website,
	};
}

function mapOption(o: NonNullable<NonNullable<ServerForm['product']>['options']>[number], apiBase = ''): ProductOption | null {
	if (!o || !str(o.id)) return null;
	const prices: Record<string, number> = {}, oldPrices: Record<string, number> = {};
	for (const p of o.prices ?? []) {
		const v = money(p?.price), was = money(p?.oldPrice);
		if (str(p?.peopleType) && v !== null) { prices[str(p.peopleType)] = v; if (was !== null && was > v) oldPrices[str(p.peopleType)] = was; }
	}
	const minP = num(o.capacity?.minPeople, 0, 0, 500), maxP = num(o.capacity?.maxPeople, 0, 0, 500);
	return {
		id: str(o.id),
		name: str(o.name, T.optionDefault),
		description: str(o.description) || null,
		durationMinutes: typeof o.durationMinutes === 'number' && o.durationMinutes > 0 ? o.durationMinutes : null,
		// Owner, 30 Dec: the server's order (evening times, then the next day's), not sorted by clock; next-day times after.
		...(() => {
			const all = [...new Set((o.startTimes ?? []).map((t) => str(t)).filter((t) => HHMM.test(t)))];
			const nd = [...new Set((o.nextDayTimes ?? []).map((t) => str(t)).filter((t) => HHMM.test(t)))];
			if (!nd.length) return { startTimes: all.sort(), nextDayTimes: [] as string[] };
			return { startTimes: [...all.filter((t) => !nd.includes(t)), ...nd], nextDayTimes: nd };
		})(),
		prices,
		oldPrices,
		// Time slots: the windows, valid (a start time list is ignored then). Owner, 30 Dec: an end earlier than the
		// start passes midnight (18:00–03:00 ends the next day) and is kept; only from == to is dropped.
		windows: o.scheduleMode === 'open' ? (o.windows ?? []).filter((w) => w && HHMM.test(str(w.from)) && HHMM.test(str(w.to)) && str(w.from) !== str(w.to)).map((w) => ({ from: str(w.from), to: str(w.to) })) : [],
		// Owner, 30 Dec: "No time": a date only (no start times, no windows).
		noTime: o.scheduleMode === 'none',
		// Owner, 30 Dec (option notice): the effective notice in hours; missing = the general one (noticeOf).
		...(typeof o.minNoticeHours === 'number' && Number.isFinite(o.minNoticeHours) && o.minNoticeHours >= 0 ? { minNoticeHours: Math.min(24 * 30, o.minNoticeHours) } : {}),
		types: optionTypes(o.people),
		// Owner, 25 Dec (Local guide): the option's guide, included (no price) or for sale (its price per booking).
		// A guide for sale with no price is left out. Languages keep their code ("other" = the free text as its label).
		...guidesOfServer(o.guide, o.guides),
		capacity: minP >= 1 && maxP >= minP ? { minPeople: minP, maxPeople: maxP } : null,
		included: lines(o.included),
		notIncluded: lines(o.notIncluded),
		addOnIds: Array.isArray(o.perkIds) ? o.perkIds.map((x) => str(x)).filter(Boolean) : null,
		safety: mapSafety(o.safety),
		pickup: mapPickup(o.pickup),
		// The same rules and shape as a pickup by radius; the other drop-off modes have nothing to choose.
		dropoff: o.dropoff?.mode === 'radius' ? mapPickup(o.dropoff) : null,
		vehicles: mapVehicles(o.people, apiBase),
		itinerary: mapItinerary(o.itinerary),
		// One line of plain text (rendered as text), at most 24 characters.
		ribbon: str(o.ribbon).replace(/\s+/g, ' ').trim().slice(0, 24) || null,
		// Owner, 30 Dec: the ribbon's colour and font; anything unknown = null (today's look).
		ribbonColor: typeof o.ribbonColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.ribbonColor) ? o.ribbonColor.toLowerCase() : null,
		// Owner, 31 Dec: the ribbon's own text colour, read strictly like its colour (null = by contrast, as before).
		ribbonTextColor: typeof o.ribbonTextColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.ribbonTextColor) ? o.ribbonTextColor.toLowerCase() : null,
		ribbonFont: typeof o.ribbonFont === 'string' && o.ribbonFont in FONTS ? (o.ribbonFont as FontKey) : null,
		// Batch 15: travelers price ranges ("from 3 tickets: €90 each"); unusable ranges = the single price.
		priceRanges: o.people?.mode === 'travelers' ? mapRanges(o.people.priceRanges) : null,
	};
}

const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
/** The option's people rows (sync with the back office, 22 Dec): travelers = one "Travelers" row, code "traveler";
 *  byType = its age types; vehicle modes = none (they ask "Seats: N"). No counts per type: only the option's
 *  capacity applies (owner, 22 Dec). Unknown or missing: [] (the product's legacy list is the fallback). */
function optionTypes(p: ServerPeople | null | undefined): PeopleType[] {
	if (p?.mode === 'travelers') return [{ code: 'traveler', label: T.travelerUnit, minAge: null, maxAge: null, minCount: 0, maxCount: 500, countsInSeats: true }];
	if (p?.mode !== 'byType') return [];
	const out: PeopleType[] = [];
	for (const t of p.types ?? []) {
		if (!t || !/^[a-z0-9_-]{1,32}$/i.test(str(t.code)) || out.some((x) => x.code === str(t.code))) continue;
		out.push({ code: str(t.code), label: str(t.label, str(t.code)), minAge: typeof t.minAge === 'number' ? t.minAge : null, maxAge: typeof t.maxAge === 'number' ? t.maxAge : null, minCount: 0, maxCount: 500, countsInSeats: t.countsInSeats !== false });
	}
	return out;
}
/** Price ranges (by-seat seatRanges, batch 15 travelers priceRanges): sorted, from 1, no gaps; else null. */
function mapRanges(raw: ServerPeople['priceRanges'] | undefined): SeatRange[] | null {
	const ranges = (raw ?? []).filter((r) => r && whole(r.from) && whole(r.to) && money(r.price) !== null && r.to! >= r.from!)
		.map((r) => ({ from: r.from!, to: r.to!, price: money(r.price)!, oldPrice: money(r.oldPrice) }))
		.sort((a, b) => a.from - b.from);
	if (!ranges.length || ranges[0].from !== 1 || ranges.some((r, i) => i > 0 && r.from !== ranges[i - 1].to + 1)) return null;
	return ranges;
}
/** Batch 18: byVehicle → the vehicle cards; null = booked by people type (travelers, byType). Each vehicle's rows (whole
 *  vehicle for that group size): sorted, no gaps, inside 1..capacity; the first may start above 1. A vehicle with only
 *  "price" = one row 1..capacity. A vehicle the form can't price is left out; none left = null. ("bySeat" is gone.) */
export function mapVehicles(p: ServerPeople | null | undefined, apiBase = ''): VehicleRule | null {
	if (!p || p.mode !== 'byVehicle') return null;
	const vehicles: VehicleCard[] = [];
	for (const v of p.vehicles ?? []) {
		if (!v || !str(v.vehicleClassId) || vehicles.some((x) => x.id === str(v.vehicleClassId))) continue;
		const cap = whole(v.maxPeople) && v.maxPeople > 0 ? v.maxPeople : 0;
		if (!cap) continue;
		let ranges: SeatRange[] = (v.priceRanges ?? []).filter((r) => r && whole(r.from) && whole(r.to) && r.from! >= 1 && r.to! >= r.from! && r.to! <= cap && (money(r.price) ?? 0) > 0)
			.map((r) => { const price = money(r.price)!, old = money(r.oldPrice); return { from: r.from!, to: r.to!, price, oldPrice: old !== null && old > price ? old : null }; })
			.sort((a, b) => a.from - b.from);
		if (ranges.some((r, i) => i > 0 && r.from !== ranges[i - 1].to + 1)) continue; // gaps or overlaps: not priced
		if (!ranges.length) {
			const price = money(v.price);
			if (price === null || !(price > 0)) continue;
			ranges = [{ from: 1, to: cap, price, oldPrice: null }];
		}
		vehicles.push({ id: str(v.vehicleClassId), name: str(v.name, T.vehicleDefault).slice(0, 80), maxPeople: cap, minCapacity: whole(v.minCapacity) && v.minCapacity >= 1 && v.minCapacity <= cap ? v.minCapacity : null, imageUrl: imageUrl(v.imageUrl, apiBase), price: Math.min(...ranges.map((r) => r.price)), ranges });
	}
	if (!vehicles.length) return null;
	vehicles.sort((a, b) => a.price - b.price);
	return { mode: 'byVehicle', vehicles };
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** The option's pickup zones (server options[].pickup); null = no pickup to choose (mode none, or nothing usable). */
function mapPickup(p: NonNullable<NonNullable<ServerForm['product']>['options']>[number]['pickup']): PickupRule | null {
	if (!p || (p.mode !== 'places' && p.mode !== 'radius')) return null;
	const note = str(p.note) || null;
	if (p.mode === 'places') {
		const places = (p.places ?? []).filter((x) => x && str(x.id) && str(x.name))
			.map((x) => ({ id: str(x.id), name: str(x.name).slice(0, 120), lat: finite(x.lat) ? x.lat : null, lng: finite(x.lng) ? x.lng : null, price: money(x.price) ?? 0 }));
		return places.length ? { mode: 'places', note, places, center: null, rings: [] } : null;
	}
	const c = p.center;
	if (!c || !finite(c.lat) || !finite(c.lng)) return null;
	// Smallest ring first, like the server (it checks the rings in this order).
	const rings = (p.rings ?? []).filter((r) => r && finite(r.radiusKm) && r.radiusKm > 0)
		.map((r) => ({ id: str(r.id) || String(r.radiusKm), radiusKm: r.radiusKm as number, price: money(r.price) ?? 0 }))
		.sort((a, b) => a.radiusKm - b.radiusKm);
	return rings.length ? { mode: 'radius', note, places: [], center: { lat: c.lat, lng: c.lng, label: str(c.label) || null }, rings } : null;
}

/** Batch 12: an add-on; a paid one needs a price. "Required" never applies to an included one (part of the trip). */
function mapAddOn(e: NonNullable<NonNullable<ServerForm['product']>['extras']>[number]): AddOn | null {
	const pricing = e?.pricing === 'perPerson' || e?.pricing === 'perGroup' || e?.pricing === 'included' ? e.pricing : null;
	if (!e || !str(e.id) || !str(e.name) || !pricing) return null;
	const price = pricing === 'included' ? null : money(e.price);
	const peoplePrices: Record<string, number> = {};
	if (pricing === 'perPerson') for (const p of e.peopleTypePrices ?? []) { const v = money(p?.price); if (str(p?.peopleType) && v !== null) peoplePrices[str(p.peopleType)] = v; }
	const byType = Object.keys(peoplePrices).length > 0;
	if (pricing !== 'included' && price === null && !byType) return null;
	return { id: str(e.id), name: str(e.name).slice(0, 120), pricing, price: price ?? (byType ? 0 : null), peoplePrices: byType ? peoplePrices : null, required: pricing !== 'included' && e.required === true, type: str(e.type, 'other') };
}

function mapPeople(p: NonNullable<NonNullable<ServerForm['product']>['peopleTypes']>[number]): PeopleType | null {
	if (!p || !/^[a-z0-9_-]{1,32}$/i.test(str(p.code))) return null;
	const minCount = num(p.minCount, 0, 0, 500);
	return {
		code: str(p.code),
		label: str(p.label, str(p.code)),
		minAge: typeof p.minAge === 'number' ? p.minAge : null,
		maxAge: typeof p.maxAge === 'number' ? p.maxAge : null,
		minCount,
		maxCount: num(p.maxCount, 500, minCount, 500),
		countsInSeats: p.countsInSeats !== false,
	};
}

export function mapProduct(p: ServerForm['product'], linkName: string | null = null, apiBase = ''): Product | null {
	if (!p || !str(p.ref)) return null;
	// An option needs start times, or open-hours windows (sync with the back office, 22 Dec: those were left out).
	const options = (p.options ?? []).map((o) => mapOption(o, apiBase)).filter((o): o is ProductOption => !!o && (o.startTimes.length > 0 || !!o.windows?.length || !!o.noTime))
		.map((o) => (o.windows?.length ? { ...o, startTimes: [] } : o));
	const peopleTypes = (p.peopleTypes ?? []).map(mapPeople).filter((x): x is PeopleType => !!x);
	// Sync with the back office (22 Dec): an option is booked with its own people (types, travelers or seats); the
	// product's list is only a fallback. An option with none of them can't be booked; no option left: "not available".
	const bookable = options.filter((o) => o.vehicles || o.types?.length || peopleTypes.length);
	if (!bookable.length) return null;
	const minPeople = num(p.capacity?.minPeople, 1, 1, 500);
	return {
		id: str(p.ref),
		name: str(p.name) || linkName || T.yourBooking,
		category: ref(p.category),
		subCategory: ref(p.subCategory),
		verified: p.verified === true,
		currency: /^[A-Z]{3}$/.test(str(p.currency)) ? str(p.currency) : 'EUR',
		priceFrom: money(p.priceFrom),
		options: bookable,
		peopleTypes,
		capacity: { minPeople, maxPeople: num(p.capacity?.maxPeople, 500, minPeople, 500) },
		freeCancellationHours: typeof p.freeCancellationHours === 'number' && p.freeCancellationHours > 0 ? p.freeCancellationHours : null,
		pickup: { available: p.pickup?.available === true, note: str(p.pickup?.note) || null },
		// a same-site /api/… path is put on the API base, like the brand logo
		imageUrl: safeUrl(p.imageUrl, apiBase),
		addOns: (p.extras ?? []).map(mapAddOn).filter((x): x is AddOn => !!x).slice(0, 20),
	};
}

function mapSettings(s: ServerForm['formSettings']): FormSettings {
	const D = DEFAULT_SETTINGS;
	const d = s?.dates, t = s?.tickets, c = s?.contact;
	const first = HHMM.test(str(d?.firstSlot)) ? str(d?.firstSlot) : D.firstSlot;
	const last = HHMM.test(str(d?.lastSlot)) && str(d?.lastSlot) >= first ? str(d?.lastSlot) : D.lastSlot;
	const step = d?.slotStepMinutes === 15 || d?.slotStepMinutes === 30 || d?.slotStepMinutes === 60 ? d.slotStepMinutes : D.timeStepMinutes;
	const cl = c?.languages;
	const langs = Array.isArray(cl) ? cl.map((l) => str(l).toLowerCase()).filter((l) => /^[a-z]{2,3}$/.test(l)) : [];
	return {
		minNoticeHours: num(d?.minNoticeHours, D.minNoticeHours, 0, 24 * 30),
		bookAheadMonths: num(d?.maxMonthsAhead, D.bookAheadMonths, 1, 24),
		firstSlot: first,
		lastSlot: last,
		timeStepMinutes: step,
		maxTickets: num(t?.maxPerBooking, D.maxTickets, 1, 500),
		infantsCountTowardMax: typeof t?.infantsCountTowardMax === 'boolean' ? t.infantsCountTowardMax : D.infantsCountTowardMax,
		languages: langs.length ? langs : D.languages,
		allowPasteConfirmEmail: typeof c?.allowPasteConfirmEmail === 'boolean' ? c.allowPasteConfirmEmail : D.allowPasteConfirmEmail,
		helpWhatsapp: str(s?.help?.whatsappNumber).replace(/\D/g, '') || null,
		// Owner, 31 Dec: only a real false turns the flag off.
		guideFlagOnReceipt: s?.guideFlagOnReceipt !== false,
		look: parseLook(s?.appearance),
	};
}

export function mapFormResponse(raw: unknown, apiBase = '', linkName: string | null = null): LoadResult {
	const r = (raw ?? {}) as ServerForm;
	const brand = mapBrand(r.brand, apiBase);
	if (!brand) return { status: 'error' };
	const product = mapProduct(r.product, linkName, apiBase);
	if (!product) return { status: 'noProduct', brand };
	const settings = mapSettings(r.formSettings);
	const sp = r.formSettings?.payment ?? r.settings?.payment;
	// Batch 14: a Stripe publishable key (only pk_…: never anything else) means "pay on this page".
	const pk = /^pk_(test|live)_[A-Za-z0-9]{10,}$/.test(str(sp?.publishableKey)) ? str(sp?.publishableKey) : null;
	settings.payment = sp && sp.available === true
		? { available: true, timeToPayMinutes: num(sp.timeToPayMinutes, 30, 1, 1440), holdMinutes: Math.round(num(sp.holdMinutes, 15, 5, 60)), publishableKey: pk, mode: sp.mode === 'test' || sp.mode === 'live' ? sp.mode : pk?.startsWith('pk_test_') ? 'test' : pk ? 'live' : null }
		: null;
	const pr = (r.product as { payment?: { depositType?: string; depositValue?: number | null; allowFullPayment?: boolean } | null } | undefined)?.payment;
	product.payment = pr && (pr.depositType === 'fixed' || pr.depositType === 'percent') ? { depositType: pr.depositType, depositValue: money(pr.depositValue), allowFullPayment: pr.allowFullPayment === true } : null;
	return { status: 'ok', config: { brand, product, settings } };
}

/** GET /api/public/availability → 200. Unknown statuses count as closed. */
export function mapAvailability(raw: unknown, month: string): MonthAvailability {
	const r = (raw ?? {}) as { month?: string; currency?: string; days?: { date?: string; status?: string; priceFrom?: number | null; prices?: Record<string, Record<string, number>> | null;
		options?: Record<string, { status?: string; seatsLeft?: number | null } | null> | null }[] };
	const days: Record<string, DayAvailability> = {};
	for (const d of r.days ?? []) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(str(d?.date))) continue;
		const status = d.status === 'open' || d.status === 'full' ? d.status : 'closed';
		let prices: DayAvailability['prices'] = null;
		if (status === 'open' && d.prices && typeof d.prices === 'object') {
			prices = {};
			for (const [opt, byType] of Object.entries(d.prices)) {
				const m: Record<string, number> = {};
				for (const [k, v] of Object.entries(byType ?? {})) { const x = money(v); if (x !== null) m[k] = x; }
				prices[opt] = m;
			}
		}
		// Per option (V34: seats are per option): an option closed or full that day can't be picked (unknown = closed).
		let options: DayAvailability['options'] = null;
		if (d.options && typeof d.options === 'object') {
			options = {};
			for (const [opt, o] of Object.entries(d.options)) {
				const st = o?.status === 'open' || o?.status === 'full' ? o.status : 'closed';
				// seatsLeft: a whole number when the option has a seat limit that day; null = unlimited.
				options[opt] = { status: st, seatsLeft: st === 'open' && typeof o?.seatsLeft === 'number' && Number.isInteger(o.seatsLeft) && o.seatsLeft >= 0 ? o.seatsLeft : null };
			}
		}
		days[str(d.date)] = { status, priceFrom: status === 'open' ? money(d.priceFrom) : null, prices, options };
	}
	return { month: str(r.month, month), currency: /^[A-Z]{3}$/.test(str(r.currency)) ? str(r.currency) : 'EUR', days };
}

// 400 { error: "invalid_request", reasons: { field: code } } → the form's fields and its own text.
type Msg = string;
const REASONS: Record<string, { field: string | ((code: string) => string); text: Record<string, Msg> }> = {
	date: { field: 'date', text: { required: T.errDate, invalid: T.errDate, too_soon: T.errDateSoon, too_far: T.errDateFar, closed: T.errDayClosed, full: T.errDayFull } },
	time: { field: 'time', text: { required: T.errTime, invalid: T.errTime, not_offered: T.errTimeList } },
	tickets: { field: 'tickets', text: { none: T.errTickets, invalid: T.errTicketsBad, under_min: T.errTicketsMin, over_max: T.errTicketsMax, not_enough_seats: T.errSeats, no_vehicle_fits: T.errNoVehicle, too_few_people: T.errTicketsFew } },
	// Batch 18: the chosen vehicle (shown under the people and the vehicles, like tickets).
	vehicle: { field: 'tickets', text: { not_offered: T.errVehicleGone, too_small: T.errVehicleSmall, too_few_people: T.errVehicleFew } },
	fullName: { field: 'fullName', text: { required: T.errName, too_long: T.errNameLong } },
	note: { field: 'note', text: { too_long: T.errNoteLong } },
	// Batch 19: the safety items (step 2).
	safety: { field: 'safety', text: { invalid: T.errSafety, not_offered: T.errSafetyGone, over_max: T.errSafetyMax } },
	phone: { field: 'phone', text: { required: T.errPhone, invalid: T.errPhone } },
	email: { field: 'email', text: { required: T.errEmail, invalid: T.errEmail, too_long: T.errEmail } },
	optionId: { field: 'option', text: { required: T.errOption, invalid: T.errOption } },
	pickup: { field: 'pickup', text: { required: T.errPickup, invalid: T.errPickupBad, out_of_zone: T.errPickupOut, too_long: T.errPickupLong, not_offered: T.errPickupGone } },
	dropoff: { field: 'dropoff', text: { required: T.errDropoff, invalid: T.errDropoffBad, out_of_zone: T.errDropoffOut, too_long: T.errPickupLong } },
};

/** Field errors the form can show, and (owner, 18 Dec) every other 400 reason in plain words, so a reason the form
 *  has no field for is never hidden behind "Could not send" again (e.g. {"pickup":"required"} before the picker). */
export function mapSendErrorFields(raw: unknown): { fields: Record<string, string>; other: string[] } {
	const reasons = ((raw ?? {}) as { reasons?: Record<string, unknown> }).reasons;
	const fields: Record<string, string> = {};
	const other: string[] = [];
	if (!reasons || typeof reasons !== 'object') return { fields, other };
	for (const [key, code] of Object.entries(reasons)) {
		const r = REASONS[key];
		if (!r) { other.push(plainReason(key, String(code))); continue; }
		const m = r.text[String(code)] ?? Object.values(r.text)[0];
		const field = typeof r.field === 'function' ? r.field(String(code)) : r.field;
		if (!fields[field]) fields[field] = m;
	}
	return { fields, other };
}

/** "pickupAddress", "too_long" → "Pickup address: too long." */
export function plainReason(key: string, code: string): string {
	const name = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._]/g, ' ').toLowerCase().trim();
	const what = ({ required: 'missing', invalid: 'not valid', too_long: 'too long', not_offered: 'not offered', not_available: 'not available' } as Record<string, string>)[code] ?? code.replace(/_/g, ' ');
	return `${name.charAt(0).toUpperCase()}${name.slice(1)}: ${what}.`;
}

/** Batch 19: an option's safety items (booster / child seat), each kind once, in the server's order. A price below 0 is
 *  left out; no limit (or out of 1..20) = up to 20. */
function mapSafety(raw: { kind?: string; name?: string | null; price?: number | null; maxQuantity?: number | null }[] | null | undefined): SafetyItem[] {
	const out: SafetyItem[] = [];
	for (const x of raw ?? []) {
		const kind = x?.kind === 'booster' || x?.kind === 'child_seat' ? x.kind : null;
		const price = money(x?.price);
		if (!kind || price === null || price < 0 || out.some((y) => y.kind === kind)) continue;
		const max = whole(x?.maxQuantity) && x!.maxQuantity! >= 1 && x!.maxQuantity! <= 20 ? x!.maxQuantity! : 20;
		out.push({ kind, name: str(x?.name, kind === 'booster' ? T.boosterSeat : T.childSeat).slice(0, 60), price, maxQuantity: max });
	}
	return out;
}

/** An encoded polyline (precision 5, Google's format) → [lat, lng] points. Bad input → []. */
export function decodePolyline(enc: string): [number, number][] {
	const pts: [number, number][] = [];
	let i = 0, lat = 0, lng = 0;
	const next = (): number | null => {
		let shift = 0, result = 0, b: number;
		do {
			if (i >= enc.length) return null;
			b = enc.charCodeAt(i++) - 63;
			result |= (b & 0x1f) << shift;
			shift += 5;
		} while (b >= 0x20 && shift < 35);
		return result & 1 ? ~(result >> 1) : result >> 1;
	};
	while (i < enc.length) {
		const a = next(), b = next();
		if (a === null || b === null) return [];
		lat += a; lng += b;
		pts.push([lat / 1e5, lng / 1e5]);
	}
	return pts.every(([y, x]) => Math.abs(y) <= 90 && Math.abs(x) <= 180) ? pts : [];
}

/** options[].itinerary {stops[{name, lat, lng, …}], route{geometry}} → the stops that have a place (in order) and the
 *  road line. No stop with a place → null (no map). */
function mapItinerary(raw: unknown): Itinerary | null {
	const it = raw as { stops?: { name?: unknown; lat?: unknown; lng?: unknown }[]; route?: { geometry?: unknown; source?: unknown } | null } | null;
	if (!it || !Array.isArray(it.stops)) return null;
	const stops = it.stops
		.filter((x) => x && finite(x.lat) && finite(x.lng) && Math.abs(x.lat as number) <= 90 && Math.abs(x.lng as number) <= 180)
		.slice(0, 30)
		.map((x) => ({ name: str(x.name).slice(0, 80), lat: x.lat as number, lng: x.lng as number }));
	if (!stops.length) return null;
	// Owner, 31 Dec (real roads): only a real road is drawn; a "straight" route (straight segments) is no road.
	const g = typeof it.route?.geometry === 'string' && it.route.source !== 'straight' ? decodePolyline(it.route.geometry) : [];
	return { stops, route: g.length >= 2 ? g : null };
}
