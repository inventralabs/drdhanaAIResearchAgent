import { useEffect, useRef, useState } from "react";
import { REFERENCE_SEARCH_API_URL } from "../../config/api";
import { startPanelResize } from "../../utils/panelResize";
import EditorToolbar from "./EditorToolbar";

const DEFAULT_PICKER_POSITION = { top: 120, left: 24 };
const MAX_REFERENCE_QUERY_LENGTH = 180;

function getSentenceAroundCursor(content, cursorPosition) {
  const beforeCursor = content.slice(0, cursorPosition);
  const afterCursor = content.slice(cursorPosition);
  const sentenceStart = Math.max(
    beforeCursor.lastIndexOf("."),
    beforeCursor.lastIndexOf("?"),
    beforeCursor.lastIndexOf("!"),
    beforeCursor.lastIndexOf("\n")
  );
  const nextSentenceEndCandidates = [".", "?", "!", "\n"]
    .map((separator) => {
      const index = afterCursor.indexOf(separator);
      return index === -1 ? -1 : cursorPosition + index;
    })
    .filter((index) => index >= cursorPosition);
  const sentenceEnd =
    nextSentenceEndCandidates.length > 0
      ? Math.min(...nextSentenceEndCandidates)
      : content.length;

  return content
    .slice(sentenceStart + 1, sentenceEnd)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_REFERENCE_QUERY_LENGTH);
}

function isNodeInside(parent, node) {
  return !!parent && !!node && (parent === node || parent.contains(node));
}

function getTextOffset(root, targetNode, targetOffset) {
  let offset = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node === targetNode) {
      return offset + targetOffset;
    }
    offset += node.textContent.length;
  }

  return offset;
}

function getSelectionInfo(editor) {
  const selection = window.getSelection();
  if (!editor || !selection || selection.rangeCount === 0) {
    return { start: 0, end: 0, text: "" };
  }

  const range = selection.getRangeAt(0);
  if (!isNodeInside(editor, range.startContainer) || !isNodeInside(editor, range.endContainer)) {
    return { start: 0, end: 0, text: "" };
  }

  const start = getTextOffset(editor, range.startContainer, range.startOffset);
  const end = getTextOffset(editor, range.endContainer, range.endOffset);

  return {
    start: Math.min(start, end),
    end: Math.max(start, end),
    text: selection.toString().replace(/\s+/g, " ").trim(),
  };
}

function getEditorPlainText(editor) {
  return (editor?.innerText ?? editor?.textContent ?? "").replace(/\u00a0/g, " ");
}

function isStyleMatch(element, property, value) {
  if (!element || element.nodeType !== Node.ELEMENT_NODE) return false;
  return element.style?.[property] === value;
}

function findStyledAncestor(node, editor, property, value) {
  let current = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;

  while (current && current !== editor) {
    if (isStyleMatch(current, property, value)) {
      return current;
    }
    current = current.parentElement;
  }

  return null;
}

function getRangeEdgeNode(container, offset, isEnd) {
  if (container.nodeType === Node.TEXT_NODE) {
    return container;
  }

  const childNodes = Array.from(container.childNodes || []);
  if (isEnd) {
    return childNodes[Math.max(0, offset - 1)] || container;
  }

  return childNodes[offset] || container;
}

function MainEditor({
  mainContent,
  setMainContent,
  mainHtml,
  setMainHtml,
  contentVersion,
  fontFamily,
  setFontFamily,
  fontSize,
  setFontSize,
  lineSpacing,
  setLineSpacing,
  alignment,
  setAlignment,
  isBold,
  setIsBold,
  isItalic,
  setIsItalic,
  references,
  onAddCitation,
  onPrint,
}) {
  const editorRef = useRef(null);
  const pickerRef = useRef(null);
  const searchInputRef = useRef(null);
  const savedRangeRef = useRef(null);
  const appliedContentVersionRef = useRef(contentVersion);
  const [cursorPosition, setCursorPosition] = useState(0);
  const [isCitationPickerOpen, setIsCitationPickerOpen] = useState(false);
  const [citationSearch, setCitationSearch] = useState("");
  const [internetReferences, setInternetReferences] = useState([]);
  const [isReferenceSearchLoading, setIsReferenceSearchLoading] = useState(false);
  const [referenceSearchError, setReferenceSearchError] = useState("");
  const [pickerPosition, setPickerPosition] = useState(DEFAULT_PICKER_POSITION);

  const saveEditorSelection = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (!isNodeInside(editor, range.startContainer) || !isNodeInside(editor, range.endContainer)) {
      return;
    }

    savedRangeRef.current = range.cloneRange();
    setCursorPosition(getSelectionInfo(editor).start);
  };

  const restoreEditorSelection = () => {
    const editor = editorRef.current;
    const savedRange = savedRangeRef.current;
    if (!editor || !savedRange) return false;

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(savedRange);
    editor.focus();
    return true;
  };

  const getActiveEditorSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();

    if (editor && selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (isNodeInside(editor, range.startContainer) && isNodeInside(editor, range.endContainer)) {
        return selection;
      }
    }

    restoreEditorSelection();
    return window.getSelection();
  };

  const syncEditorContent = () => {
    const editor = editorRef.current;
    if (!editor) return;
    setMainContent(getEditorPlainText(editor));
    setMainHtml(editor.innerHTML || "");
    saveEditorSelection();
  };

  const applySelectionStyle = (style) => {
    const editor = editorRef.current;
    if (!editor) return;

    const selection = getActiveEditorSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

    const range = selection.getRangeAt(0);
    if (!isNodeInside(editor, range.startContainer) || !isNodeInside(editor, range.endContainer)) {
      return;
    }

    const span = document.createElement("span");
    Object.assign(span.style, style);
    span.appendChild(range.extractContents());
    range.insertNode(span);
    range.selectNodeContents(span);
    selection.removeAllRanges();
    selection.addRange(range);
    savedRangeRef.current = range.cloneRange();
    syncEditorContent();
  };

  const toggleSelectionStyle = (property, value) => {
    const editor = editorRef.current;
    if (!editor) return;

    const selection = getActiveEditorSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

    const range = selection.getRangeAt(0);
    if (!isNodeInside(editor, range.startContainer) || !isNodeInside(editor, range.endContainer)) {
      return;
    }

    const selectedText = selection.toString();
    const matchingStyledElement = Array.from(editor.querySelectorAll("span")).find(
      (element) =>
        isStyleMatch(element, property, value) &&
        element.textContent === selectedText &&
        range.intersectsNode(element)
    );

    if (matchingStyledElement) {
      const unwrappedText = document.createTextNode(matchingStyledElement.textContent);
      matchingStyledElement.replaceWith(unwrappedText);

      const nextRange = document.createRange();
      nextRange.selectNodeContents(unwrappedText);
      selection.removeAllRanges();
      selection.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
      syncEditorContent();
      return;
    }

    const startStyledAncestor = findStyledAncestor(
      getRangeEdgeNode(range.startContainer, range.startOffset, false),
      editor,
      property,
      value
    );
    const endStyledAncestor = findStyledAncestor(
      getRangeEdgeNode(range.endContainer, range.endOffset, true),
      editor,
      property,
      value
    );

    const commonStyledAncestor =
      startStyledAncestor && startStyledAncestor.contains(endStyledAncestor)
        ? startStyledAncestor
        : endStyledAncestor && endStyledAncestor.contains(startStyledAncestor)
          ? endStyledAncestor
          : startStyledAncestor === endStyledAncestor
            ? startStyledAncestor
            : null;

    if (commonStyledAncestor) {
      const unwrappedText = document.createTextNode(commonStyledAncestor.textContent);
      commonStyledAncestor.replaceWith(unwrappedText);

      const nextRange = document.createRange();
      nextRange.selectNodeContents(unwrappedText);
      selection.removeAllRanges();
      selection.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
      syncEditorContent();
      return;
    }

    applySelectionStyle({ [property]: value });
  };

  const applyCommand = (command, value) => {
    const editor = editorRef.current;
    if (!editor) return;
    const selection = getActiveEditorSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

    document.execCommand(command, false, value);
    syncEditorContent();
  };

  const changeFontFamily = (value) => {
    restoreEditorSelection();
    applySelectionStyle({ fontFamily: value });
    setFontFamily(value);
  };

  const changeFontSize = (value) => {
    restoreEditorSelection();
    applySelectionStyle({ fontSize: `${value}px` });
    setFontSize(value);
  };

  const changeLineSpacing = (value) => {
    restoreEditorSelection();
    applySelectionStyle({ lineHeight: value });
    setLineSpacing(value);
  };

  const changeAlignment = (value) => {
    setAlignment(value);
    const commandMap = {
      left: "justifyLeft",
      center: "justifyCenter",
      right: "justifyRight",
      justify: "justifyFull",
    };
    applyCommand(commandMap[value] || "justifyLeft");
  };

  const toggleBold = () => {
    toggleSelectionStyle("fontWeight", "700");
  };

  const toggleItalic = () => {
    toggleSelectionStyle("fontStyle", "italic");
  };

  const calculateTextEstimatePickerPosition = (positionOverride = cursorPosition) => {
    const editor = editorRef.current;
    if (!editor) return DEFAULT_PICKER_POSITION;

    const position = positionOverride;
    const contentUntilCursor = mainContent.slice(0, position);
    const lines = contentUntilCursor.split("\n");
    const currentLineIndex = lines.length - 1;
    const currentColumn = lines[currentLineIndex]?.length || 0;
    const computedStyle = window.getComputedStyle(editor);
    const lineHeight = Number.parseFloat(computedStyle.lineHeight) || 24;
    const fontSize = Number.parseFloat(computedStyle.fontSize) || 16;
    const characterWidth = fontSize * 0.58;
    const paddingTop = Number.parseFloat(computedStyle.paddingTop) || 14;
    const paddingLeft = Number.parseFloat(computedStyle.paddingLeft) || 14;
    const maxLeft = Math.max(24, editor.clientWidth - 340);
    const maxTop = Math.max(72, editor.clientHeight - 230);

    return {
      top: Math.min(
        maxTop,
        Math.max(72, editor.offsetTop + paddingTop + currentLineIndex * lineHeight - editor.scrollTop + 28)
      ),
      left: Math.min(
        maxLeft,
        Math.max(24, editor.offsetLeft + paddingLeft + currentColumn * characterWidth + 10 - editor.scrollLeft)
      ),
    };
  };

  const calculatePickerPosition = (positionOverride = cursorPosition) => {
    const editor = editorRef.current;
    const panel = editor?.closest(".work-panel");
    if (!editor || !panel) {
      return calculateTextEstimatePickerPosition(positionOverride);
    }

    const selection = window.getSelection();
    const activeRange =
      savedRangeRef.current ||
      (selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null);

    if (!activeRange || !isNodeInside(editor, activeRange.startContainer)) {
      return calculateTextEstimatePickerPosition(positionOverride);
    }

    const range = activeRange.cloneRange();
    if (!range.collapsed) {
      range.collapse(false);
    }

    if (typeof range.getBoundingClientRect !== "function") {
      return calculateTextEstimatePickerPosition(positionOverride);
    }

    let caretRect = range.getBoundingClientRect();
    if ((!caretRect || (caretRect.width === 0 && caretRect.height === 0)) && range.startContainer.nodeType === Node.TEXT_NODE) {
      const textNode = range.startContainer;
      const probeRange = document.createRange();
      const startOffset = Math.max(0, range.startOffset - 1);
      probeRange.setStart(textNode, startOffset);
      probeRange.setEnd(textNode, range.startOffset);
      if (typeof probeRange.getBoundingClientRect === "function") {
        caretRect = probeRange.getBoundingClientRect();
      }
    }

    if (!caretRect || (caretRect.width === 0 && caretRect.height === 0)) {
      return calculateTextEstimatePickerPosition(positionOverride);
    }

    const panelRect = panel.getBoundingClientRect();
    const editorRect = editor.getBoundingClientRect();
    const pickerWidth = 360;
    const pickerHeight = 238;
    const leftFromCaret = caretRect.left - panelRect.left + editor.scrollLeft + 12;
    const topFromCaret = caretRect.bottom - panelRect.top + editor.scrollTop + 8;
    const maxLeft = Math.max(8, editorRect.right - panelRect.left - pickerWidth - 8);
    const maxTop = Math.max(44, editorRect.bottom - panelRect.top - pickerHeight - 8);

    return {
      top: Math.max(44, Math.min(maxTop, topFromCaret)),
      left: Math.max(8, Math.min(maxLeft, leftFromCaret)),
    };
  };

  const openCitationPicker = () => {
    const editor = editorRef.current;
    restoreEditorSelection();
    const selectionInfo = getSelectionInfo(editor);
    const nextCursorPosition = selectionInfo.start || cursorPosition;
    const selectedText = selectionInfo.text;
    const queryFromSentence =
      selectedText || getSentenceAroundCursor(mainContent, nextCursorPosition);

    if (!queryFromSentence || queryFromSentence.length < 3) {
      setIsCitationPickerOpen(false);
      setInternetReferences([]);
      setReferenceSearchError("");
      editor?.focus();
      return;
    }

    setCursorPosition(nextCursorPosition);
    setPickerPosition(calculatePickerPosition(nextCursorPosition));
    setCitationSearch(queryFromSentence.slice(0, MAX_REFERENCE_QUERY_LENGTH));
    setInternetReferences([]);
    setReferenceSearchError("");
    setIsCitationPickerOpen(true);

    window.requestAnimationFrame(() => {
      const searchInput = searchInputRef.current;
      if (!searchInput) return;
      searchInput.focus();
      searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
    });
  };

  const closeCitationPicker = () => {
    setIsCitationPickerOpen(false);
  };

  const getLineNumber = (position) => {
    return mainContent.slice(0, position).split("\n").length;
  };

  const insertCitation = (reference) => {
    const insertionPoint = cursorPosition;

    onAddCitation(reference, getLineNumber(insertionPoint));
    setIsCitationPickerOpen(false);

    window.requestAnimationFrame(() => {
      if (!editorRef.current) return;
      editorRef.current.focus();
      restoreEditorSelection();
      setCursorPosition(insertionPoint);
    });
  };

  const filteredReferences = references.filter((reference) => {
    const searchText = citationSearch.trim().toLowerCase();
    if (!searchText) return true;

    return [
      reference.author,
      reference.authorDetails,
      reference.year,
      reference.title,
      reference.journal,
      reference.country,
    ]
      .join(" ")
      .toLowerCase()
      .includes(searchText);
  });

  const visibleReferences = citationSearch.trim() ? internetReferences : filteredReferences;

  useEffect(() => {
    const handleSelectionChange = () => {
      const editor = editorRef.current;
      const selection = window.getSelection();
      if (!editor || !selection || selection.rangeCount === 0) return;

      const range = selection.getRangeAt(0);
      if (!isNodeInside(editor, range.startContainer) || !isNodeInside(editor, range.endContainer)) {
        return;
      }

      savedRangeRef.current = range.cloneRange();
      setCursorPosition(getSelectionInfo(editor).start);
    };

    document.addEventListener("selectionchange", handleSelectionChange);

    return () => {
      document.removeEventListener("selectionchange", handleSelectionChange);
    };
  });

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;

    const isExternalContentUpdate = appliedContentVersionRef.current !== contentVersion;
    if (document.activeElement === editor && !isExternalContentUpdate) return;

    if (mainHtml && editor.innerHTML !== mainHtml) {
      editor.innerHTML = mainHtml;
      appliedContentVersionRef.current = contentVersion;
      return;
    }

    if (!mainHtml && getEditorPlainText(editor) !== mainContent) {
      editor.textContent = mainContent;
      appliedContentVersionRef.current = contentVersion;
    }
  }, [mainContent, mainHtml, contentVersion]);

  useEffect(() => {
    if (!isCitationPickerOpen) return undefined;

    const searchText = citationSearch.trim();
    if (searchText.length < 3) {
      setInternetReferences([]);
      setReferenceSearchError("");
      setIsReferenceSearchLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setIsReferenceSearchLoading(true);
      setReferenceSearchError("");

      try {
        const response = await fetch(
          `${REFERENCE_SEARCH_API_URL}?q=${encodeURIComponent(searchText)}`,
          { signal: controller.signal }
        );
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.error || "Reference search failed.");
        }

        setInternetReferences(data.references || []);
      } catch (error) {
        if (error.name !== "AbortError") {
          setInternetReferences([]);
          setReferenceSearchError(error.message || "Reference search failed.");
        }
      } finally {
        setIsReferenceSearchLoading(false);
      }
    }, 450);

    return () => {
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [citationSearch, isCitationPickerOpen]);

  useEffect(() => {
    if (!isCitationPickerOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        closeCitationPicker();
      }
    };

    const handleMouseDown = (event) => {
      if (pickerRef.current?.contains(event.target)) {
        return;
      }

      closeCitationPicker();
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [isCitationPickerOpen]);

  return (
    <section
      className="work-panel resizable-panel"
      aria-label="Main document editor"
      data-min-width="360"
      data-min-height="320"
    >
      <EditorToolbar
        fontFamily={fontFamily}
              setFontFamily={changeFontFamily}
        fontSize={fontSize}
              setFontSize={changeFontSize}
        lineSpacing={lineSpacing}
              setLineSpacing={changeLineSpacing}
        alignment={alignment}
              setAlignment={changeAlignment}
        isBold={isBold}
              setIsBold={toggleBold}
        isItalic={isItalic}
              setIsItalic={toggleItalic}
        isCitationPickerOpen={isCitationPickerOpen}
        onOpenCitationPicker={openCitationPicker}
        onPrint={onPrint}
        onPreserveSelection={saveEditorSelection}
      />

      <div
        ref={editorRef}
        className="document-editor rich-document-editor"
        data-testid="main-editor"
        contentEditable
        suppressContentEditableWarning
        data-placeholder="Type research content here. AI responses can be appended into this main window."
        onInput={syncEditorContent}
        onClick={saveEditorSelection}
        onKeyUp={saveEditorSelection}
        onMouseUp={saveEditorSelection}
        onScroll={() => {
          if (isCitationPickerOpen) {
            setPickerPosition(calculatePickerPosition(cursorPosition));
          }
        }}
      />

      {isCitationPickerOpen && (
        <div
          ref={pickerRef}
          className="citation-picker"
          aria-label="Search and select article reference"
          style={{
            top: `${pickerPosition.top}px`,
            left: `${pickerPosition.left}px`,
          }}
        >
          <input
            ref={searchInputRef}
            type="search"
            value={citationSearch}
            onChange={(event) => setCitationSearch(event.target.value)}
            placeholder="Search internet references..."
          />
          <div className="citation-results">
            {isReferenceSearchLoading && <p>Searching internet references...</p>}
            {referenceSearchError && <p>{referenceSearchError}</p>}
            {!isReferenceSearchLoading && !referenceSearchError && visibleReferences.length > 0 ? (
              visibleReferences.map((reference) => (
                <article
                  key={reference.id}
                  className="citation-result"
                >
                  <div className="citation-result-header">
                    <strong>
                      {reference.author}, {reference.year}
                    </strong>
                    <button
                      type="button"
                      onClick={() => insertCitation(reference)}
                    >
                      Keep
                    </button>
                  </div>
                  <span>{reference.authorDetails}</span>
                  <small>
                    {reference.journal} | {reference.country}
                  </small>
                  <em>{reference.title}</em>
                </article>
              ))
            ) : !isReferenceSearchLoading && !referenceSearchError ? (
              <p>No references found.</p>
            ) : null}
          </div>
        </div>
      )}

      <button
        type="button"
        className="panel-resize-handle"
        aria-label="Resize Main Window"
        title="Drag to resize Main Window"
        onPointerDown={startPanelResize}
      />
    </section>
  );
}

export default MainEditor;
