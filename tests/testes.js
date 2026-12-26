import { adaptarEstilo, fonteDisponivel } from '../web/estilo.js';
import { VERSAO } from '../web/versao.js';
import { urlBusca, lugarDoPhoton, lugaresDoPhoton } from '../web/lugares.js';

const casos = [];
const teste = (nome, fn) => casos.push([nome, fn]);
const igual = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
const json = async caminho => (await fetch(caminho)).json();

teste('fontes caem na Noto Sans de peso equivalente', () => {
    igual(fonteDisponivel(['Metropolis Light Italic', 'Noto Sans Italic']), ['Noto Sans Italic']);
    igual(fonteDisponivel(['Noto Sans Bold']), ['Noto Sans Bold']);
    igual(fonteDisponivel(['Metropolis Regular']), ['Noto Sans Regular']);
});

for (const tema of ['bright', 'dark']) {
    teste(`estilo ${tema} não aponta para servidor externo`, async () => {
        const estilo = adaptarEstilo(await json(`../web/vendor/estilos/${tema}/style.json`), { origem: 'http://exemplo', tema, versaoTiles: '1' });
        const enderecos = [estilo.glyphs, estilo.sprite, ...Object.values(estilo.sources).flatMap(f => f.tiles)];
        igual(enderecos.filter(e => !e.startsWith('http://exemplo/')), []);
        const usadas = new Set(estilo.layers.map(c => c.source).filter(Boolean));
        igual([...usadas], ['openmaptiles']);
        const fontes = JSON.stringify(estilo.layers.map(c => c.layout?.['text-font']));
        if (/Metropolis/.test(fontes)) throw new Error('sobrou fonte indisponível');
    });
}

for (const pasta of ['../web/i18n', '../web/componentes/place-search/i18n']) {
    teste(`dicionários de ${pasta.split('/').slice(-2, -1)} têm as mesmas chaves`, async () => {
        const [pt, en] = await Promise.all(['pt-BR', 'en'].map(l => json(`${pasta}/${l}.json`)));
        igual(Object.keys(pt), Object.keys(en));
    });
}

// Lugares inventados ou públicos: consultas de geocodificação podem ser dado pessoal (LGPD).
const ponto = (propriedades, [lon, lat] = [-46.63, -23.54]) =>
    ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: propriedades });

teste('urlBusca leva consulta, idioma e o centro do mapa como viés', () => {
    const url = new URL(urlBusca({ origem: 'http://exemplo', consulta: 'Rua das Flores 10', idioma: 'pt-BR', centro: { lat: -23.123456, lon: -46.654321 } }));
    igual(url.pathname, '/geo/busca');
    igual(Object.fromEntries(url.searchParams), { q: 'Rua das Flores 10', limit: '8', lang: 'pt', lat: '-23.12346', lon: '-46.65432' });
    igual(new URL(urlBusca({ origem: 'http://exemplo', consulta: 'x', idioma: 'en' })).searchParams.get('lat'), null);
});

teste('lugar com nome mostra o endereço como detalhe, sem repetir o país Brasil', () => {
    const lugar = lugarDoPhoton(ponto({ osm_type: 'N', osm_id: 1, name: 'Padaria Inventada', street: 'Rua das Flores',
        housenumber: '10', district: 'Centro', city: 'Cidade Exemplo', state: 'São Paulo', country: 'Brasil' }));
    igual(lugar, { id: 'N1', label: 'Padaria Inventada', detail: 'Rua das Flores, 10, Centro, Cidade Exemplo, São Paulo',
        lon: -46.63, lat: -23.54, bbox: null });
});

teste('endereço sem nome vira o rótulo; extent do Photon vira bbox do MapLibre', () => {
    const lugar = lugarDoPhoton(ponto({ osm_type: 'W', osm_id: 2, street: 'Avenida Exemplo', housenumber: '200',
        city: 'Cidade Exemplo', state: 'Bahia', country: 'Brasil', extent: [-38.6, -12.9, -38.5, -13.0] }));
    igual([lugar.label, lugar.detail], ['Avenida Exemplo, 200', 'Cidade Exemplo, Bahia']);
    igual(lugar.bbox, [[-38.6, -13.0], [-38.5, -12.9]]);
});

teste('cidade não repete o próprio nome no detalhe; país estrangeiro aparece', () => {
    igual(lugarDoPhoton(ponto({ osm_type: 'R', osm_id: 3, name: 'Montevideo', city: 'Montevideo', country: 'Uruguay' })).detail, 'Uruguay');
});

teste('resultados repetidos (mesmo objeto do OSM) aparecem uma vez', () => {
    const a = ponto({ osm_type: 'N', osm_id: 7, name: 'A' });
    igual(lugaresDoPhoton({ features: [a, a, ponto({ osm_type: 'N', osm_id: 8, name: 'B' })] }).map(l => l.id), ['N7', 'N8']);
    igual(lugaresDoPhoton({}), []);
});

teste('a versão está no CHANGELOG', async () => {
    const texto = await (await fetch('../CHANGELOG.md')).text();
    if (!texto.includes(`## ${VERSAO}`)) throw new Error(`falta ${VERSAO}`);
});

let passou = 0;
const linhas = [];
for (const [nome, fn] of casos) {
    try { await fn(); passou++; linhas.push(`ok    ${nome}`); }
    catch (erro) { linhas.push(`FALHA ${nome}: ${erro.message}`); }
}
document.querySelector('#results').textContent = linhas.join('\n');
document.querySelector('#summary').textContent = `${passou}/${casos.length} passaram`;
