import {
  alignmentOptions,
  fontOptions,
  lineSpacingOptions,
  pointSizes,
} from "../../data/editorOptions";

function EditorToolbar({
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
  isCitationPickerOpen,
  onOpenCitationPicker,
  onPrint,
  onPreserveSelection,
}) {
  const renderAlignmentIcon = (alignmentValue) => (
    <span className={`align-icon align-${alignmentValue}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </span>
  );

  const renderPrintIcon = () => (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M7 8V4h10v4" />
      <path d="M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" />
      <path d="M7 14h10v6H7z" />
    </svg>
  );

  return (
    <div
      className="editor-toolbar"
      aria-label="Editor formatting toolbar"
      onMouseDownCapture={onPreserveSelection}
      onTouchStartCapture={onPreserveSelection}
    >
      <select
        className="font-select"
        value={fontFamily}
        title="Font family"
        onChange={(event) => setFontFamily(event.target.value)}
      >
        {fontOptions.map((font) => (
          <option key={font}>{font}</option>
        ))}
      </select>
      <select
        className="size-select"
        value={fontSize}
        title="Font size"
        onChange={(event) => setFontSize(event.target.value)}
      >
        {pointSizes.map((size) => (
          <option key={size} value={size}>
            {size} pt
          </option>
        ))}
      </select>
      <select
        className="line-select"
        value={lineSpacing}
        title="Line spacing"
        onChange={(event) => setLineSpacing(event.target.value)}
      >
        {lineSpacingOptions.map((spacing) => (
          <option key={spacing} value={spacing}>
            Line {spacing}
          </option>
        ))}
      </select>
      <div className="toolbar-group" aria-label="Text alignment">
        {alignmentOptions.map((item) => (
          <button
            key={item.value}
            className={alignment === item.value ? "active" : ""}
            type="button"
            title={`Align ${item.label.toLowerCase()}`}
            aria-label={`Align ${item.label.toLowerCase()}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setAlignment(item.value)}
          >
            {renderAlignmentIcon(item.value)}
          </button>
        ))}
      </div>
      <div className="toolbar-group" aria-label="Text style">
        <button
          className={isBold ? "active" : ""}
          type="button"
          title="Bold"
          aria-label="Bold"
          onMouseDown={(event) => event.preventDefault()}
          onClick={setIsBold}
        >
          B
        </button>
        <button
          className={isItalic ? "active" : ""}
          type="button"
          title="Italic"
          aria-label="Italic"
          onMouseDown={(event) => event.preventDefault()}
          onClick={setIsItalic}
        >
          I
        </button>
      </div>
      <div className="toolbar-group file-action-group" aria-label="File actions">
        <button
          className="toolbar-action"
          type="button"
          title="Print"
          aria-label="Print"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onPrint}
        >
          {renderPrintIcon()}
        </button>
      </div>
      <button
        type="button"
        className={`citation-tool ${isCitationPickerOpen ? "active" : ""}`}
        title="Citation"
        aria-label="Citation"
        onMouseDown={(event) => event.preventDefault()}
        onClick={onOpenCitationPicker}
      >
        Citation
      </button>
    </div>
  );
}

export default EditorToolbar;
