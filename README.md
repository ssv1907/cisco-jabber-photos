# Cisco Jabber Photos via Active Directory Sync

[![Apache-2.0](https://img.shields.io/badge/license-Apache_2.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-v26-brightgreen.svg)](https://nodejs.org)

Service for automatic synchronization, storage, and delivery of employee photos from a corporate Active Directory catalog (via `LDAPS`), complete with a built-in web interface for administration.

## How the System Works

### 1. Automatic Domain Controller Selection and Active Directory Extraction

When synchronization starts, the script automatically discovers all specified servers (`LDP_SERVER_*`) in the environment variables and runs a parallel speed check of the secure TLS connection (`port 636`). The query is executed against the domain controller with the lowest response latency. The selection filters strictly for active employee accounts that have a configured phone attribute (`telephoneNumber` or `ipPhone`), an identifier attribute (`mail` or `sAMAccountName`), and a populated `thumbnailPhoto` attribute.

### 2. Smart Updates and Local Cache Protection

To avoid unnecessary disk wear, each photo is compared byte-by-byte against the existing file (`<identifier>.jpeg`, e.g., `user@example.com.jpeg` or `username.jpeg`) before saving. Only new or updated photos are written to disk, while photos of terminated or disabled employees (or files from a previous naming mode) are automatically removed. If all domain controllers are unreachable or return an empty response, synchronization is safely aborted, leaving previously saved photos untouched.

### 3. Photo Delivery and Default Fallback Avatar

An Express-based web server serves photos via direct links (`/photos/<identifier>.jpeg`) with caching and lowercase URL normalization. If a photo for the requested employee is missing, the server automatically returns a fallback placeholder image (`public/noPhotoUser.jpeg`) so that broken icons never appear in corporate portals or messengers.

### 4. Web Gallery with Predictive Search and Pagination

The main page provides an administration panel displaying all downloaded files. It features server-side pagination, predictive search with autocomplete and match highlighting, a manual synchronization trigger button that displays detailed execution statistics (how many files were updated, skipped, or removed), and the ability to delete individual photos. Critical actions (deletion and triggering synchronization) can be protected with a secret token (`SYNC_TOKEN`).

### 5. Built-in Zero-Dependency Background Scheduler

To keep the photo database continuously up to date without managing separate processes, the periodic sync scheduler (`src/cron.js`) runs directly inside the main server process (`server.js`). Controlled via `ENABLE_CRON` and `SYNC_INTERVAL_MIN`, it runs an initial non-blocking synchronization on startup and repeats it at a configurable interval (every hour by default), sharing a single lock with the API to prevent overlapping runs.

## Screenshot
<img width="1667" height="886" alt="site1" src="https://github.com/user-attachments/assets/ff2d2ffe-2ae8-4b71-a68d-7ba2ed93a703" />

## Project Structure

```text
jb-photos/
├── photos/                         # Synced user JPEG files (ignored by Git)
├── public/                         # Static frontend files
│   ├── index.html                  # Main gallery page
│   ├── style.css                   # UI layout and styles
│   ├── app.js                      # Search, paging, sync, and delete logic
│   └── noPhotoUser.jpeg            # Default fallback image
├── src/                            # Server-side modules
│   ├── config.js                   # Environment loader and app settings
│   ├── ldapSync.js                 # AD server check, photo sync, and cleanup
│   ├── photoService.js             # Local photo listing and deletion
│   ├── routes.js                   # REST API route handlers
│   └── cron.js                     # Embedded background sync scheduler
├── windows/                        # Windows & IIS deployment scripts
│   ├── Sync-JabberPhotos1.ps1      # AD photo export script named by sAMAccountName
│   ├── Sync-JabberPhotos2.ps1      # AD photo export script named by mail
│   ├── setIIS-JabberPhotos.ps1     # Automated IIS site & URL Rewrite setup
│   ├── setScheduler.ps1            # Windows Task Scheduler setup script
│   ├── web.config                  # IIS URL Rewrite & fallback rules
│   └── noPhotoUser.jpeg            # Default fallback image for IIS
├── server.js                       # Express entry point and scheduler
├── package.json                    # Dependencies and npm scripts
├── .env.example                    # Example environment configuration
└── LICENSE                         # Apache-2.0 license

```

## Prerequisites

- **Node.js** `>= 20.12.0` (required for native `process.loadEnvFile()`).
- Trusted CA certificate bundle configured via `SYSTEM_CA_PATH` to verify `LDAPS` (`:636`) connections.

## Installation & Configuration Linux

1. Install dependencies:

   ```bash
   npm install
   ```

2. Trust your internal PKI / Active Directory CA certificates at the OS level:

   - **Debian / Ubuntu:**
     Place the full CA certificate chain (Root CA, Policy/Intermediate CA if present, and Issuing CA) with the `.crt` extension into `/usr/local/share/ca-certificates/` and update the system bundle:
     ```bash
     sudo cp root-ca.crt issuing-ca.crt /usr/local/share/ca-certificates/
     sudo update-ca-certificates
     ```
     This generates `/etc/ssl/certs/ca-certificates.crt` (used by default).


3. Create your `.env` file from the example template:

   ```bash
   cp .env.example .env
   ```

4. Edit `.env` with your Active Directory settings:

   ```env
   # Web server port
   PORT=3005

   # Optional Bearer token for protecting DELETE /api/photos and POST /sync
   SYNC_TOKEN=change_me_to_strong_secret

   # Active Directory (LDAPS) servers (any variable starting with LDP_SERVER is auto-discovered)
   LDP_SERVER_1=dc1.example.com
   LDP_SERVER_2=dc1.example.com

   # Active Directory bind credentials and search base
   LDP_BASE_DN=DC=example,DC=com
   LDP_BIND=CN=ldap-reader,OU=ServiceAccounts,DC=example,DC=com
   LDP_PASSWORD=your_ldap_password

   # Path to the system CA bundle for LDAPS TLS verification (default: /etc/ssl/certs/ca-certificates.crt)
   SYSTEM_CA_PATH=/etc/ssl/certs/ca-certificates.crt

   # Enable or disable built-in background LDAP sync scheduler (default: true)
   ENABLE_CRON=true

   # Interval in minutes between scheduled LDAP sync runs (default: 60)
   SYNC_INTERVAL_MIN=60

   # Active Directory attribute used as the photo filename (lowercased)
   # Allowed values: mail | sAMAccountName (default: mail)
   PHOTO_ID_ATTR=

   # Active Directory phone attribute required in the LDAP search filter
   # Allowed values: telephoneNumber | ipPhone (default: telephoneNumber)
   PHONE_ATTR=
   ```


### About `SYNC_TOKEN` (Optional Security)

`SYNC_TOKEN` is an optional secret key that protects destructive and heavy operations (**Delete** photo and **Sync from AD**) from unauthorized users while keeping photo viewing public:

- **When `SYNC_TOKEN` is set:** Clicking **Delete** or **Sync from AD** in the web UI will prompt for the token once, save it in the browser's `localStorage`, and send it automatically as an `Authorization: Bearer <SYNC_TOKEN>` header on subsequent requests.
- **When `SYNC_TOKEN` is empty or omitted:** Authentication is disabled, and all users with access to the web UI can trigger syncs or delete photos without a prompt.

## Usage

### Run the Web Server

Starts the static photo server and management gallery on `http://localhost:3000/`:

```bash
npm start
```

### Run a One-Off Sync

Executes a single synchronization pass from Active Directory and exits (`code 0` on success, `code 1` on failure):

```bash
npm run sync
```

## Production Deployment with PM2

To run both the web server (`jb-photos-web`) and the hourly sync worker (`jb-photos-cron`) as persistent background services on Linux:

1. Install PM2 globally:

   ```bash
   npm install -g pm2


   Create ecosystem.config.js:

   cat << 'EOF' > /srv/express/ecosystem.config.js
   module.exports = {
   apps: [{
      name: 'jb-photos',
      cwd: '/srv/express/jb-photos',
      script: './server.js',
      watch: true,
      ignore_watch: ['node_modules', 'photos']
   }]
   };
   EOF


   pm2 start ecosystem.config.js

   pm2 save
   ```

2. Useful PM2 management commands:
   ```bash
   pm2 status                  # Check status of web and cron processes
   pm2 logs                    # Stream combined logs from ./logs/
   pm2 restart ecosystem.config.js   # Restart both services after config changes
   ```
## Configuration Expressway & CUCM & NGINX
1. Configure Cisco Expressway-C:
   ```bash
   Configuration -> Unified Communications -> HTTP allow list -> Editable inbound rules
   New ->
      Description        Photos for MRA -- Jabber
      Url                http://photos.example.com:80/
      Allowed methods    GET
      Match type         Prefix match
   ```

2. Configure Cisco Call Manager:

   2.1 - LDAP System Configuration = Microsoft Active Directory: **mail**
   ```bash
   User Management -> User Settings -> UC Service -> Jabber Configuration Parameters
   Directory  PhotoUriWithToken            http://photos.example.com/mail.jpeg
   Directory  UseSipUriToResolveContacts   true
   Directory  PhotoSource                  url
   Directory  PhotoUriSubstitutionEnabled  true
   Directory  SipUri                       mail
   Directory  UdsPhotoUriWithToken         http://photos.example.com/%%uid%%.jpeg
   Directory  PhotoUriSubstitutionToken    mail
   ```
   2.2 - LDAP System Configuration = Microsoft Active Directory: **sAMAccountName**

   ```bash
   User Management -> User Settings -> UC Service -> Jabber Configuration Parameters
   Directory  PhotoUriWithToken            http://photos.example.com/sAMAccountName.jpeg
   Directory  UseSipUriToResolveContacts   true
   Directory  PhotoSource                  url
   Directory  PhotoUriSubstitutionEnabled  true
   Directory  SipUri                       mail
   Directory  UdsPhotoUriWithToken         http://photos.example.com/%%uid%%.jpeg
   Directory  PhotoUriSubstitutionToken    sAMAccountName
   ```
5. NGINX (Optional)
```bash

cat << 'EOF' > /etc/nginx/sites-available/photos.example.com.http.3005 
   server {
      listen 80;
      server_name photos.example.com;

      location / {
         proxy_pass http://127.0.0.1:3005;
         proxy_set_header Host $host;
         proxy_set_header X-Real-IP $remote_addr;
         proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      }
   }
  EOF

   ln -s /etc/nginx/sites-available/photos.example.com.http.3005 /etc/nginx/sites-enabled/

   nginx -t && sudo systemctl reload nginx && systemctl status nginx --no-pager

```


## Installation & Configuration for MS Windows

### Files

- setIIS-JabberPhotos.ps1 — Installs URL Rewrite (if missing), creates IIS site/folders, and generates web.config.
- Sync-JabberPhotos1.ps1 — Syncs AD photos by sAMAccountName (user.jpeg).
- Sync-JabberPhotos2.ps1 — Syncs AD photos by mail (user@domain.com.jpeg).
- setScheduler.ps1 — Creates an hourly Windows Scheduled Task for photo sync.
- noPhotoUser.jpeg — Default fallback avatar.

### Installation

1. Prepare the folder:
Create `C:\inetpub\JabberPhotos` and copy all .ps1 scripts and noPhotoUser.jpeg into it.
2. Edit configuration:
- In `Sync-JabberPhotos1.ps1` (or 2.ps1), set your AD path in `$SearchRootDn`
- In `setScheduler.ps1`, set the target sync script (line 15) and your DOMAIN\ (line 23)

4. Run setup (PowerShell as Administrator):
   ```powershell
   cd C:\inetpub\JabberPhotos
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   .\setIIS-JabberPhotos.ps1
   .\setScheduler.ps1

   NOTE: Enter service account credentials when prompted
   ```
5. Verify:

   Open http://photos.example.com/sAMAccountName.jpeg in a browser (or mail.jpeg)


## HTTP Endpoints

| Method   | Path                       | Auth                           | Description                                                                        |
| :------- | :------------------------- | :----------------------------- | :--------------------------------------------------------------------------------- |
| `GET`    | `/`                        | Public                         | Web gallery with predictive search, pagination, sync button, and delete actions    |
| `GET`    | `/photos/:filename`        | Public                         | Serves `<email>.jpeg` (case-insensitive) or `public/noPhotoUser.jpeg` if not found |
| `GET`    | `/api/photos`              | Public                         | Paginated & ranked file list (`?page=1&limit=50&search=...`)                       |
| `DELETE` | `/api/photos?filename=...` | Bearer `SYNC_TOKEN` (optional) | Deletes a specific photo file from `photos/`                                       |
| `POST`   | `/sync`                    | Bearer `SYNC_TOKEN` (optional) | Triggers an immediate AD sync and returns detailed execution stats                 |
| `GET`    | `/health`                  | Public                         | Healthcheck endpoint returning `{ "status": "ok", "syncing": false }`              |

## License

Copyright 2026 Sergey Sergeev

Licensed under the [Apache License, Version 2.0](LICENSE) (`SPDX-License-Identifier: Apache-2.0`).
