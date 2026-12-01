# WebGIS – Project 1

*Versão em português: veja a pasta `webgis-pt`.*

Interactive map with public data from TerraBrasilis (INPE, Brazil's National Institute for Space Research), served by GeoServer over WMS (map) and WFS (table and download).

## Features

- Layers with on/off switch, opacity, legend, feature count and description
- Basemap: Esri World Street Map, Esri World Imagery or none
- Click on the map to see the feature attributes
- Attribute table with search, visible-area clip and zoom to the clicked feature
- Guided attribute filter (field, condition and value, with suggestions) or a hand-written CQL expression, applied to the map, the table and the download
- Date picker for image layers with several dates
- Distance and area measurement
- Download as Shapefile (.zip), GeoJSON, KML, CSV or GML — whole layer or visible area only
- PNG image of the current map, and a link that keeps the view (zoom and position) in the address

## Current layers

All from the `prodes-mata-atlantica-nb` workspace on TerraBrasilis (Atlantic Forest deforestation monitoring, PRODES):

| Layer | Type |
|---|---|
| `biome_border` – biome boundary | vector |
| `conservation_units_mata_atlantica_biome` – protected areas | vector |
| `hydrography` – hydrography | vector |
| `temporal_mosaic_mata_atlantica` – image mosaic | image |

Layer titles are in English, but field names and values come from INPE in Portuguese.

## Adding or removing layers

Edit the `layers` list at the top of `app.js`. Each layer is a block like this:

```js
{
  server: 'terrabrasilis',
  name: 'prodes-mata-atlantica-nb:biome_border',
  url: 'https://terrabrasilis.dpi.inpe.br/geoserver/prodes-mata-atlantica-nb/biome_border/ows',
  title: 'Atlantic Forest biome boundary (INPE)',
  visible: true,
},
```

- `type: 'raster'` marks image layers (no table and no vector download).
- To use another public GeoServer, add its address to `servers`.

The map view always works. The table, feature counts and direct download depend on the external server allowing access from other websites (CORS); if it doesn't, the download opens in a new tab straight from the server.

## Opening the page

Since all data comes from the internet, the page doesn't depend on any GeoServer of your own. It only needs to be opened through a web server (not by double-clicking `index.html`).

**On your computer:** in the folder with the files, run

```
python -m http.server 8000
```

and open `http://localhost:8000`.

**Publishing online (free):** it's just three static files, so any static site hosting works:

- **Netlify Drop** (`app.netlify.com/drop`): drag the folder and get a link.
- **GitHub Pages**: create a repository, upload the three files and turn on *Settings > Pages*.

Always use `https` for hosting: TerraBrasilis and Esri use it too, so nothing gets blocked.
