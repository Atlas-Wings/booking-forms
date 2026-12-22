// Owner, 22 Dec (sketch design/…/images/23.png): pay on this page. A two-part Deposit | Full price switch, then
// "Pay with": "Credit or debit card" (Stripe Payment Element, styled like our fields) and PayPal ("Coming soon").
// The parent (BookingApp) drives the flow through `CardPay`: check the card fields before the booking is sent (no
// booking for a half-typed card), then confirm the PaymentIntent the server answers with, here on the page.
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { Stripe, StripeElements, StripePaymentElement } from '@stripe/stripe-js';
import { T } from '../../config/copy';
import { APPEARANCE, getStripe } from '../../lib/stripe';
import type { PayChoice } from '../../lib/types';
import { moneyFmt, type PayInfo } from './Form';
import { Ic } from './Icon';

/** What the page asks the card fields. Both answer an error message to show under the card, or null. */
export interface CardPay {
	/** Before the booking is sent: are the card fields complete and valid? */
	check(): Promise<string | null>;
	/** After the server answered with a PaymentIntent: pay it here (3-D Secure may leave for the bank and come back to
	 *  `returnUrl`). `amount` (cents) is the PaymentIntent's: the fields are set to it first if the form showed another. */
	confirm(clientSecret: string, returnUrl: string, billing: Billing, amount: number): Promise<string | null>;
}

/** The customer's details from step 3, given to Stripe at confirm (Stripe asks for none of them). */
export interface Billing { name: string; email: string; phone: string; country: string }

/** Stripe amounts are in the smallest unit (cents); a few currencies have none. */
const ZERO_DECIMAL = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
export const minor = (n: number, currency: string) => Math.round(n * (ZERO_DECIMAL.has(currency.toUpperCase()) ? 1 : 100));

export function PayOnPage({ pay, onChoice, cancelled, cardError, onCardError, cardRef, disabled, stripeKey, testMode }: {
	pay: PayInfo; onChoice: (c: PayChoice) => void; cancelled: boolean; cardError: string | null; onCardError: (m: string | null) => void;
	cardRef: Ref<CardPay>; disabled: boolean;
	/** The server's publishable key (null in the dev mock: lookalike fields). */
	stripeKey: string | null; testMode: boolean;
}) {
	const money = moneyFmt(pay.currency);
	const rest = (amt: number) => Math.round((pay.full - amt) * 100) / 100;
	return (
		<section className="sec-b" id="s-pay" data-field="pay">
			{cancelled && <p className="pay-back" role="status"><Ic n="InfoCircle" size={18} /><span><b>{T.payBackT}</b> {T.payBackP}</span></p>}
			<h2>{T.payHowT}</h2>
			{pay.fullOk ? (
				<div className="ptg" role="radiogroup" aria-label={T.payT}>
					{(['deposit', 'full'] as const).map((k) => {
						const on = pay.choice === k, amt = k === 'full' ? pay.full : pay.deposit, r = rest(amt);
						return (
							<label key={k} className={`ptg-o${on ? ' on' : ''}`}>
								<input type="radio" name="pay" className="sr-only" checked={on} disabled={disabled} onChange={() => onChoice(k)} />
								<span className={`radio${on ? ' on' : ''}`} />
								<span className="two grow"><b>{k === 'full' ? T.payFull : T.payDeposit}</b><small>{r > 0 ? T.payRest(money(r)) : T.payNoRest}</small></span>
								<b className="num ptg-a">{money(amt)}</b>
							</label>
						);
					})}
				</div>
			) : (
				<div className="paybox one">
					<span className="pr on"><Ic n="Wallet2" size={20} /><span className="two"><b>{T.payOne(money(pay.deposit), rest(pay.deposit) > 0 ? money(rest(pay.deposit)) : null)}</b><small>{T.payOneS}</small></span></span>
				</div>
			)}

			<div className="pw-h"><h3>{T.payWith}{testMode && <span className="test-b" title={T.payTestModeS}>{T.payTestMode}</span>}</h3><span className="pw-l"><Ic n="Lock1" size={13.5} />{T.payCheckout}</span></div>
			<div className="pm" role="radiogroup" aria-label={T.payWith}>
				<div className="pm-r on">
					<label className="pm-t">
						<input type="radio" name="paymethod" className="sr-only" checked readOnly />
						<span className="radio on" />
						<Ic n="Card" size={18} />
						<b>{T.payCard}</b>
					</label>
					<div className="pm-b">
						{stripeKey ? <StripeCard stripeKey={stripeKey} cardRef={cardRef} amount={minor(pay.now, pay.currency)} currency={pay.currency} disabled={disabled} onEdit={() => onCardError(null)} />
							: <MockCard cardRef={cardRef} disabled={disabled} onEdit={() => onCardError(null)} />}
						{cardError && <p className="card-err" role="alert"><Ic n="Danger" size={14.5} /><span>{cardError}</span></p>}
						<small className="pm-sec"><Ic n="Lock1" size={11.5} />{T.payS}</small>
					</div>
				</div>
				<div className="pm-r dis" aria-disabled="true">
					<span className="pm-t">
						<input type="radio" name="paymethod" className="sr-only" disabled />
						<span className="radio" />
						<span className="pp" aria-hidden>P</span>
						<b>{T.payPaypal}</b>
						<span className="soon"><Ic n="Clock" size={11} />{T.soon}</span>
					</span>
				</div>
			</div>
			<small className="note"><Ic n="Clock" size={12.5} />{T.payHold(pay.minutes)}</small>
		</section>
	);
}

/** The real card fields: Stripe's Payment Element (deferred PaymentIntent: no intent until the booking is sent). */
function StripeCard({ stripeKey, cardRef, amount, currency, disabled, onEdit }: { stripeKey: string; cardRef: Ref<CardPay>; amount: number; currency: string; disabled: boolean; onEdit: () => void }) {
	const box = useRef<HTMLDivElement>(null);
	const stripe = useRef<Stripe | null>(null);
	const els = useRef<StripeElements | null>(null);
	const el = useRef<StripePaymentElement | null>(null);
	const [state, setState] = useState<'load' | 'ok' | 'fail'>('load');
	useEffect(() => {
		let live = true;
		getStripe(stripeKey).then((s) => {
			if (!live) return;
			if (!s || !box.current) { setState('fail'); return; }
			stripe.current = s;
			const e = s.elements({ mode: 'payment', amount, currency: currency.toLowerCase(), allowedPaymentMethodTypes: ['card'], appearance: APPEARANCE });
			// Owner, 22 Dec: only the card number, expiry and security code (plus Apple Pay / Google Pay when the device has
			// them). No Link ("Secure, fast checkout with Link", "Save my information": email, mobile, name): the form
			// already has those. Name, email, phone and the country (from the phone field) are sent at confirm.
			// postalCode 'auto': Stripe asks for it only for the few cards that need it (US, UK, Canada).
			const pe = e.create('payment', {
				layout: 'tabs',
				fields: { billingDetails: { name: 'never', email: 'never', phone: 'never', address: { country: 'never', postalCode: 'auto' } } },
				wallets: { applePay: 'auto', googlePay: 'auto', link: 'never' },
			});
			pe.on('ready', () => live && setState('ok'));
			pe.on('change', () => onEdit());
			pe.mount(box.current);
			els.current = e; el.current = pe;
		});
		return () => { live = false; el.current?.destroy(); el.current = null; els.current = null; };
	}, []); // eslint-disable-line react-hooks/exhaustive-deps
	// The amount follows Deposit / Full price.
	const shown = useRef(amount);
	useEffect(() => { shown.current = amount; els.current?.update({ amount }); }, [amount]);
	useEffect(() => { el.current?.update({ readOnly: disabled }); }, [disabled]);
	useImperativeHandle(cardRef, () => ({
		async check() {
			if (!els.current) return T.cardNotReady;
			const { error } = await els.current.submit();
			return error ? error.message ?? T.cardCheck : null;
		},
		async confirm(clientSecret, returnUrl, billing, amt) {
			if (!stripe.current || !els.current) return T.cardNotReady;
			// The contract: the PaymentIntent's amount wins (the server sets the price).
			if (amt > 0 && amt !== shown.current) {
				shown.current = amt;
				els.current.update({ amount: amt });
				const { error } = await els.current.submit(); // Stripe: submit again after an update
				if (error) return error.message ?? T.cardCheck;
			}
			const { error } = await stripe.current.confirmPayment({
				elements: els.current, clientSecret, redirect: 'if_required',
				confirmParams: { return_url: returnUrl, payment_method_data: { billing_details: { name: billing.name, email: billing.email, phone: billing.phone, address: { country: billing.country } } } },
			});
			return error ? error.message ?? T.cardDeclined : null;
		},
	}), []);
	return (
		<>
			<div ref={box} className={`stripe-pe${state === 'load' ? ' wait' : ''}`} />
			{state === 'load' && <div className="card-sk" aria-hidden><span /><span /><span /></div>}
			{state === 'fail' && <p className="card-err" role="alert"><Ic n="Danger" size={14.5} /><span>{T.cardLoadFail}</span></p>}
		</>
	);
}

/** Dev mock only (no key from the server): lookalike card fields, so the page and the flow can be checked without Stripe.
 *  4000 0000 0000 0002 is declined, like Stripe's test card; any other full number is paid. */
function MockCard({ cardRef, disabled, onEdit }: { cardRef: Ref<CardPay>; disabled: boolean; onEdit: () => void }) {
	const [num, setNum] = useState(''), [exp, setExp] = useState(''), [cvc, setCvc] = useState('');
	const digits = num.replace(/\D/g, '');
	useImperativeHandle(cardRef, () => ({
		async check() {
			if (digits.length < 15) return T.cardIncomplete;
			if (!/^\d{2} \/ \d{2}$/.test(exp)) return T.cardExpIncomplete;
			if (cvc.length < 3) return T.cardCvcIncomplete;
			return null;
		},
		async confirm() {
			await new Promise((r) => setTimeout(r, 1200));
			return digits.endsWith('0002') ? T.cardDeclined : null;
		},
	}), [digits, exp, cvc]);
	return (
		<div className="cardf">
			<label className="lbl cf-n"><span>{T.cardNumber}</span>
				<span className="in"><input inputMode="numeric" autoComplete="cc-number" placeholder="1234 1234 1234 1234" value={num} disabled={disabled} maxLength={19}
					onChange={(e) => { onEdit(); setNum(e.target.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ')); }} />
					<span className="cbr" aria-hidden><i className="v">VISA</i><i className="m"><b /><b /></i><i className="a">AMEX</i></span></span></label>
			<label className="lbl"><span>{T.cardExp}</span>
				<span className="in"><input inputMode="numeric" autoComplete="cc-exp" placeholder="MM / YY" value={exp} disabled={disabled} maxLength={7}
					onChange={(e) => { onEdit(); const d = e.target.value.replace(/\D/g, '').slice(0, 4); setExp(d.length > 2 ? `${d.slice(0, 2)} / ${d.slice(2)}` : d); }} /></span></label>
			<label className="lbl"><span>{T.cardCvc}</span>
				<span className="in"><input inputMode="numeric" autoComplete="cc-csc" placeholder="CVC" value={cvc} disabled={disabled} maxLength={4}
					onChange={(e) => { onEdit(); setCvc(e.target.value.replace(/\D/g, '').slice(0, 4)); }} /><Ic n="Card" size={16} /></span></label>
		</div>
	);
}
