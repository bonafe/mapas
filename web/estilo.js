// Adapta um estilo OpenMapTiles para os endereços deste servidor. Funções puras.
export const ATRIBUICAO = '<a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> '
    + '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';

// Só há Noto Sans no servidor: qualquer outra fonte cai no peso equivalente.
export function fonteDisponivel(nomes) {
    const nome = nomes[0] ?? '';
    if (/italic/i.test(nome)) return ['Noto Sans Italic'];
    return [/bold/i.test(nome) ? 'Noto Sans Bold' : 'Noto Sans Regular'];
}

function trocarFontes(valor) {
    if (valor?.stops) return { ...valor, stops: valor.stops.map(([zoom, nomes]) => [zoom, fonteDisponivel(nomes)]) };
    return fonteDisponivel(valor);
}

export function adaptarEstilo(estilo, { origem, tema, versaoTiles }) {
    return {
        ...estilo,
        sources: {
            openmaptiles: {
                type: 'vector',
                tiles: [`${origem}/tiles/${versaoTiles}/{z}/{x}/{y}`],
                maxzoom: 14,
                attribution: ATRIBUICAO,
            },
        },
        glyphs: `${origem}/fontes/{fontstack}/{range}`,
        sprite: `${origem}/sprite/${tema}`,
        layers: estilo.layers.map(camada => camada.layout?.['text-font']
            ? { ...camada, layout: { ...camada.layout, 'text-font': trocarFontes(camada.layout['text-font']) } }
            : camada),
    };
}
