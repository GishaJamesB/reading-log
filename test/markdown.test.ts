import { test } from "node:test";
import assert from "node:assert/strict";
import { markdown } from "../web/src/chat/markdown.ts";

test("markdown escapes HTML and renders bold", () => {
  assert.equal(markdown("**a** <b>"), "<p><strong>a</strong> &lt;b&gt;</p>");
});
test("markdown renders quotes, lists and paragraphs", () => {
  assert.equal(markdown("> q1\n> q2"), "<blockquote>q1<br>q2</blockquote>");
  assert.equal(markdown("- x\n- y"), "<ul><li>x</li><li>y</li></ul>");
  assert.equal(markdown("a\n\nb"), "<p>a</p><p>b</p>");
  assert.equal(markdown("*e* and _f_"), "<p><em>e</em> and <em>f</em></p>");
});
