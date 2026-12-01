// ================== CONFIGURATION ==================
const CONFIG = {
  // GeoServer servers used by the layers
  servers: {
    demo: 'https://ahocevar.com/geoserver',   // public GeoServer, for testing only
    terrabrasilis: 'https://terrabrasilis.dpi.inpe.br/geoserver', // INPE – TerraBrasilis
  },
  // Workspaces read automatically (optional): every layer published in them shows up on the map.
  // Only works with a GeoServer reachable over the internet. Example:
  // workspaces: [{ server: 'terrabrasilis', workspace: 'prodes-mata-atlantica-nb' }],
  workspaces: [],
  // Fixed layers (optional). Use them to give a better title or to turn a layer on at start.
  // name = "workspace:layer", exactly as shown in GeoServer's Layer Preview
  // url (optional) = the layer's own "ows" endpoint, when the server provides one
  // type: 'raster' = image (no attribute table and no shapefile download)
  // style (optional) = custom polygon colors: { stroke: '#color', width: 2, fill: '#color', fillOpacity: 0.2 }
  // extent (optional) = [west, south, east, north] in degrees, used if the server's extent can't be read
  layers: [
    // ---- TerraBrasilis (INPE) – PRODES Mata Atlântica ----
    {
      server: 'terrabrasilis', type: 'raster', visible: false,
      name: 'prodes-mata-atlantica-nb:temporal_mosaic_mata_atlantica',
      url: 'https://terrabrasilis.dpi.inpe.br/geoserver/prodes-mata-atlantica-nb/temporal_mosaic_mata_atlantica/ows',
      title: 'Temporal image mosaic – Atlantic Forest (INPE)',
    },
    {
      server: 'terrabrasilis', visible: false,
      name: 'prodes-mata-atlantica-nb:hydrography',
      url: 'https://terrabrasilis.dpi.inpe.br/geoserver/prodes-mata-atlantica-nb/hydrography/ows',
      title: 'Water bodies – Atlantic Forest (INPE)',
    },
    {
      server: 'terrabrasilis', visible: true,
      name: 'prodes-mata-atlantica-nb:conservation_units_mata_atlantica_biome',
      url: 'https://terrabrasilis.dpi.inpe.br/geoserver/prodes-mata-atlantica-nb/conservation_units_mata_atlantica_biome/ows',
      style: { stroke: '#32CD32', width: 2 }, // lime green outline, no fill
      title: 'Protected areas – Atlantic Forest (INPE)',
    },
    {
      server: 'terrabrasilis', visible: true,
      name: 'prodes-mata-atlantica-nb:biome_border',
      url: 'https://terrabrasilis.dpi.inpe.br/geoserver/prodes-mata-atlantica-nb/biome_border/ows',
      title: 'Atlantic Forest biome boundary (INPE)',
      extent: [-55.7, -33.8, -34.8, -3.8],
    },
    // { server: 'demo', name: 'topp:states', title: 'US states (public example)', visible: true },
  ],
  // Workspace layers that should NOT be shown
  hide: [
    // 'workspace:LAYER_TO_HIDE',
  ],
  maxTableRows: 300, // maximum rows loaded in the attribute table
  // View used if the data extent can't be read
  fallbackCenter: [-50.5, -27.3],
  fallbackZoom: 7,
};
// ==================================================

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CORS_MSG = 'The data server does not allow other websites to read this information (CORS). The map view still works.';

// ---------- Notices ----------
const banner = $('banner');
function showBanner(msg, ms = 9000) {
  banner.textContent = msg;
  banner.style.display = 'block';
  clearTimeout(showBanner.t);
  showBanner.t = setTimeout(() => (banner.style.display = 'none'), ms);
}

function splitName(full) {
  const i = full.indexOf(':');
  return i > 0 ? { ws: full.slice(0, i), name: full.slice(i + 1) } : { ws: '', name: full };
}

// Extracts the error message from a GeoServer XML response
function serviceError(text) {
  const m = text.match(/<(?:\w+:)?(ServiceException|ExceptionText)[^>]*>([\s\S]*?)<\/(?:\w+:)?\1>/);
  return m ? m[2].replace(/<!\[CDATA\[|\]\]>/g, '').trim().slice(0, 300) : '';
}

const cssVar = (n, d) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || d;
function hexToRgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
const ACCENT = cssVar('--accent', '#0E7C66');

// ---------- Basemaps ----------
// To add another basemap: add an entry here and a button with the same value in index.html
const esriTiles = (service, attr, visible) =>
  new ol.layer.Tile({
    source: new ol.source.XYZ({
      url: `https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/{z}/{y}/{x}`,
      maxZoom: 19,
      attributions: attr,
    }),
    visible,
  });

const baseLayers = {
  street: esriTiles('World_Street_Map', 'Author: Bruna B. da Rocha (2026); Basemap: Esri.WorldStreetMap', true),
  imagery: esriTiles('World_Imagery', 'Author: Bruna B. da Rocha (2026); Sources: Basemap: Esri.WorldImagery', false),
};

// ---------- GeoServer layers (WMS) ----------
const entries = [];
const serverUrl = (key) => (CONFIG.servers[key] || key).replace(/\/$/, '');

// Custom style (SLD) sent to GeoServer along with the map request
function sldBody(layerName, title, st) {
  const xml = (t) => esc(t);
  const fill = st.fill
    ? `<Fill><CssParameter name="fill">${xml(st.fill)}</CssParameter><CssParameter name="fill-opacity">${st.fillOpacity ?? 0.2}</CssParameter></Fill>`
    : '';
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc">' +
    `<NamedLayer><Name>${xml(layerName)}</Name><UserStyle><Title>${xml(title)}</Title><FeatureTypeStyle><Rule><Title>${xml(title)}</Title>` +
    `<PolygonSymbolizer>${fill}<Stroke><CssParameter name="stroke">${xml(st.stroke || '#000000')}</CssParameter>` +
    `<CssParameter name="stroke-width">${st.width || 1}</CssParameter></Stroke></PolygonSymbolizer>` +
    '</Rule></FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>';
}

function legendUrl(en) {
  const p = new URLSearchParams({
    service: 'WMS', version: '1.1.0', request: 'GetLegendGraphic', format: 'image/png',
    layer: en.req, legend_options: 'fontAntiAliasing:true',
  });
  if (en.sld) p.set('SLD_BODY', en.sld);
  return `${en.ep.wms}?${p}`;
}

function createEntry(cfg) {
  const svc = cfg.url ? cfg.url.replace(/\?.*$/, '') : null; // the layer's own service
  const base = cfg.server ? serverUrl(cfg.server) : ((svc || '').match(/^(.*?\/geoserver)/) || [, svc])[1];
  const ep = { base, wms: svc || `${base}/wms`, wfs: svc || `${base}/wfs`, caps: svc };
  // In the layer's own service, GeoServer expects the name without the workspace
  const req = svc ? splitName(cfg.name).name : cfg.name;
  const sld = cfg.style ? sldBody(req, cfg.title, cfg.style) : null;
  const params = { LAYERS: req, TILED: true, FORMAT: 'image/png', TRANSPARENT: true };
  if (sld) {
    params.SLD_BODY = sld;
    // No TILED: GeoServer's tile cache (GeoWebCache) stores the original style and,
    // at zoom levels already cached, would return the old color instead of the custom one
    delete params.TILED;
  }
  const source = new ol.source.TileWMS({
    url: ep.wms,
    params,
    serverType: 'geoserver',
  });
  const layer = new ol.layer.Tile({ source, visible: !!cfg.visible });
  const en = { i: entries.length, cfg, ep, req, source, layer, filter: '', info: cfg.info || null, geom: null, raster: cfg.type === 'raster', sld };
  // On the first failure, find the real cause instead of showing a generic notice
  let busy = false;
  source.on('tileloaderror', async () => {
    if (busy) return;
    busy = true;
    // Se o servidor recusar a cor própria, volta ao estilo original dele
    if (en.sld && !(await testGetMap(en, { SLD_BODY: en.sld })) && (await testGetMap(en, {}))) {
      en.sld = null;
      delete en.source.getParams().SLD_BODY;
      en.source.updateParams({ TILED: true });
      if (en.legendEl) en.legendEl.src = legendUrl(en);
      showBanner(`The server did not accept the custom color for “${cfg.title}”; the layer is back to its original style.`, 12000);
      busy = false;
      return;
    }
    const msg = await diagnoseLayer(en);
    if (msg) showBanner(msg, 20000);
    setTimeout(() => (busy = false), 20000);
  });
  return en;
}

// Highlight for the selected feature
const highlightSource = new ol.source.Vector();
const highlightLayer = new ol.layer.Vector({
  source: highlightSource,
  style: new ol.style.Style({
    stroke: new ol.style.Stroke({ color: ACCENT, width: 3 }),
    fill: new ol.style.Fill({ color: hexToRgba(ACCENT, 0.18) }),
    image: new ol.style.Circle({
      radius: 7,
      fill: new ol.style.Fill({ color: ACCENT }),
      stroke: new ol.style.Stroke({ color: '#fff', width: 2 }),
    }),
  }),
});

// Measurements
const MEASURE = '#E8590C';
const measureSource = new ol.source.Vector();
const measureLayer = new ol.layer.Vector({
  source: measureSource,
  style: new ol.style.Style({
    stroke: new ol.style.Stroke({ color: MEASURE, width: 2.5 }),
    fill: new ol.style.Fill({ color: hexToRgba(MEASURE, 0.12) }),
  }),
});

// ---------- Map ----------
function readHash() {
  const m = location.hash.match(/^#map=(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);
  return m ? { zoom: Number(m[1]), center: [Number(m[3]), Number(m[2])] } : null;
}
const startView = readHash();

// Tooltips of OpenLayers' own buttons
const controlOptions = {
  zoomOptions: { zoomInTipLabel: 'Zoom in', zoomOutTipLabel: 'Zoom out' },
  attributionOptions: { tipLabel: 'Attributions' },
  rotateOptions: { tipLabel: 'Reset north' },
};
const defaultControls = ol.control.defaults && ol.control.defaults.defaults
  ? ol.control.defaults.defaults(controlOptions)
  : ol.control.defaults(controlOptions);

const map = new ol.Map({
  target: 'map',
  layers: [...Object.values(baseLayers), highlightLayer, measureLayer], // data layers are added by addEntry
  view: new ol.View({
    center: ol.proj.fromLonLat(startView ? startView.center : CONFIG.fallbackCenter),
    zoom: startView ? startView.zoom : CONFIG.fallbackZoom,
  }),
  controls: defaultControls.extend([new ol.control.ScaleLine({ units: 'metric' })]),
});

// Stores the view in the address (shareable link)
map.on('moveend', () => {
  const v = map.getView();
  const [lon, lat] = ol.proj.toLonLat(v.getCenter());
  history.replaceState(null, '', `#map=${v.getZoom().toFixed(2)}/${lat.toFixed(5)}/${lon.toFixed(5)}`);
});

// ---------- Metadata (GetCapabilities and WFS count) ----------
async function getInfo(en) {
  if (en.info) return en.info;
  const { ws, name } = splitName(en.cfg.name);
  // Tries the layer's virtual service (small response), then the workspace's, then the global one
  const urls = en.ep.caps ? [en.ep.caps]
    : ws ? [`${en.ep.base}/${ws}/${name}/wms`, `${en.ep.base}/${ws}/wms`, en.ep.wms] : [en.ep.wms];
  let lastErr = null;
  for (const u of urls) {
    try {
      const resp = await fetch(`${u}?service=WMS&version=1.3.0&request=GetCapabilities`);
      if (!resp.ok) throw new Error(`Error ${resp.status}`);
      const caps = new ol.format.WMSCapabilities().read(await resp.text());
      let found = null;
      (function walk(node) {
        if (!node || found) return;
        if (node.Name && (node.Name === en.cfg.name || node.Name === name)) found = node;
        (node.Layer || []).forEach(walk);
      })(caps.Capability && caps.Capability.Layer);
      if (found) return (en.info = found);
    } catch (err) {
      lastErr = err;
      if (err instanceof TypeError) break; // network/CORS failure: no point trying the others
    }
  }
  throw lastErr || new Error('Layer not found in GetCapabilities');
}

async function featureCount(en, cql) {
  const p = new URLSearchParams({ service: 'WFS', version: '1.1.0', request: 'GetFeature', typeName: en.req, resultType: 'hits' });
  if (cql) p.set('CQL_FILTER', cql);
  const text = await (await fetch(`${en.ep.wfs}?${p}`)).text();
  if (/Exception/.test(text) && !/numberOfFeatures/.test(text)) throw new Error(serviceError(text) || 'Invalid query');
  const m = text.match(/numberOfFeatures="(\d+)"/);
  return m ? Number(m[1]) : null;
}

// Image layers: no attribute table and no vector download
function markRaster(en) {
  en.raster = true;
  const btn = en.itemEl && en.itemEl.querySelector('[data-act=table]');
  if (btn) btn.hidden = true;
  if (en.optEl) {
    const wasSelected = en.optEl.selected;
    en.optEl.remove();
    if (wasSelected && dlLayer.options.length) {
      dlLayer.selectedIndex = 0;
      onLayerChoice();
    }
  }
}

// Layers with a time dimension (e.g. yearly mosaics): builds the date picker
function setupTime(en, info) {
  const dim = (info.Dimension || []).find((d) => String(d.name).toLowerCase() === 'time');
  if (!dim || !dim.values || dim.values.includes('/')) return; // continuous intervals keep the server's default
  const values = dim.values.split(',').map((v) => v.trim()).filter(Boolean).reverse(); // most recent first
  if (values.length < 2) return;
  const wrap = en.itemEl.querySelector('.time');
  const sel = wrap.querySelector('select');
  sel.innerHTML = values.map((v) => `<option value="${esc(v)}">${esc(v.slice(0, 10))}</option>`).join('');
  const current = dim.default && values.find((v) => v.startsWith(String(dim.default).slice(0, 10)));
  sel.value = current || values[0];
  en.source.updateParams({ TIME: sel.value });
  sel.addEventListener('change', () => en.source.updateParams({ TIME: sel.value }));
  wrap.hidden = false;
}

async function loadMeta(en) {
  const parts = [];
  try {
    const n = await featureCount(en);
    if (n != null) parts.push(`${n.toLocaleString('en-US')} features`);
  } catch { /* no WFS or no CORS */ }
  try {
    const info = await getInfo(en);
    if (info.Abstract) parts.push(info.Abstract);
    const kw = (info.KeywordList || []).map((k) => String(k).toLowerCase());
    if (!en.raster && kw.some((k) => ['wcs', 'geotiff', 'imagemosaic', 'coverage'].includes(k))) markRaster(en);
    setupTime(en, info);
  } catch { /* same */ }
  if (parts.length) {
    en.metaEl.textContent = parts.join('. ');
    en.metaEl.hidden = false;
  }
}

async function zoomToEntries(list) {
  if (!list.length) { showBanner('Turn on at least one layer.'); return; }
  let extent = null;
  for (const en of list) {
    try {
      let bb = null;
      try { bb = (await getInfo(en)).EX_GeographicBoundingBox; } catch { /* uses the extent from CONFIG */ }
      bb = bb || en.cfg.extent;
      if (bb) {
        const e = ol.proj.transformExtent(bb, 'EPSG:4326', 'EPSG:3857');
        extent = extent ? ol.extent.extend(extent, e) : e;
      }
    } catch { /* moves on to the next */ }
  }
  if (extent) map.getView().fit(extent, { padding: [40, 40, 40, 40], maxZoom: 16, duration: 400 });
  else showBanner(`Could not read the data extent. ${CORS_MSG}`);
}

// ---------- Layer list ----------
const list = $('layer-list');
const dlLayer = $('dl-layer');

function addEntry(cfg) {
  const en = createEntry(cfg);
  entries.push(en);
  // data layers stay below the highlight and the measurements
  const coll = map.getLayers();
  coll.insertAt(coll.getArray().indexOf(highlightLayer), en.layer);
  const { layer } = en;
  const legend = legendUrl(en);
  const item = document.createElement('div');
  item.className = 'layer-item';
  item.innerHTML = `
    <label class="check"><input type="checkbox" ${layer.getVisible() ? 'checked' : ''}> ${esc(cfg.title)}</label>
    <p class="meta" hidden></p>
    <div class="opacity"><span>Opacity</span><input type="range" min="0" max="1" step="0.05" value="1" aria-label="Opacity of ${esc(cfg.title)}"></div>
    <div class="layer-actions">
      <button type="button" class="small" data-act="zoom">Zoom to layer</button>
      <button type="button" class="small" data-act="table">Attribute table</button>
    </div>
    <label class="field time" hidden>Image date<select aria-label="Date of ${esc(cfg.title)}"></select></label>
    <img class="legend" alt="Legend of ${esc(cfg.title)}" src="${legend}">`;
  en.itemEl = item;
  en.legendEl = item.querySelector('img.legend');
  en.metaEl = item.querySelector('.meta');
  item.querySelector('input[type=checkbox]').addEventListener('change', (e) => layer.setVisible(e.target.checked));
  item.querySelector('input[type=range]').addEventListener('input', (e) => layer.setOpacity(Number(e.target.value)));
  item.querySelector('img').addEventListener('error', (e) => (e.target.style.display = 'none'));
  item.querySelector('[data-act=zoom]').addEventListener('click', () => zoomToEntries([en]));
  item.querySelector('[data-act=table]').addEventListener('click', () => openTable(en));
  list.appendChild(item);
  loadMeta(en);

  const opt = document.createElement('option');
  opt.value = en.i;
  opt.textContent = cfg.title;
  dlLayer.appendChild(opt);
  en.optEl = opt;
  if (en.raster) markRaster(en);
  return en;
}

// Reads every layer published in a workspace from GeoServer
async function discoverWorkspace({ server, workspace }) {
  const base = serverUrl(server);
  const resp = await fetch(`${base}/${workspace}/wms?service=WMS&version=1.3.0&request=GetCapabilities`);
  if (!resp.ok) throw new Error(`Error ${resp.status}`);
  const caps = new ol.format.WMSCapabilities().read(await resp.text());
  const found = [];
  (function walk(node) {
    if (!node) return;
    const children = node.Layer || [];
    // Single layers only (layer groups are left out: they have no table or download)
    if (node.Name && !children.length) {
      const name = node.Name.includes(':') ? node.Name : `${workspace}:${node.Name}`;
      found.push({ server, name, title: node.Title || node.Name, info: node });
    }
    children.forEach(walk);
  })(caps.Capability && caps.Capability.Layer);
  return found.sort((a, b) => a.title.localeCompare(b.title, 'en'));
}

const sameLayer = (a, b) => serverUrl(a.server) === serverUrl(b.server) && a.name.toLowerCase() === b.name.toLowerCase();

async function init() {
  // 1. Reads the workspaces from GeoServer
  const discovered = [];
  for (const ws of CONFIG.workspaces || []) {
    try {
      const found = await discoverWorkspace(ws);
      discovered.push({ ws, found });
      if (!found.length) showBanner(`The workspace “${ws.workspace}” has no published layers.`);
    } catch (err) {
      showBanner(await diagnoseServer(serverUrl(ws.server), `Could not read the workspace “${ws.workspace}”.`), 20000);
    }
  }

  // 2. Fixed layers: checks the name exists and fixes upper/lower case
  const missing = [];
  CONFIG.layers.forEach((cfg) => {
    const d = discovered.find((x) =>
      serverUrl(x.ws.server) === serverUrl(cfg.server) &&
      cfg.name.toLowerCase().startsWith(`${x.ws.workspace.toLowerCase()}:`)
    );
    if (d) {
      const match = d.found.find((c) => c.name.toLowerCase() === cfg.name.toLowerCase());
      if (!match) { missing.push({ cfg, d }); return; }
      cfg = { ...cfg, name: match.name, info: match.info };
    }
    addEntry(cfg);
  });

  // 3. Remaining workspace layers
  for (const { ws, found } of discovered) {
    const fresh = found.filter((c) =>
      !entries.some((en) => sameLayer(en.cfg, c)) &&
      !(CONFIG.hide || []).some((h) => h.toLowerCase() === c.name.toLowerCase())
    );
    if (ws.showFirst && fresh.length && !entries.some((en) => en.layer.getVisible())) fresh[0].visible = true;
    fresh.forEach(addEntry);
  }

  if (missing.length) {
    const { cfg, d } = missing[0];
    const names = d.found.map((c) => c.name);
    showBanner(
      `The layer “${cfg.name}” is not published in “${d.ws.workspace}”, so it was left off the map. ` +
      (names.length ? `Layers found: ${names.slice(0, 8).join(', ')}${names.length > 8 ? '…' : ''}. ` : '') +
      'Fix the name at the top of app.js.',
      30000
    );
  }

  if (!entries.length) list.innerHTML = '<p class="hint">No layers found. Check the configuration at the top of app.js.</p>';
  onLayerChoice();
  if (!startView) zoomToEntries(entries.filter((en) => en.layer.getVisible()));
}

// ---------- Failure diagnosis ----------
// Finds out whether GeoServer is down or only this page's access was blocked
async function diagnoseServer(base, prefix) {
  if (location.protocol === 'file:') {
    return `${prefix} The page was opened straight from disk (address starting with “File” or file://). Open it through a web server (see the README).`;
  }
  if (location.protocol === 'https:' && base.startsWith('http:')) {
    return `${prefix} The page is on https and GeoServer is on http (${base}); the browser blocks this mix. Open the page over http or put GeoServer on https.`;
  }
  try {
    await fetch(`${base}/web/`, { mode: 'no-cors', cache: 'no-store' }); // succeeds if the server is up
    return `${prefix} GeoServer at ${base} is up, but it does not allow other websites to read the data (CORS). The map works; the table and feature counts are unavailable.`;
  } catch {
    return `${prefix} GeoServer did not respond at ${base}. Check your internet connection or whether the service is down (open ${base}/web in the browser).`;
  }
}

async function diagnoseLayer(en) {
  const { cfg, ep } = en;
  const p = new URLSearchParams({
    service: 'WMS', version: '1.1.1', request: 'GetMap', layers: en.req, styles: '',
    srs: 'EPSG:3857', bbox: map.getView().calculateExtent([256, 256]).join(','),
    width: 256, height: 256, format: 'image/png', transparent: 'true',
  });
  let resp;
  try {
    resp = await fetch(`${ep.wms}?${p}`, { cache: 'no-store' });
  } catch {
    // No readable response: either the server is down or CORS blocked the read
    const base = await diagnoseServer(ep.base, `Could not load “${cfg.title}”.`);
    return base.includes('CORS')
      ? `Could not load “${cfg.title}”. GeoServer is up, so most likely the name “${cfg.name}” does not exist or the layer is disabled. Check the exact name in Layer Preview, including upper and lower case.`
      : base;
  }
  if (resp.ok && (resp.headers.get('content-type') || '').startsWith('image/')) return null; // transient failure
  const msg = serviceError(await resp.text());
  const notFound = /find|exist|unknown|not found|no such/i.test(msg);
  return `GeoServer rejected “${cfg.title}”: ${msg || `error ${resp.status}`}.` +
    (notFound ? ` Check the name “${cfg.name}” at the top of app.js, including upper and lower case.` : '');
}

$('zoom-btn').addEventListener('click', () => zoomToEntries(entries.filter((en) => en.layer.getVisible())));

// ---------- Basemap switch ----------
document.querySelectorAll('input[name=base]').forEach((r) =>
  r.addEventListener('change', () => {
    if (!r.checked) return;
    Object.entries(baseLayers).forEach(([key, layer]) => layer.setVisible(key === r.value));
  })
);

// ---------- Cursor coordinates ----------
const coords = $('coords');
map.on('pointermove', (e) => {
  const [lon, lat] = ol.proj.toLonLat(e.coordinate);
  coords.textContent = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
});

// ---------- Attribute query (GetFeatureInfo) ----------
const popupEl = $('popup');
const popupContent = $('popup-content');
const overlay = new ol.Overlay({ element: popupEl, autoPan: { animation: { duration: 250 } }, offset: [0, -10], positioning: 'bottom-center' });
map.addOverlay(overlay);
function closePopup() { overlay.setPosition(undefined); popupEl.hidden = true; }
$('popup-close').addEventListener('click', closePopup);

const fmtValue = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? v.toLocaleString('en-US') : v);

map.on('singleclick', async (evt) => {
  if (draw) return; // measuring
  const visible = entries.filter((en) => en.layer.getVisible());
  if (!visible.length) return;
  const res = map.getView().getResolution();
  let html = '';
  let errors = 0;
  for (const en of visible) {
    try {
      const url = en.source.getFeatureInfoUrl(evt.coordinate, res, 'EPSG:3857', { INFO_FORMAT: 'application/json', FEATURE_COUNT: 5 });
      const data = await (await fetch(url)).json();
      for (const f of data.features || []) {
        const rows = Object.entries(f.properties || {})
          .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(fmtValue(v))}</td></tr>`)
          .join('');
        html += `<h3>${esc(en.cfg.title)}</h3><table>${rows}</table>`;
      }
    } catch {
      errors++;
    }
  }
  if (!html) html = `<p class="hint">${errors === visible.length ? esc(CORS_MSG) : 'No features at this point.'}</p>`;
  popupContent.innerHTML = html;
  popupEl.hidden = false;
  overlay.setPosition(evt.coordinate);
});

// ---------- Filter and clip (WFS) ----------
function viewExtent4326() {
  return ol.proj.transformExtent(map.getView().calculateExtent(map.getSize()), 'EPSG:3857', 'EPSG:4326');
}

// Geometry field name (read from GeoServer; usually "geom" in PostGIS, "the_geom" in shapefiles)
async function geomName(en) {
  if (en.geom) return en.geom;
  try {
    const p = new URLSearchParams({ service: 'WFS', version: '1.0.0', request: 'DescribeFeatureType', typeName: en.req, outputFormat: 'application/json' });
    const d = await (await fetch(`${en.ep.wfs}?${p}`)).json();
    const prop = ((d.featureTypes && d.featureTypes[0] && d.featureTypes[0].properties) || []).find((pp) => /^gml:/.test(pp.type));
    en.geom = prop ? prop.name : 'geom';
  } catch {
    en.geom = 'geom';
  }
  return en.geom;
}

// WFS parameters that apply the attribute filter and/or the visible-area clip
async function filterParams(en, onlyView) {
  const cql = en.filter.trim();
  if (!onlyView) return cql ? { CQL_FILTER: cql } : {};
  const e = viewExtent4326().map((n) => n.toFixed(6)).join(',');
  if (!cql) return { bbox: `${e},EPSG:4326` };
  // GeoServer doesn't accept bbox and CQL_FILTER together, so the clip goes inside the CQL
  return { CQL_FILTER: `(${cql}) AND BBOX(${await geomName(en)},${e},'EPSG:4326')` };
}

const dlFilter = $('dl-filter');
const fField = $('f-field');
const fOp = $('f-op');
const fValue = $('f-value');
const fValues = $('f-values');
const filterStatus = $('filter-status');
const FILTER_HINT = 'The filter applies to the map, the table and the download.';
const NUMERIC = /^(xsd:)?(int|integer|long|short|byte|double|float|decimal|number)$/i;
const currentEntry = () => entries[Number(dlLayer.value)];

function setStatus(msg, isError = false) {
  filterStatus.textContent = msg;
  filterStatus.classList.toggle('error', isError);
}

// Layer fields (DescribeFeatureType)
async function getFields(en) {
  if (en.fields) return en.fields;
  const p = new URLSearchParams({ service: 'WFS', version: '1.0.0', request: 'DescribeFeatureType', typeName: en.req, outputFormat: 'application/json' });
  const resp = await fetch(`${en.ep.wfs}?${p}`);
  const d = await resp.json();
  const props = (d.featureTypes && d.featureTypes[0] && d.featureTypes[0].properties) || [];
  const geom = props.find((pp) => /^gml:/.test(pp.type));
  if (geom) en.geom = geom.name;
  en.fields = props
    .filter((pp) => !/^gml:/.test(pp.type))
    .map((pp) => ({ name: pp.name, numeric: NUMERIC.test(pp.localType || pp.type || '') }));
  if (!en.fields.length) throw new Error('sem campos');
  return en.fields;
}

const OPS = {
  text: [['contains', 'contains'], ['=', 'equals'], ['starts', 'starts with'], ['<>', 'is not']],
  number: [['=', '='], ['>', 'greater than'], ['>=', 'at least'], ['<', 'less than'], ['<=', 'at most'], ['<>', 'not equal to']],
};
function currentField() {
  const en = currentEntry();
  return en && en.fields ? en.fields.find((f) => f.name === fField.value) : null;
}
function updateOps() {
  const f = currentField();
  const list = f && f.numeric ? OPS.number : OPS.text;
  fOp.innerHTML = list.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  fValue.inputMode = f && f.numeric ? 'decimal' : 'text';
}

// Value suggestions for the chosen field
async function loadValues(en, field) {
  fValues.innerHTML = '';
  if (!field) return;
  try {
    const p = new URLSearchParams({ service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName: en.req, outputFormat: 'application/json', propertyName: field, maxFeatures: 2000 });
    const d = await (await fetch(`${en.ep.wfs}?${p}`)).json();
    const vals = [...new Set((d.features || []).map((f) => f.properties && f.properties[field]).filter((v) => v !== null && v !== undefined && v !== ''))]
      .map(String).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).slice(0, 300);
    if (currentEntry() === en && fField.value === field) fValues.innerHTML = vals.map((v) => `<option value="${esc(v)}"></option>`).join('');
  } catch { /* no suggestions */ }
}

async function onLayerChoice() {
  const en = currentEntry();
  if (!en) return;
  dlFilter.value = en.filter;
  fValue.value = '';
  fValues.innerHTML = '';
  setStatus(FILTER_HINT);
  fField.disabled = true;
  fField.innerHTML = '<option value="">Loading fields…</option>';
  try {
    const fields = await getFields(en);
    if (currentEntry() !== en) return;
    fField.innerHTML = '<option value="">Choose a field</option>' +
      fields.map((f) => `<option value="${esc(f.name)}">${esc(f.name)}</option>`).join('');
    fField.disabled = false;
    $('filter-builder').hidden = false;
  } catch {
    if (currentEntry() !== en) return;
    $('filter-builder').hidden = true;
    $('filter-advanced').open = true;
    setStatus('This server does not share the layer fields with other websites. Write the expression below; field names appear when you click a feature on the map.');
  }
  updateOps();
}

dlLayer.addEventListener('change', onLayerChoice);
fField.addEventListener('change', () => { updateOps(); fValue.value = ''; loadValues(currentEntry(), fField.value); });
dlFilter.addEventListener('input', () => { if (currentEntry()) currentEntry().filter = dlFilter.value; });
fValue.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('filter-apply').click(); });
dlFilter.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('filter-apply').click(); });

// Builds the CQL expression from field + condition + value
function buildCql() {
  const f = currentField();
  const v = fValue.value.trim();
  if (!f || !v) return null;
  const col = /^[A-Za-z_][A-Za-z0-9_]*$/.test(f.name) ? f.name : `"${f.name.replace(/"/g, '""')}"`;
  const q = (x) => `'${x.replace(/'/g, "''")}'`;
  const op = fOp.value;
  if (f.numeric) {
    const num = Number(v.replace(/,/g, '')); // accepts 1000.5 and 1,000.5
    if (!Number.isFinite(num)) throw new Error(`“${f.name}” is numeric: enter numbers only.`);
    return `${col} ${op} ${num}`;
  }
  if (op === 'contains') return `${col} ILIKE ${q(`%${v}%`)}`;
  if (op === 'starts') return `${col} ILIKE ${q(`${v}%`)}`;
  return `${col} ${op} ${q(v)}`;
}

function setMapFilter(en, cql) {
  const params = en.source.getParams();
  if (cql) params.CQL_FILTER = cql;
  else delete params.CQL_FILTER;
  en.source.updateParams({});
}

// Filter test that works even without CORS: asks the WMS for a tiny image
function testFilterImage(en, cql) {
  return testGetMap(en, en.sld ? { CQL_FILTER: cql, SLD_BODY: en.sld } : { CQL_FILTER: cql });
}
function testGetMap(en, extra) {
  const p = new URLSearchParams({
    service: 'WMS', version: '1.1.1', request: 'GetMap', layers: en.req, styles: '',
    srs: 'EPSG:4326', bbox: '-180,-90,180,90', width: 8, height: 8,
    format: 'image/png', transparent: 'true', ...extra,
  });
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = `${en.ep.wms}?${p}`;
  });
}

$('filter-apply').addEventListener('click', async () => {
  const en = currentEntry();
  if (!en) return;
  let built;
  try { built = buildCql(); } catch (err) { setStatus(err.message, true); return; }
  if (built) { en.filter = built; dlFilter.value = built; }
  const cql = en.filter.trim();
  if (!cql) {
    setStatus(fField.value ? 'Enter a value to filter by.' : 'Choose a field and enter a value.', true);
    return;
  }
  setStatus('Checking the filter…');
  let n = null;
  try {
    n = await featureCount(en, cql);
  } catch (err) {
    if (!(err instanceof TypeError)) { setStatus(`The server rejected the filter: ${err.message}`, true); return; }
    if (!(await testFilterImage(en, cql))) {
      setStatus('The server rejected the filter. Check the field name (upper and lower case) and use single quotes around text.', true);
      return;
    }
  }
  setMapFilter(en, cql);
  en.layer.setVisible(true);
  syncCheckboxes();
  if (n === 0) setStatus(`No features match: ${cql}`, true);
  else setStatus(n == null ? `Filter applied: ${cql}` : `Filter applied: ${n.toLocaleString('en-US')} features.`);
  if (tableEntry === en) openTable(en);
});

$('filter-clear').addEventListener('click', () => {
  const en = currentEntry();
  if (!en) return;
  en.filter = '';
  dlFilter.value = '';
  fValue.value = '';
  fField.value = '';
  updateOps();
  setMapFilter(en, '');
  setStatus('Filter removed. ' + FILTER_HINT);
  if (tableEntry === en) openTable(en);
});

function syncCheckboxes() {
  list.querySelectorAll('.layer-item input[type=checkbox]').forEach((cb, i) => (cb.checked = entries[i].layer.getVisible()));
}

// ---------- Attribute table ----------
const tablePanel = $('table-panel');
const tableBody = $('table-body');
const mainEl = $('main');
const geojson = new ol.format.GeoJSON();
let tableEntry = null;
let tableRows = [];

async function openTable(en) {
  if (en.raster) { showBanner('This layer is an image: it has no attribute table.'); return; }
  tableEntry = en;
  tablePanel.hidden = false;
  mainEl.classList.add('table-open');
  setPanel(false);
  $('table-title').textContent = en.cfg.title;
  $('table-count').textContent = '';
  tableBody.innerHTML = '<p class="hint pad">Loading…</p>';
  try {
    const p = new URLSearchParams({
      service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName: en.req,
      outputFormat: 'application/json', maxFeatures: CONFIG.maxTableRows, srsName: 'EPSG:4326',
    });
    Object.entries(await filterParams(en, $('table-view').checked)).forEach(([k, v]) => p.set(k, v));
    const text = await (await fetch(`${en.ep.wfs}?${p}`)).text();
    if (text.trim().startsWith('<')) throw new Error(serviceError(text) || 'The WFS did not reply in GeoJSON.');
    const feats = geojson.readFeatures(JSON.parse(text), { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' });
    tableRows = feats.map((f) => {
      const props = f.getProperties();
      delete props[f.getGeometryName()];
      return { f, props };
    });
    renderTable();
  } catch (err) {
    tableRows = [];
    tableBody.innerHTML = `<p class="hint pad">${esc(err instanceof TypeError ? CORS_MSG : err.message)}</p>`;
  }
}

function renderTable() {
  const q = $('table-search').value.trim().toLowerCase();
  const keys = tableRows.length ? Object.keys(tableRows[0].props) : [];
  const shown = tableRows
    .map((r, i) => ({ ...r, i }))
    .filter((r) => !q || Object.values(r.props).some((v) => String(v ?? '').toLowerCase().includes(q)));
  const more = tableRows.length >= CONFIG.maxTableRows ? ` (limit of ${CONFIG.maxTableRows})` : '';
  $('table-count').textContent = `${shown.length} of ${tableRows.length} features${more}`;
  if (!shown.length) {
    tableBody.innerHTML = '<p class="hint pad">No features found.</p>';
    return;
  }
  tableBody.innerHTML = `<table><thead><tr>${keys.map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>${shown
    .map((r) => `<tr data-i="${r.i}" tabindex="0">${keys.map((k) => `<td title="${esc(fmtValue(r.props[k]))}">${esc(fmtValue(r.props[k]))}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

function selectRow(tr) {
  const row = tableRows[Number(tr.dataset.i)];
  if (!row) return;
  tableBody.querySelectorAll('tr.selected').forEach((t) => t.classList.remove('selected'));
  tr.classList.add('selected');
  highlightSource.clear();
  const geom = row.f.getGeometry();
  if (!geom) return;
  highlightSource.addFeature(new ol.Feature(geom.clone()));
  map.getView().fit(geom.getExtent(), {
    padding: [40, 40, tablePanel.offsetHeight + 40, 40],
    maxZoom: 15,
    duration: 400,
  });
}

tableBody.addEventListener('click', (e) => {
  const tr = e.target.closest('tbody tr');
  if (tr) selectRow(tr);
});
tableBody.addEventListener('keydown', (e) => {
  const tr = e.target.closest('tbody tr');
  if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectRow(tr); }
});
$('table-search').addEventListener('input', renderTable);
$('table-view').addEventListener('change', () => tableEntry && openTable(tableEntry));
$('table-refresh').addEventListener('click', () => tableEntry && openTable(tableEntry));
function closeTable() {
  tablePanel.hidden = true;
  mainEl.classList.remove('table-open');
  highlightSource.clear();
  tableEntry = null;
}
$('table-close').addEventListener('click', closeTable);

// ---------- Measuring ----------
let draw = null;
let liveTip = null;
let tips = [];
const fmtNum = (n, d) => n.toLocaleString('en-US', { maximumFractionDigits: d });
function fmtLength(g) {
  const l = ol.sphere.getLength(g);
  return l >= 1000 ? `${fmtNum(l / 1000, 2)} km` : `${fmtNum(l, 0)} m`;
}
function fmtArea(g) {
  const a = ol.sphere.getArea(g);
  if (a >= 1e6) return `${fmtNum(a / 1e6, 2)} km²`;
  if (a >= 1e4) return `${fmtNum(a / 1e4, 2)} ha`;
  return `${fmtNum(a, 0)} m²`;
}
function newTip() {
  const el = document.createElement('div');
  el.className = 'measure-tip';
  const ov = new ol.Overlay({ element: el, offset: [0, -12], positioning: 'bottom-center', stopEvent: false });
  map.addOverlay(ov);
  tips.push(ov);
  return ov;
}
const measureBtns = { LineString: $('measure-line'), Polygon: $('measure-area') };

function stopMeasure() {
  if (draw) {
    draw.abortDrawing();
    map.removeInteraction(draw);
    draw = null;
  }
  if (liveTip) {
    map.removeOverlay(liveTip);
    tips = tips.filter((t) => t !== liveTip);
    liveTip = null;
  }
  Object.values(measureBtns).forEach((b) => b.setAttribute('aria-pressed', 'false'));
  $('measure-hint').hidden = true;
}

function startMeasure(type) {
  const wasActive = measureBtns[type].getAttribute('aria-pressed') === 'true';
  stopMeasure();
  if (wasActive) return;
  closePopup();
  setPanel(false);
  measureBtns[type].setAttribute('aria-pressed', 'true');
  $('measure-hint').hidden = false;
  draw = new ol.interaction.Draw({ source: measureSource, type });
  map.addInteraction(draw);
  let key;
  draw.on('drawstart', (e) => {
    liveTip = newTip();
    const geom = e.feature.getGeometry();
    key = geom.on('change', () => {
      const isArea = type === 'Polygon';
      liveTip.getElement().textContent = isArea ? fmtArea(geom) : fmtLength(geom);
      liveTip.setPosition(isArea ? ol.extent.getCenter(geom.getExtent()) : geom.getLastCoordinate());
    });
  });
  draw.on('drawend', () => {
    ol.Observable.unByKey(key);
    liveTip.getElement().classList.add('done');
    liveTip = null;
  });
}
measureBtns.LineString.addEventListener('click', () => startMeasure('LineString'));
measureBtns.Polygon.addEventListener('click', () => startMeasure('Polygon'));
$('measure-clear').addEventListener('click', () => {
  stopMeasure();
  measureSource.clear();
  tips.forEach((t) => map.removeOverlay(t));
  tips = [];
});

// ---------- Download (WFS GetFeature) ----------
const EXT = { 'SHAPE-ZIP': 'zip', 'application/json': 'geojson', KML: 'kml', csv: 'csv' };

function openUrl(url) {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const dlBtn = $('dl-btn');
dlBtn.addEventListener('click', async () => {
  const en = currentEntry();
  if (!en) { showBanner('No layer available to download.'); return; }
  const format = $('dl-format').value;
  const onlyView = false; // always the whole layer (with the filter, if any)
  const p = new URLSearchParams({ service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName: en.req, outputFormat: format });
  if (format === 'SHAPE-ZIP') p.set('format_options', 'CHARSET:UTF-8'); // keeps accented characters in the .dbf

  dlBtn.disabled = true;
  dlBtn.textContent = 'Preparing file…';
  try {
    Object.entries(await filterParams(en, onlyView)).forEach(([k, v]) => p.set(k, v));
    const url = `${en.ep.wfs}?${p}`;
    let resp;
    try {
      resp = await fetch(url);
    } catch {
      openUrl(url); // without CORS: the browser downloads straight from GeoServer
      return;
    }
    const blob = await resp.blob();
    if (!resp.ok || (blob.type.includes('xml') && blob.size < 50000)) {
      const text = await blob.text();
      if (!resp.ok || /ExceptionReport|ServiceException/.test(text)) throw new Error(serviceError(text) || `erro ${resp.status}`);
    }
    const suffix = (en.filter.trim() ? '_filtered' : '') + (onlyView ? '_area' : '');
    saveBlob(blob, `${splitName(en.cfg.name).name}${suffix}.${EXT[format]}`);
  } catch (err) {
    showBanner(`Could not download: ${err.message}`);
  } finally {
    dlBtn.disabled = false;
    dlBtn.textContent = 'Download data';
  }
});

// ---------- Map image (WMS GetMap) ----------
$('png-btn').addEventListener('click', () => {
  const visible = entries.filter((en) => en.layer.getVisible());
  if (!visible.length) { showBanner('Turn on at least one layer to create the image.'); return; }
  const size = map.getSize();
  const extent = map.getView().calculateExtent(size);
  const groups = new Map(); // one image per server
  visible.forEach((en) => {
    if (!groups.has(en.ep.wms)) groups.set(en.ep.wms, []);
    groups.get(en.ep.wms).push(en);
  });
  for (const [wms, group] of groups) {
    const p = new URLSearchParams({
      service: 'WMS', version: '1.1.1', request: 'GetMap',
      layers: group.map((en) => en.req).join(','),
      styles: '', srs: 'EPSG:3857', bbox: extent.join(','),
      width: Math.round(size[0]), height: Math.round(size[1]),
      format: 'image/png', transparent: 'true',
    });
    const cqls = group.map((en) => en.source.getParams().CQL_FILTER);
    if (cqls.some(Boolean)) p.set('cql_filter', cqls.map((c) => c || 'INCLUDE').join(';'));
    const styled = group.find((en) => en.sld);
    if (styled && group.length === 1) p.set('SLD_BODY', styled.sld);
    openUrl(`${wms}?${p}`);
  }
});

// ---------- Mobile panel and keyboard ----------
const panel = $('panel');
// On phones, the button switches between opening the panel and going back to the map
const panelToggle = $('panel-toggle');
function setPanel(open) {
  panel.classList.toggle('open', open);
  panelToggle.textContent = open ? 'Show map' : 'Layers and download';
  panelToggle.setAttribute('aria-expanded', String(open));
}
panelToggle.setAttribute('aria-controls', 'panel');
panelToggle.setAttribute('aria-expanded', 'false');
panelToggle.addEventListener('click', () => setPanel(!panel.classList.contains('open')));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (draw) stopMeasure();
  else if (!popupEl.hidden) closePopup();
  else if (!tablePanel.hidden) closeTable();
});

// Never let the whole page scroll (the map would slide off screen)
window.addEventListener('scroll', () => { if (window.scrollY || window.scrollX) window.scrollTo(0, 0); });

// ---------- Start ----------
init();
