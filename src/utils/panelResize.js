export function startPanelResize(event) {
  if (event.button !== undefined && event.button !== 0) return;

  const panel = event.currentTarget.closest(".resizable-panel");
  if (!panel) return;

  event.preventDefault();
  event.stopPropagation();

  const startX = event.clientX;
  const startY = event.clientY;
  const startRect = panel.getBoundingClientRect();
  const minWidth = Number(panel.dataset.minWidth || 280);
  const minHeight = Number(panel.dataset.minHeight || 260);
  const boundary =
    panel.parentElement?.getBoundingClientRect() ||
    panel.closest(".page-body")?.getBoundingClientRect();
  const footerTop =
    document.querySelector(".site-footer")?.getBoundingClientRect().top ||
    window.innerHeight;
  const rightBoundary = Math.min(boundary?.right || window.innerWidth, window.innerWidth) - 8;
  const bottomBoundary = Math.min(footerTop, window.innerHeight) - 8;
  const maxWidth = Math.max(minWidth, rightBoundary - startRect.left);
  const maxHeight = Math.max(minHeight, bottomBoundary - startRect.top);
  const previousUserSelect = document.body.style.userSelect;
  const previousCursor = document.body.style.cursor;

  panel.classList.add("is-resizing");
  document.body.style.userSelect = "none";
  document.body.style.cursor = "se-resize";

  const resizePanel = (moveEvent) => {
    const nextWidth = Math.min(
      maxWidth,
      Math.max(minWidth, startRect.width + moveEvent.clientX - startX)
    );
    const nextHeight = Math.min(
      maxHeight,
      Math.max(minHeight, startRect.height + moveEvent.clientY - startY)
    );

    panel.style.width = `${nextWidth}px`;
    panel.style.height = `${nextHeight}px`;
  };

  const stopResize = () => {
    panel.classList.remove("is-resizing");
    document.body.style.userSelect = previousUserSelect;
    document.body.style.cursor = previousCursor;
    document.removeEventListener("pointermove", resizePanel);
    document.removeEventListener("pointerup", stopResize);
    document.removeEventListener("pointercancel", stopResize);
  };

  document.addEventListener("pointermove", resizePanel);
  document.addEventListener("pointerup", stopResize);
  document.addEventListener("pointercancel", stopResize);
}
