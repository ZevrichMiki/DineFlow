# Bundled demonstration assets

The 54 baseline menu products each have an individual photograph generated with the built-in image_gen tool on 2 December 2026. These illustrate the fictional menu; they are not photographs of a real restaurant's prepared food. Each prompt specifies the food, visible ingredients and serving counts. Combo photos show the included default iced tea; their descriptions explain that customers choose the drink.

The selected assets are in `client/public/assets/products/`: one 960px WebP and 640px/320px variants for each product (162 files, approximately 4.22 MB total). Resizing and WebP encoding preserve the full generated composition. Product cards and customization previews use `object-fit: contain` to show the complete serving. Responsive sources, lazy loading and an eager welcome image keep the menu usable across screens.

The exact shared prompt and 54 individual subjects are recorded in [product-image-prompts.json](assets/product-image-prompts.json). [product-image-manifest.json](assets/product-image-manifest.json) records variant sizes and SHA-256 checksums. Raw PNG copies remain in ignored `work/menu-images/raw/`; the original generated files are retained. `scripts/import-product-images.mjs` imports a private JSON mapping of product slugs to local source paths from stdin and produces the public derivatives and manifest.

A project-authored SVG burger illustration provides a local failure fallback. The previous category JPEGs remain bundled for historical order snapshots and older fallback references.

The photographs are covered by the [Unsplash license](https://unsplash.com/license), which permits downloading and using these images, including commercial use, without mandatory attribution. They are not used to replicate an image service. Source image identifiers are preserved here for traceability:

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
