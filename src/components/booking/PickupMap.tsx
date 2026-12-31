// The pickup map: the option's pickup center and its rings, and the client's pin (click to drop, drag to move).
// Owner, 30 Dec: Google Maps first (the key from the server, lib/maps.ts), OpenStreetMap with Leaflet as the fallback
// (the npm package, loaded only when the map shows). When Google fails during the visit (no callback, bad key, its
// error box for quota or billing), the map is rebuilt on OpenStreetMap in a fresh element, with the pin kept.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';
import { loadGoogle, useMapsMode, watchGoogleErrors } from '../../lib/maps';
import type { PickupRule } from '../../lib/types';
import { currentLook } from '../../lib/appearance';
import { drawMarks, makeMarkLayer, type MarkPoint } from '../../lib/mapMarks';
import '../../styles/map-marks.css';

const INK = '#1d1d1f';
// Batch 16c: the pin in the form's accent (Form settings → appearance).
const brand = () => currentLook().accent;
const loadLeaflet = (): Promise<any> => import('leaflet').then((m: any) => m.default ?? m);

type Pt = { lat: number; lng: number } | null;
/** Owner, 31 Dec (map pins V1): what the pin's label says (caption, name, icon, time); the place comes from the pin. */
export type PinMark = Omit<MarkPoint, 'lat' | 'lng'>;
/** The drop pin's size in pixels (36 × 44 u): the invisible handle that is dragged has the same size and tip. */
function pinPx(el: HTMLElement): { w: number; h: number } {
	const p = document.createElement('span');
	p.style.cssText = 'position:absolute;visibility:hidden;width:calc(36 * var(--u));height:calc(44 * var(--u))';
	el.appendChild(p);
	const r = { w: p.offsetWidth || 36, h: p.offsetHeight || 44 };
	p.remove();
	return r;
}
/** The map's own buttons (zoom), in the layer's pixels: the label never covers them. */
function avoidOf(layer: HTMLElement) {
	const b = layer.getBoundingClientRect();
	return [...(layer.parentElement?.querySelectorAll<HTMLElement>('.leaflet-control-zoom, .gmnoprint, .leaflet-control-attribution') ?? [])].map((e) => { const r = e.getBoundingClientRect(); return { x1: r.left - b.left - 4, y1: r.top - b.top - 4, x2: r.right - b.left + 4, y2: r.bottom - b.top + 4 }; }).filter((r) => r.x2 > r.x1 && r.y2 > r.y1);
}

export function PickupMap({ rule, point, onPick, label, mark }: { rule: PickupRule; point: Pt; onPick: (lat: number, lng: number) => void; label: string; mark: PinMark }) {
	const markRef = useRef(mark);
	markRef.current = mark;
	const redrawRef = useRef<() => void>(() => {});
	const el = useRef<HTMLDivElement>(null);
	const api = useRef<{ setPoint: (p: Pt) => void } | null>(null);
	const onPickRef = useRef(onPick);
	onPickRef.current = onPick;
	// The latest pin: the map loads later (script), so it must read the pin of that moment, not of the first render.
	const pointRef = useRef(point);
	pointRef.current = point;
	const c = rule.center;
	const mode = useMapsMode(); // null while the key is asked, then Google (true) or OpenStreetMap (false)

	useEffect(() => {
		if (!c || mode === null) return;
		let gone = false;
		let cleanup = () => {};
		const maxKm = Math.max(1, ...rule.rings.map((r) => r.radiusKm));
		if (mode) {
			loadGoogle().then((g) => {
				if (gone || !el.current) return;
				const stop = watchGoogleErrors(el.current);
				cleanup = stop;
				const map = new g.maps.Map(el.current, { center: c, zoom: 11, disableDefaultUI: true, zoomControl: true, gestureHandling: 'cooperative', clickableIcons: false });
				[...rule.rings].reverse().forEach((r, i) => new g.maps.Circle({ map, center: c, radius: r.radiusKm * 1000, strokeColor: brand(), strokeOpacity: 0.5, strokeWeight: 1, fillColor: brand(), fillOpacity: 0.05 + i * 0.03, clickable: false }));
				new g.maps.Marker({ map, position: c, clickable: false, icon: { path: g.maps.SymbolPath.CIRCLE, scale: 5, fillColor: INK, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 } });
				// The pin is drawn in the marks layer (lib/mapMarks.ts); this marker is only its invisible handle (same size and
				// tip), so dragging and tapping work as before.
				const px = pinPx(el.current);
				const hit = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${px.w}" height="${px.h}"/>`)}`;
				const pin = new g.maps.Marker({ map, draggable: true, visible: false, icon: { url: hit, scaledSize: new g.maps.Size(px.w, px.h), anchor: new g.maps.Point(px.w / 2, px.h) } });
				const layer = makeMarkLayer(el.current);
				const ov = new g.maps.OverlayView();
				const redraw = () => {
					const proj = ov.getProjection?.();
					const pos = pin.getVisible() ? pin.getPosition() : null;
					if (!proj || !pos) { layer.textContent = ''; return; }
					drawMarks(layer, { points: [{ ...markRef.current, lat: pos.lat(), lng: pos.lng() }], road: null, avoid: avoidOf(layer),
						toPx: (lat, lng) => { const q = proj.fromLatLngToContainerPixel(new g.maps.LatLng(lat, lng)); return { x: q.x, y: q.y }; } });
				};
				ov.onAdd = () => {}; ov.onRemove = () => {}; ov.draw = redraw;
				ov.setMap(map);
				map.addListener('bounds_changed', redraw);
				pin.addListener('drag', redraw);
				redrawRef.current = redraw;
				cleanup = () => { stop(); ov.setMap(null); layer.remove(); };
				const bounds = new g.maps.Circle({ center: c, radius: maxKm * 1000 }).getBounds();
				map.fitBounds(bounds, 8);
				map.addListener('click', (e: any) => onPickRef.current(e.latLng.lat(), e.latLng.lng()));
				pin.addListener('dragend', (e: any) => onPickRef.current(e.latLng.lat(), e.latLng.lng()));
				api.current = { setPoint: (p) => { pin.setVisible(!!p); if (p) pin.setPosition(p); redraw(); } };
				api.current.setPoint(pointRef.current);
			}).catch(() => {});
		} else {
			loadLeaflet().then((L) => {
				if (gone || !el.current) return;
				const map = L.map(el.current, { scrollWheelZoom: false }).setView([c.lat, c.lng], 11);
				L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
				[...rule.rings].reverse().forEach((r, i) => L.circle([c.lat, c.lng], { radius: r.radiusKm * 1000, color: brand(), weight: 1, opacity: 0.55, fillColor: brand(), fillOpacity: 0.05 + i * 0.03, interactive: false }).addTo(map));
				L.circleMarker([c.lat, c.lng], { radius: 5, color: '#fff', weight: 2, fillColor: INK, fillOpacity: 1, interactive: false }).addTo(map);
				// The pin is drawn in the marks layer; this marker is its invisible handle (same size and tip).
				const px = pinPx(el.current);
				const icon = L.divIcon({ className: 'aw-pin-hit', html: '', iconSize: [px.w, px.h], iconAnchor: [px.w / 2, px.h] });
				const pin = L.marker([c.lat, c.lng], { icon, draggable: true, keyboard: false });
				const layer = makeMarkLayer(map.getContainer());
				let shown = false;
				const redraw = () => {
					if (!shown) { layer.textContent = ''; return; }
					const p = pin.getLatLng();
					drawMarks(layer, { points: [{ ...markRef.current, lat: p.lat, lng: p.lng }], road: null, avoid: avoidOf(layer), toPx: (lat, lng) => map.latLngToContainerPoint([lat, lng]) });
				};
				map.on('move zoom viewreset resize', redraw);
				pin.on('drag', redraw);
				redrawRef.current = redraw;
				pin.on('dragend', () => { const p = pin.getLatLng(); onPickRef.current(p.lat, p.lng); });
				map.on('click', (e: any) => onPickRef.current(e.latlng.lat, e.latlng.lng));
				map.fitBounds(L.latLng(c.lat, c.lng).toBounds(maxKm * 2000), { padding: [8, 8] });
				api.current = { setPoint: (p) => { shown = !!p; if (p) { pin.setLatLng([p.lat, p.lng]); pin.addTo(map); } else pin.remove(); redraw(); } };
				api.current.setPoint(pointRef.current);
				const ro = new ResizeObserver(() => map.invalidateSize());
				ro.observe(el.current);
				cleanup = () => { ro.disconnect(); map.remove(); layer.remove(); };
			}).catch(() => {});
		}
		return () => { gone = true; cleanup(); api.current = null; };
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [mode, c?.lat, c?.lng, rule.rings.map((r) => r.radiusKm).join()]);

	useEffect(() => { api.current?.setPoint(point); }, [point?.lat, point?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
	// A new label (address found, time chosen, language changed): drawn again in place.
	useEffect(() => { redrawRef.current(); }, [mark.caption, mark.name, mark.time, mark.icon]);

	return <div className="pk-map" role="application" aria-label={label}><div ref={el} key={String(mode)} className="pk-map-el" /></div>;
}
