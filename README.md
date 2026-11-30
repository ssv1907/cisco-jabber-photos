# Cisco Jabber Photos via Active Directory Sync

[![Apache-2.0](https://img.shields.io/badge/license-Apache_2.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-v26-brightgreen.svg)](https://nodejs.org)

Service for automatic synchronization, storage, and delivery of employee photos from a corporate Active Directory catalog (via `LDAPS`), complete with a built-in web interface for administration.

## How the System Works

### 1. Automatic Domain Controller Selection and Active Directory Extraction

When synchronization starts, the script automatically discovers all specified servers (`LDP_SERVER_*`) in the environment variables and runs a parallel speed check of the secure TLS connection (`port 636`). The query is executed against the domain controller with the lowest response latency. The selection filters strictly for active employee accounts that have a work phone number, an email address, and a populated `thumbnailPhoto` attribute.

### 2. Smart Updates and Local Cache Protection

To avoid unnecessary disk wear, each photo is compared byte-by-byte against the existing file (`<email>.jpeg`) before saving. Only new or updated photos are written to disk, while photos of terminated or disabled employees are automatically removed. If all domain controllers are unreachable or return an empty response, synchronization is safely aborted, leaving previously saved photos untouched.

### 3. Photo Delivery and Default Fallback Avatar

An Express-based web server serves photos via direct links in the Jabber ID (JID) `user@example.com.jpeg` format with caching and lowercase URL normalization. If a photo for the requested employee is missing, the server automatically returns a fallback placeholder image (`public/noPhotoUser.jpeg`) so that broken icons never appear in corporate portals or messengers.

### 4. Web Gallery with Predictive Search and Pagination

The main page provides an administration panel displaying all downloaded files. It features server-side pagination, predictive search with autocomplete and match highlighting, a manual synchronization trigger button that displays detailed execution statistics (how many files were updated, skipped, or removed), and the ability to delete individual photos. Critical actions (deletion and triggering synchronization) can be protected with a secret token (`SYNC_TOKEN`).

<img width="1705" height="648" alt="screenshot1" src="https://github.com/user-attachments/assets/09eaee85-c1db-4593-9e65-df394874fbe8" />

### 5. Zero-Dependency Background Scheduler

To keep the photo database continuously up to date, the project includes a standalone background worker (`src/cron.js`). Built purely on standard Node.js capabilities without external dependencies, it runs an initial synchronization on startup and repeats it at a configurable interval (every hour by default), preventing overlapping parallel runs.

## Project Structure

```text
jb-photos/
├── certs/                  # Trusted chain CA .crt certificates for LDAPS (gitignored)
├── photos/                 # Synced <email>.jpeg files (gitignored, auto-created)
├── public/                 # Frontend static assets
│   ├── index.html          # Gallery UI markup
│   ├── style.css           # Gallery styles
│   ├── app.js              # Predictive search, pagination, sync & delete logic
│   └── noPhotoUser.jpeg    # Fallback placeholder avatar
├── src/                    # Backend modules
│   ├── config.js           # Native .env loader and configuration constants
│   ├── ldapSync.js         # LDAPS server race, photo download, and stale cleanup
│   ├── photoService.js     # Filesystem listing, ranking, pagination, and deletion
│   ├── routes.js           # Express REST API endpoints
│   └── cron.js             # Standalone periodic sync scheduler
├── server.js               # Express entry point
├── package.json
├── .env.example
└── LICENSE
```

## Prerequisites

- **Node.js** `>= 20.12.0` (required for native `process.loadEnvFile()`).
- Trusted CA certificate chain (including ROOT, POLICY (if available), and INTERMEDIATE) in .CRT format should be placed inside ./certs/ (or a custom directory set via CERT_DIR) to verify LDAPS (:636) connections.

## Installation & Configuration

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create your `.env` file from the example template:

   ```bash
   cp .env.example .env
   ```

3. Edit `.env` with your Active Directory settings:

   ```env
   PORT=3000
   SYNC_TOKEN=change_me_to_strong_secret
   SYNC_INTERVAL_MIN=60

   LDP_SERVER_1=dc1.example.com
   LDP_SERVER_2=dc2.example.com

   LDP_BASE_DN=DC=example,DC=com
   LDP_BIND=CN=ldap-reader,OU=ServiceAccounts,DC=example,DC=com
   LDP_PASSWORD=your_ldap_password

   CERT_DIR=./certs
   ```

4. Place your domain controller CA `.pem` file(s) into `./certs/` and your fallback image into `public/noPhotoUser.jpeg`.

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

### Run the Background Scheduler (Cron Worker)

Runs an initial sync on startup and repeats every `SYNC_INTERVAL_MIN` minutes (default: `60`):

```bash
npm run cron
```

## Production Deployment with PM2

To run both the web server (`jb-photos-web`) and the hourly sync worker (`jb-photos-cron`) as persistent background services on Linux:

1. Install PM2 globally:

   ```bash
   npm install -g pm2
   ```

2. Start both applications using the included `ecosystem.config.js`:

   ```bash
   pm2 start ecosystem.config.js
   ```

3. Configure PM2 to start automatically on system boot:

   ```bash
   pm2 startup
   # Run the sudo command output by pm2 startup, then save the process list:
   pm2 save
   ```

4. Useful PM2 management commands:
   ```bash
   pm2 status                        # Check status of web and cron processes
   pm2 logs                          # Stream combined logs from ./logs/
   pm2 restart ecosystem.config.js   # Restart both services after config changes
   ```
5. Configure Cisco Expressway-C:

    ```
    Configuration -> Unified Communications -> HTTP allow list -> Editable inbound rules
       New ->
          Description        Photos for MRA -- Jabber
          Url                http://serverWithPhotos:80/
          Allowed methods    GET
          Match type         Prefix match
    ```

6. Configure Cisco Call Manager:

    ```
    User Management -> User Settings -> UC Service -> Jabber Configuration Parameters
       Directory  PhotoUriWithToken            http://serverWithPhotos/mail.jpeg
       Directory  UseSipUriToResolveContacts   true
       Directory  PhotoSource                  url
       Directory  PhotoUriSubstitutionEnable   true
       Directory  SipUri                       mail
       Directory  UdsPhotoUriWithToken         http://serverWithPhotos/%%uid%%.jpeg
       Directory  PhotoUriSubstitutionToken    mail
    ```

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
