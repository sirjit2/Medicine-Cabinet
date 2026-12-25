/**
 * Medicine look-ups, using RxNorm from the U.S. National Library of Medicine
 * (https://lhncbc.nlm.nih.gov/RxNav/) for names and products, and openFDA
 * (https://open.fda.gov/apis/drug/label/) for label information. The browser calls these
 * routes instead of the services directly, so results are cached and only signed-in
 * users can use them.
 */
import { HttpError, sendJson } from '../http.js';
import { requireAuth } from '../auth/sessions.js';
import { cached, getJson } from '../lib/external.js';

const RXNAV = 'https://rxnav.nlm.nih.gov/REST';
const OPENFDA_LABEL = 'https://api.fda.gov/drug/label.json';
const HOUR = 60 * 60 * 1000;
const MAX_NAMES = 10;
const MAX_PRODUCTS = 60;
const MAX_SECTION_CHARS = 3000;
const RXCUI_RE = /^\d{1,10}$/;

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

/**
 * The label sections shown to patients, in reading order. Prescription labels and
 * over-the-counter labels use different fields, so each section lists every field that
 * can hold it.
 */
const LABEL_SECTIONS = [
  { key: 'boxedWarning', title: 'Boxed warning', fields: ['boxed_warning'] },
  { key: 'uses', title: 'What it is used for', fields: ['indications_and_usage'] },
  { key: 'warnings', title: 'Warnings', fields: ['warnings_and_cautions', 'warnings'] },
  { key: 'doNotUse', title: 'Do not use', fields: ['do_not_use'] },
  { key: 'askDoctor', title: 'Ask a doctor or pharmacist first', fields: ['ask_doctor', 'ask_doctor_or_pharmacist'] },
  { key: 'stopUse', title: 'Stop use and ask a doctor', fields: ['stop_use'] },
  { key: 'sideEffects', title: 'Side effects', fields: ['adverse_reactions'] },
  { key: 'interactions', title: 'Interactions with other medicines', fields: ['drug_interactions'] },
];

/** Labels start each section with its own heading ("7 DRUG INTERACTIONS"), which the page already shows. */
const SECTION_HEADING = /^\s*(?:\d+(?:\.\d+)*\s+)?(?:BOXED WARNING|WARNINGS? AND PRECAUTIONS|WARNINGS?|INDICATIONS (?:AND|&) USAGE|USES?|ADVERSE REACTIONS|DRUG INTERACTIONS|DO NOT USE|ASK A DOCTOR(?: OR PHARMACIST)?(?: BEFORE USE)?|STOP USE(?: AND ASK A DOCTOR)?)\b[:.\s]*/i;

/** Tidies one section and cuts very long ones at the end of a sentence. */
function cleanSection(raw) {
  const text = raw.replace(/\s+/g, ' ').replace(SECTION_HEADING, '').trim();
  if (text.length <= MAX_SECTION_CHARS) return { text, truncated: false };
  const cut = text.slice(0, MAX_SECTION_CHARS);
  const end = cut.lastIndexOf('. ');
  return { text: `${end > 0 ? cut.slice(0, end + 1) : cut}…`, truncated: true };
}

/** The newest labels matching an openFDA search, newest first ([] when there are none). */
async function newestLabels(search, limit) {
  const params = new URLSearchParams({ search, sort: 'effective_time:desc', limit: String(limit) });
  // openFDA answers 404 when nothing matches.
  const data = await getJson(`${OPENFDA_LABEL}?${params}`, 'openFDA', { notFound: [404] });
  return data?.results ?? [];
}

/**
 * A name search also matches combination products ("vitamin d3" finds multivitamins),
 * whose label would describe other medicines too. Only a label for one active
 * ingredient is accepted, unless the name itself is a combination.
 */
const isSingleIngredient = (label) => {
  const generic = label.openfda?.generic_name?.[0] ?? '';
  return !/,| and | \/ /i.test(generic);
};

/** "20261217" -> "2026-12-17" */
const labelDate = (s) => (/^\d{8}$/.test(s ?? '') ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : null);

/**
 * The label for a product (by RxNorm id) or, failing that, for a medicine name.
 * Returns null when openFDA has no label, which is common for medicines not sold in the U.S.
 */
const labelFor = ({ rxcui, name }) => cached(`openfda:label:${rxcui}:${name.toLowerCase()}`, 12 * HOUR, async () => {
  // A label for the exact RxNorm product is the best match.
  let label = rxcui ? (await newestLabels(`openfda.rxcui:"${rxcui}"`, 1))[0] : null;
  if (!label && name) {
    const usName = US_NAMES[name.toLowerCase()] ?? name;
    const combination = /\/|,| and /i.test(usName);
    const found = await newestLabels(`openfda.generic_name:"${usName}" openfda.brand_name:"${usName}"`, 10);
    label = found.find((l) => combination || isSingleIngredient(l));
  }
  if (!label) return null;

  const sections = LABEL_SECTIONS.flatMap(({ key, title, fields }) => {
    const raw = fields.map((f) => label[f]?.[0]).filter(Boolean).join(' ');
    return raw ? [{ key, title, ...cleanSection(raw) }] : [];
  });
  return {
    brandName: label.openfda?.brand_name?.[0] ?? '',
    genericName: label.openfda?.generic_name?.[0] ?? '',
    manufacturer: label.openfda?.manufacturer_name?.[0] ?? '',
    updated: labelDate(label.effective_time),
    // DailyMed shows the full official label for this set id.
    fullLabelUrl: label.set_id
      ? `https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?${new URLSearchParams({ setid: label.set_id })}`
      : null,
    sections,
  };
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

  /**
   * GET /api/drugs/label?rxcui=861007&name=metformin — warnings, side effects and
   * interactions from the official label. Send the RxNorm id, the name, or both
   * (the name is used when there is no label for that exact product).
   */
  router.get('/api/drugs/label', async ({ req, res, query }) => {
    await requireAuth(req);
    const rxcui = (query.get('rxcui') || '').trim();
    if (rxcui && !RXCUI_RE.test(rxcui)) throw new HttpError(400, 'The RxNorm id must be a number.');
    const name = query.get('name') ? readName(query, 'name') : '';
    if (!rxcui && !name) throw new HttpError(400, 'Send an RxNorm id or a medicine name.');

    const label = await labelFor({ rxcui, name });
    sendJson(res, 200, { label, source: 'openFDA' });
  });
}
