# Fonts

`rubik-latin.woff2`: Rubik, Latin subset, variable weight 400–900, as served by
Google Fonts. Copyright The Rubik Project Authors, licensed under the SIL Open
Font License 1.1 (https://openfontlicense.org). The video lettering uses it.

`bouncereel-sans-latin.woff2`, `bouncereel-sans-latin-ext.woff2`: BounceReel Sans, the
site's own lettering, a Modified Version of Mona Sans 2.000 (Copyright 2022 The Mona Sans
Project Authors, https://github.com/github/mona-sans), licensed under the SIL Open Font
License 1.1: `bouncereel-sans-OFL.txt` beside them. Made from the Latin and Latin Extended
files Google Fonts serves, instanced to width 100–125 % and weight 400–900 with fontTools'
`varLib.instancer` (98 KB to 68.5 KB for Latin), and renamed, because the licence reserves
the name "Mona" for the original. The Latin Extended file is only fetched when a page uses
one of its letters (`unicode-range`).
