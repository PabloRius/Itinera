import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

import type { CountryIndex } from '@/lib/geo/countries';
import { color, heatRamp } from '@/ui/theme';

/**
 * Estilo propio sobre las teselas gratuitas de OpenFreeMap (esquema OpenMapTiles).
 *
 * - Vista mundial: tierra y fronteras de Natural Earth incluidas en la app (funciona sin red).
 * - Al acercarse: costa precisa, espacios naturales, carreteras, caminos y nombres de
 *   pueblos, playas y parajes, para ver con detalle por dónde se ha pasado.
 */
export const TILES_URL = 'https://tiles.openfreemap.org/planet';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const FONT_ITALIC = ['Noto Sans Italic'];

const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:es'], ['get', 'name']];

const pal = {
  sea: color.mapSea,
  land: color.mapLand,
  green: '#E4E8D2',
  greenLine: '#A9B48B',
  wetland: '#DDE5DA',
  sand: '#F3E9D2',
  town: '#F0E9DC',
  water: '#D6E0DD',
  waterLine: '#B9CCC8',
  road: '#FFFFFF',
  roadCase: '#DCD2C0',
  roadMajor: '#F6E3C8',
  path: '#B6A88F',
  label: color.inkSoft,
  labelStrong: color.ink,
  halo: 'rgba(251,247,239,0.9)',
};

const roadClass = (classes: string[]): FilterSpecification => ['in', ['get', 'class'], ['literal', classes]];

export function buildMapStyle(index: CountryIndex): StyleSpecification {
  const layers: LayerSpecification[] = [
    {
      id: 'background',
      type: 'background',
      // Lejos, el fondo es mar y Natural Earth pone la tierra; cerca, el fondo es tierra y
      // las teselas ponen el agua (su costa es mucho más precisa).
      paint: { 'background-color': ['interpolate', ['linear'], ['zoom'], 5, pal.sea, 6, pal.land] },
    },
    {
      id: 'land',
      type: 'fill',
      source: 'countries',
      paint: {
        'fill-color': ['case', ['boolean', ['feature-state', 'visited'], false], color.mapVisited, pal.land],
        'fill-opacity': [
          'interpolate', ['linear'], ['zoom'],
          5, 1,
          6, ['case', ['boolean', ['feature-state', 'visited'], false], 0.45, 0],
        ],
      },
    },
    {
      id: 'landcover',
      type: 'fill',
      source: 'osm',
      'source-layer': 'landcover',
      minzoom: 6,
      filter: roadClass(['wood', 'grass', 'wetland', 'sand']),
      paint: {
        'fill-color': ['match', ['get', 'class'], 'wetland', pal.wetland, 'sand', pal.sand, pal.green],
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0, 8, 0.8],
      },
    },
    {
      id: 'urban',
      type: 'fill',
      source: 'osm',
      'source-layer': 'landuse',
      minzoom: 9,
      filter: roadClass(['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial']),
      paint: { 'fill-color': pal.town, 'fill-opacity': 0.8 },
    },
    {
      id: 'park',
      type: 'fill',
      source: 'osm',
      'source-layer': 'park',
      minzoom: 6,
      paint: { 'fill-color': pal.green, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.3, 10, 0.6] },
    },
    {
      id: 'park-outline',
      type: 'line',
      source: 'osm',
      'source-layer': 'park',
      minzoom: 8,
      paint: { 'line-color': pal.greenLine, 'line-width': 1, 'line-dasharray': [3, 2], 'line-opacity': 0.7 },
    },
    {
      id: 'water',
      type: 'fill',
      source: 'osm',
      'source-layer': 'water',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: { 'fill-color': ['interpolate', ['linear'], ['zoom'], 5, pal.sea, 8, pal.water] },
    },
    {
      id: 'waterway',
      type: 'line',
      source: 'osm',
      'source-layer': 'waterway',
      minzoom: 8,
      paint: {
        'line-color': pal.waterLine,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, ['match', ['get', 'class'], 'river', 1.2, 0.3], 14, ['match', ['get', 'class'], 'river', 4, 1.2]],
      },
    },
    {
      id: 'borders-world',
      type: 'line',
      source: 'countries',
      maxzoom: 6.5,
      paint: {
        'line-color': color.mapBorder,
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.4, 6, 1.2],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 5.5, 1, 6.5, 0],
      },
    },
    {
      id: 'borders-region',
      type: 'line',
      source: 'osm',
      'source-layer': 'boundary',
      minzoom: 6,
      filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': color.mapBorder, 'line-width': 1, 'line-dasharray': [4, 3] },
    },
    {
      id: 'borders-country',
      type: 'line',
      source: 'osm',
      'source-layer': 'boundary',
      minzoom: 5.5,
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': '#C4B79E', 'line-width': 1.6, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 5.5, 0, 6.5, 1] },
    },
    // Caminos y pistas: lo que permite ver «por dónde no hemos pasado».
    {
      id: 'paths',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: roadClass(['path', 'track']),
      paint: { 'line-color': pal.path, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 16, 1.6], 'line-dasharray': [2, 1.5] },
    },
    {
      id: 'roads-minor-case',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: roadClass(['minor', 'service', 'tertiary']),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': pal.roadCase, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 9] },
    },
    {
      id: 'roads-minor',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: roadClass(['minor', 'service', 'tertiary']),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': pal.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.7, 16, 7] },
    },
    {
      id: 'roads-major-case',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      minzoom: 6,
      filter: roadClass(['motorway', 'trunk', 'primary', 'secondary']),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': pal.roadCase, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.8, 10, 3, 16, 14] },
    },
    {
      id: 'roads-major',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      minzoom: 6,
      filter: roadClass(['motorway', 'trunk', 'primary', 'secondary']),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': pal.roadMajor, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.4, 10, 2, 16, 11] },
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
      paint: {
        'heatmap-weight': ['interpolate', ['linear'], ['get', 'w'], 0, 0.05, 1, 1],
        'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 0.1, 3, 0.2, 6, 0.55, 10, 1.2, 13, 1.6],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 6, 4, 16, 9, 26, 13, 40, 16, 60],
        // Al acercarse, el calor se aclara para que manden los puntos de las fotos.
        'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.85, 14, 0.45],
        'heatmap-color': [
          'interpolate', ['linear'], ['heatmap-density'],
          0, heatRamp[0], 0.15, heatRamp[1], 0.35, heatRamp[2], 0.6, heatRamp[3], 0.85, heatRamp[4], 1, heatRamp[5],
        ],
      },
    },
    // ── Rótulos ──
    {
      id: 'label-water',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'water_name',
      minzoom: 4,
      layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': 12, 'text-max-width': 8, 'text-letter-spacing': 0.1 },
      paint: { 'text-color': '#7F9894', 'text-halo-color': pal.halo, 'text-halo-width': 1 },
    },
    {
      id: 'label-park',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'park',
      minzoom: 8,
      filter: ['has', 'name'],
      layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': 12, 'text-max-width': 9 },
      paint: { 'text-color': '#6E7A55', 'text-halo-color': pal.halo, 'text-halo-width': 1.2 },
    },
    {
      id: 'label-peak',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'mountain_peak',
      minzoom: 11,
      layout: { 'text-field': ['concat', '▲ ', NAME], 'text-font': FONT, 'text-size': 11 },
      paint: { 'text-color': color.inkFaint, 'text-halo-color': pal.halo, 'text-halo-width': 1 },
    },
    {
      id: 'label-poi',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'poi',
      minzoom: 13,
      filter: ['all', ['has', 'name'], ['in', ['get', 'class'], ['literal', ['attraction', 'beach', 'castle', 'monument', 'museum', 'park', 'viewpoint', 'campsite']]]],
      layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': 11, 'text-max-width': 8 },
      paint: { 'text-color': color.inkSoft, 'text-halo-color': pal.halo, 'text-halo-width': 1.2 },
    },
    {
      id: 'label-place-small',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'place',
      minzoom: 10,
      filter: roadClass(['village', 'hamlet', 'suburb', 'island', 'islet', 'locality']),
      layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 14, 14] },
      paint: { 'text-color': pal.label, 'text-halo-color': pal.halo, 'text-halo-width': 1.4 },
    },
    {
      id: 'label-place-town',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'place',
      minzoom: 6,
      filter: roadClass(['city', 'town']),
      layout: {
        'text-field': NAME,
        'text-font': ['match', ['get', 'class'], 'city', ['literal', FONT_BOLD], ['literal', FONT]],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, ['match', ['get', 'class'], 'city', 12, 10], 12, ['match', ['get', 'class'], 'city', 18, 14]],
      },
      paint: { 'text-color': pal.labelStrong, 'text-halo-color': pal.halo, 'text-halo-width': 1.5 },
    },
    {
      id: 'label-country',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'place',
      minzoom: 3,
      maxzoom: 7,
      filter: ['==', ['get', 'class'], 'country'],
      layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': 12, 'text-transform': 'uppercase', 'text-letter-spacing': 0.12, 'text-max-width': 7 },
      paint: { 'text-color': color.inkFaint, 'text-halo-color': pal.halo, 'text-halo-width': 1.2 },
    },
    // ── Recorrido del viaje: une las fotos por orden de fecha ──
    {
      id: 'route',
      type: 'line',
      source: 'route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': color.accent,
        'line-opacity': 0.55,
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.5, 12, 3],
        'line-dasharray': [1.5, 1.5],
      },
    },
    // ── Fotos: puntos que se agrupan al alejar ──
    {
      id: 'photo-cluster',
      type: 'circle',
      source: 'photos',
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': color.ink,
        'circle-opacity': 0.88,
        'circle-radius': ['step', ['get', 'point_count'], 14, 5, 17, 20, 21, 100, 26],
        'circle-stroke-color': color.surface,
        'circle-stroke-width': 2.5,
      },
    },
    {
      id: 'photo-cluster-count',
      type: 'symbol',
      source: 'photos',
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-font': FONT_BOLD,
        'text-size': 13,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': color.surface },
    },
    {
      id: 'photo-dot',
      type: 'circle',
      source: 'photos',
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': ['coalesce', ['get', 'color'], color.accent],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 6, 14, 8],
        'circle-stroke-color': color.surface,
        'circle-stroke-width': 2.5,
      },
    },
    {
      id: 'photo-selected',
      type: 'circle',
      source: 'photos',
      filter: ['==', ['get', 'id'], ''],
      paint: {
        'circle-color': 'rgba(0,0,0,0)',
        'circle-radius': 15,
        'circle-stroke-color': color.accent,
        'circle-stroke-width': 3,
      },
    },
  ];

  return {
    version: 8,
    projection: { type: 'globe' },
    glyphs: GLYPHS,
    sources: {
      countries: { type: 'geojson', data: index.geojson, promoteId: 'code' },
      osm: {
        type: 'vector',
        url: TILES_URL,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · OpenFreeMap',
      },
      heat: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      photos: {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterRadius: 46,
        // Más cerca de esto, cada foto es su propio punto.
        clusterMaxZoom: 16,
      },
    },
    layers,
  };
}
