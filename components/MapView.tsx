import React, { useMemo } from "react";
import { View, type ViewStyle } from "react-native";
import {
  Camera,
  Map,
  Marker as MapLibreMarker,
  NativeUserLocation,
  useCurrentPosition,
} from "@maplibre/maplibre-react-native";
import type { StyleSpecification } from "@maplibre/maplibre-gl-style-spec";

type LatLng = { latitude: number; longitude: number };

type Region = LatLng & {
  latitudeDelta?: number;
  longitudeDelta?: number;
};

type MapViewProps = {
  style?: ViewStyle | ViewStyle[];
  initialRegion?: Region;
  showsUserLocation?: boolean;
  followsUserLocation?: boolean;
  /** Fit camera to these bounds: [west, south, east, north] */
  bounds?: [number, number, number, number];
  children?: React.ReactNode;
};

type MarkerProps = {
  coordinate: LatLng;
  title?: string;
  description?: string;
  pinColor?: string;
  onPress?: () => void;
  onCalloutPress?: () => void;
};

// Keep API compatible with `react-native-maps` usage in the app.
export function Marker(props: MarkerProps) {
  const { coordinate, title, pinColor, onPress } = props;
  const id = useMemo(
    () => `${coordinate.latitude},${coordinate.longitude},${title ?? ""}`,
    [coordinate.latitude, coordinate.longitude, title],
  );

  const color =
    typeof pinColor === "string" && pinColor.trim()
      ? pinColor.trim()
      : "#e11d48";

  return (
    <MapLibreMarker
      id={id}
      lngLat={[coordinate.longitude, coordinate.latitude]}
      onPress={() => onPress?.()}
    >
      <View
        accessibilityLabel={title || "Map marker"}
        style={{
          width: 18,
          height: 18,
          borderRadius: 9,
          backgroundColor: color,
          borderWidth: 3,
          borderColor: "#fff",
          shadowColor: "#000",
          shadowOpacity: 0.25,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
          elevation: 4,
        }}
      />
    </MapLibreMarker>
  );
}

// Old constant used only to force Google provider on Android.
// MapLibre does not need (or support) it, but we export it so imports don't break.
export const PROVIDER_GOOGLE = undefined;

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function zoomFromLatitudeDelta(latDelta: number | undefined): number {
  const d = typeof latDelta === "number" && Number.isFinite(latDelta) ? latDelta : 0.1;
  // Rough approximation: at zoom 0, world is 360 degrees wide.
  // For a given latitudeDelta, zoom ≈ log2(360 / latDelta)
  const z = Math.log2(360 / Math.max(1e-6, d));
  return clamp(z, 2, 18);
}

// NOTE: `tile.openstreetmap.org` often rejects native SDK tile requests (HTTP 400/403).
// Use Carto raster tiles (no key required) for a reliable basemap in native apps.
const OSM_RASTER_STYLE: StyleSpecification = {
  version: 8,
  name: "Carto Raster",
  sources: {
    osm: {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
        "https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
        "https://c.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
        "https://d.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
      ],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors © CARTO",
    },
  },
  layers: [
    {
      id: "background",
      type: "background",
      paint: { "background-color": "#e5e7eb" },
    },
    {
      id: "osm",
      type: "raster",
      source: "osm",
    },
  ],
};

export default function MapView({
  style,
  initialRegion,
  showsUserLocation,
  followsUserLocation,
  bounds,
  children,
}: MapViewProps) {
  const pos = useCurrentPosition({ enabled: !!showsUserLocation });
  const center = initialRegion
    ? ([initialRegion.longitude, initialRegion.latitude] as [number, number])
    : ([77.209, 28.6139] as [number, number]); // New Delhi fallback

  const userCenter =
    pos?.coords && Number.isFinite(pos.coords.longitude) && Number.isFinite(pos.coords.latitude)
      ? ([pos.coords.longitude, pos.coords.latitude] as [number, number])
      : null;

  const cameraCenter = followsUserLocation && userCenter ? userCenter : center;
  const zoom = zoomFromLatitudeDelta(initialRegion?.latitudeDelta);

  const cameraBounds =
    Array.isArray(bounds) &&
    bounds.length === 4 &&
    bounds.every((n) => typeof n === "number" && Number.isFinite(n))
      ? (bounds as [number, number, number, number])
      : null;

  return (
    <Map
      style={style as any}
      mapStyle={OSM_RASTER_STYLE}
    >
      <Camera
        {...(cameraBounds
          ? {
              bounds: cameraBounds,
              padding: { top: 80, right: 40, bottom: 120, left: 40 },
            }
          : { center: cameraCenter, zoom })}
      />
      {showsUserLocation ? <NativeUserLocation /> : null}
      {children}
    </Map>
  );
}
