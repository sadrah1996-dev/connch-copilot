# ConnCh connection diagnostics

A static, browser-based diagnostic page for internet access, reference DNS lookups, device clock comparison, and HTTPS reachability of three configured hosts. It does not collect or transmit results to an application backend.

## Run locally

Serve this directory over HTTP (for example, `python -m http.server 8000`) and open `http://localhost:8000`. The clock check uses the page's same-origin response `Date` header; some local servers or browsers may not provide it.

## Publish with GitHub Pages

1. Push this project to a GitHub repository's `main` branch.
2. In the repository, open **Settings → Pages** and select **GitHub Actions** as the build and deployment source.
3. The included workflow deploys the static site on pushes to `main`. The first run may take a few minutes.

The site works from a repository subpath because its assets and clock check use relative URLs.

## Diagnostic limitations

- Public internet probes and server probes use browser `no-cors` requests. A completed probe shows that an HTTPS connection was made, but does not expose the HTTP status, server content, or app health.
- Failed cross-origin probes cannot distinguish DNS, routing, firewall, TLS, or server causes. Each server probe requires a valid HTTPS certificate for its hostname.
- The DNS check queries Google Public DNS over HTTPS. This is a reference lookup, not a test of the DNS resolver configured in the visitor's operating system or router.
- The clock comparison reads the hosting server's `Date` response header. It is approximate (the header has one-second resolution) and depends on the host exposing that header.
- No request is made directly to an IP address, no port scan is performed, and diagnostics are only sent to the listed endpoints and server hosts.

To improve app-level status reporting later, expose a small HTTPS health endpoint with an explicit CORS policy for this site's origin and probe that endpoint directly.
