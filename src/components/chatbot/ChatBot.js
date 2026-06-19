import { startPanelResize } from "../../utils/panelResize";

function ChatBot({
  isChatMinimized,
  setIsChatMinimized,
  messages,
  isChatLoading,
  chatEndRef,
  question,
  setQuestion,
  sendMessage,
  appendLatestAiResponse,
  hasClaudeResponse,
}) {
  return (
    <aside
      className={`chat-window resizable-panel ${isChatMinimized ? "minimized" : ""}`}
      aria-label="AI chatbot window"
      data-min-width="300"
      data-min-height="360"
    >
      <div className="chat-header">
        <span className="chat-avatar">AI</span>
        <div>
          <h2>AI Chat Bot</h2>
          <p>Search, summarize, and append into Main Window</p>
        </div>
        <div className="chat-controls" aria-label="Chat window controls">
          {isChatMinimized && <span className="minimized-label">Minimized</span>}
          <button
            type="button"
            title={isChatMinimized ? "Maximize chat" : "Minimize chat"}
            onClick={() => setIsChatMinimized((current) => !current)}
          >
            {isChatMinimized ? "[ ]" : "-"}
          </button>
        </div>
      </div>

      {!isChatMinimized && (
        <>
          <div className="chat-messages">
            {messages.map((message, index) => (
              <article key={`${message.role}-${index}`} className={message.role}>
                {message.text}
              </article>
            ))}
            {isChatLoading && (
              <article className="assistant loading">Claude is thinking...</article>
            )}
            <span ref={chatEndRef} />
          </div>

          <div className="chat-input">
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Ask about XRD, SEM, TEM, plotting, citations, or interpretation..."
              disabled={isChatLoading}
            />
            <div className="chat-actions">
              <button
                type="button"
                onClick={sendMessage}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    sendMessage();
                  }
                }}
                disabled={isChatLoading}
              >
                {isChatLoading ? "Asking..." : "Ask"}
              </button>
              <button
                type="button"
                onClick={appendLatestAiResponse}
                disabled={!hasClaudeResponse || isChatLoading}
                title={!hasClaudeResponse ? "Ask Claude first, then append the response." : "Append latest Claude response to Main Window"}
              >
                Append
              </button>
            </div>
          </div>
        </>
      )}

      {!isChatMinimized && (
        <button
          type="button"
          className="panel-resize-handle"
          aria-label="Resize AI Chat Bot"
          title="Drag to resize AI Chat Bot"
          onPointerDown={startPanelResize}
        />
      )}
    </aside>
  );
}

export default ChatBot;
