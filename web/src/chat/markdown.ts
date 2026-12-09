// Just enough Markdown for chat answers: paragraphs, quotes, lists, bold, italics.
// Everything is HTML-escaped first, so the result is safe to insert.
const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const inline = (s: string) => escapeHtml(s)
  .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
  .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
  .replace(/_([^_\n]+)_/g, "<em>$1</em>");

export function markdown(text: string): string {
  return text.trim().split(/\n{2,}/).map((block) => {
    const lines = block.split("\n");
    if (lines.every((l) => /^\s*>/.test(l))) {
      return "<blockquote>" + lines.map((l) => inline(l.replace(/^\s*>\s?/, ""))).join("<br>") + "</blockquote>";
    }
    if (lines.every((l) => /^\s*([-*]|\d+\.)\s/.test(l))) {
      return "<ul>" + lines.map((l) => "<li>" + inline(l.replace(/^\s*([-*]|\d+\.)\s/, "")) + "</li>").join("") + "</ul>";
    }
    return "<p>" + lines.map(inline).join("<br>") + "</p>";
  }).join("");
}
