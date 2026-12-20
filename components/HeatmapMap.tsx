'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Map as MapboxMap, GeoJSONSource, ExpressionSpecification, Popup } from 'mapbox-gl'
import { endOfDay, startOfDay, startOfYear, subDays } from 'date-fns'
import DateRangeSlider from '@/components/DateRangeSlider'
import type { HeatRun } from '@/lib/heatmap/samples'
import {
  aggregateCells,
  cellKey,
  cellLines,
  colorScale,
  MIN_RUNS,
  type CellStats,
  type Layer,
  type Mode,
  type Scale,
} from '@/lib/heatmap/grid'
import { formatPace, type Unit } from '@/lib/units'
import { useUnit } from '@/lib/useUnit'

interface SegmentOverlay {
  id: string
  name: string
  lengthM: number
  efforts: number
  geometry: { lat: number; lng: number }[]
}

interface Run extends HeatRun {
  ts: number
  city: CityId | null
}

/** Popup body built from DOM nodes — segment names are user-editable text. */
function segmentPopup(seg: SegmentOverlay) {
  const root = document.createElement('div')
  root.style.cssText = 'font: 12px system-ui; color: #18181b; min-width: 150px'
  const title = document.createElement('p')
  title.style.cssText = 'font-weight: 600; margin: 0'
  title.textContent = seg.name
  const meta = document.createElement('p')
  meta.style.cssText = 'color: #71717a; margin: 2px 0 6px'
  meta.textContent = `${(seg.lengthM / 1000).toFixed(2)} km · ${seg.efforts} ${seg.efforts === 1 ? 'effort' : 'efforts'}`
  const link = document.createElement('a')
  link.href = `/segments/${seg.id}`
  link.textContent = 'View efforts →'
  link.style.cssText = 'font-weight: 500; color: #18181b; text-decoration: underline'
  root.append(title, meta, link)
  return root
}

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN

function hasToken() {
  return Boolean(TOKEN && TOKEN !== 'your_mapbox_token_here')
}

const CITIES = {
  sf: { label: 'SF', name: 'San Francisco', center: [-122.4194, 37.7749] as [number, number] },
  nyc: { label: 'NYC', name: 'New York', center: [-73.9855, 40.758] as [number, number] },
  bva: { label: 'Broadlands, VA', name: 'Broadlands', center: [-77.5208, 39.0187] as [number, number] },
}
type CityId = keyof typeof CITIES
const CITY_IDS = Object.keys(CITIES) as CityId[]
/** A run belongs to a city when it starts within this distance of its center. */
const NEARBY_KM = 25

function distanceKm([lng1, lat1]: [number, number], [lng2, lat2]: [number, number]) {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

const LAYERS: { id: Layer; label: string }[] = [
  { id: 'freq', label: 'Frequency' },
  { id: 'pace', label: 'Pace' },
  { id: 'hr', label: 'Heart rate' },
]

// Dark → bright: brighter means more runs, faster, or higher heart rate.
const RAMPS: Record<Layer, string[]> = {
  freq: ['#7c2d12', '#ea580c', '#fb923c', '#fde68a'],
  pace: ['#172554', '#1d4ed8', '#60a5fa', '#e0f2fe'],
  hr: ['#450a0a', '#b91c1c', '#f87171', '#ffe4e6'],
}
const GREY = '#52525b'

function lineColor(layer: Layer): ExpressionSpecification {
  const ramp = RAMPS[layer]
  const stops = ramp.flatMap((c, i) => [i / (ramp.length - 1), c])
  return ['case', ['<', ['get', 't'], 0], GREY, ['interpolate', ['linear'], ['get', 't'], ...stops]] as ExpressionSpecification
}

function lineWidth(layer: Layer): ExpressionSpecification {
  return layer === 'freq'
    ? ['interpolate', ['linear'], ['zoom'], 11, ['+', 1, ['*', 1.5, ['get', 't']]], 15, ['+', 2, ['*', 3, ['get', 't']]]]
    : ['interpolate', ['linear'], ['zoom'], 11, 1.6, 15, 4]
}

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`
const relPaceText = (r: number) => `${pct(r)} ${r > 0 ? 'slower' : 'faster'}`
const relHrText = (r: number) => `${pct(r)} ${r > 0 ? 'above' : 'below'} usual`
const paceText = (secPerKm: number, unit: Unit) => formatPace(secPerKm / 60, unit)

/** Legend titles and end labels for the current layer and scale. */
function legendLabels(layer: Layer, mode: Mode, scale: Scale, unit: Unit) {
  if (layer === 'freq') return { low: 'Less', high: 'More', lo: '1 run', hi: `${scale.hi} runs` }
  if (layer === 'pace') {
    // the scale is in "higher = faster" units: -relPace or -secPerKm
    return mode === 'rel'
      ? { low: 'Slower', high: 'Faster', lo: relPaceText(-scale.lo), hi: relPaceText(-scale.hi) }
      : { low: 'Slower', high: 'Faster', lo: paceText(-scale.lo, unit), hi: paceText(-scale.hi, unit) }
  }
  return mode === 'rel'
    ? { low: 'Lower', high: 'Higher', lo: relHrText(scale.lo), hi: relHrText(scale.hi) }
    : { low: 'Lower', high: 'Higher', lo: `${Math.round(scale.lo)} bpm`, hi: `${Math.round(scale.hi)} bpm` }
}

function cellPopup(cell: CellStats, unit: Unit) {
  const root = document.createElement('div')
  root.style.cssText = 'font: 12px system-ui; color: #18181b; line-height: 1.5; min-width: 170px'
  const line = (text: string, css = '') => {
    const p = document.createElement('p')
    p.style.cssText = `margin: 0; ${css}`
    p.textContent = text
    root.append(p)
  }
  line(`${cell.n} ${cell.n === 1 ? 'run' : 'runs'} through here`, 'font-weight: 600')
  if (cell.n < MIN_RUNS) line(`Pace and heart rate are colored from ${MIN_RUNS} runs`, 'color: #71717a')
  if (cell.absPace != null) {
    line(`Pace ${paceText(cell.absPace, unit)}${cell.relPace != null ? ` · ${relPaceText(cell.relPace)} than usual` : ''}`)
  }
  if (cell.absHr != null) {
    line(`Heart rate ${Math.round(cell.absHr)} bpm${cell.relHr != null ? ` · ${relHrText(cell.relHr)}` : ''}`)
  }
  return root
}

/** Box around a city's runs (1st–99th percentile, so one stray point doesn't zoom out). */
function cityBounds(runs: Run[], city: CityId): [number, number, number, number] | null {
  const pts = runs.filter(r => r.city === city).flatMap(r => r.pts)
  if (pts.length === 0) return null
  const q = (xs: number[], p: number) => xs.sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)]
  const lngs = pts.map(p => p[0])
  const lats = pts.map(p => p[1])
  return [q(lngs, 0.01), q(lats, 0.01), q(lngs, 0.99), q(lats, 0.99)]
}

type Preset = '90d' | 'year' | 'all'
const PRESETS: { id: Preset; label: string }[] = [
  { id: '90d', label: 'Last 90 days' },
  { id: 'year', label: 'This year' },
  { id: 'all', label: 'All time' },
]

function presetRange(p: Preset, domain: { min: Date; max: Date }) {
  if (p === 'all') return null
  const from = p === '90d' ? subDays(domain.max, 90) : startOfYear(domain.max)
  return { from: from < domain.min ? domain.min : from, to: domain.max }
}

const sameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime()

function Toggle<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[]
  value: T | null
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-zinc-200 bg-white overflow-hidden">
      {options.map((o, i) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={`px-3 py-1.5 text-sm transition-colors ${i > 0 ? 'border-l border-zinc-200' : ''} ${
            value === o.id ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default function HeatmapMap() {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapboxMap | null>(null)
  const popupRef = useRef<Popup | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')
  const [message, setMessage] = useState<string | null>(null)
  const [runs, setRuns] = useState<Run[]>([])
  const [segmentCount, setSegmentCount] = useState(0)
  // null = all time
  const [range, setRange] = useState<{ from: Date; to: Date } | null>(null)
  const [layer, setLayer] = useState<Layer>('freq')
  const [mode, setMode] = useState<Mode>('rel')
  const [city, setCity] = useState<CityId | null>(null)
  const { unit } = useUnit()

  const domain = useMemo(() => {
    if (runs.length === 0) return null
    const times = runs.map(r => r.ts)
    return {
      min: startOfDay(new Date(Math.min(...times))),
      max: startOfDay(new Date(Math.max(...times))),
    }
  }, [runs])

  const visibleRuns = useMemo(() => {
    if (!range) return runs
    const from = startOfDay(range.from).getTime()
    const to = endOfDay(range.to).getTime()
    return runs.filter(r => r.ts >= from && r.ts <= to)
  }, [runs, range])

  const cells = useMemo(() => aggregateCells(visibleRuns), [visibleRuns])

  // The color range comes from the selected city's cells, so SF isn't scaled by NYC.
  const scale = useMemo(() => {
    const inCity = visibleRuns.filter(r => r.city === city)
    if (inCity.length === 0) return colorScale(cells.values(), layer, mode)
    const keys = new Set(inCity.flatMap(r => r.pts.map(p => cellKey(p[0], p[1]))))
    const cityCells = [...keys].map(k => cells.get(k)).filter((c): c is CellStats => Boolean(c))
    return colorScale(cityCells, layer, mode)
  }, [visibleRuns, cells, city, layer, mode])

  const lines = useMemo(
    () => cellLines(visibleRuns, cells, layer, mode, scale),
    [visibleRuns, cells, layer, mode, scale],
  )

  // Latest values for map event handlers, which are bound once.
  const live = useRef({ cells, unit })
  useEffect(() => {
    live.current = { cells, unit }
  }, [cells, unit])

  useEffect(() => {
    if (!containerRef.current) return
    if (!hasToken()) {
      setStatus('error')
      setMessage('Add NEXT_PUBLIC_MAPBOX_TOKEN to .env.local to see the heatmap.')
      return
    }

    let cancelled = false

    ;(async () => {
      const [res, segRes] = await Promise.all([
        fetch('/api/activities/geo'),
        fetch('/api/segments').catch(() => null),
      ])
      if (!res.ok) throw new Error(`Failed to load tracks (${res.status})`)
      const data: HeatRun[] = await res.json()
      // Segments are an overlay — a failure here never blocks the heatmap.
      const segments: SegmentOverlay[] = segRes?.ok ? await segRes.json().catch(() => []) : []
      if (cancelled || !containerRef.current) return

      const loaded: Run[] = data
        .filter(r => r.pts.length > 1)
        .map(r => {
          const start: [number, number] = [r.pts[0][0], r.pts[0][1]]
          return {
            ...r,
            ts: new Date(r.date).getTime(),
            city: CITY_IDS.find(c => distanceKm(start, CITIES[c].center) <= NEARBY_KM) ?? null,
          }
        })

      if (loaded.length === 0) {
        setStatus('empty')
        return
      }
      setRuns(loaded)

      // Open on SF, or the first city that has runs, or the latest run's area.
      const startCity = CITY_IDS.find(c => loaded.some(r => r.city === c)) ?? null
      setCity(startCity)
      const latest = loaded.reduce((a, b) => (b.ts > a.ts ? b : a))
      const bounds = startCity ? cityBounds(loaded, startCity) : null

      const mapboxgl = (await import('mapbox-gl')).default
      if (cancelled || !containerRef.current) return

      mapboxgl.accessToken = TOKEN as string

      const map = new mapboxgl.Map({
        container: containerRef.current,
        style: 'mapbox://styles/mapbox/dark-v11',
        ...(bounds
          ? { bounds, fitBoundsOptions: { padding: 40, maxZoom: 14 } }
          : { center: [latest.pts[0][0], latest.pts[0][1]] as [number, number], zoom: 12 }),
        attributionControl: false,
      })
      mapRef.current = map

      map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right')
      map.addControl(new mapboxgl.AttributionControl({ compact: true }))

      map.on('error', e => {
        if (cancelled) return
        setStatus('error')
        setMessage(e?.error?.message ?? 'Failed to load map.')
      })

      map.on('load', () => {
        if (cancelled) return

        map.addSource('heat', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })

        // Wide, faint glow underneath
        map.addLayer({
          id: 'heat-glow',
          type: 'line',
          source: 'heat',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': RAMPS.freq[2], 'line-width': 6, 'line-opacity': 0.06, 'line-blur': 3 },
        })

        // Core lines, brightest drawn on top
        map.addLayer({
          id: 'heat-line',
          type: 'line',
          source: 'heat',
          layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 't'] },
          paint: {
            'line-color': lineColor('freq'),
            'line-width': lineWidth('freq'),
            'line-opacity': ['case', ['<', ['get', 't'], 0], 0.45, 0.9],
          },
        })

        map.on('click', 'heat-line', e => {
          // A segment on top of the track gets the click instead.
          if (map.getLayer('segments-line') && map.queryRenderedFeatures(e.point, { layers: ['segments-line'] }).length) return
          const key = e.features?.[0]?.properties?.key
          const cell = typeof key === 'string' ? live.current.cells.get(key) : undefined
          if (!cell) return
          popupRef.current?.remove()
          popupRef.current = new mapboxgl.Popup({ closeButton: true, maxWidth: '280px' })
            .setLngLat(e.lngLat)
            .setDOMContent(cellPopup(cell, live.current.unit))
            .addTo(map)
        })
        map.on('mouseenter', 'heat-line', () => (map.getCanvas().style.cursor = 'pointer'))
        map.on('mouseleave', 'heat-line', () => (map.getCanvas().style.cursor = ''))

        if (segments.length > 0) {
          map.addSource('segments', {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: segments.map(seg => ({
                type: 'Feature',
                properties: { id: seg.id },
                geometry: {
                  type: 'LineString',
                  coordinates: seg.geometry.map(p => [p.lng, p.lat]),
                },
              })),
            },
          })
          map.addLayer({
            id: 'segments-line',
            type: 'line',
            source: 'segments',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': '#38bdf8', 'line-width': 4, 'line-opacity': 0.9 },
          })
          map.on('click', 'segments-line', e => {
            const seg = segments.find(x => x.id === e.features?.[0]?.properties?.id)
            if (!seg) return
            popupRef.current?.remove()
            popupRef.current = new mapboxgl.Popup({ closeButton: true, maxWidth: '240px' })
              .setLngLat(e.lngLat)
              .setDOMContent(segmentPopup(seg))
              .addTo(map)
          })
          map.on('mouseenter', 'segments-line', () => (map.getCanvas().style.cursor = 'pointer'))
          map.on('mouseleave', 'segments-line', () => (map.getCanvas().style.cursor = ''))
          setSegmentCount(segments.length)
        }

        setStatus('ready')
      })
    })().catch(err => {
      if (!cancelled) {
        setStatus('error')
        setMessage(err instanceof Error ? err.message : 'Failed to load heatmap.')
      }
    })

    return () => {
      cancelled = true
      mapRef.current?.remove()
      mapRef.current = null
    }
  }, [])

  // Push the colored lines into the map whenever the range, layer or mode changes.
  useEffect(() => {
    if (status !== 'ready') return
    const map = mapRef.current
    const source = map?.getSource('heat') as GeoJSONSource | undefined
    if (!map || !source) return
    source.setData(lines)
    map.setPaintProperty('heat-line', 'line-color', lineColor(layer))
    map.setPaintProperty('heat-line', 'line-width', lineWidth(layer))
    map.setPaintProperty('heat-glow', 'line-color', RAMPS[layer][2])
    popupRef.current?.remove()
  }, [lines, layer, status])

  function chooseCity(c: CityId) {
    setCity(c)
    const map = mapRef.current
    if (!map) return
    const bounds = cityBounds(visibleRuns, c) ?? cityBounds(runs, c)
    if (bounds) map.fitBounds(bounds, { padding: 40, maxZoom: 14, duration: 1200 })
    else map.flyTo({ center: CITIES[c].center, zoom: 12, duration: 1200 })
  }

  const activePreset: Preset | null = !domain
    ? null
    : !range
      ? 'all'
      : (PRESETS.find(p => {
          const r = presetRange(p.id, domain)
          return r && sameDay(r.from, range.from) && sameDay(r.to, range.to)
        })?.id ?? null)

  // Only cities this session has runs in; the demo sees NYC alone, so no toggle.
  const cityOptions = CITY_IDS.filter(id => runs.some(r => r.city === id)).map(id => ({
    id,
    label: CITIES[id].label,
  }))
  const legend = scale ? legendLabels(layer, mode, scale, unit) : null
  const inCity = city ? visibleRuns.filter(r => r.city === city).length : 0

  return (
    <div className="space-y-4">
      {status === 'ready' && domain && (
        <div className="space-y-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex-1 min-w-64">
              <DateRangeSlider
                min={domain.min}
                max={domain.max}
                from={range?.from ?? domain.min}
                to={range?.to ?? domain.max}
                onChange={(from, to) => setRange({ from, to })}
              />
            </div>
            <Toggle
              label="Date range"
              options={PRESETS}
              value={activePreset}
              onChange={p => setRange(presetRange(p, domain))}
            />
          </div>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-4 flex-wrap">
              <Toggle label="Layer" options={LAYERS} value={layer} onChange={setLayer} />
              <div className={layer === 'freq' ? 'invisible' : ''}>
                <Toggle
                  label="Compare"
                  options={[
                    { id: 'rel' as Mode, label: 'Relative' },
                    { id: 'abs' as Mode, label: 'Absolute' },
                  ]}
                  value={mode}
                  onChange={setMode}
                />
              </div>
            </div>
            {cityOptions.length > 1 && (
              <Toggle label="City" options={cityOptions} value={city} onChange={chooseCity} />
            )}
          </div>
        </div>
      )}
      {status === 'ready' && (
        <p className="text-xs text-zinc-500">
          Showing {visibleRuns.length} of {runs.length} runs with GPS
          {city && ` · ${inCity} near ${CITIES[city].name}`}. The first and last 200 m of every run are hidden.{' '}
          {layer === 'freq'
            ? 'Click a street for its pace and heart rate.'
            : mode === 'rel'
              ? 'Each run is compared with its own usual pace and heart rate, so easy days and workouts both count.'
              : 'Colors show your median pace and heart rate on each street.'}{' '}
          {segmentCount > 0 && (
            <>
              <span className="inline-block h-0.5 w-4 align-middle bg-sky-400 mr-1" />
              Blue lines are your {segmentCount} segments — click one to see its efforts.
            </>
          )}
        </p>
      )}

      <div className="relative h-[calc(100vh-22rem)] min-h-[420px] w-full bg-zinc-900 rounded-2xl border border-zinc-200 overflow-hidden">
        <div ref={containerRef} className="absolute inset-0" />
        {status === 'ready' && legend && (
          <div className="absolute top-3 left-3 z-10 w-56 rounded-lg bg-zinc-900/85 px-3 py-2.5 text-[11px] text-zinc-200">
            <div className="flex justify-between font-semibold">
              <span>{legend.low}</span>
              <span>{legend.high}</span>
            </div>
            <div
              className="my-1.5 h-1.5 rounded-full"
              style={{ background: `linear-gradient(90deg, ${RAMPS[layer].join(', ')})` }}
            />
            <div className="flex justify-between text-zinc-400">
              <span>{legend.lo}</span>
              <span>{legend.hi}</span>
            </div>
            {layer !== 'freq' && (
              <div className="mt-1.5 flex items-center gap-1.5 text-zinc-400">
                <span className="inline-block h-0.5 w-3.5" style={{ background: GREY }} />
                Fewer than {MIN_RUNS} runs
              </div>
            )}
          </div>
        )}
        {status !== 'ready' && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-500 px-6 text-center">
            {status === 'loading' && 'Loading heatmap…'}
            {status === 'empty' &&
              'No GPS tracks yet. Sync from Intervals.icu or upload GPX/FIT files with GPS data.'}
            {status === 'error' && (message ?? 'Something went wrong.')}
          </div>
        )}
      </div>
    </div>
  )
}
