// Owner, 22 Dec: pay on the form's own page (Stripe Payment Element), no trip to Stripe's checkout page.
// Batch 14 (design/batch-14/onpage-payment-contract.md): the publishable key comes from the API
// (GET /api/public/form → formSettings.payment.publishableKey), never from the repo or a build variable.
// Without a key the form keeps the old way (the server's checkoutUrl, Stripe's page). The dev mock has a
// lookalike card form instead (no Stripe at all).
import type { Appearance, Stripe } from '@stripe/stripe-js';
import { USE_MOCK } from './api';
import type { FormSettings } from './types';

/** The card fields on the page: the server gave a publishable key (or the dev mock). */
export const onPagePay = (s: FormSettings | null | undefined): boolean => !!s?.payment?.available && (!!s.payment.publishableKey || USE_MOCK);

const loading = new Map<string, Promise<Stripe | null>>();
/** Stripe.js, loaded once per key, only when the card fields are shown. */
export function getStripe(key: string): Promise<Stripe | null> {
	if (!key) return Promise.resolve(null);
	let p = loading.get(key);
	if (!p) {
		p = import('@stripe/stripe-js').then((m) => m.loadStripe(key)).catch(() => { loading.delete(key); return null; });
		loading.set(key, p);
	}
	return p;
}

/** The Payment Element styled like the form's own fields (booking.css): 8px radius, field line, teal ring. */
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
