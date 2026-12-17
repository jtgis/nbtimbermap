# nbtimbermap

Timber volume, species mix and stand averages for any New Brunswick property, from the province's forest inventory, on one interactive map.

**Live:** [timber.nbapps.ca](https://timber.nbapps.ca) · **Source:** [github.com/jtgis/nbtimbermap](https://github.com/jtgis/nbtimbermap) · Part of [nbapps.ca](https://nbapps.ca)

> **Disclaimer:** This is an unofficial community project. Volumes are estimates from public provincial data, not a timber cruise or a valuation. Property details come from Service New Brunswick and may be out of date.

---

## Features

- **Pick a parcel**: tap any property, or search by PAN or civic location.
- **Draw an area**: outline a woodlot, cut block or part of a lot yourself.
- **Area breakdown**: total, forested, wetland and non-forest area in hectares and acres.
- **Property details**: PAN, location, description, taxing authority, assessment, tax levy and last sale.
- **Merchantable volume**: total net merchantable volume in m³ and cords, per hectare and per acre, for the whole parcel and for its forested part.
- **Volume by species**: each stand's volume split by its inventory species mix.
- **Stand averages**: basal area, merchantable basal area, Lorey's height, height of the thickest 100 trees and quadratic mean diameters.
- **Layers**: forest stands with species labels, wetlands, non-forest areas, LiDAR elevation, surface model, hillshade, slope, canopy height and depth to water table.
- **PDF export**: the map and the full report on letter-size pages.
- **Place names and basemaps**: the NB boundary, city and town labels, Esri World Imagery (default) or OpenStreetMap.

## Data sources

| Source | Provider | What it provides |
|--------|----------|------------------|
| [GeoNB PAN parcels](https://geonb.snb.ca/arcgis/rest/services/GeoNB_SNB_Pan/MapServer) | Service New Brunswick | Property parcels and assessment data |
| [Forest inventory, regions 1–2](https://services1.arcgis.com/FL5mK6SaHgaNtxWY/arcgis/rest/services/Forestry_R_1_2_gdb/FeatureServer/0), [3–5](https://services1.arcgis.com/FL5mK6SaHgaNtxWY/arcgis/rest/services/Forestry_R_3_4_5_gdb/FeatureServer/0), [6–7](https://services1.arcgis.com/FL5mK6SaHgaNtxWY/arcgis/rest/services/Forest_R6_7/FeatureServer/0) | GNB Natural Resources and Energy Development (ArcGIS Online) | Forest stands and species mix |
| [Enhanced Forest Inventory](https://gis-erd-der.gnb.ca/server/rest/services/Enhanced_Forest_Inventory) | GNB Natural Resources and Energy Development | Net merchantable volume, basal area, heights and diameters (20 m rasters) |
| [Wetlands](https://gis-erd-der.gnb.ca/server/rest/services/OpenData/Wetland/FeatureServer/0) and [Non-forest](https://gis-erd-der.gnb.ca/server/rest/services/OpenData/Non_Forest/FeatureServer/0) | GNB Natural Resources and Energy Development | Wetland and non-forested Crown land areas |
| [Canopy height](https://gis-erd-der.gnb.ca/server/rest/services/LidarProducts/CanopyHeightModel/ImageServer) and [depth to water](https://gis-erd-der.gnb.ca/server/rest/services/DepthToWaterTable/DepthToWaterTable/ImageServer) | GNB Natural Resources and Energy Development | LiDAR canopy height and depth to water table |
| [GeoNB elevation](https://geonb.snb.ca/image/rest/services/Elevation) | GeoNB | LiDAR elevation, surface model, hillshade and slope |
| [Canada Province Boundary](https://services6.arcgis.com/MgHatnn8VBHh0mIt/ArcGIS/rest/services/Canada_Province_Boundary/FeatureServer) | ArcGIS Online | New Brunswick boundary |
| [Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) | Esri | Satellite basemap |
| [OpenStreetMap](https://www.openstreetmap.org/) | OpenStreetMap contributors | Street basemap |

All data stays the property of its providers and is used under their terms.

## How it works

A static page on GitHub Pages with no server and no build step. When you pick a parcel or draw an area, the browser asks each government service directly for what lies inside it and works out the report:

1. **Area.** Forest stands, wetlands and non-forest polygons are clipped to the area with Turf. Each polygon is cut away from the ones before it, so overlaps are counted once.
2. **Volume.** For each stand piece, the ArcGIS `computeStatisticsHistograms` operation returns the mean Enhanced Forest Inventory net merchantable volume (m³/ha). The piece is first shrunk by 10 m, half a 20 m pixel, so edge pixels that lie mostly outside don't pull the mean; very small pieces use the whole piece instead, and pieces with no pixels fall back to the stand's inventory volume (`L1VOL`). Mean × piece area gives the volume.
3. **Species.** Each piece's volume is split by its stand's layer-1 species percentages (`L1S1–5`, `L1PR1–5`).
4. **Cords.** A cord is 128 ft³ of stacked wood, bark and air (3.6246 m³). EFI volume is solid wood, so it is converted with the stacked-to-solid factors in the Nova Scotia Scaling Manual: 1.60 for softwood and 1.75 for hardwood. That is about 0.44 cords per solid m³ of softwood and 0.48 for hardwood.
5. **Stand averages.** The other EFI rasters are averaged over the forested part of the area.

Built with:

- **[Leaflet 1.9.4](https://leafletjs.com/)** and **[Leaflet.draw 1.0.4](https://github.com/Leaflet/Leaflet.draw)**: the map and area drawing.
- **[Esri Leaflet 3.0](https://esri.github.io/esri-leaflet/)**: ArcGIS queries and layers.
- **[Turf 6.5](https://turfjs.org/)**: clipping and areas.
- **[jsPDF 2.5](https://github.com/parallax/jsPDF)** and **[html2canvas 1.4](https://html2canvas.hertzen.com/)**: PDF export.
- **Vanilla JavaScript**: each file is a plain script that exposes one global (`TimberMap`, `TimberAnalysis`, ...), so the page also works when opened straight from disk.

## Project structure

```
├── index.html          # page markup
├── favicon.svg         # tab icon (matches the nbapps.ca logo)
├── css/style.css       # the whole theme (shared nbapps.ca look)
└── js/
    ├── config.js       # service addresses, unit factors, species names
    ├── utils.js        # shared helpers
    ├── analysis.js     # area, volume and stand calculations
    ├── map.js          # Leaflet map, overlays, place labels, drawing
    ├── search.js       # PAN and location search
    ├── report.js       # report panel and PDF export
    └── app.js          # start-up and UI wiring
```

## Running locally

Open `index.html` in a current browser, or serve the folder:

```bash
python3 -m http.server 8000    # then open http://localhost:8000
```

All data is fetched from public APIs at runtime, so you need an internet connection. Works in current Chrome, Firefox, Edge and Safari.

## Acknowledgements

- **Government of New Brunswick**, for publishing its forest inventory, Enhanced Forest Inventory and LiDAR data.
- **Service New Brunswick**, for the property parcel data on GeoNB.
- **[NB Fire Map](https://fire.nbapps.ca)** and **[nbfloodmap](https://flood.nbapps.ca)**, for the interface design and the place-name data.
- **Leaflet, Esri, Turf and jsPDF**, for the open-source libraries.
- **OpenStreetMap contributors**, for the street map.

## License

[MIT](LICENSE). The data belongs to its providers and is subject to their terms.
