import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Link2, Loader2, Search, X } from 'lucide-react';
import * as api from '../lib/api';
import { capitalise } from '../lib/drugText';

const SEARCH_DELAY_MS = 250;

/**
 * The medication name field with RxNorm suggestions, plus a list of that medicine's
 * products (strength and form) once a name is chosen. Picking a product links the
 * medication to RxNorm so its label can be looked up later. Typing a name by hand
 * always works too, for medicines RxNorm does not list.
 */
const DrugSearch = ({ inputRef, name, rxcui, error, onType, onPickName, onPickProduct }) => {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [searchState, setSearchState] = useState('idle'); // idle | searching | error
  const [products, setProducts] = useState(null); // null until a name is picked
  const [productsState, setProductsState] = useState('idle'); // idle | loading | error
  const timer = useRef(null);
  const latest = useRef(0); // only the newest request may update the list

  useEffect(() => () => clearTimeout(timer.current), []);

  const search = async (text, id) => {
    try {
      const names = await api.searchDrugs(text);
      if (id !== latest.current) return;
      setSuggestions(names);
      setActive(-1);
      setOpen(true);
      setSearchState('idle');
    } catch {
      if (id !== latest.current) return;
      setSuggestions([]);
      setOpen(false);
      setSearchState('error');
    }
  };

  const type = (e) => {
    const text = e.target.value;
    onType(text);
    setProducts(null);
    clearTimeout(timer.current);
    const id = ++latest.current;
    if (text.trim().length < 2) {
      setOpen(false);
      setSuggestions([]);
      setSearchState('idle');
      return;
    }
    setSearchState('searching');
    timer.current = setTimeout(() => search(text.trim(), id), SEARCH_DELAY_MS);
  };

  const pick = async (term) => {
    clearTimeout(timer.current);
    const id = ++latest.current;
    setOpen(false);
    setSearchState('idle');
    onPickName(capitalise(term));
    setProductsState('loading');
    try {
      const list = await api.drugProducts(term);
      if (id !== latest.current) return;
      setProducts(list);
      setProductsState('idle');
    } catch {
      if (id === latest.current) setProductsState('error');
    }
  };

  const onKeyDown = (e) => {
    if (!open || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault(); // pick the suggestion instead of submitting the form
      pick(suggestions[active]);
    } else if (e.key === 'Escape') {
      e.stopPropagation(); // close the list, not the whole dialog
      setOpen(false);
    }
  };

  const chooseProduct = (e) => onPickProduct(products.find((p) => p.rxcui === e.target.value) ?? null);
  const linkedProduct = products?.find((p) => p.rxcui === rxcui);

  return (
    <>
      <div className={`mf-field mf-wide ${error ? 'has-error' : ''}`}>
        <label className="mf-label" htmlFor="mf-name">
          Name
          <span className="mf-hint">Search or type it yourself</span>
        </label>
        <div className="mf-combo">
          <Search size={16} className="mf-combo-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            id="mf-name"
            value={name}
            onChange={type}
            onKeyDown={onKeyDown}
            onBlur={() => setOpen(false)}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
            placeholder="e.g. Metformin or Paracetamol"
            autoComplete="off"
            role="combobox"
            aria-expanded={open}
            aria-controls="mf-name-list"
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? `mf-name-opt-${active}` : undefined}
          />
          {searchState === 'searching' && <Loader2 size={16} className="mf-combo-spin" aria-label="Searching" />}
          {open && (
            <ul className="mf-suggest" id="mf-name-list" role="listbox" aria-label="Medicines from RxNorm">
              {suggestions.length === 0 ? (
                <li className="mf-suggest-empty">No matches in RxNorm. You can still type the name yourself.</li>
              ) : suggestions.map((term, i) => (
                <li
                  key={term}
                  id={`mf-name-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'is-active' : ''}
                  onMouseDown={(e) => e.preventDefault()} // keep focus so the click lands
                  onClick={() => pick(term)}
                  onMouseEnter={() => setActive(i)}
                >
                  {capitalise(term)}
                </li>
              ))}
            </ul>
          )}
        </div>
        {searchState === 'error' && (
          <p className="mf-note"><AlertCircle size={13} />Medicine search isn't available right now. Type the name and strength yourself.</p>
        )}
        {error && <p className="mf-error" role="alert"><AlertCircle size={13} />{error}</p>}
      </div>

      {(products || productsState !== 'idle') && (
        <div className="mf-field mf-wide">
          <label className="mf-label" htmlFor="mf-product">
            Strength and form
            <span className="mf-hint">Fills in the strength for you</span>
          </label>
          {productsState === 'loading' && <p className="mf-note"><Loader2 size={13} className="mf-spin" />Loading products from RxNorm…</p>}
          {productsState === 'error' && <p className="mf-note"><AlertCircle size={13} />Couldn't load the products. Type the strength yourself.</p>}
          {products && products.length === 0 && <p className="mf-note">RxNorm lists no single products for this name. Type the strength yourself.</p>}
          {products && products.length > 0 && (
            <select id="mf-product" value={linkedProduct ? rxcui : ''} onChange={chooseProduct}>
              <option value="">Choose one, or leave it and type the strength</option>
              {products.map((p) => <option key={p.rxcui} value={p.rxcui}>{p.name}</option>)}
            </select>
          )}
        </div>
      )}

      {rxcui && !linkedProduct && (
        <p className="mf-linked mf-wide">
          <Link2 size={14} /> Linked to RxNorm product {rxcui}
          <button type="button" onClick={() => onPickProduct(null)} aria-label="Remove the RxNorm link"><X size={14} /></button>
        </p>
      )}

      <p className="mf-source mf-wide">
        Medicine names from RxNorm, U.S. National Library of Medicine. Some local brands are not listed.
      </p>
    </>
  );
};

export default DrugSearch;
