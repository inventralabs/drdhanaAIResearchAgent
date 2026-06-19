function getDefaultChatApiUrl() {
  if (typeof window === "undefined") {
    return "http://localhost:3003/api/chat";
  }

  const isLocalHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  if (isLocalHost) {
    return "http://localhost:3003/api/chat";
  }

  return `${window.location.protocol}//${window.location.hostname}:3003/api/chat`;
}

function getRuntimeChatApiUrl() {
  if (typeof window === "undefined") {
    return "";
  }

  return window.DRAI_CONFIG?.chatApiUrl || "";
}

function normalizeChatApiUrl(apiUrl) {
  if (typeof window === "undefined" || !apiUrl) {
    return apiUrl;
  }

  const isLocalHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const isLocalApiUrl = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(apiUrl);

  if (!isLocalHost && isLocalApiUrl) {
    return getDefaultChatApiUrl();
  }

  return apiUrl;
}

export const CHAT_API_URL = normalizeChatApiUrl(
  getRuntimeChatApiUrl() || process.env.REACT_APP_CHAT_API_URL || getDefaultChatApiUrl()
);

export const REFERENCE_SEARCH_API_URL = CHAT_API_URL.replace(
  /\/api\/chat$/,
  "/api/references/search"
);
