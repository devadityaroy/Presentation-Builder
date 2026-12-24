# Studio visual system

Manrope Variable handles navigation, body and controls. Instrument Serif supplies display contrast. Spacing follows an 8 px rhythm with 4 px optical adjustments. Use 8 px for compact control gaps, 16 px for panels, 24 px for gallery gaps and 32 px for section spacing.

The light canvas uses #FAF9F6, white panels and #201F1C text. Dark mode uses #171717, #232323 and #FBFAF6. The action color is #ED5024. Cards and menus use subtle layered shadows. Focus rings and selected-slide outlines remain visible. Custom theme contrast should be checked after editing.

The JSON library is in frontend/src/themes.json. Each record carries a name, category, display title, photo key, arrangement, paper, text, accent, font and chart palette. Switching the active settings.style changes all slide renderers. Deck-level changes reset chart color overrides. Imported Office themes can be restored in Design. Narrow screens move thumbnails to a horizontal rail and controls below the canvas.

Images are bundled from Unsplash. The image key and ID pairs in Photos.txt correspond to https://images.unsplash.com/photo-ID?w=1200&q=83. License information is at https://unsplash.com/license. The fonts are bundled from Fontsource.
