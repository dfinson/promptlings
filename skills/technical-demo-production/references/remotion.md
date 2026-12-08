# Remotion route

Read this only when the user explicitly selects Remotion. Never mix Remotion and HyperFrames in one film. The HyperFrames route uses its own registry (`npx hyperframes catalog`), `look.md` and review tools instead.

## Compose

On the explicitly selected Remotion route, choose components from the sources below. Keep a thin React composition and use props for content, assets, styling and timing. Reuse the code across unrelated subjects. Write a new component only when the approved visual behavior is missing.

On the Remotion route, reuse the installer's pinned demo runtime for standard Remotion, React, media, preview and TypeScript dependencies. Install only additional selected, version-pinned production dependencies in the external production workspace, after updating its manifest. Preserve licenses and notices when copying source. Do not install every catalog entry, adopt another library's production agent, or write a new universal scene language.

Use `useCurrentFrame()` and deterministic calculations for Remotion animation. Static React/SVG components can be useful as-is. Timer-driven, CSS-transition and live-state animation needs a frame-driven adapter. A simulated terminal or chat is illustration, not proof of execution.

## Existing component sources

Choose components to express the approved treatment, not a topic-specific template. Captions, footage framing, quotations, diagrams and transitions generalize because their content changes independently of their implementation.

Remotion requires a company license for organizations above its free-use threshold; confirm the user's licensing before selecting this route for company work.

| Source | Reuse | Integration |
| --- | --- | --- |
| [snapcn, Shadcn Labs](https://github.com/shadcn-labs/snapcn) | Text reveals, captions, device frames, terminal illustrations and composed scenes | MIT source-copy registry. Select components and their declared dependencies. Its `@/` alias needs bundler configuration as well as TypeScript configuration. Do not adopt its separate production workflow. |
| [Remotion Bits, av](https://github.com/av/remotion-bits) | Animated text, transitions, particles, 3D and motion utilities | Package imports or selective source retrieval. Package 0.2.1 declares React 18+ and Remotion 4+ peers and MIT licensing. At inspection its root license link was missing, so resolve applicable distribution notices before adoption. |
| [Remotion transitions](https://www.remotion.dev/docs/transitions) | `TransitionSeries` and timing/presentation primitives | Pin to the production Remotion version. Remotion runtime terms apply. |
| [Remotion media](https://www.remotion.dev/docs/media/video) | Frame-synchronized `Video` for real footage, using Mediabunny and canvas | Prefer over `OffthreadVideo` for new footage compositions. Pin `@remotion/media` to the production Remotion version. Preserve trims, playback rate, mute/audio policy, framing and timing when migrating. Remotion runtime terms apply. |
| [Remotion shapes](https://www.remotion.dev/docs/shapes) | SVG shape components and geometry | MIT. Prefer these or existing SVG assets over reimplementing common geometry. |

These are component sources, not mandatory dependencies. Check actual exports, props, dependencies, licensing and frame behavior for the selected version. Run a small native-resolution render covering the chosen component before extending its use. A package's peer-version range is not a runtime test.

For `@remotion/media` video, check the actual recording's codec on the selected browser. Keep fallback explicit: use `onError={(error) => { console.error(error); return 'fail'; }}` for performance comparisons and strict rendering. If production needs the documented `OffthreadVideo` fallback, log the decoder failure and record that fallback in the production result before accepting it. A benchmark with undisclosed fallback does not measure the selected media path. Compare the footage interval and its joins after migration, including audio and timing, rather than assuming API similarity guarantees identical output.

Installation is not permission to reuse third-party product imagery. Supply rights-cleared subject assets and do not treat preview images as freely reusable production assets.

[Parameterized rendering](https://www.remotion.dev/docs/parameterized-rendering) separates reusable component code from input props. Pass text, media, theme and timing as typed props, and derive metadata with the existing Remotion API where needed. Keep composition code and the dependency lockfile stable when only content changes.

[Remotion's animation contract](https://www.remotion.dev/docs/animating-properties) requires frame-driven animation. Do not assume arbitrary React animation libraries are seek-safe. Frame-controlled components and deterministic SVG are suitable starting points. Adapt wall-clock animation rather than letting timers run during frame capture.

Retain the chosen film's palette, typography and motion rules when importing components. Use real screenshots and recordings when the film promises actual application behavior. A reusable frame may surround real evidence, but an animated imitation cannot replace it.

## Runtime

On the Remotion route, use the project's existing Remotion CLI/configuration or public renderer APIs. The installer prepares standard packages in `~/.cohortex/runtimes/remotion-4.0.539` under the user home, including React, TypeScript, Remotion CLI/Player, bundler, renderer, media and matching Headless Shell. Exact pins live in the installer's `lib/pins.js`. Check the package versions actually used by the production before rendering. Keep Remotion packages and add-ons version-matched rather than silently mixing local and installed versions.

Resolve packages and assets from explicit locations. An installed runtime is not automatically on a production project's module search path. When using its bundler API from an external production, include that runtime's `node_modules` in webpack module resolution while preserving project aliases and Remotion's React aliases. Some add-ons, including `@remotion/transitions`, install `remotion` without the renderer or bundler. Check the complete selected toolchain rather than treating that package's presence as readiness. Keep the managed runtime installer-owned, with compositions, additional dependencies, assets, bundles and renders in the external production workspace.

Reuse the prepared browser. Remotion 4.0.539 uses Headless Shell 157.0.8080.0. The installer runs Remotion's own `browser ensure` command from the managed runtime so its cache stays there. Locate the prepared executable and pass its absolute path through the chosen CLI or API. Record its identity once. Do not let a different working directory trigger another download or silently select full Chrome. If setup is missing, report the exact failure and use the installer rather than inventing a repair pipeline.

Keep the requested native width, height and fps, with scale 1 and even dimensions for H.264. Select stills and inclusive frame ranges within the composition duration. A stills-only inspection does not replace delivery of the required video. Mastering, cue verification and encoded-output review remain part of the selected production route.

Reuse one browser and one bundle per unchanged entry point when batching through the renderer API. With the CLI, reuse a verified unchanged bundle instead of rebuilding it for every output. Batch selected native review frames rather than launching a separate compositor for each frame. Programmatic bundling does not load `remotion.config.ts`: use the configured CLI when that file supplies aliases or other required behavior, or carry those settings explicitly into the chosen API call.

### Runtime defaults and bounded tuning

The installer provides standard packages and a browser, not CUDA or GPU drivers. Select rendering settings at production time from the machine's working capabilities. Browser graphics, video decoding and final encoding are separate decisions.

| Decision | Starting point and adaptation |
| --- | --- |
| Footage | Prefer `Video` from version-matched `@remotion/media`, following the codec and fallback guidance in the component sources above. Preserve trims, framing, timing and audio when replacing `OffthreadVideo`. |
| Browser and graphics | Use pinned Headless Shell with default graphics for ordinary footage and HTML/CSS. Use ANGLE or another graphics backend only for a demonstrated WebGL/WebGPU need or a matched measured benefit. |
| Encoding | Try an actual bounded H.264 encode with the selected runtime's bundled FFmpeg: `h264_videotoolbox` on macOS or `h264_nvenc` on Windows/Linux. Use hardware only after it succeeds. Otherwise record the reason and use software H.264, CRF 18 and x264 `veryfast`. If hardware was explicitly required, report the failed requirement. |
| Hardware bitrate | Start at 30 Mbps for 1080p30, scaling by pixel count and fps with a 1 Mbps floor, then judge the actual picture and delivery size. Remotion bitrate strings need a suffix, such as `30000k` or `30M`. Bitrate encoding is not equivalent to CPU CRF quality. |
| Workers | Start with at least one and at most four, bounded by half the available CPU parallelism and one worker per 2 GiB available to the process. Use current available memory and shared load, not total installed RAM. Tune from measured behavior rather than treating this heuristic as an optimum. |
| Ports | Use a free unprivileged port or Remotion's allocation. Never take over an application callback or another development server. |
| Output file | Render each cut to a new versioned filename, such as `demo-v3.mp4`. Never render over a file a player or another process may hold open: on Windows, an open player locks the file and the final rename fails after every frame is encoded. |
| Progress | Stream progress live. With `renderMedia()`, report `renderedFrames`, `encodedFrames`, `stitchStage` and `renderEstimatedTime` from `onProgress`. With the CLI, read its progress lines as they arrive, and keep the log level at `info` or more verbose: quiet or `--log=error` output suppresses CLI progress entirely. Do not pipe render output through tail-style truncation such as `Select -Last`, `tail` or `head`, which hides a stall until the command exits. Treat 120 seconds without advancement as a starting stall threshold, adjusting for a known legitimate slow operation. Record failures instead of silently retrying an entire film. |

Remotion 4.0.539's `if-possible` checks the encoder list, which can include NVENC without a usable GPU or driver. For a real capability probe, encode one PNG through `image2pipe` at the intended dimensions and fps, with `yuv420p`, one output frame and a bounded wait such as 15 seconds. The bundled FFmpeg used in the measured run lacked the rawvideo input demuxer and lavfi color source, so do not assume those probe recipes work. For VideoToolbox, disable its software fallback during the capability probe. Reuse a successful probe for the same native format while its runtime and device remain unchanged.

A failed probe selects the explicit software path, not a CUDA or driver installation. Suggest relevant vendor guidance only when the observed error supports a specific setup problem. A hardware failure after a successful probe is a failed render to investigate, not permission to conceal it with an automatic full CPU rerender.

Fall back to CPU encoding only when the capability probe fails, or when no probe ran and the hardware encoder fails to initialize. After a successful probe, a hardware failure follows the rule above. Classify a render error by the failing operation before choosing a response. A failure while writing, renaming or moving the finished output, such as `EPERM` or `EBUSY` from a rename, is a file-system failure, not an encoding failure, and must not start a re-render. For `.mp4` and `.mov` output, Remotion 4.0.539 remuxes the finished encode into `<output basename>.<uuid>.remotion-in-progress` beside the output, then renames it onto the output. When that rename fails with the default `overwrite: true`, the in-progress file is the complete encode. Take its path from the rename error rather than matching by name, since a killed earlier run can leave a partial file with the same pattern. Run the encoded-file verification below on it, then move it to a new versioned filename. With `overwrite: false` or other containers, no in-progress file remains. Record which versioned file is the delivered cut.

Use a representative footage-and-overlay interval to tune only when performance needs investigation. Compare the same frames, dimensions, props, media and encoding profile, changing one setting at a time where practical. Inspect moving output and joins as well as native frames. Reuse unchanged recordings, audio and bundles. Do not copy one host's worker count, graphics backend, decoder cache or GPU result as a universal optimum. Chrome shared-memory capture is platform-dependent and is not available on Windows in this pinned version. Keep experimental capture flags out of the default profile.

These practices follow [Remotion's hardware support](https://www.remotion.dev/docs/hardware-acceleration), [Remotion 4 graphics guidance](https://www.remotion.dev/docs/gl-options), [Headless Shell guidance](https://www.remotion.dev/docs/miscellaneous/chrome-headless-shell) and [shared-memory capture support](https://www.remotion.dev/docs/shared-memory-capture). Check these contracts when changing the version pin.

The measured 85-second, 1080p30 film took 588.736 seconds with the earlier profile and 226.285 seconds after the media/browser/graphics changes. Both profiles used NVENC and two workers on the same Windows host. Preserve that successful combination as a starting reference, not a universal setting, an isolated GPU speedup or evidence of better autonomous direction.

## Own the render

On Windows, a Job Object can retain ownership of descendants after the worker dies. On POSIX, a process-group stop only covers processes still in that group: Remotion normally detaches Chrome into another group. Keep that browser within the owned group or account for its separate group explicitly. Release owned processes on success, failure and interruption, and verify that native work and listening ports have stopped.

Remotion 4.0.539's cancellation signal can reject the public promise after frame rendering while native encoding or muxing continues. Neither that rejection nor the worker's exit proves shutdown. Check the browser, encoder and serving processes before treating a stopped run as released. Preserve any shutdown failure and the actual remaining process identities. A partial output is not a completed film.

For props-only revisions, reuse `serveUrl` only after checking that source, dependencies, configuration and bundled assets are unchanged. Rebundle when those inputs change. Use Remotion Player/Studio for immediate motion review without encoding. Changed visuals still need rendering for video delivery. Reuse encoded clips only when their content, audio, timing and joins remain compatible.
