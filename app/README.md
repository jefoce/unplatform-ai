# App assets

Copies from the Unplatform AI app repo at `../VideoGen`.
Nothing here is edited by hand.

## Sources

- `hero/poster-1x.avif`, `hero/poster-1x.webp`, `hero/poster-2x.avif`,
  `hero/poster-2x.webp`: the snowboard frame from `../examples/video_2.png`,
  640 and 1280 px wide, for the Demo 1 row.
- `hero/poster-cabin-1x.avif`, `hero/poster-cabin-1x.webp`,
  `hero/poster-cabin-2x.avif`, `hero/poster-cabin-2x.webp`: the cabin frame
  from `../examples/video_1.png`, same widths, for the Demo 2 row.
- `hero/ref-image-1.*`, `hero/ref-image-2.*`: 48 and 96px square copies of
  `video_1` (the man) and `video_ref_1` (the slope), used as reference thumbs.
- `icon/`: the supplied `examples/app-icon.png` as is, plus the 1024 source and
  the sizes below.

Both poster pairs come from one encode, resized by width and saved twice:
`avif({quality: 60, effort: 6})` and `webp({quality: 82, effort: 6})`.
`node src/scripts/make-flow-results.ts` writes them together with the flow
results. The AVIF caps are 40 KB at 1x and 180 KB at 2x, both met at that
quality (measured: 32.4 KB and 71.9 KB for the snowboard, 22.2 KB and 47.5 KB
for the cabin).

## App icon

`examples/app-icon.png` is a 1024x1024 transparent PNG, so the icon needs no
matte keying. The sizes in `icon/` come from one one-off encode:

```bash
node -e "const s=require('sharp'),f='public/app/icon/app-icon.png';(async()=>{await s(f).resize(180,180).avif({quality:60,effort:9}).toFile('public/app/icon/icon-180.avif');await s(f).resize(180,180).webp({quality:82,alphaQuality:100}).toFile('public/app/icon/icon-180.webp');await s(f).resize(180,180).png().toFile('public/app/icon/icon.png');await s(f).resize(32,32).png().toFile('public/app/icon/favicon-32.png')})()"
```

- `app-icon.png`: 1024x1024, the supplied file as is.
- `icon-180.avif`, `icon-180.webp`: 180x180 for the hero mark.
- `icon.png`: 180x180 PNG, the apple-touch icon and the hero mask.
- `favicon-32.png`: 32x32 PNG, the browser icon.
