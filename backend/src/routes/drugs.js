/**
 * Medicine look-ups for the Add Medication form, using RxNorm from the U.S. National
 * Library of Medicine (https://lhncbc.nlm.nih.gov/RxNav/). The browser calls these
 * routes instead of RxNorm directly, so results are cached and only signed-in users
 * can use them.
 */
import { HttpError, sendJson } from '../http.js';
import { requireAuth } from '../auth/sessions.js';
import { cached, getJson } from '../lib/external.js';

const RXNAV = 'https://rxnav.nlm.nih.gov/REST';
const HOUR = 60 * 60 * 1000;
const MAX_NAMES = 10;
const MAX_PRODUCTS = 60;

/** Letters, numbers, spaces and the punctuation that appears in medicine names. */
const NAME_RE = /^[\p{L}\p{N} .,'()/+-]{2,80}$/u;

/**
 * RxNorm uses U.S. names. These common international names are searched as their
 * U.S. equivalent too, so "paracetamol" still finds acetaminophen.
 */
const US_NAMES = {
  paracetamol: 'acetaminophen',
  salbutamol: 'albuterol',
  adrenaline: 'epinephrine',
  noradrenaline: 'norepinephrine',
  glibenclamide: 'glyburide',
  frusemide: 'furosemide',
  lignocaine: 'lidocaine',
  pethidine: 'meperidine',
};

/** Reads and checks a name from the query string. */
function readName(query, key) {
  const value = (query.get(key) || '').trim();
  if (!NAME_RE.test(value)) {
    throw new HttpError(400, 'Type between 2 and 80 letters or numbers.');
  }
  return value;
}

/**
 * Every name RxNorm offers for autocomplete (about 28,000). RxNorm writes some in
 * "tall man" letters (metFORMIN) to avoid mix-ups on prescriptions; lower case reads
 * better in a search list and matches either way.
 */
const allNames = () => cached('rxnorm:displaynames', 24 * HOUR, async () => {
  const data = await getJson(`${RXNAV}/displaynames.json`, 'RxNorm');
  return [...new Set((data?.displayTermsList?.term ?? []).map((term) => term.toLowerCase()))];
});

/** Names that start with the text first, then names with a word that starts with it. */
async function searchNames(text) {
  const q = text.toLowerCase();
  const us = Object.entries(US_NAMES).find(([intl]) => intl.startsWith(q))?.[1];
  const prefixes = us ? [q, us] : [q];
  const names = await allNames();

  const starts = [];
  const words = [];
  for (const name of names) {
    if (prefixes.some((p) => name.startsWith(p))) starts.push(name);
    else if (prefixes.some((p) => name.includes(` ${p}`))) words.push(name);
  }
  // Shorter names first, so "metformin" comes before "metformin / sitagliptin".
  const byLength = (a, b) => a.length - b.length || a.localeCompare(b);
  return [...starts.sort(byLength), ...words.sort(byLength)].slice(0, MAX_NAMES);
}

/**
 * Words RxNorm puts before the ingredient: a release time ("24 HR"), a release type or a
 * pack volume ("50 ML"). They are skipped when reading the strength and when sorting.
 */
const LEADING_WORDS = /^(?:(?:\d[\d.]*\s(?:HR|ML)|Modified|Osmotic)\s)+/;

/** "metformin hydrochloride 500 MG Oral Tablet" -> "500 MG" (the first strength in the name). */
const strengthOf = (name) =>
  name.replace(LEADING_WORDS, '').match(/\d[\d.,]*\s?(?:MG|MCG|G|UNT|MEQ|ML|%)(?:\/(?:\d[\d.,]*\s?)?(?:ML|ACTUAT|HR|MG))?/)?.[0] ?? '';

/**
 * Most people managing their own medicines take tablets or capsules, so those come first
 * and injections last.
 */
const formRank = (p) => {
  if (/Oral (?:Tablet|Capsule)/.test(p.name)) return 0;
  if (/Oral|Chewable/.test(p.name)) return 1;
  if (/Inject/.test(p.name)) return 3;
  return 2;
};
const sortName = (p) => p.name.replace(LEADING_WORDS, '');

/**
 * The products (strength and form) for a medicine name, e.g. metformin 500 MG Oral Tablet.
 * Generic products (SCD) come before branded ones (SBD); combination products are left
 * out unless there is nothing else.
 */
const productsFor = (name) => cached(`rxnorm:products:${name.toLowerCase()}`, 12 * HOUR, async () => {
  const data = await getJson(`${RXNAV}/drugs.json?${new URLSearchParams({ name })}`, 'RxNorm');
  const products = (data?.drugGroup?.conceptGroup ?? [])
    .filter((g) => g.tty === 'SCD' || g.tty === 'SBD')
    .flatMap((g) => (g.conceptProperties ?? []).map((c) => ({
      rxcui: c.rxcui,
      name: c.name,
      branded: g.tty === 'SBD',
      brand: c.name.match(/\[([^\]]+)\]$/)?.[1] ?? '',
      strength: strengthOf(c.name),
    })));

  const single = products.filter((p) => !p.name.includes(' / '));
  return (single.length ? single : products)
    .sort((a, b) => a.branded - b.branded
      || formRank(a) - formRank(b)
      || sortName(a).localeCompare(sortName(b), undefined, { numeric: true }))
    .slice(0, MAX_PRODUCTS);
});

export default function drugRoutes(router) {
  // Download the name list now, so the first search someone types is fast.
  // A failure here is fine: the first search simply tries again.
  allNames().catch((err) => console.warn('Could not preload RxNorm names:', err.message));

  /** GET /api/drugs/search?q=metf — up to 10 medicine names for autocomplete. */
  router.get('/api/drugs/search', async ({ req, res, query }) => {
    await requireAuth(req);
    const names = await searchNames(readName(query, 'q'));
    sendJson(res, 200, { names, source: 'RxNorm' });
  });

  /** GET /api/drugs/products?name=metformin — the strengths and forms of one medicine. */
  router.get('/api/drugs/products', async ({ req, res, query }) => {
    await requireAuth(req);
    const products = await productsFor(readName(query, 'name'));
    sendJson(res, 200, { products, source: 'RxNorm' });
  });
}
