import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

jest.mock("jspdf", () => {
  const mockPdf = {
    addPage: jest.fn(),
    save: jest.fn(),
    setFont: jest.fn(),
    setFontSize: jest.fn(),
    splitTextToSize: jest.fn((text) => String(text || "").split("\n")),
    text: jest.fn(),
  };

  return {
    jsPDF: jest.fn().mockImplementation(function createMockPdf() {
      Object.assign(this, mockPdf);
      return this;
    }),
    mockPdf,
  };
});

jest.mock("pdfjs-dist/legacy/build/pdf", () => ({
  GlobalWorkerOptions: {},
  getDocument: jest.fn(),
}));

jest.mock("pdfjs-dist/legacy/build/pdf.worker.entry", () => "pdf-worker.js");

function setEditorText(editor, text) {
  Object.defineProperty(editor, "innerText", {
    configurable: true,
    get() {
      return this.textContent;
    },
    set(value) {
      this.textContent = value;
    },
  });
  editor.textContent = text;
  fireEvent.input(editor);
}

function selectEditorText(editor, start, end) {
  if (!editor.firstChild) {
    editor.textContent = editor.innerText || "";
  }
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let currentOffset = 0;
  let startNode = null;
  let startOffset = 0;
  let endNode = null;
  let endOffset = 0;

  while (walker.nextNode()) {
    const node = walker.currentNode;
    const nextOffset = currentOffset + node.textContent.length;

    if (!startNode && start >= currentOffset && start <= nextOffset) {
      startNode = node;
      startOffset = start - currentOffset;
    }

    if (!endNode && end >= currentOffset && end <= nextOffset) {
      endNode = node;
      endOffset = end - currentOffset;
      break;
    }

    currentOffset = nextOffset;
  }

  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);

  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  act(() => {
    fireEvent.mouseUp(editor);
    document.dispatchEvent(new Event("selectionchange"));
  });
}

function mockDownload() {
  const click = jest.fn();
  const appendChild = jest.spyOn(document.body, "appendChild");
  const originalCreateElement = Document.prototype.createElement;
  const createElement = jest.spyOn(document, "createElement");

  createElement.mockImplementation((tagName) => {
    const element = originalCreateElement.call(document, tagName);
    if (tagName === "a") {
      element.click = click;
    }
    return element;
  });

  global.URL.createObjectURL = jest.fn(() => "blob:test-download");
  global.URL.revokeObjectURL = jest.fn();

  return { appendChild, click, createElement };
}

beforeEach(() => {
  jest.useFakeTimers();
  global.fetch = jest.fn();
  HTMLElement.prototype.scrollIntoView = jest.fn();
  const { jsPDF, mockPdf } = require("jspdf");
  jsPDF.mockImplementation(function createMockPdf() {
    Object.assign(this, mockPdf);
    return this;
  });
  jsPDF.mockClear();
  Object.values(mockPdf).forEach((mock) => mock.mockClear());
  mockPdf.splitTextToSize.mockImplementation((text) => String(text || "").split("\n"));
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
  delete window.showSaveFilePicker;
  delete global.fetch;
});

test("File menu stays on Main Window when opened", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<App />);

  await user.click(screen.getByRole("button", { name: /file/i }));

  expect(screen.getByTestId("main-editor")).toBeInTheDocument();
  expect(screen.getByRole("menuitem", { name: "Import" })).toBeInTheDocument();
  expect(screen.getByRole("menuitem", { name: "Export" })).toBeInTheDocument();
  expect(screen.queryByRole("menuitem", { name: "Open" })).not.toBeInTheDocument();
  expect(screen.queryByRole("menuitem", { name: "Save" })).not.toBeInTheDocument();
  expect(screen.queryByRole("menuitem", { name: "Save As" })).not.toBeInTheDocument();
});

test("File menu no longer shows Open, Save, or Save As", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<App />);

  await user.click(screen.getByRole("button", { name: /file/i }));

  expect(screen.queryByRole("menuitem", { name: "Open" })).not.toBeInTheDocument();
  expect(screen.queryByRole("menuitem", { name: "Save" })).not.toBeInTheDocument();
  expect(screen.queryByRole("menuitem", { name: "Save As" })).not.toBeInTheDocument();
});

test("Toolbar hides Export and Import icons while Print preserves rich document content", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  const printWindow = {
    close: jest.fn(),
    document: {
      close: jest.fn(),
      open: jest.fn(),
      write: jest.fn(),
    },
    focus: jest.fn(),
    print: jest.fn(),
  };
  window.open = jest.fn(() => printWindow);
  render(<App />);

  const editor = screen.getByTestId("main-editor");
  setEditorText(editor, "Printed research text");
  selectEditorText(editor, 0, 7);
  await user.click(screen.getByRole("button", { name: "Bold" }));
  expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Print" }));
  act(() => {
    jest.advanceTimersByTime(300);
  });

  expect(window.open).toHaveBeenCalled();
  expect(printWindow.document.write).toHaveBeenCalledWith(expect.stringContaining("Printed"));
  expect(printWindow.document.write).toHaveBeenCalledWith(expect.stringContaining("research text"));
  expect(printWindow.document.write).toHaveBeenCalledWith(expect.stringContaining("font-weight"));
  expect(printWindow.document.write).toHaveBeenCalledWith(expect.stringContaining("References"));
  expect(printWindow.print).toHaveBeenCalled();
  expect(printWindow.close).toHaveBeenCalled();
  expect(
    screen.queryByText(/Created PDF with Main Window content and references/i)
  ).not.toBeInTheDocument();
});

test("File menu Export downloads the latest Word docx format", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  const download = mockDownload();
  render(<App />);

  setEditorText(screen.getByTestId("main-editor"), "Word export text");
  await user.click(screen.getByRole("button", { name: /file/i }));
  await user.click(screen.getByRole("menuitem", { name: "Export" }));

  const link = download.appendChild.mock.calls
    .map(([element]) => element)
    .filter((element) => element.tagName === "A")
    .find((element) => element.download === "dr-ai-research-document.docx");
  expect(link.download).toBe("dr-ai-research-document.docx");
  expect(global.URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
  expect(download.click).toHaveBeenCalled();
});

test("Import opens local file picker and loads text files into Main Window", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<App />);
  const fileInput = document.querySelector("input[type='file']");
  const clickSpy = jest.spyOn(fileInput, "click").mockImplementation(() => {});

  await user.click(screen.getByRole("button", { name: /file/i }));
  await user.click(screen.getByRole("menuitem", { name: "Import" }));
  expect(clickSpy).toHaveBeenCalled();

  const file = new File(["Imported notepad text"], "notes.txt", {
    type: "text/plain",
  });
  await user.upload(fileInput, file);

  await waitFor(() =>
    expect(screen.getByTestId("main-editor")).toHaveTextContent("Imported notepad text")
  );
  expect(screen.queryByText("Imported notes.txt")).not.toBeInTheDocument();
});

test("Import allows old and new Word files", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<App />);
  const fileInput = document.querySelector("input[type='file']");

  expect(fileInput).toHaveAttribute(
    "accept",
    ".doc,.docx,.docm,.dot,.dotx,.pdf,.txt,.text,.md,.rtf,.csv,.log"
  );

  const legacyDoc = new File(["legacy"], "legacy.doc", {
    type: "application/msword",
  });
  await user.upload(fileInput, legacyDoc);

  await waitFor(() =>
    expect(screen.getByTestId("main-editor")).toHaveTextContent("legacy")
  );
  expect(screen.queryByText("Imported legacy.doc")).not.toBeInTheDocument();
});

test("Import replaces current Main Window content after save prompt", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  window.confirm = jest.fn(() => false);
  render(<App />);
  const editor = screen.getByTestId("main-editor");
  const fileInput = document.querySelector("input[type='file']");

  setEditorText(editor, "Existing research text");
  const file = new File(["Replacement text"], "replacement.txt", {
    type: "text/plain",
  });
  await user.upload(fileInput, file);

  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("cleared before importing"));
  await waitFor(() => expect(editor).toHaveTextContent("Replacement text"));
  expect(editor).not.toHaveTextContent("Existing research text");
});

test("Import save prompt uses download fallback instead of native save picker", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  const download = mockDownload();
  window.confirm = jest.fn(() => true);
  window.showSaveFilePicker = jest.fn();
  render(<App />);
  const editor = screen.getByTestId("main-editor");
  const fileInput = document.querySelector("input[type='file']");

  setEditorText(editor, "Existing research text");
  const file = new File(["Replacement text"], "replacement.txt", {
    type: "text/plain",
  });
  await user.upload(fileInput, file);

  await waitFor(() => expect(editor).toHaveTextContent("Replacement text"));
  expect(window.showSaveFilePicker).not.toHaveBeenCalled();
  const link = download.appendChild.mock.calls
    .map(([element]) => element)
    .filter((element) => element.tagName === "A")
    .find((element) => element.download === "dr-ai-workspace.json");
  expect(link.download).toBe("dr-ai-workspace.json");
  expect(download.click).toHaveBeenCalled();
});

test("Enter in chatbot sends the current question", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  global.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ answer: "Claude answer" }),
  });
  render(<App />);

  const input = screen.getByPlaceholderText(/Ask about XRD/i);
  await user.type(input, "Explain SEM{enter}");

  await waitFor(() =>
    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("Explain SEM"),
      })
    )
  );
});

test("Bold and Italic apply only to selected text", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<App />);
  const editor = screen.getByTestId("main-editor");

  setEditorText(editor, "alpha beta gamma");
  selectEditorText(editor, 6, 10);
  await user.click(screen.getByRole("button", { name: "Bold" }));
  await user.click(screen.getByRole("button", { name: "Italic" }));

  expect(editor).not.toHaveStyle({ fontWeight: "700" });
  expect(editor).not.toHaveStyle({ fontStyle: "italic" });
  expect(editor.innerHTML).toContain("beta");
  expect(editor.querySelector("[style*='font-weight']")).toBeInTheDocument();
  expect(editor.querySelector("[style*='font-style']")).toBeInTheDocument();
});

test("Font family applies only to selected text", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<App />);
  const editor = screen.getByTestId("main-editor");

  setEditorText(editor, "alpha beta gamma");
  selectEditorText(editor, 6, 10);
  await user.selectOptions(screen.getByTitle("Font family"), "Arial");

  expect(editor).not.toHaveStyle({ fontFamily: "Arial" });
  expect(editor.innerHTML).toContain("beta");
  expect(editor.querySelector("[style*='font-family']")).toBeInTheDocument();
  expect(editor.querySelector("[style*='font-family']").textContent).toBe("beta");
});

test("Bold and Italic toggle off when selected styled text is clicked again", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<App />);
  const editor = screen.getByTestId("main-editor");

  setEditorText(editor, "alpha beta gamma");
  selectEditorText(editor, 6, 10);
  await user.click(screen.getByRole("button", { name: "Bold" }));
  expect(editor.querySelector("[style*='font-weight']")).toBeInTheDocument();

  selectEditorText(editor, 6, 10);
  await user.click(screen.getByRole("button", { name: "Bold" }));
  expect(editor.querySelector("[style*='font-weight']")).not.toBeInTheDocument();
  expect(editor.textContent).toBe("alpha beta gamma");

  selectEditorText(editor, 6, 10);
  await user.click(screen.getByRole("button", { name: "Italic" }));
  expect(editor.querySelector("[style*='font-style']")).toBeInTheDocument();

  selectEditorText(editor, 6, 10);
  await user.click(screen.getByRole("button", { name: "Italic" }));
  expect(editor.querySelector("[style*='font-style']")).not.toBeInTheDocument();
  expect(editor.textContent).toBe("alpha beta gamma");
});

test("Citation does not search when Main Window has no text", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Citation" }));
  act(() => {
    jest.advanceTimersByTime(600);
  });

  expect(screen.queryByPlaceholderText("Search internet references...")).not.toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
});

test("Citation searches internet using selected text and adds reference only to citation body", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  global.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      references: [
        {
          id: "ref-1",
          author: "Kumar, R.",
          year: "2024",
          title: "Nanoparticle synthesis",
          journal: "Materials Journal",
          country: "India",
          authorDetails: "Research Lab",
        },
      ],
    }),
  });

  render(<App />);
  const editor = screen.getByTestId("main-editor");
  setEditorText(editor, "Nanoparticle synthesis improves material performance.");
  selectEditorText(editor, 0, 22);

  await user.click(screen.getByRole("button", { name: "Citation" }));
  expect(screen.getByPlaceholderText("Search internet references...")).toHaveValue(
    "Nanoparticle synthesis"
  );

  await act(async () => {
    jest.advanceTimersByTime(600);
  });

  await waitFor(() =>
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("q=Nanoparticle%20synthesis"),
      expect.any(Object)
    )
  );

  const kumarResult = await screen.findByText(/Kumar, R./i);
  await user.click(kumarResult.closest(".citation-result").querySelector("button"));
  expect(editor.innerText).toBe("Nanoparticle synthesis improves material performance.");

  await user.click(screen.getByRole("button", { name: "Reference Citation" }));
  expect(screen.getByText(/Kumar, R. \(2024\)/)).toBeInTheDocument();
  expect(screen.getByText(/Materials Journal/)).toBeInTheDocument();

  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Delete selected" }));
  expect(screen.queryByText(/Kumar, R. \(2024\)/)).not.toBeInTheDocument();
});

test("Clear all removes all references from the citation body", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  global.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      references: [
        {
          id: "ref-2",
          author: "Smith, J.",
          year: "2023",
          title: "Reference workflows",
          journal: "Science Notes",
          country: "United States",
          authorDetails: "Digital Research Group",
        },
      ],
    }),
  });

  render(<App />);
  const editor = screen.getByTestId("main-editor");
  setEditorText(editor, "Reference workflows support reports.");
  selectEditorText(editor, 0, 19);

  await user.click(screen.getByRole("button", { name: "Citation" }));
  await act(async () => {
    jest.advanceTimersByTime(600);
  });
  const smithResult = await screen.findByText(/Smith, J./i);
  await user.click(smithResult.closest(".citation-result").querySelector("button"));
  await user.click(screen.getByRole("button", { name: "Reference Citation" }));

  await user.click(screen.getByRole("button", { name: "Clear all" }));

  expect(screen.getByText("No references selected yet.")).toBeInTheDocument();
});
