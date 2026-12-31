// Owner decision, 31 Dec (design/today-2026-12-31/map-pins, V1): the itinerary's stops. The small drop pin (28 × 34 u)
// with the stop's number, ink; the stop the client looks at (hover / tap) in the accent colour. Each name in a white
// chip next to its pin, only where it fits (inside the map, over no other pin, chip or map button): on the small side
// map and on the phone some names stay hidden, and hover / tap still shows them, as before. Same family and layer as
// lib/mapMarks.ts (the pickup and drop-off pin): no React, no library; the layer lets every click through.

export interface StopScene {
	stops: { lat: number; lng: number; name: string }[];
	/** The stop the client looks at (accent), or null. */
	active: number | null;
	toPx: (lat: number, lng: number) => { x: number; y: number };
	/** Boxes the chips must not cover (the map's own buttons), in layer pixels. */
	avoid?: Rect[];
}
type Rect = { x1: number; y1: number; x2: number; y2: number };

const DROP = '<svg class="st-d" viewBox="0 0 36 44" aria-hidden="true"><path d="M18 1.5C9 1.5 2 8.4 2 17c0 6.6 4.6 12.3 9.4 17.2 2.6 2.6 4.8 5 5.8 7.1.3.6 1.3.6 1.6 0 1-2.1 3.2-4.5 5.8-7.1C29.4 29.3 34 23.6 34 17c0-8.6-7-15.5-16-15.5z" stroke="#fff" stroke-width="2.4"/></svg>';
const inter = (a: Rect, b: Rect) => !(a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1);

/** Draws the stops again (call it on every move, zoom and resize of the map, and when the active stop changes). */
export function drawStops(layer: HTMLElement, scene: StopScene): void {
	layer.textContent = '';
	const W = layer.clientWidth, H = layer.clientHeight;
	if (!W || !H || !scene.stops.length) return;
	const qs = scene.stops.map((s) => scene.toPx(s.lat, s.lng));
	// 1) the pins (the active one last, so it is on top).
	const order = scene.stops.map((_, i) => i).sort((a, b) => (a === scene.active ? 1 : 0) - (b === scene.active ? 1 : 0));
	let pw = 28, ph = 34;
	const pins: Rect[] = [];
	order.forEach((i) => {
		const m = document.createElement('span');
		m.className = `st-pin${i === scene.active ? ' on' : ''}`;
		m.innerHTML = `${DROP}<b>${i + 1}</b>`;
		m.style.left = `${qs[i].x}px`;
		m.style.top = `${qs[i].y}px`;
		layer.appendChild(m);
		pw = m.offsetWidth || pw; ph = m.offsetHeight || ph;
	});
	scene.stops.forEach((_, i) => pins.push({ x1: qs[i].x - pw / 2, x2: qs[i].x + pw / 2, y1: qs[i].y - ph, y2: qs[i].y }));
	// 2) the chips: the active stop first, then in order; right, left, above, below; none where none fits.
	const placed: Rect[] = [...(scene.avoid ?? [])];
	const gap = pw * 0.25, M = 6, BOTTOM = 16;
	const chipsOrder = scene.stops.map((_, i) => i).sort((a, b) => (b === scene.active ? 1 : 0) - (a === scene.active ? 1 : 0));
	chipsOrder.forEach((i) => {
		const q = qs[i];
		const c = document.createElement('span');
		c.className = `st-chip${i === scene.active ? ' on' : ''}`;
		c.dataset.i = String(i);
		c.textContent = scene.stops[i].name;
		c.title = scene.stops[i].name; // a long name ends with … (CSS); the full name on hover
		c.style.visibility = 'hidden';
		layer.appendChild(c);
		const w = c.offsetWidth, h = c.offsetHeight;
		const mid = q.y - ph / 2 - h / 2;
		const cand: [number, number][] = [[q.x + pw / 2 + gap, mid], [q.x - pw / 2 - gap - w, mid], [q.x - w / 2, q.y - ph - gap - h], [q.x - w / 2, q.y + gap]];
		const fit = cand.find(([x, y]) => {
			const r = { x1: x, y1: y, x2: x + w, y2: y + h };
			if (r.x1 < M || r.y1 < M || r.x2 > W - M || r.y2 > H - M - BOTTOM) return false;
			return !placed.some((b) => inter(b, r)) && !pins.some((p, j) => j !== i && inter(p, r));
		});
		if (!fit) { c.remove(); return; }
		c.style.left = `${fit[0]}px`;
		c.style.top = `${fit[1]}px`;
		c.style.visibility = '';
		placed.push({ x1: fit[0], y1: fit[1], x2: fit[0] + w, y2: fit[1] + h });
	});
}
