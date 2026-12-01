// Shared drag-and-drop state (palette → canvas, block reordering, saved sections → canvas)
export const dnd = { data: null }; // {kind:'new', type} | {kind:'move', id} | {kind:'lib', block}

export function hasFiles(e) { return !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files"); }

export function clearDropMarkers(except) {
  document.querySelectorAll(".drop-before,.drop-after").forEach(n => { if (n !== except) n.classList.remove("drop-before", "drop-after"); });
  document.querySelectorAll(".drop-zone-end.over").forEach(n => n.classList.remove("over"));
  document.querySelectorAll(".canvas-scroll.file-over").forEach(n => n.classList.remove("file-over"));
}
