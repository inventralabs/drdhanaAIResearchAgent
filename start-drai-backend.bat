@echo off
cd /d "%~dp0"

if not exist ".env.server" (
  echo Missing .env.server. Create it with ANTHROPIC_API_KEY, DRAI_API_PORT, and CLAUDE_MODEL.
  exit /b 1
)

npm run server
