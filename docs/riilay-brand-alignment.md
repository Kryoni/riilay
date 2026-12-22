# Brand alignment update — October 14, 2026

The desktop/sidebar leading mark now uses the supplied regular squiggle SVG, ink for light mode and white for dark mode. The app icon and Google consent-screen icon retain their existing square artwork.

Settings retains "PERSONAL SPACE" and "Your riilay Connection", with an 8px gap above the title. The Windows title also uses "Your riilay Connection".

The sign-in icon was 58px inside a 54px grid container. The oversized intrinsic grid track shifted its painted center relative to the centered name. The container is now exactly 58px and uses flex centering. Browser and live checks compare the actual icon image and wordmark centers, within half a pixel.

Published to the existing Cloudflare website and installed as Windows version 0.1.7. Browser and desktop UI checks passed; accounts, cached history, Drive IDs and permissions remain unchanged.
