import { Circle, MapContainer, TileLayer, useMap } from 'react-leaflet';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SparkSummary } from '../format';

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom());
  }, [lat, lng, map]);
  return null;
}

export function SparkMap({ center, sparks }: { center: { lat: number; lng: number }; sparks: SparkSummary[] }) {
  const navigate = useNavigate();
  return (
    <div className="map" data-testid="spark-map">
      <MapContainer center={[center.lat, center.lng]} zoom={13} style={{ height: '100%' }}>
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Recenter lat={center.lat} lng={center.lng} />
        {sparks.map((s) => (
          <Circle
            key={s.id}
            center={[s.lat, s.lng]}
            radius={250}
            pathOptions={{ color: '#f59e0b', fillOpacity: 0.35 }}
            eventHandlers={{ click: () => navigate(`/sparks/${s.id}`) }}
          />
        ))}
      </MapContainer>
    </div>
  );
}
