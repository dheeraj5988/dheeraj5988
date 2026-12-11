/**
 * Service area: Sikar first, plus the main nearby districts of Shekhawati / central Rajasthan.
 * To open a new district, add it here (key, Hindi name, main towns, approximate HQ coordinates).
 * Coordinates are approximate district-headquarter points, used only as a map default.
 */
export const DISTRICTS = [
  {
    key: 'sikar', name: 'सीकर', primary: true, center: [27.6094, 75.1399],
    towns: ['सीकर शहर', 'फतेहपुर', 'लक्ष्मणगढ़', 'नीम का थाना', 'श्रीमाधोपुर', 'रींगस', 'खाटूश्यामजी', 'दांतारामगढ़', 'खंडेला', 'पलसाना', 'अजीतगढ़', 'लोसल'],
  },
  {
    key: 'jhunjhunu', name: 'झुंझुनूं', center: [28.1289, 75.3995],
    towns: ['झुंझुनूं शहर', 'नवलगढ़', 'चिड़ावा', 'पिलानी', 'खेतड़ी', 'मंडावा', 'उदयपुरवाटी', 'सूरजगढ़', 'बुहाना', 'मुकुंदगढ़'],
  },
  {
    key: 'churu', name: 'चूरू', center: [28.3043, 74.9672],
    towns: ['चूरू शहर', 'सुजानगढ़', 'सरदारशहर', 'रतनगढ़', 'राजगढ़ (सादुलपुर)', 'तारानगर', 'सालासर', 'बीदासर'],
  },
  {
    key: 'jaipur', name: 'जयपुर', center: [26.9124, 75.7873],
    towns: ['जयपुर शहर', 'चौमूं', 'बगरू', 'सांभर-फुलेरा'],
  },
  {
    key: 'nagaur', name: 'नागौर', center: [27.2020, 73.7339],
    towns: ['नागौर शहर', 'मेड़ता सिटी', 'डेगाना', 'जायल', 'खींवसर'],
  },
  {
    key: 'didwana', name: 'डीडवाना-कुचामन', center: [27.4000, 74.5700],
    towns: ['डीडवाना', 'कुचामन सिटी', 'लाडनूं', 'मकराना', 'परबतसर', 'नावां'],
  },
];

/** Popular local trips shown as one-tap options while booking. */
export const POPULAR_TRIPS = [
  { key: 'jaipur_airport', name: 'जयपुर एयरपोर्ट छोड़ना/लाना', destination: 'जयपुर एयरपोर्ट (सांगानेर)', type: 'hourly', hours: 8 },
  { key: 'khatu', name: 'खाटूश्यामजी दर्शन', destination: 'खाटूश्यामजी मंदिर', type: 'hourly', hours: 5 },
  { key: 'salasar', name: 'सालासर बालाजी दर्शन', destination: 'सालासर बालाजी मंदिर', type: 'day', hours: 8 },
  { key: 'jeenmata', name: 'जीणमाता दर्शन', destination: 'जीणमाता मंदिर', type: 'hourly', hours: 5 },
  { key: 'shakambhari', name: 'शाकंभरी माता दर्शन', destination: 'शाकंभरी माता मंदिर', type: 'hourly', hours: 6 },
  { key: 'jaipur_day', name: 'जयपुर (अस्पताल/शॉपिंग) पूरा दिन', destination: 'जयपुर', type: 'day', hours: 12 },
];

export const DISTRICT_KEYS = DISTRICTS.map((d) => d.key);
export const districtByKey = (k) => DISTRICTS.find((d) => d.key === k) || null;
export const districtName = (k) => districtByKey(k)?.name || k;
