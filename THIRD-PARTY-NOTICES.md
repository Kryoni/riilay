# Third-party notices

The following notices accompany riilay's historical desktop, web and iOS artifacts.

| Component | License / attribution |
|---|---|
| Electron / Chromium | MIT and multiple upstream licenses. Archived desktop bundles contain Electron's license and Chromium third-party notices. |
| React, React DOM, Scheduler | MIT. See the included exact notice texts. |
| Lucide / Feather | ISC / MIT. See the included notice. |
| Comfortaa, Bricolage Grotesque, Instrument Sans, Google Sans | SIL Open Font License 1.1. Original notices are in `assets/fonts/`, `licensing/`, and platform-specific font and public license directories. |
| ruby-build | MIT. Pinned upstream source archive in `mobile/vendor/` includes its original LICENSE. |
| libheif example image | Test fixture from [libheif v1.23.7](https://github.com/strukturag/libheif/blob/v1.23.7/examples/example.heic), with its existing source attribution in `tools/fixtures/`. |
| heic-to | LGPL-3.0-or-later, used by the newer web/desktop source. This is a dependency of the source snapshot; the audited archived desktop bundles predate that integration. |

Upstream projects: [Electron](https://github.com/electron/electron), [React](https://github.com/facebook/react), [Lucide](https://github.com/lucide-icons/lucide), [heic-to](https://github.com/hoppergee/heic-to), [libheif](https://github.com/strukturag/libheif).

The [Google Sans font notice](https://github.com/google/fonts/blob/main/ofl/googlesans/OFL.txt) is copied into the license directory and web public licenses. The package lock identifies exact dependencies used by the source. Original OS SDK APIs are supplied by the relevant platform. Google sign-in artwork is retained as provided for its authentication UI. The riilay brand art belongs to the project.

The historical browser and iOS bundles are accompanied by these notice texts for the compiled UI. Before publishing a new HEIC-enabled binary, preserve the applicable LGPL/GPL terms and corresponding-source/relinking requirements for that build.

## Current source dependencies

The [dependency inventory](DEPENDENCIES.md) lists exact versions and license identifiers from both lockfiles, including optional platform packages and development tools. It does not describe the exact contents of older binary builds.

- The heic-to 1.6.7 package includes HEIF decoding code. See its [package source](https://registry.npmjs.org/heic-to/-/heic-to-1.6.7.tgz), [upstream project](https://github.com/hoppergee/heic-to), [LGPL text](licensing/HEIC-to-LGPL-3.0.txt) and [GPL text](licensing/GPL-3.0.txt). Before shipping a new bundle, verify corresponding decoder source, build instructions and the ability to replace or relink the library.
- Sharp platform packages include libvips under LGPL terms. The Expo preview uses Lightning CSS under MPL 2.0. Preserve upstream notices when distributing those components.
