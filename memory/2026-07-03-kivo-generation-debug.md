# KIVO generation debug report

- Symptom: Home/workbench image and video generation still failed after earlier KIVO integration.
- Root cause: Cloud image generation used the old desktop main-process plugin code `ark-image-generate`. The public KIVO `image-plugin` skill requires `image-generate` for text-to-image and `image-edit` for image-to-image. Video polling also required `.mp4`-like URL suffixes, while the KIVO video helper accepts signed HTTP URLs from `url`, `video_url`, `result_url`, `metadata.url`, or `content.video_url`.
- Fix: Updated auth-injected plugin models and home workbench drafts to use `image-generate`; image requests now choose `image-generate` or `image-edit` by whether references are present and send metadata aligned with the skill script. Updated video URL extraction to accept the helper-compatible result fields and signed HTTP URLs.
- Evidence: `bun run build` passes. Local production server is running on `http://localhost:3000`; `/`, `/image`, and `/video` return 200.
- Status: DONE_WITH_CONCERNS. External KIVO generation still requires a valid logged-in account/key and model/plugin permissions, which were not available for a real paid generation test in this session.
