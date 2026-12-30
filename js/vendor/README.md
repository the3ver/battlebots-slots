# Vendored Dependencies (`js/vendor/`)

## Three.js (`three.module.min.js`)

- **Paket:** `three`
- **Version:** `0.169.0` (fest versioniert, letzte Version mit einzelner eigenständiger ESM-Datei ohne separates `three.core.js`)
- **Herkunft:** npm Registry (`https://registry.npmjs.org/three/-/three-0.169.0.tgz`, Datei `package/build/three.module.min.js`)
- **Lizenz:** MIT (vollständiger Text in `./LICENSE`)
- **Dateigröße:** 687.458 Bytes roh (671,3 KiB) / 170.223 Bytes gzip (166,2 KiB)
- **SHA-256:** `f7cee3c7533449a1505cc12cb5128b89e3d4fd3d7ea62b05f9f5464a217472ee`
- **Ladeverhalten:** Wird erst bei Bedarf per dynamischem `import('../vendor/three.module.min.js')` aus `js/models/viewer.js` geladen.
