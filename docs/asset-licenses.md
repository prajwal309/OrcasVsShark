# Asset and dependency provenance

The Tiger and Goat medallions in `components/board/themed-piece.tsx` and woodland scene in `components/board/forest-background.tsx` are original SVG illustrations drawn for this project without reference images, external assets or traced compositions. Project licensing is pending the owner's decision.

The Cape Cod coastal background in `components/board/cape-cod-background.tsx` is original SVG artwork created for this project, with no external images, traced maps, or fonts. Project licensing is pending the owner's decision. It depicts a stylized coastline rather than a geographic survey.

| Item                                       | Origin                                                                                         | License/status                                         |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Deep Ocean background                      | `public/backgrounds/deep-ocean-v2.webp`, generated with ImageGen for the project               | Project license pending owner decision                 |
| Orca piece art                             | `public/icons/orca.webp`, ImageGen edit of the owner-supplied Orca artwork                     | Project license pending owner decision                 |
| Shark piece art                            | `public/icons/shark.png`, `public/icons/shark.webp`, supplied by the project owner             | Project license pending owner decision                 |
| Board geometry, surfaces, decorative marks | Original SVG/CSS; traditional topology independently reconstructed                             | Project license pending owner decision                 |
| Move/capture sounds                        | Original sine-wave synthesis using Web Audio                                                   | Project license pending owner decision                 |
| Typography                                 | Browser/system Arial, Helvetica, Georgia, Times New Roman fallbacks; no font files distributed | System-provided fonts                                  |
| Interface symbols                          | Unicode characters rendered by system fonts                                                    | No bundled artwork                                     |
| App bootstrap                              | Official create-next-app 16.3.5, configuration only                                            | MIT; upstream package license retained in dependencies |
| Runtime and development libraries          | npm packages listed in package-lock.json                                                       | Their respective upstream licenses; no ownership claim |

`public/` is fresh and contains only project-authored assets. No old-repository assets or external images/audio are present. Product source and artwork have no granted redistribution license until the owner selects one. See `LICENSE`.

### Lucide navigation icons

The Puzzle and Git Branch icons come from [Lucide](https://lucide.dev/).

ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.
THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
