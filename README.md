# Dr. AI, A Research Analysis Assistant

React application for scientific exploration, document-style research editing, plotting support, technique selection, reference citation, and AI chatbot-assisted content append.

## Local Development

The project is configured to run locally on port `3002`.

```bash
npm install
npm start
```

Open:

```text
http://localhost:3002
```

## Claude API Backend

The React browser app should not call Claude directly because that would expose the API key. This project includes a small Node backend proxy:

```text
server.js
```

Start the Claude API proxy on port `3003`:

```bash
set ANTHROPIC_API_KEY=your_claude_api_key_here
npm run server
```

You can also create a backend-only local file named `.env.server`:

```text
ANTHROPIC_API_KEY=your_claude_api_key_here
ANTHROPIC_VERSION=2023-06-01
DRAI_API_PORT=3003
CLAUDE_MODEL=claude-sonnet-4-5
```

`.env.server` is ignored by Git and is read only by `server.js`.

Optional settings:

```bash
set DRAI_API_PORT=3003
set CLAUDE_MODEL=claude-sonnet-4-5
set ALLOWED_ORIGIN=http://localhost:3002
```

By default, the React app calls the Claude proxy on port `3003` using the same host where the page is opened:

```text
http://<current-host>:3003/api/chat
```

For local development this resolves to:

```text
http://localhost:3003/api/chat
```

When deployed in Tomcat, `drai-config.js` is loaded before React starts. After copying the build into Tomcat, edit this file if needed:

```text
<tomcat-home>/webapps/drai/drai-config.js
```

Example for a Tomcat app served from `http://106.51.105.184:8080/drai/` with the Claude backend proxy running on the same server:

```js
window.DRAI_CONFIG = {
  chatApiUrl: "http://106.51.105.184:3003/api/chat"
};
```

Only set `REACT_APP_CHAT_API_URL` before `npm run build` if the API proxy is hosted somewhere different from the React app host, for example:

```bash
set REACT_APP_CHAT_API_URL=http://106.51.105.184:3003/api/chat
npm run build
```

Then run the backend proxy on the server:

```bash
set ANTHROPIC_API_KEY=your_claude_api_key_here
set DRAI_API_PORT=3003
set ALLOWED_ORIGIN=http://106.51.105.184:9090
npm run server
```

Make sure the backend port, for example `3003`, is allowed in Windows Firewall and router/NAT if accessed from outside the server.

If the deployed Tomcat page still shows `Failed to fetch`, test the backend URL directly in a browser:

```text
http://106.51.105.184:3003/health
```

If that URL does not return `{"status":"ok"}`, Tomcat is not the failing part. Start the Node backend on the server and allow/forward TCP port `3003`.

## Production Build

```bash
npm run build
```

The generated `build` folder is static and can be deployed to Tomcat 10.x.

The app uses:

```json
"homepage": "."
```

This is intentional. It allows the same build to work under Tomcat root, for example `/`, or under a context path such as `/drai/`.

## Tomcat 10.x Deployment

You already have one React application running. Do not replace its `ROOT` app unless you intentionally want DrAI to become the default site.

### Option 1: Same Tomcat, Different Context Path

Use this when the existing app can stay on the same Tomcat port.

1. Build the DrAI app:

```bash
npm run build
```

2. Create a new webapp folder:

```text
<tomcat-home>/webapps/drai/
```

3. Copy all files inside:

```text
C:/Workspace/drdhana/build/
```

into:

```text
<tomcat-home>/webapps/drai/
```

4. Restart Tomcat.

5. Open using your static IP:

```text
http://106.51.105.184:<existing-tomcat-port>/drai/
```

Example:

```text
http://106.51.105.184:8080/drai/
```

### Option 2: DrAI on Its Own Tomcat Port

Use this when DrAI must run on a different port from the existing React app.

Recommended approach: run a separate Tomcat 10.x instance for DrAI.

Example DrAI Tomcat port:

```text
9090
```

In the DrAI Tomcat `conf/server.xml`, set the HTTP Connector:

```xml
<Connector port="9090"
           protocol="HTTP/1.1"
           connectionTimeout="20000"
           redirectPort="8443" />
```

Then deploy DrAI as the root app for that Tomcat instance:

```text
<drai-tomcat-home>/webapps/ROOT/
```

Copy all files from:

```text
C:/Workspace/drdhana/build/
```

into:

```text
<drai-tomcat-home>/webapps/ROOT/
```

Start the DrAI Tomcat instance.

Open:

```text
http://106.51.105.184:9090/
```

If DrAI is deployed on Tomcat port `9090` and the Claude proxy also runs on the same server using port `3003`, no React API URL override is required. The app will call:

```text
http://106.51.105.184:3003/api/chat
```

## Firewall / Router Requirement

For access through your static IP, the selected Tomcat port must be allowed.

If using port `9090`, make sure:

- Windows Firewall allows inbound TCP `9090`.
- Router/NAT forwards external TCP `9090` to the server machine.
- Tomcat is listening on `0.0.0.0`, not only `localhost`.

## Recommended URLs

Same Tomcat, context path:

```text
http://106.51.105.184:8080/drai/
```

Separate Tomcat port:

```text
http://106.51.105.184:9090/
```
