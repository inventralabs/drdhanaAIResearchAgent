import { useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import mammoth from "mammoth/mammoth.browser";
import { jsPDF } from "jspdf";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
import pdfWorker from "pdfjs-dist/legacy/build/pdf.worker.entry";
import ChatBot from "./components/chatbot/ChatBot";
import ReferenceCitationPanel from "./components/content/ReferenceCitationPanel";
import SamplePanel from "./components/content/SamplePanel";
import MainEditor from "./components/editor/MainEditor";
import Footer from "./components/layout/Footer";
import Header from "./components/layout/Header";
import { initialAssistantMessage } from "./data/chatMessages";
import { sampleBodies } from "./data/menuConfig";
import { articleReferences } from "./data/references";
import { useMenuControls } from "./hooks/useMenuControls";
import { askClaude } from "./services/chatService";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

function downloadTextFile(fileName, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  downloadBlobFile(fileName, blob);
}

function downloadBlobFile(fileName, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function saveTextFile(fileName, content, mimeType, options = {}) {
  const { useNativePicker = true } = options;

  if (useNativePicker && window.showSaveFilePicker) {
    const fileHandle = await window.showSaveFilePicker({
      suggestedName: fileName,
      types: [
        {
          description: "Dr. AI workspace",
          accept: {
            [mimeType]: [".json"],
          },
        },
      ],
    });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
    return;
  }

  downloadTextFile(fileName, content, mimeType);
}

function formatReference(citation) {
  return `${citation.author} (${citation.year}). ${citation.journal}. ${citation.country}.`;
}

function buildWorkspace(mainContent, mainHtml, citations) {
  return {
    savedAt: new Date().toISOString(),
    mainContent,
    mainHtml,
    citations,
  };
}

function getPlainTextFromHtml(html) {
  if (typeof document === "undefined" || !html) {
    return html || "";
  }

  const container = document.createElement("div");
  container.innerHTML = html;
  return (container.innerText || container.textContent || "").replace(/\u00a0/g, " ");
}

function getStyleValue(styleText, property) {
  const styles = String(styleText || "")
    .split(";")
    .map((style) => style.split(":").map((part) => part.trim()))
    .filter(([name, value]) => name && value);
  const match = styles.find(([name]) => name.toLowerCase() === property.toLowerCase());
  return match?.[1] || "";
}

function normalizeExportHtml(mainContent, mainHtml) {
  if (mainHtml?.trim()) {
    return mainHtml;
  }

  return String(mainContent || "")
    .split("\n")
    .map((line) => `<p>${escapeXml(line)}</p>`)
    .join("");
}

function buildReferencesHtml(citations) {
  if (citations.length === 0) {
    return "<p>No references selected.</p>";
  }

  return `<ol>${citations
    .map((citation) => `<li>${escapeXml(formatReference(citation))}</li>`)
    .join("")}</ol>`;
}

function getRichDocumentExportCss() {
  return `
      body {
        color: #111827;
        font-family: "Times New Roman", serif;
        font-size: 13pt;
        line-height: normal;
      }
      .main-content,
      .main-content .imported-document {
        white-space: normal;
        overflow-wrap: normal;
        word-break: normal;
      }
      .main-content p { margin: 0 0 0.7em; }
      .main-content h1,
      .main-content h2,
      .main-content h3,
      .main-content h4,
      .main-content h5,
      .main-content h6 {
        margin: 0.7em 0 0.35em;
        line-height: 1.15;
        break-after: avoid;
      }
      .main-content ul,
      .main-content ol {
        margin: 0.45em 0 0.7em 1.6em;
        padding-left: 1.2em;
      }
      .main-content blockquote {
        margin: 0.7em 0;
        padding-left: 1em;
        border-left: 3px solid #c8d7e3;
        color: #34475a;
      }
      .main-content img { max-width: 100%; height: auto; }
      .main-content table {
        width: auto;
        max-width: 100%;
        border-collapse: collapse;
        table-layout: auto;
        margin: 10px 0;
      }
      .main-content th,
      .main-content td {
        border: 1px solid #9ca3af;
        padding: 6px 8px;
        vertical-align: top;
      }
      .imported-title { text-align: center; }
      .imported-subtitle,
      .imported-caption { color: #34475a; }
      .imported-caption {
        font-size: 0.92em;
        text-align: center;
      }
      .references { break-before: auto; margin-top: 22px; }
      .references h2 { font-size: 16pt; margin: 0 0 10px; }
      .references li { margin-bottom: 6px; }
    `;
}

function printRichDocument(mainContent, mainHtml, citations) {
  const printWindow = window.open("", "_blank", "noopener,noreferrer,width=960,height=720");
  if (!printWindow) {
    exportPdfDocument(mainContent, mainHtml, citations);
    return;
  }

  const documentHtml = `<!doctype html>
<html>
  <head>
    <title>Dr. AI Research Document</title>
    <style>
      @page { margin: 18mm; }
      ${getRichDocumentExportCss()}
    </style>
  </head>
  <body>
    <main class="main-content">${normalizeExportHtml(mainContent, mainHtml)}</main>
    <section class="references">
      <h2>References</h2>
      ${buildReferencesHtml(citations)}
    </section>
  </body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(documentHtml);
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => {
    printWindow.print();
    printWindow.close();
  }, 250);
}

function createWordRunXml(text, options = {}) {
  if (!text) return "";
  const { bold = false, italic = false, fontSize, fontFamily } = options;
  const runProperties = [
    bold ? "<w:b/>" : "",
    italic ? "<w:i/>" : "",
    fontFamily ? `<w:rFonts w:ascii="${escapeXml(fontFamily)}" w:hAnsi="${escapeXml(fontFamily)}"/>` : "",
    fontSize ? `<w:sz w:val="${Number.parseInt(fontSize, 10) * 2}"/>` : "",
  ].join("");

  return `<w:r>${runProperties ? `<w:rPr>${runProperties}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function createWordImageRunXml(image, imageIndex) {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">
    <wp:extent cx="4572000" cy="2743200"/>
    <wp:docPr id="${imageIndex + 1}" name="Imported image ${imageIndex + 1}"/>
    <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
      <pic:pic>
        <pic:nvPicPr><pic:cNvPr id="${imageIndex + 1}" name="${escapeXml(image.fileName)}"/><pic:cNvPicPr/></pic:nvPicPr>
        <pic:blipFill><a:blip r:embed="${image.relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
        <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="4572000" cy="2743200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
      </pic:pic>
    </a:graphicData></a:graphic>
  </wp:inline></w:drawing></w:r>`;
}

function createWordParagraphXml(childrenXml, options = {}) {
  const { bold = false, fontSize = 24, after = 160, align, indentLeft, hanging } = options;
  const content = childrenXml || createWordRunXml("", { bold, fontSize });
  const justifyXml = align ? `<w:jc w:val="${align}"/>` : "";
  const indentXml =
    indentLeft || hanging
      ? `<w:ind${indentLeft ? ` w:left="${indentLeft}"` : ""}${hanging ? ` w:hanging="${hanging}"` : ""}/>`
      : "";

  return `<w:p><w:pPr><w:spacing w:after="${after}" w:line="360" w:lineRule="auto"/>${justifyXml}${indentXml}</w:pPr>${content}</w:p>`;
}

function htmlToWordXml(html) {
  const container = document.createElement("div");
  container.innerHTML = html;
  const images = [];

  const mergeFormatting = (node, inherited = {}) => {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return inherited;
    const tagName = node.tagName.toLowerCase();
    const styleText = node.getAttribute("style") || "";
    const fontWeight = getStyleValue(styleText, "font-weight");
    const fontStyle = getStyleValue(styleText, "font-style");
    const fontSize = getStyleValue(styleText, "font-size").replace("px", "");
    const fontFamily = getStyleValue(styleText, "font-family").replaceAll('"', "");
    const color = getStyleValue(styleText, "color");

    return {
      ...inherited,
      bold: inherited.bold || tagName === "b" || tagName === "strong" || fontWeight === "700" || fontWeight === "bold",
      italic: inherited.italic || tagName === "i" || tagName === "em" || fontStyle === "italic",
      fontSize: fontSize || inherited.fontSize,
      fontFamily: fontFamily || inherited.fontFamily,
      color: color || inherited.color,
    };
  };

  const convertInlineNode = (node, formatting = {}) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return createWordRunXml(node.textContent, formatting);
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return "";
    }

    const tagName = node.tagName.toLowerCase();
    if (tagName === "br") {
      return "<w:r><w:br/></w:r>";
    }

    if (tagName === "img") {
      const source = node.getAttribute("src") || "";
      const match = source.match(/^data:(image\/(png|jpe?g|gif));base64,(.+)$/i);
      if (!match) return "";
      const extension = match[2].toLowerCase().replace("jpeg", "jpg");
      const image = {
        base64: match[3],
        extension,
        fileName: `image${images.length + 1}.${extension}`,
        contentType: match[1],
        relationshipId: `rIdImage${images.length + 1}`,
      };
      images.push(image);
      return createWordImageRunXml(image, images.length - 1);
    }

    const nextFormatting = mergeFormatting(node, formatting);
    return Array.from(node.childNodes)
      .map((childNode) => convertInlineNode(childNode, nextFormatting))
      .join("");
  };

  const getParagraphOptions = (element) => {
    const tagName = element.tagName.toLowerCase();
    const classList = element.classList || { contains: () => false };
    const styleText = element.getAttribute("style") || "";
    const textAlign = getStyleValue(styleText, "text-align");
    const alignMap = {
      center: "center",
      right: "right",
      justify: "both",
      left: "left",
    };
    const align =
      classList.contains("imported-title")
        ? "center"
        : alignMap[textAlign] || undefined;

    if (tagName === "h1") {
      return { bold: true, fontSize: 32, after: 180, align };
    }
    if (tagName === "h2") {
      return { bold: true, fontSize: 28, after: 160, align };
    }
    if (tagName === "h3") {
      return { bold: true, fontSize: 24, after: 140, align };
    }
    if (tagName === "h4" || tagName === "h5" || tagName === "h6") {
      return { bold: true, fontSize: 22, after: 120, align };
    }
    if (tagName === "li") {
      return { after: 80, indentLeft: 720, hanging: 360, align };
    }
    if (tagName === "blockquote") {
      return { after: 120, indentLeft: 360, align };
    }
    if (classList.contains("imported-caption")) {
      return { fontSize: 20, after: 100, align: "center" };
    }

    return { after: 120, align };
  };

  const convertTable = (table) => {
    const rows = Array.from(table.querySelectorAll("tr"))
      .map((row) => {
        const cells = Array.from(row.children)
          .filter((cell) => ["td", "th"].includes(cell.tagName.toLowerCase()))
          .map((cell) => {
            const cellContent = convertBlockChildren(cell);
            return `<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>${cellContent || createWordParagraphXml("")}</w:tc>`;
          })
          .join("");
        return `<w:tr>${cells}</w:tr>`;
      })
      .join("");

    return `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="D8E4EF"/><w:left w:val="single" w:sz="4" w:space="0" w:color="D8E4EF"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="D8E4EF"/><w:right w:val="single" w:sz="4" w:space="0" w:color="D8E4EF"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="D8E4EF"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="D8E4EF"/></w:tblBorders></w:tblPr>${rows}</w:tbl>`;
  };

  const convertBlockNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent.trim();
      return text ? createWordParagraphXml(createWordRunXml(text)) : "";
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const tagName = node.tagName.toLowerCase();
    if (tagName === "table") {
      return convertTable(node);
    }

    if (tagName === "ul" || tagName === "ol") {
      return Array.from(node.children)
        .map((childNode, index) => {
          if (childNode.tagName?.toLowerCase() !== "li") {
            return convertBlockNode(childNode);
          }
          const marker = tagName === "ol" ? `${index + 1}. ` : "• ";
          return createWordParagraphXml(
            createWordRunXml(marker) + convertInlineNode(childNode),
            getParagraphOptions(childNode)
          );
        })
        .join("");
    }

    if (["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote"].includes(tagName)) {
      return createWordParagraphXml(convertInlineNode(node), getParagraphOptions(node));
    }

    if (["div", "section", "article"].includes(tagName)) {
      const hasBlockChildren = Array.from(node.children).some((child) =>
        ["p", "div", "section", "article", "table", "ul", "ol", "li", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6"].includes(
          child.tagName.toLowerCase()
        )
      );
      return hasBlockChildren
        ? convertBlockChildren(node)
        : createWordParagraphXml(convertInlineNode(node), getParagraphOptions(node));
    }

    if (tagName === "img") {
      return createWordParagraphXml(convertInlineNode(node));
    }

    return convertBlockChildren(node);
  };

  const convertBlockChildren = (node) =>
    Array.from(node.childNodes)
      .map((childNode) => convertBlockNode(childNode))
      .join("");

  return {
    documentBodyXml: convertBlockChildren(container),
    images,
  };
}

async function exportWordDocument(mainContent, mainHtml, citations) {
  const paragraphXml = (text, options = {}) => {
    const { bold = false, fontSize = 24, after = 160 } = options;
    const boldXml = bold ? "<w:b/>" : "";

    return `<w:p><w:pPr><w:spacing w:after="${after}" w:line="360" w:lineRule="auto"/></w:pPr><w:r><w:rPr>${boldXml}<w:sz w:val="${fontSize}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
  };

  const mainDocument = htmlToWordXml(normalizeExportHtml(mainContent, mainHtml));

  const referenceParagraphs =
    citations.length > 0
      ? citations.map((citation, index) =>
          paragraphXml(`${index + 1}. ${formatReference(citation)}`, { after: 120 })
        )
      : [paragraphXml("No references selected.", { after: 120 })];

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    ${paragraphXml("Main Window", { bold: true, fontSize: 32, after: 220 })}
    ${mainDocument.documentBodyXml || paragraphXml("")}
    ${paragraphXml("References", { bold: true, fontSize: 28, after: 180 })}
    ${referenceParagraphs.join("")}
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`;

  const imageContentTypes = Array.from(
    new Map(mainDocument.images.map((image) => [image.extension, image])).values()
  )
    .map(
      (image) =>
        `<Default Extension="${image.extension}" ContentType="${image.contentType}"/>`
    )
    .join("");

  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${imageContentTypes}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.folder("_rels").file(
    ".rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  const wordFolder = zip.folder("word");
  wordFolder.folder("_rels").file(
    "document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${mainDocument.images
    .map(
      (image) =>
        `<Relationship Id="${image.relationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${image.fileName}"/>`
    )
    .join("")}
</Relationships>`
  );
  const mediaFolder = wordFolder.folder("media");
  mainDocument.images.forEach((image) => {
    mediaFolder.file(image.fileName, image.base64, { base64: true });
  });
  wordFolder.file("document.xml", documentXml);

  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  downloadBlobFile("dr-ai-research-document.docx", blob);
}

function exportPdfDocument(mainContent, mainHtml, citations) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 48;
  const maxWidth = 500;
  let y = margin;

  const addLines = (text, options = {}) => {
    const { size = 11, bold = false, gap = 16 } = options;
    if (typeof pdf.setFont === "function") {
      pdf.setFont("times", bold ? "bold" : "normal");
    }
    if (typeof pdf.setFontSize === "function") {
      pdf.setFontSize(size);
    }
    const lines =
      typeof pdf.splitTextToSize === "function"
        ? pdf.splitTextToSize(text || "", maxWidth)
        : String(text || "").split("\n");

    lines.forEach((line) => {
      if (y > 770) {
        if (typeof pdf.addPage === "function") {
          pdf.addPage();
        }
        y = margin;
      }
      if (typeof pdf.text === "function") {
        pdf.text(line, margin, y);
      }
      y += size + 5;
    });
    y += gap;
  };

  addLines("Main Window", { size: 16, bold: true, gap: 12 });
  if (mainHtml?.trim() && typeof pdf.html === "function") {
    const container = document.createElement("div");
    container.className = "main-content";
    container.innerHTML = mainHtml;
    container.style.width = "500px";
    const style = document.createElement("style");
    style.textContent = getRichDocumentExportCss();
    container.prepend(style);
    pdf.html(container, {
      x: margin,
      y,
      width: maxWidth,
      windowWidth: 760,
      callback: () => {
        addLines("References", { size: 14, bold: true, gap: 10 });

        if (citations.length === 0) {
          addLines("No references selected.", { size: 11 });
        } else {
          citations.forEach((citation, index) => {
            addLines(`${index + 1}. ${formatReference(citation)}`, { size: 11, gap: 6 });
          });
        }

        if (typeof pdf.save === "function") {
          pdf.save("dr-ai-research-document.pdf");
        }
      },
    });
    return;
  }

  addLines(mainContent || "", { size: 11, gap: 18 });
  addLines("References", { size: 14, bold: true, gap: 10 });

  if (citations.length === 0) {
    addLines("No references selected.", { size: 11 });
  } else {
    citations.forEach((citation, index) => {
      addLines(`${index + 1}. ${formatReference(citation)}`, { size: 11, gap: 6 });
    });
  }

  if (typeof pdf.save === "function") {
    pdf.save("dr-ai-research-document.pdf");
  }
}

function getImportedFileExtension(fileName) {
  return fileName.split(".").pop()?.toLowerCase() || "";
}

function readFileAsText(file) {
  if (typeof file.text === "function") {
    return file.text();
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Unable to read selected file."));
    reader.readAsText(file);
  });
}

function readFileAsArrayBuffer(file) {
  if (typeof file.arrayBuffer === "function") {
    return file.arrayBuffer();
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Unable to read selected file."));
    reader.readAsArrayBuffer(file);
  });
}

async function readLegacyWordText(file) {
  const arrayBuffer = await readFileAsArrayBuffer(file);
  let decodedText = "";

  if (typeof TextDecoder === "undefined") {
    const bytes = new Uint8Array(arrayBuffer);
    const chunks = [];
    const chunkSize = 8192;
    for (let index = 0; index < bytes.length; index += chunkSize) {
      chunks.push(String.fromCharCode(...bytes.slice(index, index + chunkSize)));
    }
    decodedText = chunks.join("");
  } else {
    try {
      decodedText = new TextDecoder("windows-1252").decode(arrayBuffer);
    } catch (error) {
      decodedText = new TextDecoder("utf-8").decode(arrayBuffer);
    }
  }

  const textWithoutControlCharacters = Array.from(decodedText, (character) => {
    const code = character.charCodeAt(0);
    const isAllowedWhitespace = code === 9 || code === 10 || code === 13;
    const isControlCharacter = (code < 32 && !isAllowedWhitespace) || (code >= 127 && code <= 159);
    return isControlCharacter ? " " : character;
  }).join("");

  const readableText = textWithoutControlCharacters
    .replace(/[{}\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!readableText) {
    throw new Error("Unable to read text from the selected legacy Word file.");
  }

  return readableText;
}

async function readImportFile(file) {
  const extension = getImportedFileExtension(file.name);

  if (["docx", "docm", "dotx"].includes(extension)) {
    const arrayBuffer = await readFileAsArrayBuffer(file);
    const result = await mammoth.convertToHtml(
      { arrayBuffer },
      {
        includeEmbeddedStyleMap: true,
        includeDefaultStyleMap: true,
        styleMap: [
          "p[style-name='Title'] => h1.imported-title:fresh",
          "p[style-name='Subtitle'] => p.imported-subtitle:fresh",
          "p[style-name='Heading 1'] => h1:fresh",
          "p[style-name='Heading 2'] => h2:fresh",
          "p[style-name='Heading 3'] => h3:fresh",
          "p[style-name='Abstract'] => p.imported-abstract:fresh",
          "p[style-name='Caption'] => p.imported-caption:fresh",
          "p[style-name='Quote'] => blockquote:fresh",
        ],
        convertImage: mammoth.images.imgElement(async (image) => {
          const base64 = await image.read("base64");
          return {
            src: `data:${image.contentType};base64,${base64}`,
          };
        }),
      }
    );

    return {
      html: `<div class="imported-document">${result.value}</div>`,
      text: getPlainTextFromHtml(result.value).trim(),
      isRich: true,
    };
  }

  if (extension === "pdf") {
    const arrayBuffer = await readFileAsArrayBuffer(file);
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => item.str).join(" "));
    }

    const text = pages.join("\n\n").trim();
    return { html: "", text, isRich: false };
  }

  if (["doc", "dot"].includes(extension)) {
    const text = await readLegacyWordText(file);
    return { html: "", text, isRich: false };
  }

  const text = await readFileAsText(file);
  return { html: "", text, isRich: false };
}

function App() {
  const [activeMenu, setActiveMenu] = useState("Main Window");
  const [openMenu, setOpenMenu] = useState("");
  const [isChatMinimized, setIsChatMinimized] = useState(false);
  const [question, setQuestion] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [mainContent, setMainContent] = useState("");
  const [mainHtml, setMainHtml] = useState("");
  const [editorContentVersion, setEditorContentVersion] = useState(0);
  const [fontFamily, setFontFamily] = useState("Times New Roman");
  const [fontSize, setFontSize] = useState("13");
  const [lineSpacing, setLineSpacing] = useState("1");
  const [alignment, setAlignment] = useState("left");
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [citations, setCitations] = useState([]);
  const [selectedTechnique, setSelectedTechnique] = useState("XRD");
  const [fileMessage, setFileMessage] = useState("");
  const [savedWorkspace, setSavedWorkspace] = useState(null);
  const chatEndRef = useRef(null);
  const importInputRef = useRef(null);
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: initialAssistantMessage,
      source: "system",
    },
  ]);

  useMenuControls(setOpenMenu);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isChatLoading]);

  const sendMessage = async () => {
    const cleanQuestion = question.trim();
    if (!cleanQuestion || isChatLoading) return;

    setMessages((current) => [
      ...current,
      { role: "user", text: cleanQuestion },
    ]);
    setQuestion("");
    setIsChatLoading(true);

    try {
      const answer = await askClaude({
        prompt: cleanQuestion,
        selectedTechnique,
        mainContent,
      });

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: answer,
          source: "claude",
        },
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: `Unable to get Claude response: ${error.message}`,
        },
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const appendLatestAiResponse = () => {
    const latestAssistantMessage = [...messages]
      .reverse()
      .find((message) => message.role === "assistant" && message.source === "claude");

    if (!latestAssistantMessage) return;

    setMainContent((current) =>
      `${current}${current ? "\n\n" : ""}${latestAssistantMessage.text}`
    );
    setMainHtml("");
    setEditorContentVersion((current) => current + 1);
    setActiveMenu("Main Window");
  };

  const addCitation = (reference, lineNumber) => {
    setCitations((current) => {
      const existingCitation = current.find((citation) => citation.id === reference.id);
      const nextCitations = existingCitation
        ? current.map((citation) =>
            citation.id === reference.id
              ? { ...citation, lineNumber: Math.min(citation.lineNumber, lineNumber) }
              : citation
          )
        : [...current, { ...reference, lineNumber }];

      return nextCitations.sort((first, second) => {
        if (first.lineNumber !== second.lineNumber) {
          return first.lineNumber - second.lineNumber;
        }

        return `${first.author} ${first.year}`.localeCompare(`${second.author} ${second.year}`);
      });
    });
  };

  const deleteSelectedCitations = (citationIds) => {
    setCitations((current) =>
      current.filter((citation) => !citationIds.includes(citation.id))
    );
  };

  const clearCitations = () => {
    setCitations([]);
  };

  const handleFileAction = async (action) => {
    setActiveMenu("Main Window");
    setOpenMenu("");
    setFileMessage("");

    if (action === "Import") {
      triggerImport();
      return;
    }

    if (action === "Export") {
      await exportDocument("word");
    }
  };

  const exportDocument = async (format) => {
    const workspace = savedWorkspace || buildWorkspace(mainContent, mainHtml, citations);

    if (format === "word") {
      await exportWordDocument(workspace.mainContent, workspace.mainHtml, workspace.citations);
    }

    if (format === "pdf") {
      exportPdfDocument(workspace.mainContent, workspace.mainHtml, workspace.citations);
    }

    setSavedWorkspace(null);
    setFileMessage("");
  };

  const triggerImport = () => {
    setActiveMenu("Main Window");
    setOpenMenu("");
    setFileMessage("");
    importInputRef.current?.click();
  };

  const printMainWindow = () => {
    setActiveMenu("Main Window");
    const workspace = savedWorkspace || buildWorkspace(mainContent, mainHtml, citations);
    printRichDocument(workspace.mainContent, workspace.mainHtml, workspace.citations);
    setFileMessage("");
  };

  const importLocalFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      if (mainContent.trim() || citations.length > 0) {
        const shouldSave = window.confirm(
          "The current Main Window content will be cleared before importing. Do you want to save it first?"
        );

        if (shouldSave) {
          const workspace = buildWorkspace(mainContent, mainHtml, citations);
          setSavedWorkspace(workspace);
          await saveTextFile(
            "dr-ai-workspace.json",
            JSON.stringify(workspace, null, 2),
            "application/json",
            { useNativePicker: false }
          );
          setSavedWorkspace(null);
        }
      }

      const importedFile = await readImportFile(file);
      const importedText = importedFile.text.trim();
      if (!importedText) {
        setFileMessage("Selected file does not contain readable text.");
        return;
      }

      setMainContent(importedText);
      setMainHtml(importedFile.isRich ? importedFile.html : "");
      setEditorContentVersion((current) => current + 1);
      setCitations([]);
      setActiveMenu("Main Window");
      setFileMessage("");
    } catch (error) {
      setFileMessage(error.message || "Unable to import selected file.");
    }
  };

  const hasClaudeResponse = messages.some(
    (message) => message.role === "assistant" && message.source === "claude"
  );
  const showMainEditor = activeMenu === "Main Window";
  const sampleBodyText =
    sampleBodies[activeMenu] ||
    `Sample body for ${activeMenu}: this page is a placeholder and can be expanded later.`;

  return (
    <div className={`app-shell ${isChatMinimized ? "chat-is-minimized" : ""}`}>
      <input
        ref={importInputRef}
        className="hidden-file-input"
        type="file"
        accept=".doc,.docx,.docm,.dot,.dotx,.pdf,.txt,.text,.md,.rtf,.csv,.log"
        onChange={importLocalFile}
      />
      <Header
        activeMenu={activeMenu}
        openMenu={openMenu}
        setActiveMenu={setActiveMenu}
        setOpenMenu={setOpenMenu}
        setSelectedTechnique={setSelectedTechnique}
        onFileAction={handleFileAction}
      />

      <main className="page-body">
        <section className="content-area">
          {showMainEditor ? (
            <>
              {fileMessage && <p className="file-message">{fileMessage}</p>}
              <MainEditor
                mainContent={mainContent}
                setMainContent={setMainContent}
                mainHtml={mainHtml}
                setMainHtml={setMainHtml}
                contentVersion={editorContentVersion}
                fontFamily={fontFamily}
                setFontFamily={setFontFamily}
                fontSize={fontSize}
                setFontSize={setFontSize}
                lineSpacing={lineSpacing}
                setLineSpacing={setLineSpacing}
                alignment={alignment}
                setAlignment={setAlignment}
                isBold={isBold}
                setIsBold={setIsBold}
                isItalic={isItalic}
                setIsItalic={setIsItalic}
                references={articleReferences}
                onAddCitation={addCitation}
                onPrint={printMainWindow}
              />
            </>
          ) : activeMenu === "Reference Citation" ? (
            <ReferenceCitationPanel
              citations={citations}
              onDeleteSelected={deleteSelectedCitations}
              onClearCitations={clearCitations}
            />
          ) : (
            <SamplePanel activeMenu={activeMenu} sampleBodyText={sampleBodyText} />
          )}
        </section>

        <ChatBot
          isChatMinimized={isChatMinimized}
          setIsChatMinimized={setIsChatMinimized}
          messages={messages}
          isChatLoading={isChatLoading}
          chatEndRef={chatEndRef}
          question={question}
          setQuestion={setQuestion}
          sendMessage={sendMessage}
          appendLatestAiResponse={appendLatestAiResponse}
          hasClaudeResponse={hasClaudeResponse}
        />
      </main>

      <Footer />
    </div>
  );
}

export default App;
