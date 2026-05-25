# Codex adaptation notes

This installed copy is used from Codex. The original skill mentions Claude Code-specific Ask Question behavior; Codex usage should rely on ordinary conversation or local assumptions when the task is sufficiently specified.

Migration performed locally:
- Restored sparse checkout paths for `assets/`, `references/`, and `scripts/`.
- Use `assets/template-swiss.html` as the single HTML deck template.
- Use `scripts/validate-swiss-deck.mjs` for structural validation.
- Keep provenance out of generated decks and PDFs.
