# Project Workflow Rules — JSCTrainer

## Git & GitHub Publishing Policy
- **Repository remote:** `origin` (`https://github.com/juanjoshare/jsc-trainer.git`).
- **Commit author identity (repository-local):** Always ensure commits in this repository use `user.email = suarez.juanjo@gmail.com` (configure with `git config --local`, never altering the global work config).
- **Mandatory push with explanatory tag on every change:** Every time a requested feature, fix, or update is completed and verified (`node --test tests/frontend/*.test.mjs` and `npm run build --prefix client` passing):
  1. Stage and commit the changes with a clear conventional commit message (`feat:`, `fix:`, `docs:`, etc.).
  2. Create an **annotated Git tag** (`git tag -a <tag-name> -m "<explanatory summary>"`) with a concise, descriptive slug naming the change (for example, `feat-interval-tools-metronome` or `v2.1.0-feature-slug`).
  3. Push both `main` and tags (`git push origin main --follow-tags` or `git push origin main && git push origin <tag-name>`).

## Production IIS Deployment Policy
- **Production target:** `A:\WebApps\JSCTrainer` (`\\chuwiserver\D\WebApps\JSCTrainer`, IIS served at `http://192.168.0.177:8017`).
- **Deploy directly to production on every completed code change:** After `npm run build --prefix client` succeeds, deploy `client/dist/` to `A:\WebApps\JSCTrainer`:
  - Mirror `assets/` cleanly (`robocopy /MIR`) and copy `api/`, `App_Code/`, `icons/`, and root files (`index.html`, `sw.js`, `manifest.*`, `offline.html`, `robots.txt`).
  - **NEVER overwrite or delete** `App_Data/` or `web.config` in production (preserves user data and production IIS configuration/secrets).
  - Smoke-test `http://192.168.0.177:8017/` (`HTTP 200`) and verify `sw.js` matches the deployed version.
