import { useState } from 'react';
import { get, post, put } from '../api.js';
import { useAuth, useConfig } from '../auth.jsx';
import { usePoll, useAction } from '../hooks.js';
import { Empty, ErrorBox, Field, Seg, Toast, TopBar, fmtDate, rupees } from '../components/ui.jsx';
import { resizeImage } from '../components/media.jsx';

const ID_STATUS = { none: ['वेरिफ़ाई नहीं', ''], pending: ['जाँच चल रही है', 'warn'], approved: ['✔ वेरिफ़ाइड', 'ok'], rejected: ['रिजेक्ट', 'danger'] };

export function PlacementForm({ onDone }) {
  const cfg = useConfig();
  const [district, setDistrict] = useState(cfg?.districts?.find((d) => d.primary)?.key || '');
  const [area, setArea] = useState('');
  const [hoursPerDay, setHoursPerDay] = useState(10);
  const [gear, setGear] = useState('manual');
  const [salaryBudget, setSalary] = useState('');
  const [notes, setNotes] = useState('');
  const { busy, error, run } = useAction();
  const [done, setDone] = useState(false);
  if (done) {
    return <div className="success">रिक्वेस्ट मिल गई! हमारी टीम 24 घंटे में कॉल करके आपके लिए वेरिफ़ाइड ड्राइवर का इंतज़ाम करेगी।</div>;
  }
  return (
    <div>
      <p className="small muted">रोज़ के लिए परमानेंट ड्राइवर — वेरिफ़ाइड, ट्रेनिंग-प्राप्त। एक बार की फ़ीस {rupees(cfg?.pricing?.placementFee)}, सैलरी सीधे आप ड्राइवर को देंगे। 90 दिन में ड्राइवर बदलने की गारंटी।</p>
      <Field label="ज़िला">
        <select className="input" value={district} onChange={(e) => setDistrict(e.target.value)}>
          {cfg?.districts?.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
        </select>
      </Field>
      <Field label="इलाका / क़स्बा"><input className="input" value={area} onChange={(e) => setArea(e.target.value)} maxLength={100} /></Field>
      <div className="grid2">
        <Field label="रोज़ कितने घंटे"><input className="input" type="number" min="2" max="14" value={hoursPerDay} onChange={(e) => setHoursPerDay(e.target.value)} /></Field>
        <Field label="सैलरी बजट (₹/महीना)"><input className="input" type="number" min="0" value={salaryBudget} onChange={(e) => setSalary(e.target.value)} placeholder="जैसे 14000" /></Field>
      </div>
      <Field label="गियर"><Seg value={gear} onChange={setGear} options={[['manual', 'मैनुअल'], ['automatic', 'ऑटोमैटिक'], ['both', 'दोनों']]} /></Field>
      <Field label="और कुछ?"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="जैसे बच्चों को स्कूल छोड़ना, रविवार छुट्टी" /></Field>
      <ErrorBox error={error} />
      <button className="btn block" disabled={busy || !area.trim()} onClick={async () => {
        const r = await run(() => post('/customer/placements', { district, area, hoursPerDay: Number(hoursPerDay) || undefined, gear, salaryBudget: Number(salaryBudget) || undefined, notes }));
        if (r) { setDone(true); setTimeout(() => onDone?.(), 2500); }
      }}>रिक्वेस्ट भेजें</button>
    </div>
  );
}

export default function Profile() {
  const { user, refresh, signOut } = useAuth();
  const cfg = useConfig();
  const coupons = usePoll(() => get('/customer/coupons'));
  const favs = usePoll(() => get('/customer/favorites'));
  const [name, setName] = useState(user.name || '');
  const [gender, setGender] = useState(user.gender || '');
  const [emergencyName, setEN] = useState(user.emergencyName || '');
  const [emergencyPhone, setEP] = useState(user.emergencyPhone || '');
  const [docType, setDocType] = useState('aadhaar');
  const [toast, setToast] = useState(null);
  const [showPlacement, setShowPlacement] = useState(false);
  const save = useAction();
  const idv = useAction();
  const [idStatus, idTone] = ID_STATUS[user.idStatus] || ID_STATUS.none;

  return (
    <>
      <TopBar title="प्रोफ़ाइल" sub={`+91 ${user.phone}`} />
      <main className="content">
        <div className="card">
          <h3>मेरी जानकारी</h3>
          <Field label="पूरा नाम"><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field>
          <Field label="जेंडर"><Seg value={gender} onChange={setGender} options={[['male', 'पुरुष'], ['female', 'महिला'], ['other', 'अन्य']]} /></Field>
          <Field label="इमरजेंसी कॉन्टैक्ट का नाम"><input className="input" value={emergencyName} onChange={(e) => setEN(e.target.value)} maxLength={60} placeholder="जैसे भाई/पत्नी" /></Field>
          <Field label="इमरजेंसी नंबर" hint="SOS दबाने पर यह नंबर दिखेगा"><input className="input" inputMode="numeric" maxLength={10} value={emergencyPhone} onChange={(e) => setEP(e.target.value.replace(/\D/g, ''))} /></Field>
          <ErrorBox error={save.error} />
          <button className="btn block" disabled={save.busy || !name.trim()} onClick={async () => {
            if (await save.run(() => put('/customer/profile', { name, gender: gender || undefined, emergencyName, emergencyPhone }))) { await refresh(); setToast('सेव हो गया ✔'); }
          }}>सेव करें</button>
        </div>

        <div className="card">
          <div className="row between"><h3 style={{ margin: 0 }}>ID वेरिफ़िकेशन</h3><span className={`pill ${idTone}`}>{idStatus}</span></div>
          <p className="small muted">रात (10 बजे के बाद) और आउटस्टेशन ट्रिप के लिए ज़रूरी है। इससे ड्राइवर भी सुरक्षित महसूस करते हैं।</p>
          {user.idStatus === 'rejected' && user.idNote && <div className="error small">कारण: {user.idNote}</div>}
          {(user.idStatus === 'none' || user.idStatus === 'rejected') && (
            <>
              <Field label="कौन-सा ID?">
                <select className="input" value={docType} onChange={(e) => setDocType(e.target.value)}>
                  <option value="aadhaar">आधार कार्ड</option><option value="dl">ड्राइविंग लाइसेंस</option><option value="voter">वोटर ID</option>
                  <option value="pan">PAN कार्ड</option><option value="passport">पासपोर्ट</option>
                </select>
              </Field>
              <Field label="ID की साफ़ फ़ोटो" hint="आधार भेज रहे हैं तो पहले 8 अंक छुपा सकते हैं (Masked Aadhaar)">
                <input type="file" accept="image/*" onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const image = await resizeImage(f, 1600, 0.8);
                  if (await idv.run(() => post('/customer/id-verification', { docType, image }))) { await refresh(); setToast('ID जमा हो गया, जाँच के बाद अप्रूव होगा'); }
                }} disabled={idv.busy} />
              </Field>
              <ErrorBox error={idv.error} />
            </>
          )}
        </div>

        <div className="card">
          <h3>🎁 मेरे कूपन</h3>
          {coupons.data?.coupons.length === 0 && <p className="small muted">अभी कोई कूपन नहीं।</p>}
          {coupons.data?.coupons.map((c) => (
            <div key={c.code} className="row between" style={{ padding: '6px 0', borderBottom: '1px dashed var(--line)' }}>
              <div><b>{c.code}</b><div className="tiny muted">{c.description || `${c.percent ? c.percent + '%' : rupees(c.flat)} छूट`}{c.expires_at ? ` · ${fmtDate(c.expires_at, false)} तक` : ''}</div></div>
              <button className="btn xs light" onClick={() => { navigator.clipboard?.writeText(c.code); setToast(`${c.code} कॉपी हो गया — बुकिंग में लगाएँ`); }}>कॉपी</button>
            </div>
          ))}
        </div>

        <div className="card">
          <h3>❤️ पसंदीदा ड्राइवर</h3>
          {favs.data?.favorites.length === 0 ? <Empty icon="🧑‍✈️"><span className="small">ट्रिप के बाद ड्राइवर को फ़ेवरेट बनाएँ, अगली बार पहले उन्हें रिक्वेस्ट जाएगी।</span></Empty>
            : favs.data?.favorites.map((f) => <div key={f.id} className="kv"><span>{f.name}</span><span className="muted small">{f.rating ? `⭐ ${f.rating} · ` : ''}{f.trips} ट्रिप</span></div>)}
        </div>

        <div className="card">
          <h3>📅 मंथली / परमानेंट ड्राइवर चाहिए?</h3>
          {showPlacement ? <PlacementForm onDone={() => setShowPlacement(false)} /> : <button className="btn ghost block" onClick={() => setShowPlacement(true)}>रिक्वेस्ट करें</button>}
        </div>

        {cfg?.supportPhone && <a className="btn light block" href={`tel:${cfg.supportPhone}`}>📞 सपोर्ट को कॉल करें</a>}
        <div style={{ height: 10 }} />
        <button className="btn light block" onClick={signOut}>लॉग आउट</button>
      </main>
      <Toast msg={toast} onDone={() => setToast(null)} />
    </>
  );
}
