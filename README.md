# Cartology

> [!WARNING]
> **Work in progress.** Features, settings and saved presets may change or break between versions.

An interactive map for exporting print-resolution posters styled after 19th-century engraved maps. The style is modelled on the 1875 [*Map of Boston*](https://digitalcollections.nypl.org/items/9633a260-88d4-0134-3429-00505686a51c?canvasIndex=0) in the New York Public Library's Digital Collections: its sepia palette, engraved shoreline rings and spaced serif lettering are recreated by the Boston 1875 template. The copy used for reference is stored, at a higher resolution, as `reference-map.jpg`.

![Cartology showing Boston in the Ink Trace template, with the settings panel on the left](docs/screenshot.jpg)

## Setup

```bash
npm install
npm run dev
```

## Use

Type into the search box at the top of the panel, framing the location by dragging and zooming the map. Switch between plain OpenFreeMap styling, the styled map and an export preview with the three tabs below the search box. Pick a template to restyle the map while keeping place, size and title. Set size, layout and text in the Poster sections, then furthermore work from the bottom layer up through paper, water, land, buildings, roads, borders and labels in the Style sections. Save settings as a browser preset or a JSON file, and export the full-size poster as a PNG, JPEG or PDF.

## Attribution

The style is based on the 1875 [*Map of Boston*](https://digitalcollections.nypl.org/items/9633a260-88d4-0134-3429-00505686a51c) in the New York Public Library Digital Collections.

Map data comes from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors and is served by [OpenFreeMap](https://openfreemap.org).

Place search uses [Nominatim](https://nominatim.org), which also draws on OpenStreetMap data.

This project was built with the help of [Claude Code](https://code.claude.com).
