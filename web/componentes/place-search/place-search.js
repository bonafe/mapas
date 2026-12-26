// <place-search>: search box with a list of places (ARIA 1.2 combobox). Knows no server: the page
// injects the search function. Same contract as ultima-componentes (English, no domain, no database).
//   property search: async (query, { signal }) => [{ id, label, detail?, lon, lat, bbox? }]
//   attributes: open (expanded; absent = collapsed to a button), lang, min-length (default 3)
//   property texts: overrides of the dictionary
//   events: place-search-select { place }, place-search-toggle { open }
import { ReactiveComponent } from '../../vendor/ultima-componentes/vendor/ultima/reactive_component.js';

const DEFAULT_LOCALE = 'pt-BR';
const DEBOUNCE_MS = 300;
const dictionaries = new Map();

function loadDictionary(locale) {
    if (!dictionaries.has(locale)) {
        dictionaries.set(locale, fetch(new URL(`./i18n/${locale}.json`, import.meta.url)).then(r => r.json()));
    }
    return dictionaries.get(locale);
}

// lang of the nearest ancestor, crossing shadow roots.
function localeFor(element) {
    let node = element;
    while (node) {
        const found = node.closest('[lang]');
        if (found) return /^en\b/i.test(found.lang) ? 'en' : DEFAULT_LOCALE;
        node = node.getRootNode().host;
    }
    return DEFAULT_LOCALE;
}

export class PlaceSearch extends ReactiveComponent {
    static get observedAttributes() { return [...super.observedAttributes, 'lang', 'open']; }

    #texts = {};
    #strings = null;
    #locale = DEFAULT_LOCALE;
    #places = [];
    #active = -1;
    #timer = 0;
    #controller = null;
    #langObserver = new MutationObserver(() => this.#translate());

    search = async () => [];

    constructor() {
        super({ templateUrl: './place-search.html', shadowDom: true }, import.meta.url);
    }

    get texts() { return this.#texts; }
    set texts(value) { this.#texts = value ?? {}; this.#translate(); }

    get open() { return this.hasAttribute('open'); }
    set open(value) { this.toggleAttribute('open', Boolean(value)); }

    connectedCallback() {
        super.connectedCallback();
        this.#langObserver.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['lang'] });
        this.#translate();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.#langObserver.disconnect();
        this.#cancel();
    }

    attributeChangedCallback(name, oldValue, newValue) {
        super.attributeChangedCallback(name, oldValue, newValue);
        if (name === 'lang') this.#translate();
        if (name === 'open' && this.refs?.query) this.#syncOpen();
    }

    onLoad() {
        super.onLoad();
        const { query, list, reopen, collapse } = this.refs;
        query.addEventListener('input', () => this.#schedule());
        query.addEventListener('keydown', event => this.#onKey(event));
        query.addEventListener('focus', () => this.#showPopup(this.#places.length > 0 || this.refs.message.textContent !== ''));
        // Keep the focus in the field while clicking an option.
        list.addEventListener('pointerdown', event => event.preventDefault());
        list.addEventListener('click', event => {
            const option = event.target.closest('[role="option"]');
            if (option) this.#choose(Number(option.dataset.index));
        });
        this.addEventListener('focusout', event => {
            if (!this.contains(event.relatedTarget) && !this.rootNode.contains(event.relatedTarget)) this.#showPopup(false);
        });
        reopen.addEventListener('click', () => this.#setOpen(true));
        collapse.addEventListener('click', () => this.#setOpen(false));
        this.#syncOpen();
        this.#translate();
    }

    async #translate() {
        await this.whenLoaded();
        this.#locale = localeFor(this);
        const dictionary = await loadDictionary(this.#locale);
        this.#strings = { ...dictionary, ...this.#texts };
        const t = this.#strings;
        this.state = { t };
        const { query, list, collapse } = this.refs;
        query.placeholder = t.placeholder;
        list.setAttribute('aria-label', t.results);
        collapse.setAttribute('aria-label', t.collapse);
        collapse.title = t.collapse;
    }

    #setOpen(open) {
        this.open = open;
        this.dispatchEvent(new CustomEvent('place-search-toggle', { bubbles: true, composed: true, detail: { open } }));
        (open ? this.refs.query : this.refs.reopen).focus();
    }

    #syncOpen() {
        const { reopen, collapse } = this.refs;
        reopen.setAttribute('aria-expanded', String(this.open));
        collapse.setAttribute('aria-expanded', String(this.open));
        if (!this.open) this.#showPopup(false);
    }

    #schedule() {
        clearTimeout(this.#timer);
        const text = this.refs.query.value.trim();
        const minLength = Number(this.getAttribute('min-length') ?? 3);
        if (text.length < minLength) {
            this.#cancel();
            this.#render([], '');
            return;
        }
        this.#timer = setTimeout(() => this.#run(text), DEBOUNCE_MS);
    }

    #cancel() {
        clearTimeout(this.#timer);
        this.#controller?.abort();
        this.#controller = null;
    }

    async #run(text) {
        this.#cancel();
        const controller = this.#controller = new AbortController();
        const t = this.#strings;
        this.refs.status.textContent = t.searching;
        try {
            const places = await this.search(text, { signal: controller.signal });
            if (controller.signal.aborted) return;
            this.#render(places, places.length ? '' : t.none);
            const count = t[`count_${new Intl.PluralRules(this.#locale).select(places.length)}`] ?? t.count_other;
            this.refs.status.textContent = places.length ? count.replace('{n}', new Intl.NumberFormat(this.#locale).format(places.length)) : t.none;
        } catch (error) {
            if (controller.signal.aborted) return;
            console.error(error);
            this.#render([], t.error);
            this.refs.status.textContent = t.error;
        }
    }

    #render(places, message) {
        this.#places = places;
        this.#active = -1;
        const { list, message: note, query } = this.refs;
        list.replaceChildren(...places.map((place, index) => {
            const item = document.createElement('li');
            item.id = `option-${index}`;
            item.setAttribute('role', 'option');
            item.setAttribute('aria-selected', 'false');
            item.dataset.index = index;
            const label = document.createElement('span');
            label.textContent = place.label;
            item.append(label);
            if (place.detail) {
                const detail = document.createElement('span');
                detail.className = 'detail';
                detail.textContent = place.detail;
                item.append(detail);
            }
            return item;
        }));
        note.textContent = message;
        query.removeAttribute('aria-activedescendant');
        this.#showPopup(places.length > 0 || message !== '');
    }

    #showPopup(show) {
        const { popup, query } = this.refs;
        const visible = show && this.open && this.rootNode.activeElement === query;
        popup.hidden = !visible;
        query.setAttribute('aria-expanded', String(visible && this.#places.length > 0));
    }

    #setActive(index) {
        const { list, query } = this.refs;
        this.#active = index;
        for (const option of list.children) option.setAttribute('aria-selected', String(Number(option.dataset.index) === index));
        const option = list.children[index];
        if (option) {
            query.setAttribute('aria-activedescendant', option.id);
            option.scrollIntoView({ block: 'nearest' });
        } else {
            query.removeAttribute('aria-activedescendant');
        }
    }

    #onKey(event) {
        const count = this.#places.length;
        switch (event.key) {
            case 'ArrowDown':
            case 'ArrowUp': {
                if (!count) return;
                event.preventDefault();
                this.#showPopup(true);
                const step = event.key === 'ArrowDown' ? 1 : -1;
                this.#setActive(this.#active < 0 ? (step > 0 ? 0 : count - 1) : (this.#active + step + count) % count);
                break;
            }
            case 'Enter':
                event.preventDefault();
                if (count) this.#choose(this.#active < 0 ? 0 : this.#active);
                else { clearTimeout(this.#timer); const text = this.refs.query.value.trim(); if (text) this.#run(text); }
                break;
            case 'Escape':
                if (!this.refs.popup.hidden) { event.preventDefault(); this.#showPopup(false); }
                else if (this.refs.query.value) { event.preventDefault(); this.refs.query.value = ''; this.#schedule(); }
                break;
        }
    }

    #choose(index) {
        const place = this.#places[index];
        if (!place) return;
        this.refs.query.value = place.label;
        this.#setActive(index);
        this.#showPopup(false);
        this.dispatchEvent(new CustomEvent('place-search-select', { bubbles: true, composed: true, detail: { place } }));
    }
}

customElements.define('place-search', PlaceSearch);
