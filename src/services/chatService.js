import { CHAT_API_URL } from "../config/api";

const CHAT_RESPONSE_CACHE_PREFIX = "drai-chat-cache:";
const CHAT_RESPONSE_CACHE_TTL_MS = 30 * 60 * 1000;
const CHAT_RESPONSE_CACHE_MAX_ENTRIES = 50;

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

async function createCacheKey({ prompt, selectedTechnique, mainContent }) {
  const source = stableStringify({
    prompt: String(prompt || "").trim(),
    selectedTechnique: selectedTechnique || "General",
    mainContent: mainContent || "",
  });

  if (window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(source);
    const digest = await window.crypto.subtle.digest("SHA-256", bytes);
    const hash = Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return `${CHAT_RESPONSE_CACHE_PREFIX}${hash}`;
  }

  return `${CHAT_RESPONSE_CACHE_PREFIX}${source}`;
}

function readCachedAnswer(cacheKey) {
  try {
    const rawCache = window.localStorage?.getItem(cacheKey);
    if (!rawCache) return "";

    const cached = JSON.parse(rawCache);
    if (!cached.answer || cached.expiresAt <= Date.now()) {
      window.localStorage.removeItem(cacheKey);
      return "";
    }

    return cached.answer;
  } catch (error) {
    return "";
  }
}

function pruneChatCache() {
  try {
    const entries = Object.keys(window.localStorage || {})
      .filter((key) => key.startsWith(CHAT_RESPONSE_CACHE_PREFIX))
      .map((key) => {
        const cached = JSON.parse(window.localStorage.getItem(key) || "{}");
        return { key, expiresAt: cached.expiresAt || 0 };
      })
      .sort((first, second) => first.expiresAt - second.expiresAt);

    entries
      .filter((entry) => entry.expiresAt <= Date.now())
      .forEach((entry) => window.localStorage.removeItem(entry.key));

    entries
      .slice(0, Math.max(0, entries.length - CHAT_RESPONSE_CACHE_MAX_ENTRIES))
      .forEach((entry) => window.localStorage.removeItem(entry.key));
  } catch (error) {
    // Ignore storage cleanup failures; cache is an optimization only.
  }
}

function cacheAnswer(cacheKey, answer) {
  try {
    pruneChatCache();
    window.localStorage?.setItem(
      cacheKey,
      JSON.stringify({
        answer,
        expiresAt: Date.now() + CHAT_RESPONSE_CACHE_TTL_MS,
      })
    );
  } catch (error) {
    // Ignore storage failures; backend cache still protects repeated calls.
  }
}

export async function askClaude({ prompt, selectedTechnique, mainContent }) {
  const cacheKey = await createCacheKey({ prompt, selectedTechnique, mainContent });
  const cachedAnswer = readCachedAnswer(cacheKey);
  if (cachedAnswer) {
    return cachedAnswer;
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch(CHAT_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        prompt,
        selectedTechnique,
        mainContent,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Claude API request failed with status ${response.status}.`);
    }

    const answer = data.answer || "Claude returned an empty response.";
    cacheAnswer(cacheKey, answer);
    return answer;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Claude request timed out. Check that the backend proxy is running and reachable.");
    }

    const errorMessage = String(error.message || "");
    const isNetworkError =
      error instanceof TypeError ||
      error.name === "TypeError" ||
      errorMessage.toLowerCase().includes("failed to fetch");

    if (isNetworkError) {
      throw new Error(`Unable to reach Dr. AI backend at ${CHAT_API_URL}. Start the Claude backend on the server and confirm port 3003 is reachable. For Tomcat deployment, update drai-config.js if the backend URL is different.`);
    }

    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
