// <mapa-brasil>: mapa de fundo do Brasil servido por este projeto.
import { ReactiveComponent } from './vendor/ultima-componentes/vendor/ultima/reactive_component.js';
import './vendor/ultima-componentes/lan-qr/lan-qr.js';
import './componentes/place-search/place-search.js';
import * as maplibregl from './vendor/maplibre-gl/maplibre-gl.mjs';
import { adaptarEstilo } from './estilo.js';
import { VERSAO } from './versao.js';
import { urlBusca, lugaresDoPhoton } from './lugares.js';

const json = async url => {
    const resposta = await fetch(url);
    if (!resposta.ok) throw new Error(`${resposta.status} ${url}`);
    return resposta.json();
};

// Preferências ficam no aparelho; sem armazenamento a página continua funcionando.
const ler = chave => { try { return localStorage.getItem(chave); } catch { return null; } };
const gravar = (chave, valor) => { try { localStorage.setItem(chave, valor); } catch { /* ignora */ } };

class MapaBrasil extends ReactiveComponent {
    #escuro = matchMedia('(prefers-color-scheme: dark)');
    #poucoMovimento = matchMedia('(prefers-reduced-motion: reduce)');
    #mapa = null;
    #lugar = null;
    #marcador = null;
    #textos = {};

    constructor() {
        super({ templateUrl: './mapa-brasil.html', shadowDom: true }, import.meta.url);
    }

    onLoad() {
        super.onLoad();
        this.#iniciar().catch(erro => {
            console.error(erro);
            this.refs.erro.textContent = this.#textos.erro;
            this.refs.erro.hidden = false;
        });
    }

    async #iniciar() {
        const { tema, idioma } = this.refs;
        tema.value = ler('mapas.tema') ?? 'auto';
        idioma.value = ler('mapas.idioma') ?? (navigator.language.startsWith('pt') ? 'pt-BR' : 'en');
        await this.#traduzir();
        this.#prepararBusca();
        this.config = await json('/config.json');
        await this.#criarMapa();
        tema.addEventListener('change', () => { gravar('mapas.tema', tema.value); this.#aplicarTema(); });
        this.#escuro.addEventListener('change', () => this.#aplicarTema());
        idioma.addEventListener('change', async () => {
            gravar('mapas.idioma', idioma.value);
            await this.#traduzir();
            // Os controles do MapLibre só recebem textos na criação.
            this.#mapa.remove();
            await this.#criarMapa();
        });
    }

    #prepararBusca() {
        const { busca } = this.refs;
        busca.open = ler('mapas.busca') !== 'recolhida';
        busca.addEventListener('place-search-toggle', e => gravar('mapas.busca', e.detail.open ? 'aberta' : 'recolhida'));
        busca.search = async (consulta, { signal }) => {
            const centro = this.#mapa?.getCenter();
            const url = urlBusca({ origem: location.origin, consulta, idioma: this.refs.idioma.value,
                centro: centro && { lat: centro.lat, lon: centro.lng } });
            const resposta = await fetch(url, { signal });
            if (!resposta.ok) throw new Error(`${resposta.status} ${url}`);
            return lugaresDoPhoton(await resposta.json());
        };
        busca.addEventListener('place-search-select', e => this.#irPara(e.detail.place));
    }

    #irPara(lugar) {
        this.#lugar = lugar;
        this.#marcar();
        const movimento = this.#poucoMovimento.matches ? { animate: false } : {};
        const [[o, s], [l, n]] = lugar.bbox ?? [[lugar.lon, lugar.lat], [lugar.lon, lugar.lat]];
        // Lugar com área (cidade, bairro): enquadra; ponto ou rua curta: aproxima no ponto.
        if (l - o > 0.001 || n - s > 0.001) this.#mapa.fitBounds(lugar.bbox, { padding: 40, maxZoom: 17, ...movimento });
        else this.#mapa.easeTo({ center: [lugar.lon, lugar.lat], zoom: 17, ...movimento });
    }

    #marcar() {
        this.#marcador?.remove();
        if (!this.#lugar || !this.#mapa) return;
        this.#marcador = new maplibregl.Marker({ color: '#d1495b' })
            .setLngLat([this.#lugar.lon, this.#lugar.lat]).addTo(this.#mapa);
        this.#marcador.getElement().setAttribute('aria-label', this.#lugar.label);
    }

    async #traduzir() {
        const lang = this.refs.idioma.value;
        this.#textos = await json(new URL(`./i18n/${lang}.json`, import.meta.url));
        document.documentElement.lang = lang;
        document.title = this.#textos.titulo;
        this.state = { t: this.#textos };
        this.refs.versao.textContent = this.#textos.versao.replace('{versao}', VERSAO);
    }

    async #estilo() {
        const escolha = this.refs.tema.value;
        const tema = escolha === 'auto' ? (this.#escuro.matches ? 'dark' : 'bright') : escolha;
        // A moldura da página acompanha o tema escolhido para o mapa.
        this.style.colorScheme = escolha === 'auto' ? '' : (tema === 'dark' ? 'dark' : 'light');
        const original = await json(new URL(`./vendor/estilos/${tema}/style.json`, import.meta.url));
        return adaptarEstilo(original, { origem: location.origin, tema, versaoTiles: this.config.versaoTiles });
    }

    async #aplicarTema() {
        this.#mapa.setStyle(await this.#estilo(), { diff: false });
    }

    async #criarMapa() {
        const t = this.#textos;
        this.#mapa = new maplibregl.Map({
            container: this.refs.mapa,
            style: await this.#estilo(),
            bounds: [[-74.1, -33.8], [-34.7, 5.3]],
            hash: true,
            attributionControl: { compact: false },
            locale: {
                'Map.Title': t.mapa,
                'NavigationControl.ZoomIn': t.aproximar,
                'NavigationControl.ZoomOut': t.afastar,
                'NavigationControl.ResetBearing': t.norte,
                'AttributionControl.ToggleAttribution': t.creditos,
                'Marker.Title': t.marcador,
            },
        });
        this.#marcar();
        this.#mapa.addControl(new maplibregl.NavigationControl());
        this.#mapa.addControl(new maplibregl.ScaleControl());
        // O QR leva a posição atual: o MapLibre muda o endereço sem disparar evento.
        this.#mapa.on('moveend', () => this.rootNode.querySelector('lan-qr').refresh());
    }
}

customElements.define('mapa-brasil', MapaBrasil);
