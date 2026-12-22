// Owner, 22 Dec: pay on the form's own page (Stripe Payment Element), no trip to Stripe's checkout page.
// The publishable key comes from the PUBLIC_STRIPE_PUBLISHABLE_KEY env var (Vercel); it is never in the repo.
// Without a key the form keeps the old way (the server's checkoutUrl, Stripe's page). The dev mock has a
// lookalike card form instead (no Stripe at all).
import type { Appearance, Stripe } from '@stripe/stripe-js';
import { USE_MOCK } from './api';

export const STRIPE_KEY: string = (import.meta.env.PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '').trim();
/** Card fields on the page: with a Stripe key, or in the dev mock. */
export const ON_PAGE_PAY = !!STRIPE_KEY || USE_MOCK;
/** The mock's lookalike card fields instead of Stripe's (dev only, no key). */
export const MOCK_CARD = USE_MOCK && !STRIPE_KEY;

let loading: Promise<Stripe | null> | null = null;
/** Stripe.js, loaded once, only when the card fields are shown. */
export function getStripe(): Promise<Stripe | null> {
	if (!STRIPE_KEY) return Promise.resolve(null);
	loading ??= import('@stripe/stripe-js').then((m) => m.loadStripe(STRIPE_KEY)).catch(() => { loading = null; return null; });
	return loading;
}

/** The Payment Element styled like the form's own fields (booking.css): font, 8px radius, field line, teal ring. */
export const APPEARANCE: Appearance = {
	theme: 'stripe',
	variables: {
		// The iframe can't use the form's self-hosted font without a CORS font file; system-ui is the fallback.
		fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
		fontSizeBase: '15px',
		colorPrimary: '#008768',
		colorText: '#1d1d1f',
		colorTextSecondary: '#6b6b73',
		colorTextPlaceholder: '#a1a1aa',
		colorDanger: '#c62828',
		colorBackground: '#ffffff',
		borderRadius: '8px',
		spacingUnit: '4px',
		gridRowSpacing: '14px',
		gridColumnSpacing: '14px',
		focusBoxShadow: '0 0 0 3px rgba(0, 135, 104, .35)',
		focusOutline: 'none',
	},
	rules: {
		'.Input': { border: '1px solid #d9d9de', boxShadow: 'none', padding: '14px 14px', lineHeight: '20px' },
		'.Input:focus': { border: '1px solid #008768', boxShadow: '0 0 0 3px rgba(0, 135, 104, .35)' },
		'.Input--invalid': { border: '1px solid #c62828', boxShadow: 'none' },
		'.Label': { fontSize: '14px', fontWeight: '600', color: '#1d1d1f', marginBottom: '6px' },
		'.Error': { fontSize: '13px' },
		'.Tab': { border: '1px solid #e4e4e7', boxShadow: 'none' },
		'.Tab--selected': { borderColor: '#008768', boxShadow: '0 0 0 1px #008768' },
	},
};
