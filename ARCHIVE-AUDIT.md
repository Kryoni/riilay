# Archive audit

- 46 original application/archive artifacts inspected. All ZIP/IPA CRC checks passed, and all Windows portable packages could be read as self-extracting archives with their embedded application code.
- The local desktop OAuth configuration JSON, operational account details, private network addresses, machine-specific documentation, caches, reports, saved transfers and hardware report are excluded from the repository snapshot. The actual locally stored client-secret value was searched in candidate source and packaged app content without printing it.
- No match for the known secret, common Google secret/API key, GitHub token or private-key patterns was found in the inspected release contents. Native IPA app and extension signatures contain no embedded provisioning profile or identity-bearing CMS signature.
- The mobile OAuth plist contains only public client identifiers and bundle metadata, with no client secret. For source portability, the machine-specific configuration file was replaced by an example template and ignored.
- Historical IPA Mach-O debug strings contain the original build user's home-directory name. The files are retained bit-for-bit as private archival builds, with no signing certificate or personal transfer data identified. The public product support contact in policy pages is retained. Current source documentation and a test fixture generalize private paths; the latest Xcode source archive removes a local IP from README only.
- Desktop releases contain Electron and Chromium notices; React, scheduler, Lucide/Feather and font notices accompany the archive, with heic-to licensing documented for the newer source dependency. Original licenses remain with components.
- Results cover file structure, archive CRCs, known-pattern checks, and the actual source tree. They cannot establish real Google sign-in, physical iPhone installation, or a complete security review.

The root test suite passes all 79 tests, including the sanitized source fixture when its mobile and root dependencies are available.
