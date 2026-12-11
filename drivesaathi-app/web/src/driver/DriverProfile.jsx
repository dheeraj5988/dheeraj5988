import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { LEVEL, Toast, TopBar } from '../components/ui.jsx';
import ProfileForm from './ProfileForm.jsx';

const LEVEL_INFO = {
  bronze: 'नए ड्राइवर। 50 ट्रिप और 4.5+ रेटिंग पर Silver बनेंगे।',
  silver: 'लग्ज़री गाड़ियों की बुकिंग मिलती है। 200 ट्रिप और 4.7+ रेटिंग पर Gold।',
  gold: 'सबसे भरोसेमंद ड्राइवर — सबसे ज़्यादा बुकिंग और बोनस।',
};

export default function DriverProfile({ me, reload }) {
  const { signOut } = useAuth();
  const [toast, setToast] = useState(null);
  const p = me.profile;
  return (
    <>
      <TopBar title="प्रोफ़ाइल" sub={`+91 ${me.user.phone}`} />
      <main className="content">
        <div className="card soft">
          <div className="row between"><b>{LEVEL[p.level]} Saathi</b><span>{me.user.rating ? `⭐ ${me.user.rating} (${me.user.ratingCount})` : 'अभी रेटिंग नहीं'}</span></div>
          <p className="small" style={{ marginBottom: 0 }}>{LEVEL_INFO[p.level]}</p>
        </div>
        <div className="card small">
          <b>नियम</b>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            <li>रेटिंग 4.3 से कम होने पर चेतावनी और दोबारा ट्रेनिंग; 4.0 से कम पर अकाउंट रुक जाएगा।</li>
            <li>Accept करके बार-बार कैंसल न करें।</li>
            <li>ग्राहक से सीधे (ऐप के बाहर) बुकिंग लेना मना है — पकड़े जाने पर अकाउंट बंद।</li>
            <li>संदिग्ध सामान/गतिविधि दिखे तो तुरंत ट्रिप छोड़ें और रिपोर्ट करें — कोई पेनल्टी नहीं।</li>
          </ul>
        </div>
        <div className="card">
          <h3>जानकारी बदलें</h3>
          <ProfileForm me={me} identityLocked onSaved={() => { reload(); setToast('सेव हो गया ✔'); }} />
        </div>
        <button className="btn light block" onClick={signOut}>लॉग आउट</button>
      </main>
      <Toast msg={toast} onDone={() => setToast(null)} />
    </>
  );
}
