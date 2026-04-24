import React, { useMemo } from "react";
import { View, type ViewStyle } from "react-native";
import {
  Camera,
  Map,
  Marker as MapLibreMarker,
  NativeUserLocation,
  useCurrentPosition,
} from "@maplibre/maplibre-react-native";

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
  const { coordinate, title, description, onPress } = props;
  const id = useMemo(
    () => `${coordinate.latitude},${coordinate.longitude},${title ?? ""}`,
    [coordinate.latitude, coordinate.longitude, title],
  );

  return (
    <MapLibreMarker
      id={id}
      lngLat={[coordinate.longitude, coordinate.latitude]}
      onPress={() => onPress?.()}
    >
      <View
        accessibilityLabel={title || "Map marker"}
        style={{
          width: 14,
          height: 14,
          borderRadius: 7,
          backgroundColor: "#e11d48",
          borderWidth: 2,
          borderColor: "#fff",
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

export default function MapView({
  style,
  initialRegion,
  showsUserLocation,
  followsUserLocation,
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

  return (
    <Map
      style={style as any}
      mapStyle="https://demotiles.maplibre.org/style.json"
    >
      <Camera center={cameraCenter} zoom={zoom} />
      {showsUserLocation ? <NativeUserLocation /> : null}
      {children}
    </Map>
  );
}
