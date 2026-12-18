# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primarily the author, making print posters of places they care about; secondarily friends who should be able to pick the tool up and make a poster without a walkthrough. Users work on a desktop browser, searching a place, framing it, styling the map and exporting a print-resolution PNG, JPEG or PDF.

## Product Purpose

An interactive map styled after 19th-century engraved maps that exports print-resolution posters as PNG, JPEG or PDF. Success is a poster worth printing and hanging, reached by adjusting a handful of controls rather than fighting the interface.

## Positioning

The look is modelled on the 1875 *Map of Boston* (NYPL Digital Collections): sepia palettes, engraved shoreline rings around water, engraved area patterns and spaced serif lettering, generated live from OpenStreetMap data rather than a fixed image.

## Operating Context

Search a place, pick a view (Original, Styled, Preview), set poster size, margins, border, title and credits, then style the map from the bottom layer up: background colour and paper grain, water with shoreline rings and streams, land areas, buildings, roads, borders, labels. Built-in templates (Boston 1875, Admiralty Chart, Blueprint, Hand-tinted Atlas, Ink Trace) restyle the map while keeping place, size and title, and an Upload tile loads a custom template from a JSON file. Presets save to the browser or download as JSON. Export renders the full print size, e.g. 18×24 in at 300 DPI.

## Capabilities and Constraints

- Vite + TypeScript, no UI framework; the panel is built declaratively in `src/ui.ts` from section definitions in `src/main.ts`.
- MapLibre GL with OpenFreeMap vector tiles; no API key.
- Every control has a per-setting reset and every section a reset; this behaviour stays.
- The control set is large (80+ settings, many nested per layer); a redesign reorganises it but does not drop capabilities.
- Export size per side is capped at the GPU limit (16384 px on Apple Silicon).
- Adding a Google Font only works under `npm run dev`.

## Brand Commitments

Name shown in the app and used for the repository: "Cartology". Whether the interface chrome itself carries the period look or stays neutral is an open decision being explored in mockups.

## Evidence on Hand

Reference scans `old_map_boston.jpg` and `reference.jpg`; the built-in templates in `src/templates.ts`. Default credits follow OpenStreetMap (ODbL), OpenMapTiles and OpenFreeMap attribution guidelines and must stay accurate.

## Product Principles

- The poster is the subject; the interface serves it and never competes with it.
- A friend should reach a good poster through templates and a few obvious controls; deep layer controls stay available without crowding the first view.
- What you see in Preview is exactly what exports.
- Every change is reversible at a glance.
