import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/** Shrinks a camera photo to ≤1280px JPEG so uploads stay small on 3G/4G. */
export function resizeImage(file, max = 1280, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('फ़ोटो नहीं खुली, दोबारा लें')); };
    img.src = url;
  });
}

/**
 * A tappable photo slot. `capture` opens the camera directly on phones
 * ("environment" = back camera, "user" = selfie camera).
 */
export function PhotoSlot({ label, done, preview, capture = 'environment', onPick, disabled }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  async function handle(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true);
    setErr(null);
    try {
      const data = await resizeImage(f);
      await onPick(data);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button type="button" className={`photo-slot${done ? ' done' : ''}`} disabled={disabled || busy} onClick={() => ref.current?.click()} style={{ width: '100%' }}>
        {preview && <img src={preview} alt="" />}
        {!preview && <span style={{ fontSize: 26 }}>{busy ? '⏳' : done ? '✅' : '📷'}</span>}
        <span className={preview ? 'tag' : ''}>{busy ? 'अपलोड…' : label}</span>
      </button>
      <input ref={ref} type="file" accept="image/*" capture={capture} hidden onChange={handle} />
      {err && <div className="error tiny">{err}</div>}
    </div>
  );
}

const pin = (color) => L.divIcon({
  className: '',
  html: `<div style="width:18px;height:18px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
  iconSize: [18, 18], iconAnchor: [9, 9],
});

/** Small OpenStreetMap view with optional markers and a path (trip trail). */
export function MapView({ center, markers = [], path = [], zoom = 14, height = 220 }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  useEffect(() => {
    if (!el.current || map.current) return undefined;
    map.current = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(center || [27.6094, 75.1399], zoom);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!map.current) return;
    layer.current.clearLayers();
    const pts = [];
    if (path.length > 1) {
      L.polyline(path.map((p) => [p.lat, p.lng]), { color: '#0f766e', weight: 4 }).addTo(layer.current);
      pts.push(...path.map((p) => [p.lat, p.lng]));
    }
    for (const m of markers) {
      if (m.lat == null) continue;
      L.marker([m.lat, m.lng], { icon: pin(m.color || '#0f766e') }).bindTooltip(m.label || '').addTo(layer.current);
      pts.push([m.lat, m.lng]);
    }
    if (pts.length > 1) map.current.fitBounds(pts, { padding: [30, 30], maxZoom: 16 });
    else if (pts.length === 1) map.current.setView(pts[0], Math.max(map.current.getZoom(), 14));
  }, [markers, path]);
  return <div ref={el} className="map" style={{ height }} />;
}
