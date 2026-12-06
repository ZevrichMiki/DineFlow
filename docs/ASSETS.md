# Bundled food photographs

The 54 baseline products use real camera photographs from 54 independently reviewed sources, with a different original for every product. No generated food images remain in the current menu assets. The complete catalog, prices, recipes and serving descriptions are preserved. As selected by the project owner, combo and family-meal images show a main dish; the product description lists the complete contents and quantities.

Photographs are references for the corresponding dishes. Original camera photographs can show a serving, garnish or presentation that differs from the fictional DineFlow recipe. The original photographers and source titles are identified rather than presented as photographs commissioned by DineFlow.

## Sources and attribution

[product-photo-sources.json](assets/product-photo-sources.json) records each photograph's original page, downloadable file, author, license, capture-date information and SHA-256 checksum. Sources are reviewed Pexels camera photographs, Wikimedia Commons camera photographs and a Flickr photograph indexed by Openverse. The Flickr licenses were also verified on the original photographer pages. The original source photography and the selected menu derivatives were visually reviewed. Source IDs and original SHA-256 values must be unique across all 54 products; the importer rejects duplicate originals and cropped variants. Twenty-two product photo assignments changed in the 6 December update, including the former shared burger, chicken, pasta and nugget photos.

The ordering screens have no photo-credit page or links. Old `/photo-credits` bookmarks redirect to the menu. Required creator, source, license and modification notices remain embedded in the XMP metadata of every WebP and bundled in `client/public/assets/image-notices.txt`, served at `/assets/image-notices.txt`. Image responses link to that notice file through the HTTP `Link` header. The images retain their individual Pexels, CC BY, CC BY-SA or CC0 licenses; ShareAlike image files retain their source license. The full downloaded source frame and original aspect ratio are retained. Only orientation correction, proportional resizing, WebP encoding and embedded license metadata are applied. Images are encoded at quality 81, falling back to 76 or 71 only when needed to keep each asset below 160 KB. No crop, zoom, recoloring or generated content is used. Photographer credits and source links do not imply endorsement. See the [Pexels license](https://www.pexels.com/license/), [Creative Commons attribution terms](https://creativecommons.org/licenses/by/2.0/) and [ShareAlike terms](https://creativecommons.org/licenses/by-sa/4.0/).

## Bundled files

The files are in `client/public/assets/products/`: three WebP files for each of the 54 products, for 162 files totaling 6,511,474 bytes. The regular widths are 320, 640 and 960px. The real ube-cone source is 640px wide, so its largest two files stay at 640px rather than being enlarged. Existing product image paths remain stable. Responsive image descriptors use the encoded widths from `client/src/data/product-image-widths.json`. Product cards use a padded 4:3 frame with more height for portrait photographs. Every food-image surface uses `object-fit: contain`; welcome/menu banners no longer zoom or rotate photographs. Product dialogs show a large full-width image on mobile.

[product-image-manifest.json](assets/product-image-manifest.json) records the selected source and checksums for every menu asset. The menu source catalog and inventory data are unchanged by this photo replacement. The previous generated-image prompt file has been removed from the current project.

Original downloaded photographs are cached under ignored `work/real-product-photos/originals/`. Run `node scripts/import-product-images.mjs` to rebuild the assets from the reviewed source plan. On a checkout without originals, `node scripts/import-product-images.mjs --download` fetches the recorded licensed photos and checks each checksum before importing. If a remote file changes, the importer stops for a new visual and license review. Normal app builds use the already bundled files and make no image-provider requests.

## Legacy assets

The original category JPEGs remain for earlier order snapshots and fallback references. A project-authored SVG provides a local image-loading fallback.

The legacy category photographs are covered by the [Unsplash license](https://unsplash.com/license), which permits downloading and using these images, including commercial use, without mandatory attribution. They are not used to replicate an image service. Source image identifiers are preserved here for traceability:

| Local asset | Original image                                               |
| ----------- | ------------------------------------------------------------ |
| burger.jpg  | https://images.unsplash.com/photo-1568901346375-23c9450c58cd |
| chicken.jpg | https://images.unsplash.com/photo-1626645738196-c2a7c87a8f58 |
| rice.jpg    | https://images.unsplash.com/photo-1512058564366-18510be2db19 |
| pasta.jpg   | https://images.unsplash.com/photo-1473093295043-cdd812d0e601 |
| fries.jpg   | https://images.unsplash.com/photo-1573080496219-bb080dd4f877 |
| drink.jpg   | https://images.unsplash.com/photo-1556679343-c7306c1976bc    |
| dessert.jpg | https://images.unsplash.com/photo-1563805042-7684c019e1cb    |

Inter is by the Inter Project Authors, distributed under the [SIL Open Font License 1.1](https://github.com/rsms/inter/blob/master/LICENSE.txt). The font binary and its complete license are bundled in `client/public/assets/`. Lucide icons are provided by the Lucide React npm package under its package license. The DineFlow wordmark/icon composition and fallback SVG were created for this fictional demonstration.
