"use client";

import type { Equipment, FacilityDto, SaveFacilityRequest } from "@firstreach/contracts";
import type { LayerSpecification } from "maplibre-gl";
import { useMemo, useState, useTransition } from "react";
import { MapView } from "@/components/map/MapView";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { saveFacilityAction } from "./actions";
import { EQUIPMENT_LABEL, EQUIPMENT_LIST, FACILITY_KIND_LABEL, FACILITY_STATUS_LABEL } from "./labels";
import styles from "./organisations.module.css";

const LAYERS: readonly LayerSpecification[] = [
  { id: "others", type: "circle", source: "others", paint: { "circle-radius": 5, "circle-color": "#686d78", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } },
  { id: "point", type: "circle", source: "point", paint: { "circle-radius": 8, "circle-color": "#0e7c74", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } },
];
const KRNOV_VIEW: [number, number, number, number] = [17.62, 50.06, 17.76, 50.12];
const point = (p: { lng: number; lat: number } | null) => ({
  type: "FeatureCollection" as const,
  features: p ? [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] }, properties: {} }] : [],
});

type Props = { organisationId: string; facility: FacilityDto | null; others: FacilityDto[]; onClose: () => void };

/** Add or edit a base: click the map to place it, then say what it has and whether it works right now. */
export const FacilityEditor = ({ organisationId, facility, others, onClose }: Props) => {
  const [draft, setDraft] = useState<SaveFacilityRequest>(
    facility ?? { name: "", kind: "station", status: "operational", equipment: [], location: { lng: NaN, lat: NaN } },
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const placed = Number.isFinite(draft.location.lng) ? draft.location : null;
  const sources = useMemo(() => ({
    point: point(placed),
    others: { type: "FeatureCollection" as const, features: others.filter((o) => o.id !== facility?.id).map((o) => point(o.location).features[0]!) },
  }), [placed, others, facility]);
  const fitTo = useMemo(() => (facility ? [facility.location.lng - 0.02, facility.location.lat - 0.01, facility.location.lng + 0.02, facility.location.lat + 0.01] as [number, number, number, number] : KRNOV_VIEW), [facility]);
  const toggle = (e: Equipment) => setDraft((d) => ({ ...d, equipment: d.equipment.includes(e) ? d.equipment.filter((x) => x !== e) : [...d.equipment, e] }));

  const save = () => {
    setError(null);
    start(async () => {
      const res = await saveFacilityAction(organisationId, draft, facility?.id);
      if (!res.ok) return setError(Object.values(res.error.fields ?? {})[0] ?? res.error.message);
      onClose();
    });
  };

  return (
    <div className={styles.editor}>
      <div className={styles.picker}>
        <MapView sources={sources} layers={LAYERS} fitTo={fitTo} label="Click to place the base" onMapClick={(p) => setDraft((d) => ({ ...d, location: p }))} />
        <p className={styles.pickHint}>{placed ? `${placed.lat.toFixed(5)}, ${placed.lng.toFixed(5)}` : "Click the map to place the base"}</p>
      </div>
      <form className={styles.fields} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label>Name<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required /></label>
        <div className={styles.pair}>
          <label>Type
            <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as SaveFacilityRequest["kind"] })}>
              {Object.entries(FACILITY_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Status
            <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as SaveFacilityRequest["status"] })}>
              {Object.entries(FACILITY_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <fieldset className={styles.checks}>
          <legend>Equipment</legend>
          {EQUIPMENT_LIST.map((e) => (
            <label key={e}><input type="checkbox" checked={draft.equipment.includes(e)} onChange={() => toggle(e)} />{EQUIPMENT_LABEL[e]}</label>
          ))}
        </fieldset>
        {draft.status === "flooded" || draft.status === "closed" ? <p className={styles.hint}>Teams based here start their routes from elsewhere while it&apos;s {draft.status}.</p> : null}
        {error && <Notice tone="error">{error}</Notice>}
        <div className={styles.buttons}>
          <Button type="submit" variant="primary" pending={pending} disabled={!placed || !draft.name.trim()}>{facility ? "Save base" : "Add base"}</Button>
          <Button onClick={onClose} disabled={pending}>Cancel</Button>
        </div>
      </form>
    </div>
  );
};
