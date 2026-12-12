# DriveSaathi — आपकी गाड़ी, हमारा ड्राइवर

सीकर और आसपास के ज़िलों (झुंझुनूं, चूरू, जयपुर ग्रामीण, नागौर, डीडवाना-कुचामन) के लिए
**ड्राइवर-ऑन-डिमांड वेब ऐप (PWA)**। गाड़ी ग्राहक की, ड्राइवर हमारा — घंटे, पूरे दिन, आउटस्टेशन या मंथली।

एक ही वेब ऐप में तीन हिस्से हैं:

| हिस्सा | पता | कौन |
|---|---|---|
| ग्राहक ऐप | `/c` | गाड़ी मालिक — बुकिंग, ट्रैकिंग, OTP, रेटिंग, कूपन |
| ड्राइवर ऐप | `/d` | ड्राइवर — KYC, ऑनलाइन/ऑफ़लाइन, रिक्वेस्ट, ट्रिप फ़ोटो, कमाई |
| मैनेजमेंट पैनल | `/admin` | आपकी टीम — KYC अप्रूवल, अलर्ट/SOS, बुकिंग, कूपन, कीमतें, हिसाब |

फ़ोन में Chrome से खोलकर “होम स्क्रीन पर जोड़ें” करने पर यह ऐप की तरह चलता है।

---

## चलाकर देखें (टेस्टिंग)

ज़रूरत: **Node.js 22.13 या नया** (कोई अलग डेटाबेस सर्वर नहीं चाहिए — SQLite अंदर ही है)।

```bash
cd drivesaathi-app
npm install
npm run build            # वेब ऐप तैयार करें
npm run seed -- --demo   # डेमो ड्राइवर/ग्राहक बनाएँ
npm start                # http://localhost:3000
```

डेमो लॉगिन (टेस्ट मोड में OTP स्क्रीन पर ही दिख जाता है):

| रोल | मोबाइल |
|---|---|
| ग्राहक (राहुल, Baleno RJ23CA1234) | 8000000001 |
| ड्राइवर — रमेश यादव (Gold) | 7000000001 |
| ड्राइवर — पूजा मीणा (महिला, Silver) | 7000000002 |
| ड्राइवर — सुनील कुमार (मैनुअल, फतेहपुर) | 7000000003 |
| मैनेजमेंट | 9999999999 (`/login?role=admin`) |

डेवलपमेंट (हॉट-रीलोड): `npm run dev` → http://localhost:5173  
टेस्ट: `npm test`

## WhatsApp पर भेजने वाली डेमो फ़ाइल (एक HTML)

```bash
npm run build:demo   # → ../driver-app-plan/DriveSaathi-Demo-App.html (≈1.6 MB)
```

- यह एक ही फ़ाइल है — WhatsApp पर डॉक्यूमेंट की तरह भेजें, फ़ोन में डाउनलोड करके **Chrome से खोलें**।
- कोई सर्वर या OTP नहीं: पूरा ऐप (सर्वर वाला हिस्सा भी, SQLite-WebAssembly पर) फ़ोन के ब्राउज़र में ही चलता है।
- होम पेज पर डेमो अकाउंट हैं — टैप करते ही लॉगिन। हर स्क्रीन पर **🧪 डेमो** बटन से ग्राहक/ड्राइवर/मैनेजमेंट बदलें।
- ड्राइवर स्क्रीन पर “डेमो फ़ोटो”, “डेमो सेल्फ़ी” और ग्राहक का OTP दिखता है ताकि एक ही फ़ोन पर पूरी ट्रिप चल सके।
- डेटा सिर्फ़ उसी फ़ोन में रहता है (हर दोस्त का अपना अलग डेमो)। “डेमो शुरू से करें” से सब मिट जाता है।
- नक्शे के लिए इंटरनेट चाहिए; बाक़ी सब बिना इंटरनेट भी चलता है।

## पूरी ट्रिप कैसे चलती है

1. ग्राहक: गाड़ी जोड़ता है → ज़िला/क़स्बा, पता, घंटे चुनता है → कीमत देखकर बुक करता है।
2. उसी ज़िले (या जिन ड्राइवरों ने वह ज़िला चुना है) के **ऑनलाइन, KYC-अप्रूव्ड** ड्राइवरों को रिक्वेस्ट जाती है।
   पसंदीदा ड्राइवर को पहले 3 मिनट मिलते हैं। 15 मिनट में कोई न ले तो “ड्राइवर नहीं मिला” — टीम ख़ुद लगा सकती है।
3. ड्राइवर पहुँचकर गाड़ी की 5 फ़ोटो (आगे/पीछे/दोनों साइड/ओडोमीटर) + लाइव सेल्फ़ी लेता है और
   ग्राहक से **4 अंकों का OTP** लेकर ट्रिप शुरू करता है।
4. ट्रिप के दौरान लाइव लोकेशन, ग्राहक ट्रैकिंग लिंक WhatsApp पर शेयर कर सकता है, दोनों तरफ़ **SOS** बटन।
5. ख़त्म करते समय फिर 5 फ़ोटो; तय समय से ज़्यादा हुआ तो ₹99/घंटा अपने-आप जुड़ता है (15 मिनट छूट)।
6. दोनों एक-दूसरे को रेटिंग देते हैं। अच्छे ग्राहक को अपने-आप “धन्यवाद” कूपन (10%) मिलता है।

## सुरक्षा / ग़लत इस्तेमाल से बचाव (जो बना है)

- मोबाइल OTP लॉगिन (रेट-लिमिट, 5 मिनट एक्सपायरी, 5 ग़लत कोशिश पर बंद)।
- ड्राइवर KYC: DL (नंबर + एक्सपायरी जाँच), आधार (Verhoeff चेकसम, सिर्फ़ आख़िरी 4 अंक + गुप्त हैश सेव;
  अप्रूव होते ही आधार फ़ोटो डिलीट), सेल्फ़ी, पुलिस वेरिफ़िकेशन — टीम के अप्रूवल के बिना ड्राइवर ऑनलाइन नहीं हो सकता।
- एक आधार से एक ही ड्राइवर; एक फ़ोन से कई अकाउंट, एक गाड़ी के कई मालिक — अपने-आप अलर्ट।
- रात (10 बजे–6 बजे) और आउटस्टेशन ट्रिप के लिए ग्राहक का ID वेरिफ़िकेशन ज़रूरी।
- ड्राइवर को “संदिग्ध सामान/ग़लत गतिविधि” पर बिना पेनल्टी ट्रिप छोड़ने का बटन — टीम को तुरंत गंभीर अलर्ट।
- ब्लैकलिस्ट: मोबाइल, फ़ोन (डिवाइस), आधार, गाड़ी नंबर।
- ख़राब रेटिंग पर अपने-आप चेतावनी/सस्पेंड, बार-बार कैंसल, ग़लत OTP, देर तक चलती ट्रिप — सब अलर्ट में।
- फ़ोटो सिर्फ़ उसी ट्रिप के लोगों और टीम को दिखती हैं; ट्रिप के बाद फ़ोन नंबर छिप जाते हैं।
- टीम का हर ज़रूरी काम एक्टिविटी लॉग में।

## कीमतें (मैनेजमेंट → कीमतें/सेटिंग से बदल सकते हैं)

2 घं ₹249 · 4 घं ₹449 · 8 घं ₹799 · 12 घं ₹1,099 · आउटस्टेशन ₹1,199/दिन + ₹300 खाना ·
बुकिंग फ़ीस ₹29 · रात ₹150 (पूरा ड्राइवर को) · प्रोटेक्शन ₹19 · लग्ज़री ×1.2 · कमीशन 20%।
पहली बुकिंग पर `WELCOME` कूपन (50%, अधिकतम ₹150)।

अभी पेमेंट **कैश/UPI सीधे ड्राइवर को** जाता है; कंपनी का हिस्सा “ड्राइवर हिसाब” में दिखता है और टीम वसूली दर्ज करती है।

## ज़िले और क़स्बे

`server/lib/areas.js` में हैं — कोई क़स्बा जोड़ना/हटाना हो या लोकप्रिय ट्रिप (खाटूश्यामजी, सालासर, जीण माता,
जयपुर एयरपोर्ट…) बदलनी हों तो यही फ़ाइल बदलें। (लिस्ट एक बार ज़मीनी जानकारी से मिला लें।)

---

## Deploying (English)

1. A small VPS (1 vCPU / 1–2 GB RAM is plenty to start) with Node.js ≥ 22.13.
2. `npm ci && npm run build`, copy `.env.example` to `.env` and set **`APP_SECRET`**, **`ADMIN_PHONES`**,
   `SUPPORT_PHONE`, and the MSG91 keys (`SMS_PROVIDER=msg91`, DLT-approved OTP template).
3. `npm run seed` once (creates the WELCOME coupon), then run `npm start` under a process manager (systemd / pm2).
4. Put it behind **HTTPS** (Caddy or nginx + Let's Encrypt). HTTPS is required — phones only give
   GPS location and camera access to secure sites, and the PWA install needs it.
5. Back up `data/` (SQLite DB + uploaded photos) daily.

### Known limitations of this MVP / next phases

- KYC is a manual review by your team; DigiLocker / Vahan (RC) API checks and face-match are Phase 2.
- Location is shared while the driver app is open (browsers cannot track in the background);
  a native wrapper app for drivers is Phase 2.
- No call masking yet — numbers are visible only during an active trip. Exotel/Knowlarity masking is Phase 2.
- Online payments (Razorpay/UPI collect) and automatic driver payouts are Phase 2; today it is cash/UPI to the driver.
- Map tiles come from the public OpenStreetMap server, which is fine for testing; for real traffic use a tile
  provider (MapTiler, Stadia, etc.) and update the URL in `web/src/components/media.jsx` and the CSP in `server/app.js`.
- Insurance for “trip protection” must be tied up with an insurer before charging it.

### Project layout

```
server/            Express API (Node built-in SQLite)
  lib/             pricing, matching, auth, safety flags, coupons, districts
  routes/          auth, customer, driver, admin, common (SOS/reports/files/public)
web/src/           React PWA (customer/, driver/, admin/, pages/, components/)
test/              API tests (node --test)
```
