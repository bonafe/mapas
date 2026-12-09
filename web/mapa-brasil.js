// <mapa-brasil>: mapa de fundo do Brasil servido por este projeto.
import { ReactiveComponent } from './vendor/ultima-componentes/vendor/ultima/reactive_component.js';
import './vendor/ultima-componentes/lan-qr/lan-qr.js';
import * as maplibregl from './vendor/maplibre-gl/maplibre-gl.mjs';
import { adaptarEstilo } from './estilo.js';
import { VERSAO } from './versao.js';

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
    #mapa = null;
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
            },
        });
        this.#mapa.addControl(new maplibregl.NavigationControl());
        this.#mapa.addControl(new maplibregl.ScaleControl());
        // O QR leva a posição atual: o MapLibre muda o endereço sem disparar evento.
        this.#mapa.on('moveend', () => this.rootNode.querySelector('lan-qr').refresh());
    }
}

customElements.define('mapa-brasil', MapaBrasil);
