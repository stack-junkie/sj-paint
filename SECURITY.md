# Security

## Reporting a vulnerability

Use [GitHub's private vulnerability reporting](https://github.com/stack-junkie/sj-paint/security/advisories/new) for vulnerabilities in Stack Junkie Paint. Include the affected version, platform, reproduction steps, expected impact and a minimal sample when available. Keep exploit details and sensitive files out of public issues.

If private reporting is unavailable, open a public issue asking for a private reporting channel without including exploit details or sensitive data. Response and fix timelines are best effort.

## Supported versions

Security fixes target the latest release. Older releases are not maintained as separate security branches. The project has not had an independent security audit.

## Security boundaries

SJ Paint processes local images and projects. The desktop renderer runs with Electron sandboxing and context isolation, and reaches files only through a narrow preload API and native dialogs. Node.js is not exposed to the renderer.

Inspector ports and native-dialog overrides exist only for isolated test environments. Normal startup does not enable them or disable Chromium's sandbox.

Reports about renderer isolation, IPC sender validation, arbitrary file access, malformed file handling, resource exhaustion and loss of saved content are especially useful.
