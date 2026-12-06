// Atlas Wings public booking form v2 (design: design/booking-form/v2). ONE page, at the root.
// The client clicks a product on the brand's website; the link carries aw_product (+ aw_brand, utm_*).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOOKING_CONFIG, DEFAULT_BRAND } from '../../config/booking';
import { T } from '../../config/copy';
import { getForm, sendRequest } from '../../lib/api';
import { captureArrival, type Arrival } from '../../lib/arrival';
import { longDate } from '../../lib/dates';
import { mockApp, mockScenario, mockUi } from '../../lib/mock-data';
import type { Brand, FormConfig, FormSettings, MessagingApp, Product } from '../../lib/types';
import { FormCard, PhoneBar, PhoneSummary, ProductHeader, Summary } from './Form';
import { Ic } from './Icon';
import { buildRequest, clearDraft, emptyDraft, FIELD_ORDER, handleOf, loadDraft, sampleDraft, saveDraft, ticketTotal, validate, type Draft, type FieldKey } from './model';
import { Logo, Sk, StateCard, WaButton, waLink } from './ui';

type Load = 'loading' | 'ok' | 'error' | 'inactive' | 'noProduct';

// Shapes drawn by the loader (the real page with its text hidden on bones, at the exact size).
const LOADING_PRODUCT: Product = { id: '', name: 'Private airport transfer from Marrakech Menara Airport to your hotel or riad in the Medina, with a driver who waits', category: { id: '', name: 'Transport' }, subCategory: { id: '', name: 'Airport transfer' } };
const LOADING_SETTINGS: FormSettings = { minNoticeHours: 12, bookAheadDays: 365, timeStepMinutes: 30, maxTickets: 16 };

export default function BookingApp() {
	const [load, setLoad] = useState<Load>('loading');
	const [cfg, setCfg] = useState<FormConfig | null>(null);
	const [stateBrand, setStateBrand] = useState<Brand | null>(null);
	const [draft, setDraft] = useState<Draft>(() => emptyDraft());
	const [touched, setTouched] = useState<Set<FieldKey>>(new Set());
	const [submitted, setSubmitted] = useState(false);
	const [attempt, setAttempt] = useState(0); // bumps on each Send with errors, to scroll once
	const [sending, setSending] = useState(false);
	const [failed, setFailed] = useState(false);
	const [done, setDone] = useState<{ reference: string; draft: Draft } | null>(null);
	const [ui, setUi] = useState<{ time?: boolean; cc?: boolean }>({});
	const arrival = useRef<Arrival>({ brand: null, product: null, channel: {} });

	const fetchForm = useCallback(async () => {
		setLoad('loading');
		// No aw_brand in the link (or saved): PUBLIC_BRAND_ID, else the back office's default brand.
		const r = await getForm(arrival.current.product, arrival.current.brand ?? (import.meta.env.PUBLIC_BRAND_ID || null));
		if (r.status === 'noProduct') { setStateBrand(r.brand); setLoad('noProduct'); return; }
		if (r.status !== 'ok') { setLoad(r.status); return; }
		const c = r.config;
		if (BOOKING_CONFIG.accent === 'brand') document.documentElement.style.setProperty('--accent', c.brand.color);
		setCfg(c);
		let d = mockScenario() === 'filled' ? sampleDraft(c.settings) : loadDraft(c.product.id) ?? emptyDraft();
		const app = mockApp() as MessagingApp;
		if (BOOKING_CONFIG.messagingApps.includes(app)) d = { ...d, app, handle: app === 'telegram' ? '@emma_jw' : '', handleEdited: app === 'telegram' };
		setDraft(d);
		setLoad('ok');
	}, []);

	useEffect(() => {
		arrival.current = captureArrival();
		fetchForm();
	}, [fetchForm]);

	const settings = cfg?.settings;
	const product = cfg?.product;
	const brand = cfg?.brand ?? stateBrand ?? DEFAULT_BRAND;

	// Keep a draft (sessionStorage) so an error, a failed send or a reload loses nothing.
	useEffect(() => { if (load === 'ok' && product && !done) saveDraft(product.id, draft); }, [draft, load, product, done]);

	const allErrors = useMemo(() => (settings ? validate(draft, settings) : {}), [draft, settings]);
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
		setFailed(false);
		try {
			const res = await sendRequest(buildRequest(draft, product, brand.id, arrival.current.channel));
			clearDraft(product.id);
			setDone({ reference: res.reference, draft });
			window.scrollTo({ top: 0 });
		} catch {
			setFailed(true);
		} finally {
			setSending(false);
		}
	};

	// Dev only: open a state straight from the URL (?mock_ui=…), for checks and screenshots.
	useEffect(() => {
		if (load !== 'ok' || !product) return;
		const m = mockUi();
		if (!m.length) return;
		if (m.includes('err')) { setDraft({ ...emptyDraft(), tickets: { infant: 0, child: 0, adult: 0 }, email: 'emma.johansson@gmail', email2: 'emma.johanson@gmail.com', phoneCountry: 'GB', phone: '7911 123456', fullName: '' }); setSubmitted(true); }
		if (m.includes('failed')) setFailed(true);
		if (m.includes('sending')) setSending(true);
		if (m.includes('success')) setDone({ reference: 'AW-2026-0142', draft });
		setUi({ time: m.includes('time'), cc: m.includes('cc') });
	}, [load]); // eslint-disable-line react-hooks/exhaustive-deps

	const loading = load === 'loading';
	const full = load === 'error' || load === 'inactive' || load === 'noProduct' || !!done;
	const topBrand = load === 'inactive' ? DEFAULT_BRAND : brand;

	let body;
	if (load === 'error') {
		body = (
			<StateCard red icon="CloudCross" title={T.errLoadT} text={T.errLoadP}>
				<button type="button" className="btn out" onClick={fetchForm}><Ic n="Refresh" v="Linear" size={15} />{T.tryAgain}</button>
			</StateCard>
		);
	} else if (load === 'inactive') {
		body = <StateCard icon="Global" title={T.inactiveT} text={T.inactiveP}><WaButton href={waLink(DEFAULT_BRAND.whatsapp)} /></StateCard>;
	} else if (load === 'noProduct') {
		body = <StateCard icon="Ticket" title={T.noProductT} text={T.noProductP}><a className="btn out" href={brand.website}><Ic n="ArrowLeft2" size={15} />{T.backToSite}</a></StateCard>;
	} else if (done && product) {
		body = <Success reference={done.reference} draft={done.draft} product={product} brand={brand} />;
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
						<span className="secure"><Ic n="ShieldTick" size={15} />{T.secure}</span>
						<a className="help" href={waLink(topBrand.whatsapp)} target="_blank" rel="noopener noreferrer">
							<Ic n="Whatsapp" size={16} /><span className="desk-only">{T.helpLong}</span><span className="phone-only">{T.help}</span>
						</a>
					</span>
				</div>
			</header>
			<main className={`bf-main${full ? ' one' : ''}`}>
				{full ? <div className="bf-cols"><div className="bf-l">{body}</div></div> : (
					<>
						<ProductHeader product={p} brand={brand} loading={loading} />
						<div className="bf-cols">
							<div className="bf-l">
								<FormCard draft={draft} set={setDraft} settings={s} errors={errors} alertCount={alertCount} touch={touch} locked={sending} loading={loading} ui={ui} />
								<PhoneSummary product={p} draft={draft} loading={loading} failed={failed} />
							</div>
							<Summary product={p} draft={draft} loading={loading} sending={sending} failed={failed} onSend={send} />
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

function Success({ reference, draft, product, brand }: { reference: string; draft: Draft; product: Product; brand: Brand }) {
	const [copied, setCopied] = useState(false);
	const first = draft.fullName.trim().split(/\s+/)[0];
	const copy = async () => {
		try { await navigator.clipboard.writeText(reference); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ }
	};
	const recap = [draft.date && longDate(draft.date), draft.time, T.ticketsN(ticketTotal(draft.tickets))].filter(Boolean).join(' · ');
	return (
		<section className="card ok-card" aria-live="polite">
			<span className="ok-ic"><Ic n="TickCircle" v="Bold" size={48} /></span>
			<h2>{T.okTitle}</h2>
			<p className="st-s">{T.okThanks(first)}<b>{draft.email}</b>.</p>
			<div className="ref">
				<span className="muted">{T.ref}</span><b className="mono">{reference}</b>
				<button type="button" className="icon-btn cp" title={T.copy} aria-label={T.copy} onClick={copy}><Ic n={copied ? 'TickCircle' : 'Copy'} size={14} /></button>
				{copied && <span className="cp-ok" role="status">{T.copied}</span>}
			</div>
			<div className="ok-sum"><b className="ell" title={product.name}>{product.name}</b><span className="muted">{recap}</span></div>
			<p className="st-s">{T.okConfirm1}<b>{T.appNames[draft.app]}</b> ({handleOf(draft)}){T.okConfirm2}</p>
			<div className="ok-b"><WaButton href={waLink(brand.whatsapp, `${T.ref}: ${reference}`)} /></div>
		</section>
	);
}
