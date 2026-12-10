'use dom';

import 'maplibre-gl/dist/maplibre-gl.css';

import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import countries50m from 'world-atlas/countries-50m.json';

import { buildCountryIndex, countryName } from '@/lib/geo/countries';
import type { HeatPoint } from '@/lib/types';
import { color } from '@/ui/theme';
import workerSource from '@/vendor/maplibre-worker.generated';

import { buildMapStyle } from './map-style';

export type MapFocus = { lat: number; lon: number; zoom: number };
export type Viewport = { west: number; south: number; east: number; north: number; zoom: number };

export type MapPin = {
  id: string;
  lat: number;
  lon: number;
  /** photo: foto propia (con miniatura si hay) · unseen: sitio sin visitar · draft: ubicación que se está eligiendo */
  kind: 'photo' | 'unseen' | 'draft';
  label?: string;
  thumb?: string | null;
};

type Props = {
  heat: HeatPoint[];
  /** Países visitados (ISO alfa-2), se rellenan en modo "países". */
  visited?: string[];
  /** Países sugeridos: se marcan con contorno. */
  suggested?: string[];
  mode?: 'heat' | 'countries';
  focus?: MapFocus | null;
  /** Hueco a respetar arriba (tarjetas superpuestas). */
  topInset?: number;
  /** Hueco a respetar abajo al centrar un foco (tarjeta de resultados). */
  bottomInset?: number;
  pins?: MapPin[];
  selectedPin?: string | null;
  /** Encuadra los pines al cambiar (ficha de viaje). */
  fitPins?: boolean;
  /** Cursor de selección: tocar el mapa elige un punto. */
  picking?: boolean;
  onPress?: (p: { lat: number; lon: number }) => void;
  onPinPress?: (id: string) => void;
  onViewportChange?: (v: Viewport) => void;
  dom?: import('expo/dom').DOMProps;
};

const index = buildCountryIndex(countries50m);
const style = buildMapStyle(index);

maplibregl.setWorkerUrl(URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })));

/**
 * Peso 0–1 en escala logarítmica relativa al máximo: la ciudad con 40.000 fotos de
 * casa no debe apagar un viaje de 50, pero sí verse más intensa.
 */
function heatGeoJSON(heat: HeatPoint[]): GeoJSON.FeatureCollection<GeoJSON.Point, { n: number; w: number }> {
  const max = Math.log1p(heat.reduce((m, h) => Math.max(m, h[2]), 1));
  return {
    type: 'FeatureCollection',
    features: heat.map(([lon, lat, n]) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: { n, w: Math.log1p(n) / max },
    })),
  };
}

export default function TravelMap({
  heat,
  visited = [],
  suggested = [],
  mode = 'heat',
  focus,
  topInset = 0,
  bottomInset = 0,
  pins = [],
  selectedPin = null,
  fitPins = false,
  picking = false,
  onPress,
  onPinPress,
  onViewportChange,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const prevVisited = useRef<string[]>([]);
  const markers = useRef<maplibregl.Marker[]>([]);
  // El encuadre automático sobre el calor se hace una sola vez, al llegar los datos.
  const framed = useRef(false);
  // Los callbacks cambian en cada render; el mapa lee siempre el último.
  const cb = useRef({ onPress, onPinPress, onViewportChange, picking });
  useEffect(() => {
    cb.current = { onPress, onPinPress, onViewportChange, picking };
  });

  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style,
      center: [0, 30],
      zoom: 1.2,
      maxZoom: 17,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    map.on('load', () => setReady(true));
    map.on('click', (e) => {
      if (!cb.current.picking && map.getZoom() < 6) {
        const f = map.queryRenderedFeatures(e.point, { layers: ['land'] })[0];
        setLabel(f ? countryName(String(f.properties.code)) : null);
      }
      cb.current.onPress?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    });
    const report = () => {
      const b = map.getBounds();
      cb.current.onViewportChange?.({
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth(),
        zoom: map.getZoom(),
      });
    };
    map.on('moveend', report);
    map.on('load', report);
    map.on('movestart', () => setLabel(null));
    mapRef.current = map;
    // Para pruebas automáticas en desarrollo.
    if (__DEV__) (window as unknown as { __itineraMap?: MLMap }).__itineraMap = map;
    return () => map.remove();
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource('heat') as GeoJSONSource).setData(heatGeoJSON(heat));
  }, [ready, heat]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const show = mode === 'countries';
    for (const code of prevVisited.current) map.setFeatureState({ source: 'countries', id: code }, { visited: false });
    if (show) for (const code of visited) map.setFeatureState({ source: 'countries', id: code }, { visited: true });
    prevVisited.current = show ? visited : [];
    map.setLayoutProperty('heat', 'visibility', show ? 'none' : 'visible');
    map.setLayoutProperty('dots', 'visibility', show ? 'none' : 'visible');
    map.setFilter('suggested', ['in', ['get', 'code'], ['literal', show ? suggested : []]]);
  }, [ready, mode, visited, suggested]);

  // Pines como marcadores HTML: permiten miniaturas y son pocos.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const m of markers.current) m.remove();
    let n = 0;
    markers.current = pins.map((p) => {
      const el = pinElement(p, p.kind === 'unseen' ? ++n : 0, p.id === selectedPin);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        cb.current.onPinPress?.(p.id);
      });
      return new maplibregl.Marker({ element: el, anchor: p.kind === 'photo' ? 'center' : 'bottom' })
        .setLngLat([p.lon, p.lat])
        .addTo(map);
    });
  }, [ready, pins, selectedPin]);

  const pinKey = pins
    .filter((p) => p.kind === 'photo')
    .map((p) => p.id)
    .join(',');
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !fitPins) return;
    const located = pins.filter((p) => p.kind === 'photo');
    if (located.length === 0) return;
    const b = new maplibregl.LngLatBounds();
    for (const p of located) b.extend([p.lon, p.lat]);
    map.resize();
    map.fitBounds(b, { padding: 70, maxZoom: 13, duration: 0 });
    // Solo cuando cambia el conjunto de fotos ubicadas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitPins, pinKey]);

  const hasHeat = heat.length > 0;
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (focus) {
      map.flyTo({
        center: [focus.lon, focus.lat],
        zoom: focus.zoom,
        duration: 1200,
        padding: { top: topInset, bottom: bottomInset, left: 0, right: 0 },
      });
    } else if (hasHeat && !fitPins && !framed.current) {
      framed.current = true;
      fitToHeat(map, heat, topInset);
    }
    // Solo al cambiar el foco o al llegar los datos por primera vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, focus, hasHeat]);

  return (
    <div style={{ position: 'absolute', inset: 0, background: color.mapSea }}>
      <div ref={container} style={{ position: 'absolute', inset: 0, cursor: picking ? 'crosshair' : undefined }} />
      {label && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 112,
            transform: 'translateX(-50%)',
            background: color.ink,
            color: color.surface,
            padding: '6px 14px',
            borderRadius: 999,
            font: '600 15px system-ui, -apple-system, sans-serif',
            pointerEvents: 'none',
          }}>
          {label}
        </div>
      )}
    </div>
  );
}

function pinElement(p: MapPin, n: number, selected: boolean): HTMLElement {
  const el = document.createElement('div');
  el.title = p.label ?? '';
  el.style.cursor = 'pointer';
  if (p.kind === 'photo') {
    const size = selected ? 58 : 40;
    Object.assign(el.style, {
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: '10px',
      border: `2.5px solid ${selected ? color.accent : color.surface}`,
      boxShadow: '0 2px 8px rgba(31,43,41,.35)',
      background: p.thumb ? `center / cover no-repeat url("${p.thumb}")` : color.accent,
    });
    return el;
  }
  const isDraft = p.kind === 'draft';
  const fill = isDraft ? color.accent : selected ? color.ink : color.sea;
  const inner = isDraft
    ? `<circle cx="15" cy="14" r="5" fill="${color.surface}"/>`
    : `<text x="15" y="18.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="${color.surface}">${n}</text>`;
  el.innerHTML = `<svg width="30" height="38" viewBox="0 0 30 38" aria-hidden="true"><path d="M15 37C15 37 2 22.5 2 14a13 13 0 0 1 26 0c0 8.5-13 23-13 23z" fill="${fill}" stroke="${color.surface}" stroke-width="2"/>${inner}</svg>`;
  return el;
}

/**
 * Encuadra donde se concentran las fotos: el 80 % central, ponderado por número de fotos,
 * para que un único viaje a Japón no obligue a mostrar el mundo entero al abrir.
 */
function fitToHeat(map: MLMap, heat: HeatPoint[], topInset: number) {
  const total = heat.reduce((s, h) => s + h[2], 0);
  const q = (axis: 0 | 1, p: number) => {
    const sorted = [...heat].sort((a, b) => a[axis] - b[axis]);
    let acc = 0;
    for (const h of sorted) {
      acc += h[2];
      if (acc >= p * total) return h[axis];
    }
    return sorted[sorted.length - 1][axis];
  };
  const bounds: [[number, number], [number, number]] = [
    [q(0, 0.1), q(1, 0.1)],
    [q(0, 0.9), q(1, 0.9)],
  ];
  map.resize(); // el contenedor puede haber cambiado de tamaño tras el primer render
  const wide = map.getContainer().clientWidth > 900 && topInset > 0;
  const padding = wide
    ? { top: 60, bottom: 120, left: 480, right: 60 }
    : { top: topInset + 30, bottom: topInset ? 120 : 30, left: 30, right: 30 };
  // fitBounds se desvía con la proyección de globo + padding: calculamos zoom y centro aparte.
  const cam = map.cameraForBounds(bounds, { padding, maxZoom: 6 });
  const center: [number, number] = [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2];
  map.jumpTo({ center, zoom: Math.max(1.6, cam?.zoom ?? 1.6), padding });
}
