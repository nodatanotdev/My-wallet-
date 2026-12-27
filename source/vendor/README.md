# Vendored spreadsheet library

`xlsx.full.min.js` is SheetJS Community Edition **0.20.3**, distributed as a
browser-ready UMD script. It is stored locally so XLSX imports work without a
CDN or an internet connection at runtime.

- Upstream project: https://sheetjs.com/ and https://docs.sheetjs.com/
- npm artifact used for this checkout: `@saadeh/xlsx@0.20.3`
- npm tarball integrity: `sha512-8qglHJUGWziMEnFCyxMKpgl5eBmkxJIBJRsFhxAY1GRi/PAlhKsXGOhk1CPwPXijOFTfTZuiEwozwj/Cj5sHUQ==`
- Browser file SHA-256: `cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41`
- License: Apache-2.0; see `xlsx-LICENSE.txt`.

The npm package identifies itself as a community republication of the official
SheetJS CDN artifact. The same browser file hash was also present in the
`@e965/xlsx@0.20.3` and `xlsx-republish@0.20.3` npm artifacts when this file was
vendored. No package manager or network access is needed by the application.
