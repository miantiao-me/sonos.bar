# SONOS

- Run `pnpm install`, `pnpm check`, `pnpm test`, and `pnpm build` here with the Node.js and pnpm versions declared by this project.
- Run the output in Metrix.Bar. Validate `dist/sonos.bar` with the host before publishing. Track the rebuilt `.bar` in this project's Git repository with its source.
- Use English for default documentation and UI text. Keep `README.zh-CN.md` and Simplified Chinese UI text current.
- Use `SONOS` in user-facing copy. Preserve filenames, protocol identifiers, storage keys and speaker-provided names.
- Keep the dashboard ID, settings keys, and stored data compatible with existing installs. See [DESIGN.md](DESIGN.md) for expected behavior.
- Keep development and runtime dependencies local to this project. Keep credentials and development output out of Git.
- License project code under Apache-2.0 and retain third-party notices.
