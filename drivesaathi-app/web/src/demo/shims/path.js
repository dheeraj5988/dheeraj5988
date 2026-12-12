// Minimal POSIX path helpers for the browser build.
function normalize(p) {
  const abs = p.startsWith('/');
  const out = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop(); else out.push(seg);
  }
  return (abs ? '/' : '') + out.join('/');
}
const join = (...p) => normalize(p.filter(Boolean).join('/'));
const resolve = (...p) => {
  let r = '';
  for (const x of p) r = x.startsWith('/') ? x : `${r}/${x}`;
  return normalize(r.startsWith('/') ? r : `/${r}`);
};
const dirname = (p) => { const n = normalize(p); const i = n.lastIndexOf('/'); return i <= 0 ? '/' : n.slice(0, i); };
const basename = (p) => normalize(p).split('/').pop();
const relative = (from, to) => {
  const f = resolve(from).split('/').filter(Boolean);
  const t = resolve(to).split('/').filter(Boolean);
  let i = 0;
  while (i < f.length && f[i] === t[i]) i++;
  return [...f.slice(i).map(() => '..'), ...t.slice(i)].join('/');
};
const path = { join, resolve, dirname, basename, relative, normalize, sep: '/' };
export { join, resolve, dirname, basename, relative, normalize };
export default path;
