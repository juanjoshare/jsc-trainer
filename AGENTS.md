# Project Workflow Rules — JSCTrainer

## Git & GitHub Publishing Policy
- **Repository remote:** `origin` (`https://github.com/juanjoshare/jsc-trainer.git`).
- **Commit author identity (repository-local):** Always ensure commits in this repository use `user.email = suarez.juanjo@gmail.com` (configure with `git config --local`, never altering the global work config).
- **Mandatory push with explanatory tag on every change:** Every time a requested feature, fix, or update is completed and verified (`node --test tests/frontend/*.test.mjs` and `npm run build --prefix client` passing):
  1. Stage and commit the changes with a clear conventional commit message (`feat:`, `fix:`, `docs:`, etc.).
  2. Create an **annotated Git tag** (`git tag -a <tag-name> -m "<explanatory summary>"`) with a concise, descriptive slug naming the change (for example, `feat-interval-tools-metronome` or `v2.1.0-feature-slug`).
  3. Push both `main` and tags (`git push origin main --follow-tags` or `git push origin main && git push origin <tag-name>`).
