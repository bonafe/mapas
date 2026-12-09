import { adaptarEstilo, fonteDisponivel } from '../web/estilo.js';
import { VERSAO } from '../web/versao.js';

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

teste('dicionários têm as mesmas chaves', async () => {
    const [pt, en] = await Promise.all(['pt-BR', 'en'].map(l => json(`../web/i18n/${l}.json`)));
    igual(Object.keys(pt), Object.keys(en));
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
