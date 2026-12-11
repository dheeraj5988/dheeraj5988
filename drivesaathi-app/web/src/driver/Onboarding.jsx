import { useState } from 'react';
import { post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAction } from '../hooks.js';
import { ErrorBox, TopBar } from '../components/ui.jsx';
import { PhotoSlot } from '../components/media.jsx';
import ProfileForm from './ProfileForm.jsx';

export const DOC_LABEL = {
  kyc_dl_front: 'लाइसेंस (आगे)', kyc_dl_back: 'लाइसेंस (पीछे)', kyc_aadhaar: 'आधार कार्ड',
  kyc_selfie: 'आपकी सेल्फ़ी', kyc_pcc: 'पुलिस वेरिफ़िकेशन',
};

export default function Onboarding({ me, reload }) {
  const { signOut } = useAuth();
  const p = me.profile;
  const profileDone = !!(me.user.name && p.dlNumber && p.aadhaarLast4 && p.district && p.gearSkill);
  const docsDone = me.requiredDocs.every((k) => me.docs[k]);
  const [step, setStep] = useState(profileDone ? (docsDone ? 3 : 2) : 1);
  const [previews, setPreviews] = useState({});
  const submit = useAction();
  const upload = useAction();

  if (p.kycStatus === 'under_review') {
    return (
      <>
        <TopBar title="ड्राइवर रजिस्ट्रेशन" right={<button className="icon" onClick={signOut}>लॉग आउट</button>} />
        <main className="content">
          <div className="card soft center">
            <div style={{ fontSize: 44 }}>⏳</div>
            <h2>आपके डॉक्यूमेंट की जाँच चल रही है</h2>
            <p className="small">हमारी टीम 24–48 घंटे में आपको <b>ड्राइविंग टेस्ट और ट्रेनिंग</b> के लिए कॉल करेगी। टेस्ट पास होने पर आपकी प्रोफ़ाइल चालू हो जाएगी और आप बुकिंग ले सकेंगे।</p>
          </div>
          <div className="card small">
            <b>तब तक तैयारी रखें:</b>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              <li>असली ड्राइविंग लाइसेंस और आधार साथ लाएँ</li>
              <li>मैनुअल और ऑटोमैटिक दोनों का टेस्ट हो सकता है</li>
              <li>ग्राहक से विनम्र व्यवहार, साफ़ कपड़े, समय की पाबंदी</li>
            </ul>
          </div>
          <button className="btn light block" onClick={reload}>स्टेटस दोबारा देखें</button>
        </main>
      </>
    );
  }

  return (
    <>
      <TopBar title="ड्राइवर रजिस्ट्रेशन" sub={`स्टेप ${step} / 3`} right={<button className="icon" onClick={signOut}>लॉग आउट</button>} />
      <main className="content">
        {p.kycStatus === 'rejected' && <div className="error">आपका आवेदन रिजेक्ट हुआ: {p.kycNote}. सुधार करके दोबारा जमा कर सकते हैं।</div>}
        {p.kycStatus === 'incomplete' && p.kycNote && <div className="notice">टीम का संदेश: {p.kycNote}</div>}
        <ol className="steps card">
          <li><span className={`dot ${profileDone ? 'ok' : 'now'}`}>{profileDone ? '✓' : '1'}</span>प्रोफ़ाइल, लाइसेंस और आधार नंबर</li>
          <li><span className={`dot ${docsDone ? 'ok' : step === 2 ? 'now' : ''}`}>{docsDone ? '✓' : '2'}</span>डॉक्यूमेंट की फ़ोटो</li>
          <li><span className={`dot ${step === 3 ? 'now' : ''}`}>3</span>जाँच के लिए जमा करें → टेस्ट → चालू</li>
        </ol>

        {step === 1 && (
          <div className="card">
            <h3>आपकी जानकारी</h3>
            <ProfileForm me={me} identityLocked={false} onSaved={async () => { await reload(); setStep(2); }} />
          </div>
        )}

        {step === 2 && (
          <div className="card">
            <h3>डॉक्यूमेंट की साफ़ फ़ोटो लें</h3>
            <p className="small muted">फ़ोटो धुंधली न हो, पूरा डॉक्यूमेंट दिखे। सेल्फ़ी में चेहरा साफ़ दिखे — यही फ़ोटो ग्राहक को दिखेगी।</p>
            <div className="photo-grid">
              {me.requiredDocs.map((k) => (
                <PhotoSlot key={k} label={DOC_LABEL[k]} done={!!me.docs[k] || !!previews[k]} preview={previews[k]}
                  capture={k === 'kyc_selfie' ? 'user' : 'environment'}
                  onPick={async (image) => {
                    const r = await upload.run(() => post('/driver/documents', { kind: k, image }));
                    if (r) { setPreviews((x) => ({ ...x, [k]: image })); reload(); }
                  }} />
              ))}
            </div>
            <p className="tiny muted">पुलिस वेरिफ़िकेशन सर्टिफ़िकेट (PCC) राजस्थान पुलिस की वेबसाइट/ई-मित्र से बनता है। आपका आधार फ़ोटो वेरिफ़िकेशन के बाद डिलीट कर दिया जाता है।</p>
            <ErrorBox error={upload.error} />
            <div className="grid2">
              <button className="btn light" onClick={() => setStep(1)}>← पीछे</button>
              <button className="btn" disabled={!me.requiredDocs.every((k) => me.docs[k] || previews[k])} onClick={() => setStep(3)}>आगे →</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="card">
            <h3>जाँच के लिए जमा करें</h3>
            <ul className="small" style={{ paddingLeft: 18 }}>
              <li>मैं पुष्टि करता/करती हूँ कि सारी जानकारी और डॉक्यूमेंट सही हैं।</li>
              <li>ग़लत जानकारी मिलने पर अकाउंट हमेशा के लिए बंद होगा और ज़रूरत पड़ने पर पुलिस को सूचना दी जाएगी।</li>
              <li>गाड़ी में संदिग्ध/ग़ैर-क़ानूनी सामान दिखे तो ट्रिप छोड़कर ऐप से रिपोर्ट करूँगा/करूँगी।</li>
            </ul>
            <ErrorBox error={submit.error} />
            <div className="grid2">
              <button className="btn light" onClick={() => setStep(2)}>← पीछे</button>
              <button className="btn" disabled={submit.busy} onClick={async () => { if (await submit.run(() => post('/driver/kyc/submit'))) reload(); }}>
                {submit.busy ? 'जमा कर रहे हैं…' : 'जमा करें ✔'}
              </button>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
