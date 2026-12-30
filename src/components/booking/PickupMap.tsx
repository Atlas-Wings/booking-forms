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

const INK = '#1d1d1f';
// Batch 16c: the pin in the form's accent (Form settings → appearance).
const brand = () => currentLook().accent;
const loadLeaflet = (): Promise<any> => import('leaflet').then((m: any) => m.default ?? m);

type Pt = { lat: number; lng: number } | null;

export function PickupMap({ rule, point, onPick, label }: { rule: PickupRule; point: Pt; onPick: (lat: number, lng: number) => void; label: string }) {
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
				const pin = new g.maps.Marker({ map, draggable: true, visible: false, icon: { path: g.maps.SymbolPath.CIRCLE, scale: 9, fillColor: brand(), fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 } });
				const bounds = new g.maps.Circle({ center: c, radius: maxKm * 1000 }).getBounds();
				map.fitBounds(bounds, 8);
				map.addListener('click', (e: any) => onPickRef.current(e.latLng.lat(), e.latLng.lng()));
				pin.addListener('dragend', (e: any) => onPickRef.current(e.latLng.lat(), e.latLng.lng()));
				api.current = { setPoint: (p) => { pin.setVisible(!!p); if (p) pin.setPosition(p); } };
				api.current.setPoint(pointRef.current);
			}).catch(() => {});
		} else {
			loadLeaflet().then((L) => {
				if (gone || !el.current) return;
				const map = L.map(el.current, { scrollWheelZoom: false }).setView([c.lat, c.lng], 11);
				L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
				[...rule.rings].reverse().forEach((r, i) => L.circle([c.lat, c.lng], { radius: r.radiusKm * 1000, color: brand(), weight: 1, opacity: 0.55, fillColor: brand(), fillOpacity: 0.05 + i * 0.03, interactive: false }).addTo(map));
				L.circleMarker([c.lat, c.lng], { radius: 5, color: '#fff', weight: 2, fillColor: INK, fillOpacity: 1, interactive: false }).addTo(map);
				const icon = L.divIcon({ className: 'aw-pin', html: '<span></span>', iconSize: [26, 26], iconAnchor: [13, 13] });
				const pin = L.marker([c.lat, c.lng], { icon, draggable: true, keyboard: false });
				pin.on('dragend', () => { const p = pin.getLatLng(); onPickRef.current(p.lat, p.lng); });
				map.on('click', (e: any) => onPickRef.current(e.latlng.lat, e.latlng.lng));
				map.fitBounds(L.latLng(c.lat, c.lng).toBounds(maxKm * 2000), { padding: [8, 8] });
				api.current = { setPoint: (p) => { if (p) { pin.setLatLng([p.lat, p.lng]); pin.addTo(map); } else pin.remove(); } };
				api.current.setPoint(pointRef.current);
				const ro = new ResizeObserver(() => map.invalidateSize());
				ro.observe(el.current);
				cleanup = () => { ro.disconnect(); map.remove(); };
			}).catch(() => {});
		}
		return () => { gone = true; cleanup(); api.current = null; };
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [mode, c?.lat, c?.lng, rule.rings.map((r) => r.radiusKm).join()]);

	useEffect(() => { api.current?.setPoint(point); }, [point?.lat, point?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

	return <div className="pk-map" role="application" aria-label={label}><div ref={el} key={String(mode)} className="pk-map-el" /></div>;
}
