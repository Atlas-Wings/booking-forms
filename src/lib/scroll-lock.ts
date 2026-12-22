// Owner, 22 Dec: opening a dialog (calendar, Edit sheet, details sheet) must never change the page's scroll bar or
// move the content. So the page is NOT set to overflow: hidden (that removes the scroll bar and the content jumps
// sideways). The scroll bar stays as it is; while a dialog is open, the page just doesn't scroll: wheel, touch and
// scroll keys outside the dialog do nothing, and any other scroll (dragging the bar, scroll chaining out of the
// dialog) is put back. Dialogs nest (the calendar over the Edit sheet): the lock ends with the last one.

let count = 0;
let release: (() => void) | null = null;

const KEYS = new Set([' ', 'PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown']);
const inDialog = (t: EventTarget | null) => t instanceof Element && !!t.closest('[aria-modal="true"]');
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** Holds the page where it is until the returned function is called. */
export function lockScroll(): () => void {
	if (typeof window === 'undefined') return () => {};
	if (count++ === 0) {
		const x = window.scrollX, y = window.scrollY;
		const block = (e: Event) => { if (!inDialog(e.target)) e.preventDefault(); };
		const keys = (e: KeyboardEvent) => { if (KEYS.has(e.key) && !inDialog(e.target) && !typing(e.target)) e.preventDefault(); };
		const hold = () => { if (window.scrollX !== x || window.scrollY !== y) window.scrollTo({ left: x, top: y, behavior: 'instant' }); }; // instant: the page has scroll-behavior: smooth
		const opt = { passive: false } as const;
		document.addEventListener('wheel', block, opt);
		document.addEventListener('touchmove', block, opt);
		document.addEventListener('keydown', keys);
		window.addEventListener('scroll', hold);
		release = () => {
			document.removeEventListener('wheel', block);
			document.removeEventListener('touchmove', block);
			document.removeEventListener('keydown', keys);
			window.removeEventListener('scroll', hold);
		};
	}
	let done = false;
	return () => {
		if (done) return;
		done = true;
		if (--count === 0) { release?.(); release = null; }
	};
}
