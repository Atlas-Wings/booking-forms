// Owner, 31 Dec ("this button should never go beyond 1 row"): every main button (.btn-main) stays on one row, in every
// language, size and width, and its height never changes. The words are short first (copy); this is the safety:
// when a label still doesn't fit, its font steps down a little (to 80 % at most); then the button takes its short words
// ("Next: Pickup & extras" → "Next", the pay button "Pay deposit €20", then "Deposit €20": the price is never cut); then its side padding
// gets smaller and the leading icon goes (the arrow stays); only as the last way the label ends with "…", the full
// text in the tooltip and the aria-label.

const MIN = 0.8; // the smallest font, of the button's own size
const STEP = 0.5; // px

/** The label of the button that shows now (a pay button has a long and a short one). */
const labelOf = (b: HTMLElement) => [...b.querySelectorAll<HTMLElement>('.bt, .pb-t, .hold-l')].find((x) => x.getClientRects().length > 0) ?? null;
const over = (l: HTMLElement | null) => !!l && l.scrollWidth > l.clientWidth + 0.5;

function fit(b: HTMLElement) {
	if (!b.getClientRects().length) return;
	b.style.fontSize = '';
	b.classList.remove('tight', 'tighter', 'tiniest');
	if (b.dataset.fitTitle) { b.removeAttribute('title'); b.removeAttribute('aria-label'); delete b.dataset.fitTitle; }
	let l = labelOf(b);
	if (!over(l)) return;
	const base = parseFloat(getComputedStyle(b).fontSize) || 16;
	// (the countdown's words may go to 70 %: its clock has its own size and never shrinks)
	const min = b.classList.contains('hold') ? 0.7 : MIN;
	const shrink = () => { for (let s = base - STEP; over(l) && s >= base * min - 0.01; s -= STEP) b.style.fontSize = `${s}px`; };
	shrink();
	if (over(l) && b.querySelector('.pb-short, .bt-alt')) { b.style.fontSize = ''; b.classList.add('tight'); l = labelOf(b); shrink(); }
	if (over(l)) { b.style.fontSize = ''; b.classList.add('tighter'); l = labelOf(b); shrink(); }
	if (over(l) && b.querySelector('.pb-tiny')) { b.style.fontSize = ''; b.classList.add('tiniest'); l = labelOf(b); shrink(); } // "Deposit €20": the price stays whole
	if (over(l)) { const t = (b.textContent ?? '').replace(/\s+/g, ' ').trim(); b.title = t; b.setAttribute('aria-label', t); b.dataset.fitTitle = '1'; }
}

// A button whose width changes later (the receipt settling, a scrollbar, fonts) is fitted again; only a real change of
// width (over 1 px) counts, so fitting (which may change the width a little) can't loop.
const watched = new WeakSet<HTMLElement>();
const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((es) => es.forEach((e) => {
	const b = e.target as HTMLElement, w = Math.round(e.contentRect.width), was = Number(b.dataset.fitW ?? -1);
	if (Math.abs(w - was) > 1) { b.dataset.fitW = String(w); fit(b); }
})) : null;

/** Fits every main button in the page (call it after each render and on resize). */
export function fitButtons(root: ParentNode = document): void {
	// (owner, 31 Dec: the hold's countdown line too, .hold:not(.hold-x): its words step down, the clock and the (i) never)
	root.querySelectorAll<HTMLElement>('button.btn-main, .hold:not(.hold-x)').forEach((b) => { fit(b); if (ro && !watched.has(b)) { watched.add(b); ro.observe(b); } });
}
