import { Link } from 'react-router-dom';
import { useConfig } from '../auth.jsx';
import { rupees } from '../components/ui.jsx';
import { DEMO, DemoGuide } from '../demo/DemoUI.jsx';

export default function Landing() {
  const cfg = useConfig();
  const p = cfg?.pricing;
  const price = (h) => p?.hourly.find((x) => x.hours === h)?.price;
  return (
    <div className="shell">
      <section className="hero">
        <div className="pill" style={{ background: 'rgba(255,255,255,.18)', color: '#fff', marginBottom: 12 }}>📍 {cfg?.cityName}</div>
        <h1>DriveSaathi</h1>
        <p style={{ fontSize: 19, fontWeight: 700 }}>गाड़ी आपकी, ड्राइवर हमारा</p>
        <p className="small" style={{ marginTop: 8 }}>घर पर गाड़ी है पर ड्राइवर नहीं? घंटे, पूरे दिन या बाहर जाने के लिए वेरिफ़ाइड ड्राइवर बुलाइए — खाटूश्यामजी, सालासर, जयपुर एयरपोर्ट, शादी-ब्याह, अस्पताल।</p>
      </section>

      <main className="content" style={{ paddingBottom: 40 }}>
        {DEMO && <DemoGuide />}
        <Link to="/login?role=customer" className="card role-card">
          <div className="ic">🙋</div>
          <div className="grow"><b style={{ fontSize: 18 }}>मुझे ड्राइवर चाहिए</b><div className="small muted">अपनी गाड़ी के लिए ड्राइवर बुक करें</div></div>
          <span aria-hidden="true">›</span>
        </Link>
        <Link to="/login?role=driver" className="card role-card">
          <div className="ic">🧑‍✈️</div>
          <div className="grow"><b style={{ fontSize: 18 }}>मैं ड्राइवर हूँ</b><div className="small muted">जुड़िए और अपने समय पर कमाइए</div></div>
          <span aria-hidden="true">›</span>
        </Link>

        {p && (
          <div className="card">
            <h3>कीमतें</h3>
            <div className="kv"><span>2 घंटे</span><b>{rupees(price(2))}</b></div>
            <div className="kv"><span>4 घंटे</span><b>{rupees(price(4))}</b></div>
            <div className="kv"><span>पूरा दिन (8 / 12 घंटे)</span><b>{rupees(price(8))} / {rupees(price(12))}</b></div>
            <div className="kv"><span>आउटस्टेशन (प्रति दिन)</span><b>{rupees(p.outstationPerDay)} + खाना {rupees(p.outstationFoodPerDay)}</b></div>
            <div className="kv"><span>रात (10 बजे के बाद)</span><b>+ {rupees(p.nightCharge)}</b></div>
            <p className="tiny muted" style={{ marginBottom: 0 }}>+ {rupees(p.bookingFee)} बुकिंग फ़ीस। पहली बुकिंग पर कूपन <b>WELCOME</b> से छूट।</p>
          </div>
        )}

        <div className="card soft">
          <h3>🛡️ आपकी सुरक्षा</h3>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            <li>हर ड्राइवर का लाइसेंस, आधार और पुलिस वेरिफ़िकेशन</li>
            <li>ट्रिप OTP से शुरू, ड्राइवर की लाइव सेल्फ़ी</li>
            <li>गाड़ी की फ़ोटो ट्रिप से पहले और बाद में</li>
            <li>लाइव ट्रैकिंग, घरवालों को लिंक, SOS बटन</li>
            <li>महिला ड्राइवर का विकल्प</li>
          </ul>
        </div>

        {cfg?.districts?.length > 0 && (
          <div className="card">
            <h3>📍 सेवा क्षेत्र</h3>
            <div className="row wrap">{cfg.districts.map((d) => <span key={d.key} className={`pill ${d.primary ? 'brand' : ''}`}>{d.name}</span>)}</div>
          </div>
        )}

        <p className="center small"><Link to="/login?role=admin">मैनेजमेंट लॉगिन</Link></p>
      </main>
    </div>
  );
}
