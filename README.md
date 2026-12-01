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
- Download as Shapefile (.zip), GeoJSON, KML or CSV (whole layer, honoring the filter)
- PNG image of the current map, and a link that keeps the view (zoom and position) in the address

## Current layers

All from the `prodes-mata-atlantica-nb` workspace on TerraBrasilis (Atlantic Forest deforestation monitoring, PRODES):

| Layer | Type |
|---|---|
| `biome_border` – biome boundary | vector |
| `conservation_units_mata_atlantica_biome` – protected areas (lime green outlines) | vector |
| `hydrography` – water bodies (wide rivers, lakes, lagoons, reservoirs) | vector |
| `temporal_mosaic_mata_atlantica` – image mosaic | image |

