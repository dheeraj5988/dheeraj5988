import { useState } from 'react';
import { post } from '../api.js';
import { getPosition, useAction } from '../hooks.js';
import { ErrorBox, Field, Sheet, REPORT_CATEGORY } from './ui.jsx';
import { resizeImage } from './media.jsx';

/** Red SOS button: alerts the management team with GPS and offers 112 / emergency-contact calls. */
export function SosButton({ bookingId, compact }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(null);
  const { busy, error, run } = useAction();
  async function send() {
    const pos = await getPosition(5000);
    const r = await run(() => post(`/trip/bookings/${bookingId}/sos`, pos || {}));
    if (r) setResult(r);
  }
  return (
    <>
      <button className="sos-btn" style={compact ? {} : { width: '100%' }} onClick={() => { setOpen(true); setResult(null); }}>🆘 SOS</button>
      {open && (
        <Sheet title="इमरजेंसी (SOS)" onClose={() => setOpen(false)}>
          {!result ? (
            <div className="stack">
              <p className="small">SOS दबाने पर हमारी टीम को आपकी लोकेशन के साथ तुरंत अलर्ट जाएगा और टीम आपको कॉल करेगी।</p>
              <ErrorBox error={error} />
              <button className="btn danger block" disabled={busy} onClick={send}>{busy ? 'भेज रहे हैं…' : '🆘 हाँ, SOS भेजें'}</button>
              <a className="btn ghost block" href="tel:112">📞 पुलिस / इमरजेंसी 112</a>
            </div>
          ) : (
            <div className="stack">
              <div className="success">SOS भेज दिया गया। हमारी टीम तुरंत संपर्क करेगी।</div>
              <a className="btn danger block" href="tel:112">📞 112 पर कॉल करें</a>
              {result.emergencyContact && (
                <a className="btn ghost block" href={`tel:${result.emergencyContact.phone}`}>📞 {result.emergencyContact.name || 'इमरजेंसी कॉन्टैक्ट'} को कॉल करें</a>
              )}
              {result.supportPhone && <a className="btn light block" href={`tel:${result.supportPhone}`}>📞 DriveSaathi सपोर्ट</a>}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

/** Report form used by customers and drivers (complaint / suspicious activity). */
export function ReportSheet({ bookingId, role, onClose, onDone }) {
  const cats = role === 'driver'
    ? ['suspicious_goods', 'customer_behaviour', 'forced_route', 'vehicle_papers', 'payment', 'other']
    : ['driver_behaviour', 'rash_driving', 'vehicle_damage', 'payment', 'other'];
  const [category, setCategory] = useState(cats[0]);
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState(null);
  const { busy, error, run } = useAction();
  async function submit() {
    const pos = await getPosition(4000);
    const r = await run(() => post(`/trip/bookings/${bookingId}/report`, { category, description, photo, ...(pos || {}) }));
    if (r) onDone?.();
  }
  return (
    <Sheet title={role === 'driver' ? '🚩 संदिग्ध गतिविधि / शिकायत' : '🚩 शिकायत करें'} onClose={onClose}>
      <Field label="क्या हुआ?">
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          {cats.map((c) => <option key={c} value={c}>{REPORT_CATEGORY[c]}</option>)}
        </select>
      </Field>
      <Field label="विवरण">
        <textarea className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="क्या हुआ, थोड़ा बताइए" maxLength={1000} />
      </Field>
      <Field label="फ़ोटो (अगर हो)">
        <input type="file" accept="image/*" capture="environment" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await resizeImage(f)); }} />
      </Field>
      <p className="tiny muted">आपकी लोकेशन रिपोर्ट के साथ भेजी जाएगी। आपकी पहचान दूसरे पक्ष को नहीं बताई जाएगी।</p>
      <ErrorBox error={error} />
      <button className="btn danger block" disabled={busy || !description.trim()} onClick={submit}>{busy ? 'भेज रहे हैं…' : 'रिपोर्ट भेजें'}</button>
    </Sheet>
  );
}
