'use dom';

import 'maplibre-gl/dist/maplibre-gl.css';

import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import countries50m from 'world-atlas/countries-50m.json';

import { buildCountryIndex, countryName } from '@/lib/geo/countries';
import type { HeatPoint, MapPhoto } from '@/lib/types';
import { color } from '@/ui/theme';
import workerSource from '@/vendor/maplibre-worker.generated';

import { buildMapStyle } from './map-style';

export type MapFocus = { lat: number; lon: number; zoom: number };
export type Viewport = { west: number; south: number; east: number; north: number; zoom: number };

/** Lo que se ha tocado en el mapa: una foto suelta o un grupo de fotos cercanas. */
export type PhotoGroup = {
  ids: string[];
  /** Fotos del grupo (puede haber más que ids si el grupo es enorme). */
  total: number;
  lat: number;
  lon: number;
  /** Zoom al que el grupo se separa en puntos sueltos. */
  expandZoom: number;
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
  /** Hueco a respetar abajo al centrar un foco (panel inferior). */
  bottomInset?: number;
  /** Fotos con lugar: puntos que se agrupan al alejar el mapa. */
  photos?: MapPhoto[];
  selectedPhoto?: string | null;
  /** Encuadra las fotos cuando cambian (ficha de viaje). */
  fitPhotos?: boolean;
  /** Recorrido [lon, lat] en orden: se pinta como una línea discontinua. */
  route?: [number, number][];
  /** Color de la línea del recorrido (el del viaje). */
  routeColor?: string;
  /** Ubicación que se está eligiendo. */
  draft?: { lat: number; lon: number } | null;
  /** Sitios pendientes («queremos ir»): banderitas. */
  wishes?: MapWish[];
  selectedWish?: string | null;
  onWishPress?: (id: string) => void;
  /** Cursor de selección: tocar el mapa elige un punto. */
  picking?: boolean;
  onPress?: (p: { lat: number; lon: number }) => void;
  onPhotoGroup?: (g: PhotoGroup) => void;
  onViewportChange?: (v: Viewport) => void;
  dom?: import('expo/dom').DOMProps;
};

export type MapWish = { id: string; lat: number; lon: number; title: string };

/** Máximo de fotos que se piden de un grupo para enseñarlas. */
const GROUP_LIMIT = 300;
const PHOTO_LAYERS = ['photo-cluster', 'photo-dot'];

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
  photos = [],
  selectedPhoto = null,
  fitPhotos = false,
  route = [],
  routeColor,
  draft = null,
  wishes = [],
  selectedWish = null,
  onWishPress,
  picking = false,
  onPress,
  onPhotoGroup,
  onViewportChange,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const prevVisited = useRef<string[]>([]);
  const draftMarker = useRef<maplibregl.Marker | null>(null);
  const wishMarkers = useRef<maplibregl.Marker[]>([]);
  // El encuadre automático sobre el calor se hace una sola vez, al llegar los datos.
  const framed = useRef(false);
  // Los callbacks cambian en cada render; el mapa lee siempre el último.
  const cb = useRef({ onPress, onPhotoGroup, onWishPress, onViewportChange, picking });
  useEffect(() => {
    cb.current = { onPress, onPhotoGroup, onWishPress, onViewportChange, picking };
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
    map.on('click', async (e) => {
      if (!cb.current.picking) {
        // Margen de unos píxeles: los dedos no son precisos.
        const pad = 8;
        const hit = map.queryRenderedFeatures(
          [
            [e.point.x - pad, e.point.y - pad],
            [e.point.x + pad, e.point.y + pad],
          ],
          { layers: PHOTO_LAYERS },
        )[0];
        if (hit) {
          const [lon, lat] = (hit.geometry as GeoJSON.Point).coordinates;
          const props = hit.properties as { id?: string; cluster_id?: number; point_count?: number };
          if (props.cluster_id != null) {
            const src = map.getSource('photos') as GeoJSONSource;
            const [leaves, expandZoom] = await Promise.all([
              src.getClusterLeaves(props.cluster_id, GROUP_LIMIT, 0),
              src.getClusterExpansionZoom(props.cluster_id),
            ]);
            cb.current.onPhotoGroup?.({
              ids: leaves.map((f) => String(f.properties?.id)),
              total: props.point_count ?? leaves.length,
              lat,
              lon,
              expandZoom,
            });
          } else if (props.id) {
            cb.current.onPhotoGroup?.({ ids: [String(props.id)], total: 1, lat, lon, expandZoom: map.getZoom() });
          }
          return;
        }
        if (map.getZoom() < 6) {
          const f = map.queryRenderedFeatures(e.point, { layers: ['land'] })[0];
          setLabel(f ? countryName(String(f.properties.code)) : null);
        }
      }
      cb.current.onPress?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    });
    for (const layer of PHOTO_LAYERS) {
      map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
    }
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
    map.setFilter('suggested', ['in', ['get', 'code'], ['literal', show ? suggested : []]]);
  }, [ready, mode, visited, suggested]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource('photos') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: photos.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { id: p.id, color: p.color ?? null } })),
    });
  }, [ready, photos]);

  const routeKey = route.map((c) => c.join(',')).join(';');
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource('route') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: route.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: route }, properties: {} }] : [],
    });
    // El contenido manda, no la identidad del array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, routeKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.setPaintProperty('route', 'line-color', routeColor ?? color.accent);
  }, [ready, routeColor]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.setFilter('photo-selected', ['==', ['get', 'id'], selectedPhoto ?? '']);
  }, [ready, selectedPhoto]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    draftMarker.current?.remove();
    if (!draft) {
      draftMarker.current = null;
      return;
    }
    // La chincheta se puede arrastrar para afinar el sitio.
    const m = new maplibregl.Marker({ element: draftElement(), anchor: 'bottom', draggable: true }).setLngLat([draft.lon, draft.lat]).addTo(map);
    m.on('dragend', () => {
      const p = m.getLngLat();
      cb.current.onPress?.({ lat: p.lat, lon: p.lng });
    });
    draftMarker.current = m;
  }, [ready, draft]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const m of wishMarkers.current) m.remove();
    wishMarkers.current = wishes.map((w) => {
      const el = wishElement(w.title, w.id === selectedWish);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!cb.current.picking) cb.current.onWishPress?.(w.id);
      });
      return new maplibregl.Marker({ element: el, anchor: 'bottom-left', offset: [-3, 0] }).setLngLat([w.lon, w.lat]).addTo(map);
    });
  }, [ready, wishes, selectedWish]);

  const photosFramed = useRef(false);
  const photoKey = photos.map((p) => `${p.id}@${p.lat},${p.lon}`).join('|');
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !fitPhotos || photos.length === 0) return;
    const b = new maplibregl.LngLatBounds();
    for (const p of photos) b.extend([p.lon, p.lat]);
    map.resize();
    // La primera vez sin animación; después (p. ej. al resaltar un viaje) con vuelo suave.
    const pad = 50;
    map.fitBounds(b, {
      padding: { top: topInset + pad, bottom: bottomInset + pad, left: pad, right: pad },
      maxZoom: 13,
      duration: photosFramed.current ? 900 : 0,
    });
    photosFramed.current = true;
    // Solo cuando cambia el conjunto de fotos o su lugar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitPhotos, photoKey]);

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
    } else if (hasHeat && !fitPhotos && !framed.current) {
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

/** Banderita de sitio pendiente. */
function wishElement(title: string, selected: boolean): HTMLElement {
  const el = document.createElement('div');
  el.title = title;
  el.style.cursor = 'pointer';
  const fill = selected ? color.accent : color.sea;
  const s = selected ? 1.25 : 1;
  el.innerHTML = `<svg width="${26 * s}" height="${34 * s}" viewBox="0 0 26 34" aria-hidden="true"><path d="M3 33V3" stroke="${color.ink}" stroke-width="2.4" stroke-linecap="round"/><path d="M4 3h17l-4 6 4 6H4z" fill="${fill}" stroke="${color.surface}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  return el;
}

function draftElement(): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = `<svg width="30" height="38" viewBox="0 0 30 38" aria-hidden="true"><path d="M15 37C15 37 2 22.5 2 14a13 13 0 0 1 26 0c0 8.5-13 23-13 23z" fill="${color.accent}" stroke="${color.surface}" stroke-width="2"/><circle cx="15" cy="14" r="5" fill="${color.surface}"/></svg>`;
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
