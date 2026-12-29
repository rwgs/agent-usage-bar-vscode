# Changelog

Notable changes to Agent Usage Bar. Release Please builds this file from the [commit subjects](.github/commit-instructions.md) that land on `main`, and the versions follow [semantic versioning](https://semver.org/spec/v2.0.0.html).

## [0.6.0](https://github.com/rwgs/agent-usage-bar-vscode/compare/v0.5.4...v0.6.0) (2026-12-29)


### Added

* **antigravity:** leave the group name out while every group stands equal ([5a7b217](https://github.com/rwgs/agent-usage-bar-vscode/commit/5a7b2178deb2ced0655bba326410909aa70b03a8))
* **antigravity:** let the status bar show one chosen model group ([f65e8d5](https://github.com/rwgs/agent-usage-bar-vscode/commit/f65e8d55069c4669bd5938cb3b59b19da9d91fb0))
* **antigravity:** show Antigravity usage in the status bar ([c691201](https://github.com/rwgs/agent-usage-bar-vscode/commit/c691201e925ec81b98fddaa9a4c6718104ee1a18))
* **antigravity:** show daily activity for Antigravity ([b81deba](https://github.com/rwgs/agent-usage-bar-vscode/commit/b81deba57375a9de79322e581d3ed506c350c0d8))
* **assets:** add new icon asset for improved UI ([780737d](https://github.com/rwgs/agent-usage-bar-vscode/commit/780737d563524c3efaa6b71cff76b155f86262ac))
* **assets:** add WOFF font file and fontello configuration ([352d7b8](https://github.com/rwgs/agent-usage-bar-vscode/commit/352d7b81af3bacf3206990e5c51f097ff548ca86))
* **audit:** enhance bundle security checks for absolute paths ([8cbd3ce](https://github.com/rwgs/agent-usage-bar-vscode/commit/8cbd3ce0fcf3add6d69dced2036251fa96c7749e))
* **claude:** implement credential management for Claude Code ([1623d3a](https://github.com/rwgs/agent-usage-bar-vscode/commit/1623d3abc230a54ff42f30baadd3749f0eff1b11))
* **claude:** show banked limit resets in the tooltip ([4badc2f](https://github.com/rwgs/agent-usage-bar-vscode/commit/4badc2fde32b742adfeb00f9cef1621d220af362))
* **claude:** show Claude Code's own reading while the usage service fails ([3d4b59a](https://github.com/rwgs/agent-usage-bar-vscode/commit/3d4b59ab37af838441e05e7c12402d238ef5dc96))
* **claude:** show per-model weekly limits as their own windows ([34aaadf](https://github.com/rwgs/agent-usage-bar-vscode/commit/34aaadf35814a86c2d5a779bbccc17a67a491d70))
* **codex:** keep session logs closed while the history strip is off ([96e878d](https://github.com/rwgs/agent-usage-bar-vscode/commit/96e878dc3b6ec3fe7224b1677d72a95c6f4e5bed))
* **codex:** show the limits Codex last logged while it cannot be read ([767651f](https://github.com/rwgs/agent-usage-bar-vscode/commit/767651fdd51f803b5a6a6fb9e3f532df24921c99))
* **codex:** show when the soonest reset credit expires ([df02e6b](https://github.com/rwgs/agent-usage-bar-vscode/commit/df02e6b8e6c5f07d12afc6b38f84584cc6a911a4))
* **config:** add .gitattributes for line endings and binary files ([5731e25](https://github.com/rwgs/agent-usage-bar-vscode/commit/5731e2500c4b5acbd5ad6d109446dd181c7fe7b1))
* **config:** add extension manifest and project setup ([38af828](https://github.com/rwgs/agent-usage-bar-vscode/commit/38af8283575a428a44464e98ba154ee17add2794))
* **config:** add launch and task configuration files for development ([449d56c](https://github.com/rwgs/agent-usage-bar-vscode/commit/449d56c817991c636e95f9d5e9c97b614d825759))
* **docs:** add commit message instructions for Conventional Commits ([5314cf5](https://github.com/rwgs/agent-usage-bar-vscode/commit/5314cf51e9f66f7fd352131e27ca84d2aeffdc8e))
* **docs:** add initial README, CONTRIBUTING, LICENSE, and SECURITY files ([2d612ca](https://github.com/rwgs/agent-usage-bar-vscode/commit/2d612cad0cbd35a1e50c353d2ddd42ce6f470ad6))
* implement Claude and Codex usage tracking ([f0aaac9](https://github.com/rwgs/agent-usage-bar-vscode/commit/f0aaac97c8b17752c9a55f480af019ebacade112))
* **read-coordinator:** enhance lease claim logic and add slot handling ([44eea50](https://github.com/rwgs/agent-usage-bar-vscode/commit/44eea50ab25ceb565539101e65b96432004188fd))
* **settings:** let the reader name the locale dates are written in ([dac150e](https://github.com/rwgs/agent-usage-bar-vscode/commit/dac150e36bcc66f9ab8661bf2640a8c066e52d66))
* **status-bar:** add pace-aware warning mode ([4b1fa7d](https://github.com/rwgs/agent-usage-bar-vscode/commit/4b1fa7de4641a27c2de1d79d3c3c83b96b4f5bc8))
* **status-bar:** add stable usage tooltips with progress bars ([a5595f4](https://github.com/rwgs/agent-usage-bar-vscode/commit/a5595f4b52321f2b20dfc173d2ddd5146722405b))
* **status-bar:** enhance tooltip rendering with markdown support ([afc5a4e](https://github.com/rwgs/agent-usage-bar-vscode/commit/afc5a4e9b8f68d790670020637706cff1126166c))
* **status-bar:** hide the item of an agent that is not on this machine ([9d2faf5](https://github.com/rwgs/agent-usage-bar-vscode/commit/9d2faf592d1d655b765976965dec4e47335948a7))
* **status-bar:** show percentages as progress bars ([8047c46](https://github.com/rwgs/agent-usage-bar-vscode/commit/8047c46d0b65b6e7e8ec27a6cd9a3e656e240c71))
* **status-bar:** show where each usage window is heading ([483ee5a](https://github.com/rwgs/agent-usage-bar-vscode/commit/483ee5a1e3eb5ee4cebc90ce741ac280f1feff85))
* **tooltip:** draw the provider mark larger in the title ([62f6635](https://github.com/rwgs/agent-usage-bar-vscode/commit/62f66351c6151c5d5a0d5a172cf6856ca94f9546))
* **tooltip:** draw the weekly mark as a haloed glyph ([2b42447](https://github.com/rwgs/agent-usage-bar-vscode/commit/2b42447684b3ea434c2ea1ba4aa8a8912f0a4783))
* **tooltip:** lay out a failed refresh by what the message needs ([f9ffe82](https://github.com/rwgs/agent-usage-bar-vscode/commit/f9ffe8235ea11a6dc86e446c8902f56bd65be11f))
* **tooltip:** mark elapsed time on the weekly bar ([660830d](https://github.com/rwgs/agent-usage-bar-vscode/commit/660830d6faef37b41e78c998246a6b53c446741e))
* **tooltip:** show daily activity from agent transcripts ([7e07fbb](https://github.com/rwgs/agent-usage-bar-vscode/commit/7e07fbb463731efff38832616629e2e81d5f12a6))
* **tooltip:** show plan names instead of slugs ([6c66d4b](https://github.com/rwgs/agent-usage-bar-vscode/commit/6c66d4b92f15d5e2062ca7527f65d51043e320ae))
* **tooltip:** state a failure as what happened and what to do ([ae6a5ef](https://github.com/rwgs/agent-usage-bar-vscode/commit/ae6a5efed97896b0fde43a4a612c768563384c9c))


### Fixed

* **antigravity:** name a group again when equal groups reset apart ([8431286](https://github.com/rwgs/agent-usage-bar-vscode/commit/84312866f43a76d26c7e6a7e69a5173bb3beb281))
* **claude:** ask for usage at most every five minutes while Claude Code runs ([aa071c8](https://github.com/rwgs/agent-usage-bar-vscode/commit/aa071c8fd0c62433df0f41007ddc9ff7413bbaf6))
* **claude:** fit the setup-token message to the tooltip, and keep macOS keychain advice ([f3cc745](https://github.com/rwgs/agent-usage-bar-vscode/commit/f3cc745547facf48074fe11876bda7ebb1fa9f79))
* **claude:** name the plan as the account profile states it ([1136171](https://github.com/rwgs/agent-usage-bar-vscode/commit/113617168f4c3b9afb49de5c0d034a88bc24c73d))
* **claude:** say why a setup-token sign-in shows no usage ([23477fe](https://github.com/rwgs/agent-usage-bar-vscode/commit/23477fe3d475704dad0eaeffbae08c581a8e5ccd))
* **claude:** send a missing sign-in to the CLI or the extension ([b9fefdc](https://github.com/rwgs/agent-usage-bar-vscode/commit/b9fefdc71f29d2601a3b8a6f3e0bb861e3c9b11c))
* **claude:** use a token from CLAUDE_CODE_OAUTH_TOKEN ([ebc5b3e](https://github.com/rwgs/agent-usage-bar-vscode/commit/ebc5b3ea2947cec31726ebde10cfcd38a1a203db))
* **codex:** discover the CLI bundled with the IDE extension ([#23](https://github.com/rwgs/agent-usage-bar-vscode/issues/23)) ([ad556fd](https://github.com/rwgs/agent-usage-bar-vscode/commit/ad556fd339de6e54e19b91f8a13dea764bf0610e)), closes [#22](https://github.com/rwgs/agent-usage-bar-vscode/issues/22)
* **codex:** drop the rate-limit notice when a full window already shows it ([e0afc8b](https://github.com/rwgs/agent-usage-bar-vscode/commit/e0afc8b7069c61779f68fe21a9ddb04b33f98856))
* **codex:** find an npm install of Codex on Windows ([6c30b16](https://github.com/rwgs/agent-usage-bar-vscode/commit/6c30b160f31eb9630d2ce0e66f1e43914a92dce8))
* **codex:** recover from stale app-server credentials ([381e22d](https://github.com/rwgs/agent-usage-bar-vscode/commit/381e22dcdc6983dc19165e5876b51cf613569065))
* **codex:** replace a signed-out app server without watching auth.json ([00909e4](https://github.com/rwgs/agent-usage-bar-vscode/commit/00909e4de6a378adcf4125421f6d4ef6008087f3))
* **codex:** say where a remote window looks for the CLI ([7df8992](https://github.com/rwgs/agent-usage-bar-vscode/commit/7df8992b2d79d784e5b61efd56b1a23db0189f79))
* **codex:** stop a log scan once the history strip is turned off ([921265d](https://github.com/rwgs/agent-usage-bar-vscode/commit/921265d7e6c9536e3d2bd7bdce3d0742dd6c2bd5))
* **formatting:** hide the reset countdown of a window that has not started ([6ec6b3d](https://github.com/rwgs/agent-usage-bar-vscode/commit/6ec6b3db3f0bdb409cdf3b4324e2d3beb40fa64c))
* **refresh:** back off repeated rate limits and read no more than once a minute ([bad1b31](https://github.com/rwgs/agent-usage-bar-vscode/commit/bad1b3121eebe90bbbe73fd5eeecc194acda3756))
* **status-bar:** adjust tooltip icon alignment for better visibility ([d2ea6f1](https://github.com/rwgs/agent-usage-bar-vscode/commit/d2ea6f1a3c6c82f4d7c2c16e64c81f6c22aab1d7))
* **status-bar:** align provider marks in tooltips ([2446d19](https://github.com/rwgs/agent-usage-bar-vscode/commit/2446d198efb60adc84780cad57affecb92256a51))
* **status-bar:** show the next model group when one is spent ([699e2dd](https://github.com/rwgs/agent-usage-bar-vscode/commit/699e2dd5a7609590edd7f0a3e55cf5cc97a8fd2f))
* **tooltip:** give the footer more room under its rule ([421211f](https://github.com/rwgs/agent-usage-bar-vscode/commit/421211f5ad0dafd22b64f2cb079ced28c021875b))
* **watcher:** arm the retry when the directory is not there yet ([4aa03cc](https://github.com/rwgs/agent-usage-bar-vscode/commit/4aa03cc346996fd9b83e3f7ed0c9b0827088cdda))
* **watcher:** improve description clarity for background usage refresh ([ed63205](https://github.com/rwgs/agent-usage-bar-vscode/commit/ed6320599fa8804bdf00dff14905c595af1ceca0))


### Performance

* **history:** read transcripts as a stream instead of whole files ([6f2fe35](https://github.com/rwgs/agent-usage-bar-vscode/commit/6f2fe35b695e75a2ed0a228beb02ff3db11ae165))

## [0.5.4](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.5.3...v0.5.4) (2026-10-31)


### Fixed

* **claude:** name the plan as the account profile states it ([1136171](https://github.com/ragentis/agent-usage-bar-vscode/commit/113617168f4c3b9afb49de5c0d034a88bc24c73d))

## [0.5.3](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.5.2...v0.5.3) (2026-10-28)


### Fixed

* **codex:** discover the CLI bundled with the IDE extension ([#23](https://github.com/ragentis/agent-usage-bar-vscode/issues/23)) ([ad556fd](https://github.com/ragentis/agent-usage-bar-vscode/commit/ad556fd339de6e54e19b91f8a13dea764bf0610e)), closes [#22](https://github.com/ragentis/agent-usage-bar-vscode/issues/22)
* **codex:** say where a remote window looks for the CLI ([7df8992](https://github.com/ragentis/agent-usage-bar-vscode/commit/7df8992b2d79d784e5b61efd56b1a23db0189f79))

## [0.5.2](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.5.1...v0.5.2) (2026-10-03)


### Fixed

* **formatting:** hide the reset countdown of a window that has not started ([6ec6b3d](https://github.com/ragentis/agent-usage-bar-vscode/commit/6ec6b3db3f0bdb409cdf3b4324e2d3beb40fa64c))

## [0.5.1](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.5.0...v0.5.1) (2026-10-03)


### Fixed

* **status-bar:** show the next model group when one is spent ([699e2dd](https://github.com/ragentis/agent-usage-bar-vscode/commit/699e2dd5a7609590edd7f0a3e55cf5cc97a8fd2f))

## [0.5.0](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.4.1...v0.5.0) (2026-10-01)


### Added

* **antigravity:** show Antigravity usage in the status bar ([c691201](https://github.com/ragentis/agent-usage-bar-vscode/commit/c691201e925ec81b98fddaa9a4c6718104ee1a18))
* **antigravity:** show daily activity for Antigravity ([b81deba](https://github.com/ragentis/agent-usage-bar-vscode/commit/b81deba57375a9de79322e581d3ed506c350c0d8))
* **claude:** show banked limit resets in the tooltip ([4badc2f](https://github.com/ragentis/agent-usage-bar-vscode/commit/4badc2fde32b742adfeb00f9cef1621d220af362))
* **status-bar:** hide the item of an agent that is not on this machine ([9d2faf5](https://github.com/ragentis/agent-usage-bar-vscode/commit/9d2faf592d1d655b765976965dec4e47335948a7))
* **tooltip:** show plan names instead of slugs ([6c66d4b](https://github.com/ragentis/agent-usage-bar-vscode/commit/6c66d4b92f15d5e2062ca7527f65d51043e320ae))


### Fixed

* **codex:** find an npm install of Codex on Windows ([6c30b16](https://github.com/ragentis/agent-usage-bar-vscode/commit/6c30b160f31eb9630d2ce0e66f1e43914a92dce8))


### Performance

* **history:** read transcripts as a stream instead of whole files ([6f2fe35](https://github.com/ragentis/agent-usage-bar-vscode/commit/6f2fe35b695e75a2ed0a228beb02ff3db11ae165))

## [0.4.1](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.4.0...v0.4.1) (2026-09-28)


### Fixed

* **codex:** drop the rate-limit notice when a full window already shows it ([e0afc8b](https://github.com/ragentis/agent-usage-bar-vscode/commit/e0afc8b7069c61779f68fe21a9ddb04b33f98856))

## [0.4.0](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.3.1...v0.4.0) (2026-08-18)


### Added

* **claude:** show per-model weekly limits as their own windows ([34aaadf](https://github.com/ragentis/agent-usage-bar-vscode/commit/34aaadf35814a86c2d5a779bbccc17a67a491d70))
* **tooltip:** draw the provider mark larger in the title ([62f6635](https://github.com/ragentis/agent-usage-bar-vscode/commit/62f66351c6151c5d5a0d5a172cf6856ca94f9546))
* **tooltip:** draw the weekly mark as a haloed glyph ([2b42447](https://github.com/ragentis/agent-usage-bar-vscode/commit/2b42447684b3ea434c2ea1ba4aa8a8912f0a4783))
* **tooltip:** mark elapsed time on the weekly bar ([660830d](https://github.com/ragentis/agent-usage-bar-vscode/commit/660830d6faef37b41e78c998246a6b53c446741e))
* **tooltip:** show daily activity from agent transcripts ([7e07fbb](https://github.com/ragentis/agent-usage-bar-vscode/commit/7e07fbb463731efff38832616629e2e81d5f12a6))


### Fixed

* **codex:** recover from stale app-server credentials ([381e22d](https://github.com/ragentis/agent-usage-bar-vscode/commit/381e22dcdc6983dc19165e5876b51cf613569065))
* **codex:** replace a signed-out app server without watching auth.json ([00909e4](https://github.com/ragentis/agent-usage-bar-vscode/commit/00909e4de6a378adcf4125421f6d4ef6008087f3))
* **refresh:** back off repeated rate limits and read no more than once a minute ([bad1b31](https://github.com/ragentis/agent-usage-bar-vscode/commit/bad1b3121eebe90bbbe73fd5eeecc194acda3756))
* **tooltip:** give the footer more room under its rule ([421211f](https://github.com/ragentis/agent-usage-bar-vscode/commit/421211f5ad0dafd22b64f2cb079ced28c021875b))

## [0.3.1](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.3.0...v0.3.1) (2026-08-13)


### Fixed

* **status-bar:** adjust tooltip icon alignment for better visibility ([d2ea6f1](https://github.com/ragentis/agent-usage-bar-vscode/commit/d2ea6f1a3c6c82f4d7c2c16e64c81f6c22aab1d7))

## [0.3.0](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.2.0...v0.3.0) (2026-08-12)


### Added

* **codex:** show when the soonest reset credit expires ([df02e6b](https://github.com/ragentis/agent-usage-bar-vscode/commit/df02e6b8e6c5f07d12afc6b38f84584cc6a911a4))
* **status-bar:** add pace-aware warning mode ([4b1fa7d](https://github.com/ragentis/agent-usage-bar-vscode/commit/4b1fa7de4641a27c2de1d79d3c3c83b96b4f5bc8))

## [0.2.0](https://github.com/ragentis/agent-usage-bar-vscode/compare/v0.1.0...v0.2.0) (2026-08-09)


### Added

* **tooltip:** state a failure as what happened and what to do ([ae6a5ef](https://github.com/ragentis/agent-usage-bar-vscode/commit/ae6a5efed97896b0fde43a4a612c768563384c9c))


### Fixed

* **claude:** send a missing sign-in to the CLI or the extension ([b9fefdc](https://github.com/ragentis/agent-usage-bar-vscode/commit/b9fefdc71f29d2601a3b8a6f3e0bb861e3c9b11c))
* **status-bar:** align provider marks in tooltips ([2446d19](https://github.com/ragentis/agent-usage-bar-vscode/commit/2446d198efb60adc84780cad57affecb92256a51))

## 0.1.0 (2026-08-06)

First release. Desktop VS Code on Windows, macOS, and Linux; developed and hand-tested on Windows, with the per-platform paths covered by tests on all three CI runners.

### Added

* Separate Claude Code and Codex status bar items, each drawn with its own mark.
* Compact and full display modes, and used or remaining percentages.
* Configurable warning and error color thresholds, based on the percentage already used.
* A click menu for toggling either provider, refreshing, and opening settings.
* Account-level readings, so usage spent on another machine or in another client still shows up.
* A refresh when a local agent writes, floored at one read per thirty seconds, plus a configurable background interval.
* One reading shared by every open window, so the cost of six windows is the cost of one and all of them show the same number.
* A history icon and a tooltip note once a reading is more than ten minutes old.
* A tooltip drawn with theme colors: a filled bar per window, dimmed detail lines, and refresh and settings links.
* A pace beside each window's reset time, off with `agentUsageBar.showPace`: the 5-hour window forecast to when it runs out or where it lands by the reset, the weekly one only clocked, since its hours run through nights and days off and a forecast across them would mislead.
* A `~` marker when a window has reset since the last reading, so a refilled quota never reads as full.
* An error color and a reason whenever a provider reports the account as stopped, however low the percentage is.
