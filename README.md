# EarthNova

Type with **EarthNova**, a font made from real buildings and lakes photographed from above.

**https://sven-vh.github.io/EarthNova/**

![The words Earth Nova spelled with buildings and lakes seen from above](site/og.jpg)

- Type right on the page. Repeated letters use different places, and you can swap any letter for another one.
- Show the real surroundings of every letter.
- Save as PNG (also with a transparent background), JPG or SVG, in square, wide, story or text-sized shapes.
- Share a link that opens your exact picture. The text stays in the part of the link after `#`, so it is never sent to a server.

## The font

EarthNova is made by **Mathnova**: [I Made Earth's Official Font](https://www.youtube.com/watch?v=ZS0EjSedkF0). The font file is a free download in the video's description. This is a fan-made page, not run by Mathnova.

The font only has the letters A to Z, with 67 places in total.

## How it works

Plain HTML, CSS and JavaScript, with no build step or dependencies. Chrome only shows a simplified version of the font, so the site draws the letters itself from the aerial photos and outlines stored inside the font file. `tools/extract.mjs` takes them out:

```
node tools/extract.mjs path/to/EarthNova-Regular.ttf
```

It needs Node and ffmpeg (for the small previews). To run the site locally:

```
npx serve site
```

Every push to `main` publishes `site/` to GitHub Pages.

## Credits

Site made by [Sven van Huessen](https://www.svenvh.nl/).

Letter outlines: Microsoft Building Footprints and OpenStreetMap contributors via Overture Maps (ODbL).

Imagery: Beeldmateriaal Nederland / PDOK, CC BY 4.0; Contains modified Copernicus Sentinel data; Datenquelle: basemap.at, CC BY 4.0; Digitaal Vlaanderen orthofoto, Modellicentie Gratis Hergebruik; GUGiK Geoportal ortofotomapa; Geobasis NRW, dl-de/zero-2.0; IGN BD ORTHO, Licence Ouverte Etalab 2.0; Maa-amet ortofoto, CC BY 4.0; NAIP imagery, USDA (public domain); PNOA cedido por © Instituto Geográfico Nacional, CC BY 4.0; © swisstopo, SWISSIMAGE; ČÚZK ortofoto, CC BY 4.0; 出典：国土地理院 (GSI Japan).

Interface font: [National Park](https://nationalparktypeface.com/), SIL Open Font License.
