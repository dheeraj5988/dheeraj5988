import { useMemo, useState } from 'react';
import { put } from '../api.js';
import { useConfig } from '../auth.jsx';
import { useAction } from '../hooks.js';
import { ErrorBox, Field, Seg } from '../components/ui.jsx';

/** Driver profile. Identity fields (DL, Aadhaar) are locked once KYC is submitted. */
export default function ProfileForm({ me, onSaved, identityLocked }) {
  const cfg = useConfig();
  const p = me.profile;
  const u = me.user;
  const [f, setF] = useState({
    name: u.name || '', gender: u.gender || '', experienceYears: p.experienceYears ?? '', gearSkill: p.gearSkill || 'manual',
    languages: p.languages || 'हिंदी', outstationOk: !!p.outstationOk, district: p.district || cfg?.districts?.find((d) => d.primary)?.key || '',
    town: p.town || '', extraDistricts: p.extraDistricts || [], upiId: p.upiId || '', emergencyName: u.emergencyName || '', emergencyPhone: u.emergencyPhone || '',
    dlNumber: p.dlNumber || '', dlExpiry: p.dlExpiry || '', aadhaarNumber: '',
  });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const towns = useMemo(() => cfg?.districts?.find((d) => d.key === f.district)?.towns || [], [cfg, f.district]);
  const { busy, error, run } = useAction();

  async function save(e) {
    e.preventDefault();
    const body = { ...f, experienceYears: Number(f.experienceYears), town: towns.includes(f.town) ? f.town : towns[0] };
    if (await run(() => put('/driver/profile', body))) onSaved?.();
  }

  return (
    <form onSubmit={save}>
      <Field label="पूरा नाम (लाइसेंस के अनुसार)"><input className="input" value={f.name} onChange={set('name')} maxLength={60} /></Field>
      <Field label="जेंडर"><Seg value={f.gender} onChange={set('gender')} options={[['male', 'पुरुष'], ['female', 'महिला'], ['other', 'अन्य']]} /></Field>
      <div className="grid2">
        <Field label="ज़िला">
          <select className="input" value={f.district} onChange={(e) => setF((x) => ({ ...x, district: e.target.value, town: '', extraDistricts: x.extraDistricts.filter((d) => d !== e.target.value) }))}>
            {cfg?.districts?.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
          </select>
        </Field>
        <Field label="शहर / क़स्बा">
          <select className="input" value={towns.includes(f.town) ? f.town : towns[0] || ''} onChange={set('town')}>
            {towns.map((t) => <option key={t}>{t}</option>)}
          </select>
        </Field>
      </div>
      <Field label="और किन ज़िलों में काम कर सकते हैं?">
        <div className="row wrap">
          {cfg?.districts?.filter((d) => d.key !== f.district).map((d) => {
            const on = f.extraDistricts.includes(d.key);
            return <button type="button" key={d.key} className={`btn xs ${on ? '' : 'light'}`}
              onClick={() => setF((x) => ({ ...x, extraDistricts: on ? x.extraDistricts.filter((k) => k !== d.key) : [...x.extraDistricts, d.key] }))}>{on ? '✓ ' : ''}{d.name}</button>;
          })}
        </div>
      </Field>
      <div className="grid2">
        <Field label="अनुभव (साल)"><input className="input" type="number" min="0" max="50" value={f.experienceYears} onChange={set('experienceYears')} /></Field>
        <Field label="भाषाएँ"><input className="input" value={f.languages} onChange={set('languages')} maxLength={100} /></Field>
      </div>
      <Field label="कौन-सी गाड़ी चला सकते हैं?"><Seg value={f.gearSkill} onChange={set('gearSkill')} options={[['manual', 'मैनुअल'], ['automatic', 'ऑटोमैटिक'], ['both', 'दोनों']]} /></Field>
      <label className="check"><input type="checkbox" checked={f.outstationOk} onChange={(e) => setF((x) => ({ ...x, outstationOk: e.target.checked }))} />आउटस्टेशन (रात बाहर रुकने वाली) ट्रिप ले सकता/सकती हूँ</label>

      <div className="section-title">पहचान (बाद में बदली नहीं जा सकती)</div>
      {identityLocked ? (
        <div className="card soft small">लाइसेंस: <b>{p.dlNumber}</b> (वैध {p.dlExpiry} तक) · आधार: XXXX XXXX <b>{p.aadhaarLast4}</b></div>
      ) : (
        <>
          <Field label="ड्राइविंग लाइसेंस नंबर"><input className="input" value={f.dlNumber} onChange={(e) => set('dlNumber')(e.target.value.toUpperCase())} placeholder="RJ23 20150012345" maxLength={20} /></Field>
          <Field label="लाइसेंस कब तक वैध है"><input className="input" type="date" value={f.dlExpiry} onChange={set('dlExpiry')} /></Field>
          <Field label="आधार नंबर" hint={p.aadhaarLast4 ? `पहले से जुड़ा: XXXX XXXX ${p.aadhaarLast4} — बदलने के लिए दोबारा डालें` : 'हम पूरा आधार नंबर सेव नहीं करते, सिर्फ़ आख़िरी 4 अंक'}>
            <input className="input" inputMode="numeric" maxLength={14} value={f.aadhaarNumber} onChange={(e) => set('aadhaarNumber')(e.target.value.replace(/[^\d ]/g, ''))} placeholder="XXXX XXXX XXXX" />
          </Field>
        </>
      )}

      <div className="section-title">पेमेंट और इमरजेंसी</div>
      <Field label="UPI ID (कमाई के लिए)"><input className="input" value={f.upiId} onChange={set('upiId')} placeholder="name@okbank" maxLength={60} /></Field>
      <div className="grid2">
        <Field label="इमरजेंसी कॉन्टैक्ट"><input className="input" value={f.emergencyName} onChange={set('emergencyName')} maxLength={60} /></Field>
        <Field label="इमरजेंसी नंबर"><input className="input" inputMode="numeric" maxLength={10} value={f.emergencyPhone} onChange={(e) => set('emergencyPhone')(e.target.value.replace(/\D/g, ''))} /></Field>
      </div>
      <ErrorBox error={error} />
      <button className="btn block" disabled={busy || (!identityLocked && !f.aadhaarNumber && !p.aadhaarLast4)}>{busy ? 'सेव कर रहे हैं…' : 'सेव करें'}</button>
    </form>
  );
}
