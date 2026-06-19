# Dr. AI Tomcat Deployment Checklist

## 1. Deploy React Build

Copy everything inside:

```text
C:\Workspace\drdhana\build
```

to:

```text
<tomcat-home>\webapps\drai
```

Confirm this file exists after copy:

```text
<tomcat-home>\webapps\drai\drai-config.js
```

For the current server, it should contain:

```js
window.DRAI_CONFIG = {
  chatApiUrl: "http://106.51.105.184:3003/api/chat"
};
```

## 2. Start Claude Backend

Tomcat serves the React UI only. Claude calls must go through the Node backend because the Anthropic API key must stay on the server.

On the server machine:

```bat
cd /d C:\Workspace\drdhana
start-drai-backend.bat
```

## 3. Verify Backend From Server

Run:

```bat
powershell -Command "Invoke-WebRequest -Uri http://localhost:3003/health -UseBasicParsing"
```

Expected:

```json
{"status":"ok"}
```

## 4. Verify Backend From Public Network

From a machine outside the server network, open:

```text
http://106.51.105.184:3003/health
```

Expected:

```json
{"status":"ok"}
```

If this fails, the browser will show a Claude fetch error. Fix Windows Firewall and router/NAT forwarding for TCP port 3003.

## 5. Open App

```text
http://106.51.105.184:8080/drai/
```

Hard refresh the browser after redeployment:

```text
Ctrl + F5
```
