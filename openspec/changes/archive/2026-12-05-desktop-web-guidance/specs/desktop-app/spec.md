## MODIFIED Requirements

### Requirement: Renderer security
The window SHALL use `sandbox: true`, `contextIsolation: true` and `nodeIntegration: false`. The production build SHALL serve the UI from `app://` with a `Content-Security-Policy` header with `script-src 'self'`, `style-src-elem 'self' 'nonce-<n>'`, `require-trusted-types-for 'script'` and `trusted-types 'none'`, a new nonce for each page load, and the same nonce in the Emotion cache. Navigation away from the app and new windows SHALL be refused; an `https:` link SHALL open in the default browser.
The packaged app SHALL ignore `ELECTRON_RENDERER_URL`. A dev build SHALL use it only for an `http:` URL on `localhost`, `127.0.0.1` or `[::1]`.

#### Scenario: Page load
- **WHEN** the window loads `app://aw/index.html`
- **THEN** the reply has the CSP header with a nonce, and the page has a `csp-nonce` meta tag with the same nonce

#### Scenario: String write to a DOM sink
- **WHEN** renderer code sets `innerHTML` of an element to a string
- **THEN** the write throws a `TypeError`, and the element does not change

#### Scenario: Path outside the build folder
- **WHEN** a request asks for `app://aw/..%2Fmain/index.js`, or for a file that is not in `out/renderer/`
- **THEN** the reply is 404

#### Scenario: Dev server URL in the packaged app
- **WHEN** the packaged app starts with `ELECTRON_RENDERER_URL=https://example.com`
- **THEN** the window loads `app://aw/index.html`, and a call from any other origin gets `refused`
