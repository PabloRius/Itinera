'use dom';

import 'maplibre-gl/dist/maplibre-gl.css';

import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, StyleSpecification } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import countries50m from 'world-atlas/countries-50m.json';

import { buildCountryIndex, countryName } from '@/lib/geo/countries';
import workerSource from '@/vendor/maplibre-worker.generated';
import type { HeatPoint } from '@/lib/types';
import { color, heatRamp } from '@/ui/theme';

export type MapFocus = { lat: number; lon: number; zoom: number };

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
  dom?: import('expo/dom').DOMProps;
};

const index = buildCountryIndex(countries50m);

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

const style: StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  sources: {
    countries: { type: 'geojson', data: index.geojson, promoteId: 'code' },
    heat: { type: 'geojson', data: heatGeoJSON([]) },
  },
  layers: [
    { id: 'sea', type: 'background', paint: { 'background-color': color.mapSea } },
    {
      id: 'land',
      type: 'fill',
      source: 'countries',
      paint: {
        'fill-color': ['case', ['boolean', ['feature-state', 'visited'], false], color.mapVisited, color.mapLand],
        'fill-color-transition': { duration: 400 },
      },
    },
    {
      id: 'borders',
      type: 'line',
      source: 'countries',
      paint: { 'line-color': color.mapBorder, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.4, 6, 1.2] },
    },
    {
      id: 'suggested',
      type: 'line',
      source: 'countries',
      filter: ['in', ['get', 'code'], ['literal', []]],
      paint: { 'line-color': color.sea, 'line-width': 1.6, 'line-dasharray': [2, 1.5] },
    },
    {
      id: 'heat',
      type: 'heatmap',
      source: 'heat',
      maxzoom: 11,
      paint: {
        'heatmap-weight': ['interpolate', ['linear'], ['get', 'w'], 0, 0.05, 1, 1],
        'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 0.1, 3, 0.2, 6, 0.55, 10, 1.4],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 6, 4, 16, 9, 30],
        'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.9, 11, 0],
        'heatmap-color': [
          'interpolate', ['linear'], ['heatmap-density'],
          0, heatRamp[0], 0.15, heatRamp[1], 0.35, heatRamp[2], 0.6, heatRamp[3], 0.85, heatRamp[4], 1, heatRamp[5],
        ],
      },
    },
    {
      id: 'dots',
      type: 'circle',
      source: 'heat',
      minzoom: 8,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['get', 'w'], 0, 3, 1, 12],
        'circle-color': color.accent,
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0, 10, 0.75],
        'circle-stroke-color': color.surface,
        'circle-stroke-width': 1,
      },
    },
  ],
};

export default function TravelMap({ heat, visited = [], suggested = [], mode = 'heat', focus, topInset = 0 }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const prevVisited = useRef<string[]>([]);

  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style,
      center: [0, 30],
      zoom: 1.2,
      // Natural Earth es dominio público: se acredita en la pantalla Fotos.
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    map.on('load', () => setReady(true));
    const showName = (e: maplibregl.MapMouseEvent) => {
      const f = map.queryRenderedFeatures(e.point, { layers: ['land'] })[0];
      setLabel(f ? countryName(String(f.properties.code)) : null);
    };
    map.on('click', showName);
    map.on('mousemove', showName);
    map.on('mouseout', () => setLabel(null));
    mapRef.current = map;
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

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (focus) {
      map.flyTo({ center: [focus.lon, focus.lat], zoom: focus.zoom, duration: 1200, padding: { top: topInset, bottom: 0, left: 0, right: 0 } });
    } else if (heat.length > 0) {
      fitToHeat(map, heat, topInset);
    }
    // Solo al cambiar el foco o al llegar los datos por primera vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, focus, heat.length > 0]);

  return (
    <div style={{ position: 'absolute', inset: 0, background: color.mapSea }}>
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />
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
