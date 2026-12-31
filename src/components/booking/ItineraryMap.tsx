// Owner, 23 Dec: the chosen option's itinerary on step 1 (it replaces "Why book with …"): its stops in order, the
// stored road route (no road: pins only, never a straight line, owner 31 Dec), numbered pins, the stop name on hover / tap. Same map tech and look as the
// pickup map: Google first (lib/maps.ts), OpenStreetMap with Leaflet as the fallback (loaded on demand); a Google
// failure during the visit rebuilds it on OpenStreetMap in a fresh element.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';
import { loadGoogle, useMapsMode, watchGoogleErrors } from '../../lib/maps';
import type { Itinerary, Product } from '../../lib/types';
import type { Draft } from './model';
import { currentLook } from '../../lib/appearance';
import { T } from '../../config/copy';
import { useIsPhone } from './ui';
import { makeMarkLayer } from '../../lib/mapMarks';
import { drawStops } from '../../lib/stopMarks';
import '../../styles/map-marks.css';

/** Owner, 31 Dec (map pins V1): the small stop pin's size in pixels (28 × 34 u), for the invisible handles. */
function stopPx(el: HTMLElement): { w: number; h: number } {
	const p = document.createElement('span');
	p.style.cssText = 'position:absolute;visibility:hidden;width:calc(28 * var(--u));height:calc(34 * var(--u))';
	el.appendChild(p);
	const r = { w: p.offsetWidth || 28, h: p.offsetHeight || 34 };
	p.remove();
	return r;
}
const avoidIn = (layer: HTMLElement) => {
	const b = layer.getBoundingClientRect();
	return [...(layer.parentElement?.querySelectorAll<HTMLElement>('.leaflet-control-zoom, .leaflet-control-attribution, .gmnoprint, .gm-style-cc') ?? [])].map((e) => { const r = e.getBoundingClientRect(); return { x1: r.left - b.left - 4, y1: r.top - b.top - 4, x2: r.right - b.left + 4, y2: r.bottom - b.top + 4 }; }).filter((r) => r.x2 > r.x1 && r.y2 > r.y1);
};

const loadLeaflet = (): Promise<any> => import('leaflet').then((m: any) => m.default ?? m);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function ItineraryMap({ it, title }: { it: Itinerary; title: string }) {
	const el = useRef<HTMLDivElement>(null);
	const key = JSON.stringify(it);
	const mode = useMapsMode();

	useEffect(() => {
		if (mode === null) return;
		let gone = false;
		let cleanup = () => {};
		const look = currentLook(), accent = look.accent;
		const line: [number, number][] = it.route ?? []; // a real road, or nothing
		if (mode) {
			loadGoogle().then((g) => {
				if (gone || !el.current) return;
				cleanup = watchGoogleErrors(el.current);
				const map = new g.maps.Map(el.current, { disableDefaultUI: true, zoomControl: true, gestureHandling: 'cooperative', clickableIcons: false });
				if (line.length >= 2) new g.maps.Polyline({ map, path: line.map(([lat, lng]) => ({ lat, lng })), strokeColor: accent, strokeOpacity: 0.85, strokeWeight: 4, clickable: false });
				const info = new g.maps.InfoWindow();
				const bounds = new g.maps.LatLngBounds();
				// The stops are drawn in the marks layer (lib/stopMarks.ts); each marker is only an invisible handle (same size
				// and tip as the small pin) for the hover title and the tap, as before.
				const px = stopPx(el.current);
				const hit = { url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${px.w}" height="${px.h}"/>`)}`, scaledSize: new g.maps.Size(px.w, px.h), anchor: new g.maps.Point(px.w / 2, px.h) };
				const layer = makeMarkLayer(el.current);
				const ov = new g.maps.OverlayView();
				let active: number | null = null;
				const redraw = () => {
					const proj = ov.getProjection?.();
					if (!proj) return;
					drawStops(layer, { stops: it.stops, active, avoid: avoidIn(layer), toPx: (lat, lng) => { const q = proj.fromLatLngToContainerPixel(new g.maps.LatLng(lat, lng)); return { x: q.x, y: q.y }; } });
				};
				ov.onAdd = () => {}; ov.onRemove = () => {}; ov.draw = redraw;
				ov.setMap(map);
				map.addListener('bounds_changed', redraw);
				const stopG = cleanup;
				cleanup = () => { stopG(); ov.setMap(null); layer.remove(); };
				it.stops.forEach((s, i) => {
					const m = new g.maps.Marker({ map, position: { lat: s.lat, lng: s.lng }, title: `${i + 1}. ${s.name}`, icon: hit });
					m.addListener('click', () => { active = i; redraw(); info.setContent(`<b>${i + 1}. ${esc(s.name)}</b>`); info.open({ map, anchor: m }); });
					m.addListener('mouseover', () => { active = i; redraw(); });
					bounds.extend(m.getPosition());
				});
				line.forEach(([lat, lng]) => bounds.extend({ lat, lng }));
				if (it.stops.length === 1 && !it.route) { map.setCenter({ lat: it.stops[0].lat, lng: it.stops[0].lng }); map.setZoom(12); } else map.fitBounds(bounds, 40);
			}).catch(() => {});
		} else {
			loadLeaflet().then((L) => {
				if (gone || !el.current) return;
				const map = L.map(el.current, { scrollWheelZoom: false, attributionControl: true });
				L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
				if (line.length >= 2) L.polyline(line, { color: accent, weight: 4, opacity: 0.85, interactive: false }).addTo(map);
				// The stops are drawn in the marks layer (lib/stopMarks.ts); each marker is an invisible handle (same size and tip
				// as the small pin): hover on a computer, a tap too, shows its name, as before; it becomes the accent stop.
				const px = stopPx(el.current);
				const layer = makeMarkLayer(map.getContainer());
				let active: number | null = null;
				const redraw = () => drawStops(layer, { stops: it.stops, active, avoid: avoidIn(layer), toPx: (lat, lng) => map.latLngToContainerPoint([lat, lng]) });
				const pins = it.stops.map((s, i) => {
					const icon = L.divIcon({ className: 'aw-stop-hit', html: '', iconSize: [px.w, px.h], iconAnchor: [px.w / 2, px.h] });
					const m = L.marker([s.lat, s.lng], { icon, title: `${i + 1}. ${s.name}`, keyboard: true }).addTo(map);
					m.bindTooltip(`${i + 1}. ${esc(s.name)}`, { direction: 'top', offset: [0, -px.h] });
					m.on('click', () => { active = i; redraw(); m.openTooltip(); });
					m.on('mouseover focus', () => { active = i; redraw(); });
					// The name is already on the map in its chip: no second copy in a tooltip (only for a name that had no room).
					m.on('tooltipopen', () => { if (layer.querySelector(`.st-chip[data-i="${i}"]`)) m.closeTooltip(); });
					return m;
				});
				map.on('move zoom viewreset resize', redraw);
				const all = L.latLngBounds([...line, ...it.stops.map((s) => [s.lat, s.lng])]);
				if (it.stops.length === 1 && !it.route) map.setView([it.stops[0].lat, it.stops[0].lng], 12);
				else map.fitBounds(all, { padding: [40, 40] }); // (room for the pins above their stops and the names)
				redraw();
				const ro = new ResizeObserver(() => map.invalidateSize());
				ro.observe(el.current);
				cleanup = () => { ro.disconnect(); pins.forEach((p) => p.remove()); map.remove(); layer.remove(); };
			}).catch(() => {});
		}
		return () => { gone = true; cleanup(); };
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [key, mode]);

	return (
		<div className="it-map">
			<div className="it-map-box" role="region" aria-label={T.itineraryMap(title)}><div ref={el} key={String(mode)} className="it-map-el" /></div>
			{/* The stops for screen readers (the map shows them as numbered pins). */}
			<ol className="sr-only">{it.stops.map((s, i) => <li key={i}>{s.name}</li>)}</ol>
		</div>
	);
}

/** Step 1 only: the chosen option's itinerary (before a choice, the first option's). No stops with a place → nothing. */
export function ItineraryCard({ product, draft, phone: forPhone }: { product: Product; draft: Draft; phone: boolean }) {
	// One map at a time: the phone copy (end of step 1) or the computer one (under the receipt).
	const phone = useIsPhone();
	const opt = product.options.find((o) => o.id === draft.optionId) ?? product.options[0];
	const it = opt?.itinerary;
	if (!opt || !it || phone !== forPhone) return null;
	return (
		<section className={`it-card${forPhone ? ' phone-only' : ' desk-only'}`}>
			<div className="it-h"><b>{T.itineraryT}</b><small className="ell" title={opt.name}><bdi>{opt.name}</bdi> · {T.stopsN(it.stops.length)}</small></div>
			<ItineraryMap it={it} title={opt.name} />
		</section>
	);
}
