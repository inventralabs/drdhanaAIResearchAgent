const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");

function loadServerEnv() {
  const envPath = path.join(__dirname, ".env.server");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) return;

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();

    if (key && process.env[key] === undefined) {
      process.env[key] = value.replace(/^["']|["']$/g, "");
    }
  });
}

loadServerEnv();

const PORT = Number(process.env.DRAI_API_PORT || 3003);
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-4-5";
const API_KEY = process.env.ANTHROPIC_API_KEY;
const ANTHROPIC_VERSION = process.env.ANTHROPIC_VERSION || "2023-06-01";
const CHAT_CACHE_TTL_MS = Number(process.env.CHAT_CACHE_TTL_MS || 30 * 60 * 1000);
const CHAT_CACHE_MAX_ENTRIES = Number(process.env.CHAT_CACHE_MAX_ENTRIES || 100);
const chatResponseCache = new Map();

const corsHeaders = {
  "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN || "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
  "Access-Control-Allow-Headers": "Content-Type",
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    ...corsHeaders,
    "Content-Type": "application/json",
  });
  res.end(JSON.stringify(payload));
}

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

function createChatCacheKey(prompt, context) {
  return stableStringify({
    prompt: String(prompt || "").trim(),
    selectedTechnique: String(context.selectedTechnique || "General"),
    mainContent: String(context.mainContent || ""),
    model: MODEL,
  });
}

function getCachedChatResponse(cacheKey) {
  const cached = chatResponseCache.get(cacheKey);
  if (!cached) return null;

  if (cached.expiresAt <= Date.now()) {
    chatResponseCache.delete(cacheKey);
    return null;
  }

  chatResponseCache.delete(cacheKey);
  chatResponseCache.set(cacheKey, cached);
  return cached.answer;
}

function cacheChatResponse(cacheKey, answer) {
  if (!CHAT_CACHE_TTL_MS || CHAT_CACHE_TTL_MS < 1 || CHAT_CACHE_MAX_ENTRIES < 1) {
    return;
  }

  chatResponseCache.set(cacheKey, {
    answer,
    expiresAt: Date.now() + CHAT_CACHE_TTL_MS,
  });

  while (chatResponseCache.size > CHAT_CACHE_MAX_ENTRIES) {
    const oldestKey = chatResponseCache.keys().next().value;
    chatResponseCache.delete(oldestKey);
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("Request body is too large."));
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function callClaude(prompt, context) {
  const payload = JSON.stringify({
    model: MODEL,
    max_tokens: 1200,
    system:
      "You are Dr. AI, a scientific research analysis assistant. Provide clear, structured, technically careful answers. Include assumptions, analysis steps, and reference-citation guidance when useful.",
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Selected technique: ${context.selectedTechnique || "General"}\n\nMain window content:\n${context.mainContent || "No main content yet."}\n\nUser question:\n${prompt}`,
          },
        ],
      },
    ],
  });

  const options = {
    hostname: "api.anthropic.com",
    path: "/v1/messages",
    method: "POST",
    headers: {
      "content-type": "application/json",
      "content-length": Buffer.byteLength(payload),
      "x-api-key": API_KEY,
      "anthropic-version": ANTHROPIC_VERSION,
    },
  };

  return new Promise((resolve, reject) => {
    const request = https.request(options, (response) => {
      let data = "";
      response.on("data", (chunk) => {
        data += chunk;
      });
      response.on("end", () => {
        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch (error) {
          reject(new Error("Claude API returned an unreadable response."));
          return;
        }

        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(parsed.error?.message || "Claude API request failed."));
          return;
        }

        const text = (parsed.content || [])
          .filter((item) => item.type === "text")
          .map((item) => item.text)
          .join("\n\n")
          .trim();

        resolve(text || "Claude returned an empty response.");
      });
    });

    request.on("error", reject);
    request.write(payload);
    request.end();
  });
}

function formatAuthor(author) {
  if (!author) return "Unknown author";

  const family = author.family || "";
  const initials = (author.given || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}.`)
    .join(" ");

  return [family, initials].filter(Boolean).join(", ") || "Unknown author";
}

function getPublishedYear(item) {
  const dateParts =
    item.published?.["date-parts"] ||
    item["published-print"]?.["date-parts"] ||
    item["published-online"]?.["date-parts"] ||
    item.issued?.["date-parts"];

  return String(dateParts?.[0]?.[0] || "n.d.");
}

function mapCrossrefItem(item, index) {
  const author = item.author?.[0];
  const journal = item["container-title"]?.[0] || item.publisher || "Journal details unavailable";
  const publisher = item.publisher || "Publisher unavailable";
  const doi = item.DOI || "";

  return {
    id: doi || `crossref-${index}-${Date.now()}`,
    author: formatAuthor(author),
    year: getPublishedYear(item),
    title: item.title?.[0] || "Untitled article",
    journal,
    country: item["publisher-location"] || "International",
    authorDetails: publisher,
    doi,
    url: item.URL || (doi ? `https://doi.org/${doi}` : ""),
  };
}

function searchReferences(query) {
  const pathName = `/works?query.bibliographic=${encodeURIComponent(query)}&rows=8&select=DOI,title,author,published,published-print,published-online,issued,container-title,publisher,publisher-location,URL`;

  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        hostname: "api.crossref.org",
        path: pathName,
        method: "GET",
        headers: {
          accept: "application/json",
          "user-agent": "DrAIResearchAssistant/1.0 (mailto:contact@inventralabs.com)",
        },
      },
      (response) => {
        let data = "";
        response.on("data", (chunk) => {
          data += chunk;
        });
        response.on("end", () => {
          try {
            const parsed = JSON.parse(data);
            if (response.statusCode < 200 || response.statusCode >= 300) {
              reject(new Error(parsed.message || "Reference search failed."));
              return;
            }

            const references = (parsed.message?.items || []).map(mapCrossrefItem);
            resolve(references);
          } catch (error) {
            reject(new Error("Reference search returned an unreadable response."));
          }
        });
      }
    );

    request.setTimeout(15000, () => {
      request.destroy(new Error("Reference search timed out."));
    });
    request.on("error", reject);
    request.end();
  });
}

const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  if (req.method === "GET" && requestUrl.pathname === "/health") {
    sendJson(res, 200, { status: "ok" });
    return;
  }

  if (req.method === "GET" && requestUrl.pathname === "/api/references/search") {
    const query = (requestUrl.searchParams.get("q") || "").trim();
    if (!query) {
      sendJson(res, 200, { references: [] });
      return;
    }

    try {
      const references = await searchReferences(query);
      sendJson(res, 200, { references });
    } catch (error) {
      sendJson(res, 500, { error: error.message || "Reference search failed." });
    }
    return;
  }

  if (req.method !== "POST" || requestUrl.pathname !== "/api/chat") {
    sendJson(res, 404, { error: "Not found" });
    return;
  }

  if (!API_KEY) {
    sendJson(res, 500, {
      error: "ANTHROPIC_API_KEY is not configured on the backend server.",
    });
    return;
  }

  try {
    const body = await readBody(req);
    const payload = JSON.parse(body || "{}");
    const prompt = String(payload.prompt || "").trim();

    if (!prompt) {
      sendJson(res, 400, { error: "Prompt is required." });
      return;
    }

    const chatContext = {
      selectedTechnique: payload.selectedTechnique,
      mainContent: payload.mainContent,
    };
    const cacheKey = createChatCacheKey(prompt, chatContext);
    const cachedAnswer = getCachedChatResponse(cacheKey);

    if (cachedAnswer) {
      sendJson(res, 200, { answer: cachedAnswer, cached: true });
      return;
    }

    const answer = await callClaude(prompt, {
      selectedTechnique: chatContext.selectedTechnique,
      mainContent: chatContext.mainContent,
    });
    cacheChatResponse(cacheKey, answer);

    sendJson(res, 200, { answer, cached: false });
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Unable to call Claude API." });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`DrAI Claude API proxy is running on http://0.0.0.0:${PORT}`);
});
