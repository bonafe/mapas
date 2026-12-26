// Busca de lugares no /geo/busca (Photon): monta a consulta e traduz a resposta. Funções puras.

// Viés pelo centro do mapa: sem ele, "Avenida Paulista" pode trazer outra cidade primeiro.
export function urlBusca({ origem, consulta, centro, idioma, limite = 8 }) {
    const url = new URL('/geo/busca', origem);
    url.searchParams.set('q', consulta);
    url.searchParams.set('limit', String(limite));
    url.searchParams.set('lang', idioma.startsWith('pt') ? 'pt' : 'en');
    if (centro) {
        url.searchParams.set('lat', centro.lat.toFixed(5));
        url.searchParams.set('lon', centro.lon.toFixed(5));
    }
    return url.href;
}

const juntar = (...partes) => partes.filter(Boolean).join(', ');

// Uma feature GeoJSON do Photon vira {id, label, detail, lon, lat, bbox}, o formato do <place-search>.
export function lugarDoPhoton(feature) {
    const p = feature.properties ?? {};
    const [lon, lat] = feature.geometry.coordinates;
    const endereco = juntar(p.street, p.housenumber);
    const label = p.name ?? (endereco || p.city || p.state || p.country);
    const cidade = p.city ?? p.county;
    const detalhes = [p.name ? endereco : null, p.district, cidade, p.state, p.country === 'Brasil' || p.country === 'Brazil' ? null : p.country];
    const detail = [...new Set(detalhes.filter(d => d && d !== label))].join(', ');
    // extent do Photon: [oeste, norte, leste, sul]; o MapLibre quer [[oeste, sul], [leste, norte]].
    const e = p.extent;
    const bbox = e?.length === 4 ? [[e[0], e[3]], [e[2], e[1]]] : null;
    return { id: `${p.osm_type ?? ''}${p.osm_id ?? `${lon},${lat}`}`, label, detail, lon, lat, bbox };
}

export function lugaresDoPhoton(colecao) {
    const vistos = new Set();
    return (colecao?.features ?? []).map(lugarDoPhoton).filter(l => !vistos.has(l.id) && vistos.add(l.id));
}
