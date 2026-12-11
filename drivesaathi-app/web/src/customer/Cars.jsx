import { useState } from 'react';
import { get, post, del } from '../api.js';
import { usePoll, useAction } from '../hooks.js';
import { CATEGORY, Empty, ErrorBox, Field, GEAR, Seg, Spinner, TopBar } from '../components/ui.jsx';

export function AddCarForm({ onAdded }) {
  const [reg, setReg] = useState('');
  const [model, setModel] = useState('');
  const [gear, setGear] = useState('manual');
  const [category, setCategory] = useState('hatchback');
  const { busy, error, run } = useAction();
  async function submit(e) {
    e.preventDefault();
    const r = await run(() => post('/customer/vehicles', { reg, model, gear, category }));
    if (r) { setReg(''); setModel(''); onAdded?.(r.id); }
  }
  return (
    <form onSubmit={submit}>
      <Field label="गाड़ी का नंबर" hint="जैसे RJ23 CA 1234">
        <input className="input" value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} placeholder="RJ23 CA 1234" maxLength={14} autoCapitalize="characters" />
      </Field>
      <Field label="कंपनी और मॉडल">
        <input className="input" value={model} onChange={(e) => setModel(e.target.value)} placeholder="जैसे Maruti Swift, Mahindra Scorpio" maxLength={60} />
      </Field>
      <Field label="गियर"><Seg value={gear} onChange={setGear} options={[['manual', 'मैनुअल'], ['automatic', 'ऑटोमैटिक']]} /></Field>
      <Field label="गाड़ी का प्रकार"><Seg value={category} onChange={setCategory} options={Object.entries(CATEGORY)} /></Field>
      <ErrorBox error={error} />
      <button className="btn block" disabled={busy || !reg || !model}>{busy ? 'जोड़ रहे हैं…' : 'गाड़ी जोड़ें'}</button>
    </form>
  );
}

export default function Cars() {
  const { data, loading, reload } = usePoll(() => get('/customer/vehicles'));
  const { error, run } = useAction();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <TopBar title="मेरी गाड़ियाँ" />
      <main className="content">
        {loading && !data && <Spinner />}
        <ErrorBox error={error} />
        {data && data.vehicles.length === 0 && !adding && <Empty icon="🚗">अभी कोई गाड़ी नहीं जोड़ी गई</Empty>}
        {data?.vehicles.map((v) => (
          <div className="card row" key={v.id}>
            <div className="grow">
              <b>{v.model}</b> {v.verified ? <span className="pill ok">✔ वेरिफ़ाइड</span> : <span className="pill">जाँच बाक़ी</span>}
              <div className="small muted">{v.reg} · {GEAR[v.gear]} · {CATEGORY[v.category]}</div>
            </div>
            <button className="btn xs light" onClick={async () => {
              if (!confirm('यह गाड़ी हटाएँ?')) return;
              if (await run(() => del(`/customer/vehicles/${v.id}`))) reload();
            }}>हटाएँ</button>
          </div>
        ))}
        {adding ? (
          <div className="card"><h3>नई गाड़ी</h3><AddCarForm onAdded={() => { setAdding(false); reload(); }} /></div>
        ) : (
          <button className="btn ghost block" onClick={() => setAdding(true)}>+ गाड़ी जोड़ें</button>
        )}
        <p className="tiny muted">गाड़ी का नंबर हमारी टीम RC से मिलाकर वेरिफ़ाई करेगी। किसी और की या चोरी की गाड़ी जोड़ना अपराध है।</p>
      </main>
    </>
  );
}
