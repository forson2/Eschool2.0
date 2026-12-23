# Browser tests

- `test_web_flow.py`: clicks through the website (sign-up checks, a learner's sign-up and welcome steps, redirects,
  token renewal, sign out, wrong password, remember me, signed out on every device, a teacher). Needs an **empty**
  database, the API on :8000 and the website on :3000.
- `test_mobile_flow.py`: the same for the mobile app's web preview (`npx expo export --platform web`, serve `dist/`
  on :8082 and add `http://localhost:8082` to the API's `CORS_ORIGINS`).
- `parity/`: the old Flask site and the new site side by side, pixel by pixel (see `parity/README.md`).

```bash
pip install playwright && playwright install chromium
python test_web_flow.py
```
