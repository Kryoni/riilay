# Riilay transparent logos (for the app UI)

Everything here has a **transparent background** and is **trimmed tight** (only about 4% breathing room), so it lines up cleanly in the top-left of the app.

| Folder | What it is |
|---|---|
| `mark/` | The two i's with the zigzag, square, sizes 32, 48, 64, 96, 128, 256, 512 px. Use this instead of the old arrows icon (about 28 to 32 px in the sidebar, so use the 64 or 96 file for sharp @2x and @3x screens). |
| `wordmark/` | The word `riilay` only, by height (24 to 128 px). |
| `logo/` | The word with the zigzag joining the two i's, by height (24 to 128 px). |
| `svg/` | Vector versions that take the page's text color (see below). Best choice for the app. |

## Color names in the file names
| Name | Use on |
|---|---|
| `ink` | Light or peach backgrounds (all black) |
| `ink-orange` | Light backgrounds, black with an **orange zigzag** |
| `white` | Dark backgrounds or orange backgrounds (all white) |
| `white-peach` | Dark backgrounds, white with a soft orange zigzag |
| `orange` | Anywhere you want it all orange |

## The SVGs adapt to light and dark mode automatically
The `*-currentcolor.svg` files use `currentColor` for the letters, so they take whatever text color the element has. The zigzag uses the CSS variable `--riilay-accent` (orange by default). The `-mono` files make everything one color.

```html
<!-- inline the SVG in the page so the colors work -->
<span class="brand-logo"> ...contents of riilay-mark-currentcolor.svg... </span>
```
```css
.brand-logo { width: 30px; height: 30px; color: var(--ink); --riilay-accent: #c15f3c; }
@media (prefers-color-scheme: dark) { .brand-logo { color: #faf9f5; --riilay-accent: #e8896a; } }
```
`currentColor` and CSS variables only work when the SVG is **inlined** in the HTML. If you load it with an `<img>` tag it shows black, so use the PNGs there instead.
