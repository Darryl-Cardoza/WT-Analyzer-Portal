"use client";

import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps } from "./path-map";

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
const START = { lat: 39.8283, lng: -98.5795 }; // middle of the US, shown until a point is chosen

/** A map to click on. The chosen point is reported as `[lat, lon]` strings (6 decimals); a typed value moves the pin. Without a key the lat/long fields next to it still work. */
export function LocationPicker({ lat, lon, onPick }: { lat: string; lon: string; onPick: (lat: string, lon: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">(KEY ? "loading" : "error");
  const [api, setApi] = useState<{ map: google.maps.Map; marker: google.maps.Marker } | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    if (!KEY || !el.current) return;
    let cancelled = false;
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => !cancelled && setState("error");
    (async () => {
      try {
        await loadGoogleMaps(KEY);
        const [{ Map }, { Marker }] = await Promise.all([google.maps.importLibrary("maps") as Promise<google.maps.MapsLibrary>, google.maps.importLibrary("marker") as Promise<google.maps.MarkerLibrary>]);
        if (cancelled || !el.current) return;
        const map = new Map(el.current, { center: START, zoom: 4, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false });
        const marker = new Marker({ map, visible: false, draggable: true });
        const set = (p: google.maps.LatLng | null | undefined) => p && pick.current(p.lat().toFixed(6), p.lng().toFixed(6));
        map.addListener("click", (e: google.maps.MapMouseEvent) => set(e.latLng));
        marker.addListener("dragend", (e: google.maps.MapMouseEvent) => set(e.latLng));
        setApi({ map, marker });
        setState("ready");
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Typing a coordinate (or clicking) moves the pin and the view.
  useEffect(() => {
    if (!api) return;
    const la = Number(lat);
    const lo = Number(lon);
    if (lat.trim() === "" || lon.trim() === "" || !Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) {
      api.marker.setVisible(false);
      return;
    }
    const position = { lat: la, lng: lo };
    api.marker.setPosition(position);
    api.marker.setVisible(true);
    if (!api.map.getBounds()?.contains(position)) api.map.panTo(position);
    if ((api.map.getZoom() ?? 0) < 15) api.map.setZoom(16);
  }, [api, lat, lon]);

  if (state === "error") return <p className="rounded-lg border border-line bg-page px-3 py-2 text-xs text-muted sm:col-span-2">The map is not available here: type the latitude and longitude below.</p>;
  return (
    <div className="sm:col-span-2">
      <p className="text-xs font-semibold">Base location</p>
      <p className="mb-1 text-xs text-muted">Click the map to set it, then drag the pin to adjust.</p>
      <div ref={el} role="application" aria-label="Map: click to choose the base location" className="h-72 w-full rounded-lg border border-line bg-page" />
    </div>
  );
}
