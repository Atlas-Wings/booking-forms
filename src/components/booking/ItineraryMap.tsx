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
import { currentLook, ON_ACCENT } from '../../lib/appearance';
import { T } from '../../config/copy';
import { useIsPhone } from './ui';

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
		const look = currentLook(), accent = look.accent, onAccent = ON_ACCENT[look.accentText];
		const line: [number, number][] = it.route ?? []; // a real road, or nothing
		if (mode) {
			loadGoogle().then((g) => {
				if (gone || !el.current) return;
				cleanup = watchGoogleErrors(el.current);
				const map = new g.maps.Map(el.current, { disableDefaultUI: true, zoomControl: true, gestureHandling: 'cooperative', clickableIcons: false });
				if (line.length >= 2) new g.maps.Polyline({ map, path: line.map(([lat, lng]) => ({ lat, lng })), strokeColor: accent, strokeOpacity: 0.85, strokeWeight: 4, clickable: false });
				const info = new g.maps.InfoWindow();
				const bounds = new g.maps.LatLngBounds();
				it.stops.forEach((s, i) => {
					const m = new g.maps.Marker({ map, position: { lat: s.lat, lng: s.lng }, title: s.name, label: { text: String(i + 1), color: onAccent, fontWeight: '700', fontSize: '12px' },
						icon: { path: g.maps.SymbolPath.CIRCLE, scale: 11, fillColor: accent, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2.5 } });
					m.addListener('click', () => { info.setContent(`<b>${i + 1}. ${esc(s.name)}</b>`); info.open({ map, anchor: m }); });
					bounds.extend(m.getPosition());
				});
				line.forEach(([lat, lng]) => bounds.extend({ lat, lng }));
				if (it.stops.length === 1 && !it.route) { map.setCenter({ lat: it.stops[0].lat, lng: it.stops[0].lng }); map.setZoom(12); } else map.fitBounds(bounds, 28);
			}).catch(() => {});
		} else {
			loadLeaflet().then((L) => {
				if (gone || !el.current) return;
				const map = L.map(el.current, { scrollWheelZoom: false, attributionControl: true });
				L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
				if (line.length >= 2) L.polyline(line, { color: accent, weight: 4, opacity: 0.85, interactive: false }).addTo(map);
				const pins = it.stops.map((s, i) => {
					const icon = L.divIcon({ className: 'aw-stop', html: `<span>${i + 1}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] });
					const m = L.marker([s.lat, s.lng], { icon, title: s.name, keyboard: true, riseOnHover: true }).addTo(map);
					// Hover on a computer; a tap opens it too (Leaflet's tooltips open on hover only).
					m.bindTooltip(`${i + 1}. ${esc(s.name)}`, { direction: 'top', offset: [0, -12] });
					m.on('click', () => m.openTooltip());
					return m;
				});
				const all = L.latLngBounds([...line, ...it.stops.map((s) => [s.lat, s.lng])]);
				if (it.stops.length === 1 && !it.route) map.setView([it.stops[0].lat, it.stops[0].lng], 12);
				else map.fitBounds(all, { padding: [24, 24] });
				const ro = new ResizeObserver(() => map.invalidateSize());
				ro.observe(el.current);
				cleanup = () => { ro.disconnect(); pins.forEach((p) => p.remove()); map.remove(); };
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
