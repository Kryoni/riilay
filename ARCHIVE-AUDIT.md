# Archive audit

- 46 original application/archive artifacts inspected. All ZIP/IPA CRC checks passed, and all Windows portable packages could be read as self-extracting archives with their embedded application code.
- The local desktop OAuth configuration JSON, operational account details, private network addresses, machine-specific documentation, caches, reports, saved transfers and hardware report are excluded from the repository snapshot. The actual locally stored client-secret value was searched in candidate source and packaged app content without printing it.
- No match for the known secret, common Google secret/API key, GitHub token or private-key patterns was found in the inspected release contents. Native IPA app and extension signatures contain no embedded provisioning profile or identity-bearing CMS signature.
- The mobile OAuth plist contains only public client identifiers and bundle metadata, with no client secret. For source portability, the machine-specific configuration file was replaced by an example template and ignored.
- All 27 historical IPA executables had their original build account replaced with a generic name in 1,261 path strings. The 25 executables with ad hoc code directories have updated SHA-256 page hashes. The other two remain unsigned. Other archive members are byte-identical after extraction. The replacements were downloaded and verified. Policy pages retain the published developer attribution and product contact.
- Desktop releases contain Electron and Chromium notices; React, scheduler, Lucide/Feather and font notices accompany the archive, with heic-to licensing documented for the newer source dependency. Original licenses remain with components.
- Results cover file structure, archive CRCs, known-pattern checks, and the actual source tree. They cannot establish real Google sign-in, physical iPhone installation, or a complete security review.

The root test suite passes all 79 tests, including the sanitized source fixture when its mobile and root dependencies are available.

## Current source checks

The desktop and web project and the separate Expo preview both returned zero known advisories in npm audit after dependency updates. The lockfiles include explicit overrides for transitive dependencies. Recheck those overrides when upgrading packaging tools. All 79 tests passed, both Vite builds succeeded, and the Expo preview passed type checking and lint. Windows and macOS packaging, native device launches and live sign-in remain unverified.

The archived executables retain their original libraries. Current lockfile results do not apply to those releases. Use historical packages for reference only.
