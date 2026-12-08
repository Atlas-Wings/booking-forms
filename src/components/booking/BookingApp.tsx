// Atlas Wings public booking form v2 (design: design/booking-form/v2). ONE page, at the root.
// The client clicks a product on the brand's website; the link carries aw_product (+ aw_brand, utm_*).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOOKING_CONFIG, DEFAULT_BRAND, DEFAULT_SETTINGS, MESSAGING_APPS } from '../../config/booking';
import { T } from '../../config/copy';
import { getAvailability, getForm, isSendError, sendRequest } from '../../lib/api';
import { captureArrival, type Arrival } from '../../lib/arrival';
import { longDate } from '../../lib/dates';
import { mockApp, mockScenario, mockUi } from '../../lib/mock-data';
import type { Brand, DayAvailability, FormConfig, FormSettings, MessagingApp, Product } from '../../lib/types';
import { FormCard, PhoneBar, PhoneSummary, ProductHeader, Summary, type SendNotice } from './Form';
import type { MonthState } from './Pickers';
import { buildRequest, clearDraft, emptyDraft, fitDraft, FIELD_ORDER, handleOf, loadDraft, optionOf, sampleDraft, saveDraft, ticketTotal, validate, type Draft, type Errors, type FieldKey } from './model';
import { Logo, Sk, StateCard, WaButton, waLink } from './ui';

type Load = 'loading' | 'ok' | 'error' | 'inactive' | 'noProduct';

/** Our own text for a server field error that comes without a message. */
const FIELD_MSG: Record<FieldKey, string> = {
	date: T.errDate, option: T.errOption, time: T.errTime, tickets: T.errTickets, fullName: T.errName, phone: T.errPhone, email: T.errEmail, email2: T.errEmail2,
	app: T.errAppOffered, handle: T.errHandleOther, language: T.errLanguage,
};

// Shapes drawn by the loader (the real page with its text hidden on bones, at the exact size).
const LOADING_PRODUCT: Product = {
	id: '', name: 'Private airport transfer from Marrakech Menara Airport to your hotel or riad in the Medina, with a driver who waits',
	category: { id: '', name: 'Transport' }, subCategory: { id: '', name: 'Airport transfer' }, verified: false, currency: 'EUR', priceFrom: 20,
	options: [{ id: 'o', name: 'Standard', description: null, durationMinutes: null, startTimes: ['09:00'], prices: {} }],
	peopleTypes: [
		{ code: 'adult', label: 'Adult', minAge: 18, maxAge: 99, minCount: 1, maxCount: 16, countsInSeats: true },
		{ code: 'child', label: 'Child', minAge: 4, maxAge: 17, minCount: 0, maxCount: 16, countsInSeats: true },
	],
	capacity: { minPeople: 1, maxPeople: 16 }, freeCancellationHours: 24,
};
const LOADING_SETTINGS: FormSettings = DEFAULT_SETTINGS;

export default function BookingApp() {
	const [load, setLoad] = useState<Load>('loading');
	const [cfg, setCfg] = useState<FormConfig | null>(null);
	const [stateBrand, setStateBrand] = useState<Brand | null>(null);
	const [draft, setDraft] = useState<Draft>(() => emptyDraft());
	const [touched, setTouched] = useState<Set<FieldKey>>(new Set());
	const [submitted, setSubmitted] = useState(false);
	const [attempt, setAttempt] = useState(0); // bumps on each Send with errors, to scroll once
	const [sending, setSending] = useState(false);
	const [failed, setFailed] = useState<SendNotice>(null);
	const [serverErrors, setServerErrors] = useState<Errors>({}); // field errors sent back by the server
	const [honeypot, setHoneypot] = useState('');
	const startedAt = useRef<Date | null>(null); // when the form was ready to fill (anti-spam timing)
	const [done, setDone] = useState<{ reference: string; draft: Draft } | null>(null);
	const [ui, setUi] = useState<{ time?: boolean; cc?: boolean }>({});
	const arrival = useRef<Arrival>({ brand: null, product: null, productName: null, channel: {} });
	const [months, setMonths] = useState<Record<string, MonthState>>({}); // GET /api/public/availability, per month

	const fetchForm = useCallback(async () => {
		setLoad('loading');
		// No aw_brand in the link (or saved): PUBLIC_BRAND_ID, else the back office's default brand.
		const r = await getForm(arrival.current.product, arrival.current.brand ?? (import.meta.env.PUBLIC_BRAND_ID || null), arrival.current.productName);
		if (r.status === 'noProduct') { setStateBrand(r.brand); setLoad('noProduct'); return; }
		if (r.status !== 'ok') { setLoad(r.status); return; }
		const c = r.config;
		if (BOOKING_CONFIG.accent === 'brand') document.documentElement.style.setProperty('--accent', c.brand.color);
		setCfg(c);
		setMonths({});
		let d = mockScenario() === 'filled' ? sampleDraft(c.settings, c.product) : fitDraft(loadDraft(c.product.id) ?? emptyDraft(c.settings, c.product), c.settings, c.product);
		const app = mockApp() as MessagingApp;
		if (MESSAGING_APPS.includes(app)) d = { ...d, app, handle: app === 'telegram' ? '@emma_jw' : '', handleEdited: app === 'telegram' };
		setDraft(d);
		startedAt.current = new Date();
		setLoad('ok');
	}, []);

	useEffect(() => {
		arrival.current = captureArrival();
		fetchForm();
	}, [fetchForm]);

	const settings = cfg?.settings;
	const product = cfg?.product;
	const brand = cfg?.brand ?? stateBrand ?? DEFAULT_BRAND;

	// The open, closed and full days, loaded one month at a time when the date picker shows it.
	const loadMonth = useCallback(async (month: string) => {
		if (!cfg) return;
		setMonths((m) => ({ ...m, [month]: 'loading' }));
		try {
			const a = await getAvailability(cfg.product.id, cfg.brand.id, month);
			setMonths((m) => ({ ...m, [month]: a }));
		} catch {
			setMonths((m) => ({ ...m, [month]: 'error' }));
		}
	}, [cfg]);
	const monthOfDate = draft.date.slice(0, 7);
	const dayState = months[monthOfDate];
	const day: DayAvailability | null = draft.date && typeof dayState === 'object' ? dayState.days[draft.date] ?? { status: 'closed', priceFrom: null, prices: null } : null;
	// A saved draft's date is checked too: load its month even if the picker shows another one.
	useEffect(() => { if (load === 'ok' && monthOfDate && !months[monthOfDate]) loadMonth(monthOfDate); }, [load, monthOfDate, months, loadMonth]);

	// Keep a draft (sessionStorage) so an error, a failed send or a reload loses nothing.
	useEffect(() => { if (load === 'ok' && product && !done) saveDraft(product.id, draft); }, [draft, load, product, done]);

	// A server field error stays until that part of the form changes.
	const lastDraft = useRef(draft);
	useEffect(() => {
		if (lastDraft.current !== draft) { lastDraft.current = draft; setServerErrors((e) => (Object.keys(e).length ? {} : e)); }
	}, [draft]);
	const allErrors = useMemo<Errors>(() => ({ ...serverErrors, ...(settings && product ? validate(draft, settings, product, day) : {}) }), [draft, settings, product, day, serverErrors]);
	// Fields are checked when you leave them; all of them after a Send.
	const errors = useMemo(() => Object.fromEntries(Object.entries(allErrors).filter(([k]) => submitted || touched.has(k as FieldKey))), [allErrors, submitted, touched]);
	const alertCount = submitted ? Object.keys(errors).length : 0;
	const touch = useCallback((k: FieldKey) => setTouched((s) => (s.has(k) ? s : new Set(s).add(k))), []);

	// After Send with errors: scroll to the first wrong field and focus it.
	useEffect(() => {
		if (!attempt) return;
		const first = FIELD_ORDER.find((k) => allErrors[k]);
		const el = first && document.querySelector<HTMLElement>(`[data-field="${first}"]`);
		if (!el) return;
		el.scrollIntoView({ behavior: 'smooth', block: 'center' });
		el.querySelector<HTMLElement>('input:not([type=radio]), button:not([disabled]), select, textarea')?.focus({ preventScroll: true });
	}, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps

	const send = async () => {
		if (!settings || !product || sending) return;
		setSubmitted(true);
		if (Object.keys(allErrors).length) { setAttempt((a) => a + 1); return; }
		setSending(true);
		setFailed(null);
		const started = startedAt.current ?? new Date();
		try {
			const res = await sendRequest(buildRequest(draft, product, brand.id, arrival.current.channel,
				{ website: honeypot, startedAt: started.toISOString() }, arrival.current.productName));
			clearDraft(product.id);
			setDone({ reference: res.reference, draft });
			window.scrollTo({ top: 0 });
		} catch (e) {
			const err = isSendError(e) ? e : { kind: 'failed' as const };
			if (err.kind === 'validation') {
				// Server field errors land under their fields, like our own checks.
				const fields = Object.fromEntries(Object.entries(err.fields).map(([k, m]) => [k, m || FIELD_MSG[k as FieldKey] || T.failedT]));
				setServerErrors(fields as Errors);
				lastDraft.current = draft;
				setAttempt((a) => a + 1);
				// The day became full or closed since the page loaded: load its days again, so the picker shows it.
				if (err.fields.date || err.fields.tickets === T.errSeats) loadMonth(draft.date.slice(0, 7));
			} else if (err.kind === 'rateLimited') {
				setFailed({ t: T.rateT, p: T.rateP(err.retryAfterSeconds ? Math.ceil(err.retryAfterSeconds / 60) : null) });
			} else if (err.kind === 'inactive') {
				setLoad('inactive');
			} else if (err.kind === 'noProduct') {
				setStateBrand(err.brand ?? brand);
				setLoad('noProduct');
			} else {
				setFailed({ t: T.failedT, p: T.failedP });
			}
		} finally {
			setSending(false);
		}
	};

	// Dev only: open a state straight from the URL (?mock_ui=…), for checks and screenshots.
	useEffect(() => {
		if (load !== 'ok' || !product) return;
		const m = mockUi();
		if (!m.length) return;
		if (m.includes('err')) { setDraft({ ...emptyDraft(settings, product), tickets: {}, email: 'emma.johansson@gmail', email2: 'emma.johanson@gmail.com', phoneCountry: 'GB', phone: '7911 123456', fullName: '' }); setSubmitted(true); }
		if (m.includes('failed')) setFailed({ t: T.failedT, p: T.failedP });
		if (m.includes('rate')) setFailed({ t: T.rateT, p: T.rateP(5) });
		if (m.includes('sending')) setSending(true);
		if (m.includes('success')) setDone({ reference: 'AW-7K3Q9', draft });
		setUi({ time: m.includes('time'), cc: m.includes('cc') });
	}, [load]); // eslint-disable-line react-hooks/exhaustive-deps

	const loading = load === 'loading';
	const full = load === 'error' || load === 'inactive' || load === 'noProduct' || !!done;
	const topBrand = load === 'inactive' ? DEFAULT_BRAND : brand;
	// "Help on WhatsApp" / "Message us": the Form settings help number. None (or no settings yet): hidden.
	const helpWa = waLink(settings?.helpWhatsapp ?? null);

	let body;
	if (load === 'error') {
		body = (
			<StateCard red title={T.errLoadT} text={helpWa ? T.errLoadP : T.errLoadPNoWa}>
				<button type="button" className="btn out" onClick={fetchForm}>{T.tryAgain}</button>
			</StateCard>
		);
	} else if (load === 'inactive') {
		body = <StateCard title={T.inactiveT} text={helpWa ? T.inactiveP : T.inactivePNoWa}><WaButton href={helpWa} /></StateCard>;
	} else if (load === 'noProduct') {
		body = <StateCard title={T.noProductT} text={T.noProductP}><a className="btn out" href={brand.website}>{T.backToSite}</a></StateCard>;
	} else if (done && product) {
		body = <Success reference={done.reference} draft={done.draft} product={product} helpWa={settings?.helpWhatsapp ?? null} />;
	}

	const p = product ?? LOADING_PRODUCT;
	const s = settings ?? LOADING_SETTINGS;
	return (
		<div className="bf">
			<header className="bf-top">
				<div className="bf-top-in">
					{loading ? <span className="brand" aria-hidden><Sk w={28} h={28} r={8} /><Sk w={150} h={12} /></span>
						: <span className="brand"><Logo brand={topBrand} /><b className="ell" title={topBrand.name}>{topBrand.name}</b></span>}
					<span className="top-r">
						<span className="secure">{T.secure}</span>
						{helpWa && (
							<a className="help" href={helpWa} target="_blank" rel="noopener noreferrer">
								<span className="desk-only">{T.helpLong}</span><span className="phone-only">{T.help}</span>
							</a>
						)}
					</span>
				</div>
			</header>
			<main className={`bf-main${full ? ' one' : ''}`}>
				{full ? <div className="bf-cols"><div className="bf-l">{body}</div></div> : (
					<>
						<ProductHeader product={p} brand={brand} loading={loading} />
						<div className="bf-cols">
							<div className="bf-l">
								<FormCard draft={draft} set={setDraft} settings={s} product={p} day={day} months={months} onMonth={loadMonth} errors={errors} alertCount={alertCount} touch={touch} locked={sending} loading={loading} ui={ui} honeypot={honeypot} setHoneypot={setHoneypot} />
								<PhoneSummary product={p} draft={draft} day={day} loading={loading} failed={failed} />
							</div>
							<Summary product={p} draft={draft} day={day} loading={loading} sending={sending} failed={failed} onSend={send} />
						</div>
					</>
				)}
				<footer className="bf-foot muted">
					{T.footer(new Date().getFullYear())} · <a href={BOOKING_CONFIG.termsUrl}>{T.terms}</a> · <a href={BOOKING_CONFIG.privacyUrl}>{T.privacy}</a>
				</footer>
			</main>
			{!full && <PhoneBar draft={draft} loading={loading} sending={sending} onSend={send} />}
		</div>
	);
}

function Success({ reference, draft, product, helpWa }: { reference: string; draft: Draft; product: Product; helpWa: string | null }) {
	const [copied, setCopied] = useState(false);
	const first = draft.fullName.trim().split(/\s+/)[0];
	const copy = async () => {
		try { await navigator.clipboard.writeText(reference); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ }
	};
	const option = product.options.length > 1 ? optionOf(draft, product)?.name : null;
	const recap = [option, draft.date && longDate(draft.date), draft.time, T.ticketsN(ticketTotal(draft.tickets))].filter(Boolean).join(' · ');
	return (
		<section className="card ok-card" aria-live="polite">
			<span className="ok-ic"></span>
			<h2>{T.okTitle}</h2>
			<p className="st-s">{T.okThanks(first)}<b>{draft.email}</b>.</p>
			<div className="ref">
				<span className="muted">{T.ref}</span><b className="mono">{reference}</b>
				<button type="button" className="btn out sm cp" onClick={copy} aria-live="polite">{copied ? T.copied : T.copy}</button>
			</div>
			<div className="ok-sum"><b className="ell" title={product.name}>{product.name}</b><span className="muted">{recap}</span></div>
			<p className="st-s">{T.okConfirm1}<b>{T.appNames[draft.app]}</b> ({handleOf(draft)}){T.okConfirm2}</p>
			{helpWa && <div className="ok-b"><WaButton href={waLink(helpWa, `${T.ref}: ${reference}`)} /></div>}
		</section>
	);
}
