"use client";

import type { CrewSubstationsResponse, LonLat, RouteHazardsResponse, TaskResponse } from "@firstreach/contracts";
import type { FitBoundsOptions, GeoJSONSource, LngLatBoundsLike, Map as MapLibreMap, MapLayerMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import styles from "./crew.module.css";
import { routeIsCurrent } from "./route-current";

export type MapTask = { task: TaskResponse; destination: LonLat | null; person?: { fullName: string } | null };

type Props = {
  hazards: RouteHazardsResponse;
  /** The municipality's substations (the team's import) with flood status from the API. */
  substations: CrewSubstationsResponse["substations"];
  tasks: MapTask[];
  selectedId: string | null;
  onSelect: (taskId: string) => void;
};

// Minimal GeoJSON shapes for the map sources (the web app doesn't depend on @types/geojson).
type Feature = { type: "Feature"; geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> };
type FeatureCollection = { type: "FeatureCollection"; features: Feature[] };

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
/** Copied from the package by scripts/copy-maplibre-worker.mjs (predev/prebuild), same as components/map/MapView. */
const WORKER_URL = "/vendor/maplibre-gl-worker.mjs";
const KRNOV_CENTER: LonLat = [17.695, 50.09];
// Bottom padding clears the attribution box; top clears the legend.
const FIT: FitBoundsOptions = { padding: { top: 80, bottom: 90, left: 40, right: 50 }, maxZoom: 16 };
/** Last area each map was fitted to, so it can re-fit when the panel below grows or shrinks. */
const lastFit = new WeakMap<MapLibreMap, LngLatBoundsLike>();

/** MapLibre map for the crew: flood areas, the selected route, the last dry point and person pins. */
export function CrewMap({ hazards, substations, tasks, selectedId, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const ready = useRef(false);
  const latest = useRef({ hazards, substations, tasks, selectedId });
  latest.current = { hazards, substations, tasks, selectedId };
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    let cancelled = false;
    void import("maplibre-gl").then((maplibregl) => {
      if (cancelled || !container.current) return;
      maplibregl.setWorkerUrl(new URL(WORKER_URL, window.location.origin).href);
      const map = new maplibregl.Map({ container: container.current, style: STYLE_URL, center: KRNOV_CENTER, zoom: 13.2 });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      mapRef.current = map;
      map.on("load", () => {
        addLayers(map);
        ready.current = true;
        render(map, latest.current, true);
      });
      map.on("click", "people", (e: MapLayerMouseEvent) => {
        const id = e.features?.[0]?.properties?.taskId;
        if (typeof id === "string") onSelectRef.current(id);
      });
      map.on("resize", () => {
        const bounds = lastFit.get(map);
        if (bounds) map.fitBounds(bounds, { ...FIT, duration: 0 });
      });
      map.on("mouseenter", "people", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "people", () => (map.getCanvas().style.cursor = ""));
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      ready.current = false;
    };
  }, []);

  useEffect(() => {
    if (mapRef.current && ready.current) render(mapRef.current, { hazards, substations, tasks, selectedId }, false);
  }, [hazards, substations, tasks, selectedId]);

  return <div ref={container} className={styles.map} aria-label="Crew map" />;
}

function addLayers(map: MapLibreMap) {
  const empty = { type: "FeatureCollection", features: [] } as FeatureCollection;
  for (const id of ["hazards", "substations", "routes", "walk", "people", "start"]) map.addSource(id, { type: "geojson", data: empty });

  map.addLayer({
    id: "hazards-fill",
    type: "fill",
    source: "hazards",
    paint: {
      "fill-color": ["match", ["get", "stage"], "observed", "#1d4ed8", "#60a5fa"],
      "fill-opacity": ["match", ["get", "stage"], "observed", 0.42, 0.22],
    },
  });
  map.addLayer({
    id: "hazards-line",
    type: "line",
    source: "hazards",
    paint: {
      "line-color": ["match", ["get", "stage"], "observed", "#1e3a8a", "#2563eb"],
      "line-width": 1.5,
      "line-dasharray": ["match", ["get", "stage"], "forecast", ["literal", [2, 2]], ["literal", [1, 0]]],
    },
  });
  // Substations: amber square when the flood reaches them (observed darker), grey when dry.
  map.addLayer({
    id: "substations",
    type: "circle",
    source: "substations",
    paint: {
      "circle-radius": 6,
      "circle-color": ["match", ["get", "status"], "observed", "#b45309", "forecast", "#f59e0b", "#94a3b8"],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2,
    },
  });
  map.addLayer({
    id: "substations-label",
    type: "symbol",
    source: "substations",
    filter: ["!=", ["get", "status"], "dry"],
    layout: { "text-font": ["Noto Sans Regular"], "text-field": ["get", "label"], "text-size": 10, "text-offset": [0, -1.3], "text-anchor": "bottom" },
    paint: { "text-color": "#92400e", "text-halo-color": "#fff", "text-halo-width": 1.5 },
  });
  map.addLayer({
    id: "routes-other",
    type: "line",
    source: "routes",
    filter: ["!", ["get", "selected"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#64748b", "line-width": 3, "line-opacity": 0.5 },
  });
  map.addLayer({
    id: "routes-casing",
    type: "line",
    source: "routes",
    filter: ["get", "selected"],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#ffffff", "line-width": 9 },
  });
  map.addLayer({
    id: "routes-selected",
    type: "line",
    source: "routes",
    filter: ["get", "selected"],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#16a34a", "line-width": 5 },
  });
  map.addLayer({
    id: "walk",
    type: "line",
    source: "walk",
    paint: { "line-color": "#b45309", "line-width": 3, "line-dasharray": [1, 1.5] },
  });
  map.addLayer({
    id: "start",
    type: "circle",
    source: "start",
    paint: { "circle-radius": 7, "circle-color": "#0f172a", "circle-stroke-color": "#fff", "circle-stroke-width": 2 },
  });
  map.addLayer({
    id: "people",
    type: "circle",
    source: "people",
    paint: {
      "circle-radius": ["case", ["get", "selected"], 10, 7],
      "circle-color": ["case", ["get", "inWater"], "#b45309", "#dc2626"],
      "circle-stroke-color": "#fff",
      "circle-stroke-width": 2,
    },
  });
  map.addLayer({
    id: "people-label",
    type: "symbol",
    source: "people",
    layout: { "text-font": ["Noto Sans Regular"], "text-field": ["get", "label"], "text-size": 11, "text-offset": [0, 1.4], "text-anchor": "top" },
    paint: { "text-color": "#0f172a", "text-halo-color": "#fff", "text-halo-width": 1.5 },
  });
}

function render(map: MapLibreMap, { hazards, substations, tasks, selectedId }: Omit<Props, "onSelect">, initial: boolean) {
  const set = (id: string, features: Feature[]) =>
    (map.getSource(id) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });

  set(
    "hazards",
    hazards.signals.map((s) => ({ type: "Feature", geometry: s.area, properties: { stage: s.stage, label: s.label } })),
  );
  set(
    "substations",
    substations.map((s) => ({
      type: "Feature" as const,
      geometry: { type: "Point", coordinates: [s.location.lng, s.location.lat] },
      properties: { status: s.status, label: s.name ? `${s.name} ${s.voltagesKv.join("/")} kV` : "Substation" },
    })),
  );
  set(
    "routes",
    tasks.flatMap(({ task }) =>
      task.route && routeIsCurrent(task.route, hazards) ? [{ type: "Feature" as const, geometry: task.route.line, properties: { selected: task.id === selectedId } }] : [],
    ),
  );
  const selected = tasks.find((t) => t.task.id === selectedId);
  const route = selected?.task.route && routeIsCurrent(selected.task.route, hazards) ? selected.task.route : null;
  set(
    "walk",
    route?.destinationInHazard
      ? [{ type: "Feature", geometry: { type: "LineString", coordinates: [route.endPoint, route.to] }, properties: {} }]
      : [],
  );
  set("start", route ? [{ type: "Feature", geometry: { type: "Point", coordinates: route.from }, properties: {} }] : []);
  set(
    "people",
    tasks.flatMap(({ task, destination, person }, index) =>
      destination
        ? [
            {
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: destination },
              properties: { taskId: task.id, label: person?.fullName ?? `Task ${index + 1}`, selected: task.id === selectedId, inWater: task.route?.provider !== "fixture" && !!task.route?.destinationInHazard },
            },
          ]
        : [],
    ),
  );

  const points: LonLat[] = route
    ? [...(route.line.coordinates as LonLat[]), route.to]
    : initial
      ? tasks.flatMap((t) => (t.destination ? [t.destination] : []))
      : [];
  if (points.length >= 2) {
    const lons = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    const bounds: LngLatBoundsLike = [
      [Math.min(...lons), Math.min(...lats)],
      [Math.max(...lons), Math.max(...lats)],
    ];
    if (JSON.stringify(lastFit.get(map)) === JSON.stringify(bounds)) return;
    lastFit.set(map, bounds);
    map.fitBounds(bounds, { ...FIT, duration: initial ? 0 : 600 });
  }
}
