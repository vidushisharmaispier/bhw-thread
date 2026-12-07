import { describe, it, expect } from "vitest";
import { splitLines, bbToHtml, htmlToBB, canEditVisually, tidy } from "../src/lib/richtext.js";

// tiny DOM-like builder (the editor works on real DOM nodes in the browser)
const T = v => ({ nodeType: 3, nodeName: "#text", nodeValue: v, childNodes: [] });
const E = (name, attrs = {}, kids = [], style = {}) => { const n = { nodeType: 1, nodeName: name, childNodes: kids, style, getAttribute: a => attrs[a] ?? null }; n.firstChild = kids[0]; return n; };

describe("visual text editor <-> BBCode", () => {
  it("makes every line self-contained", () => {
    expect(splitLines("[COLOR=red][I]a\nb[/I][/COLOR]\nc")).toEqual(["[COLOR=red][I]a[/I][/COLOR]", "[COLOR=red][I]b[/I][/COLOR]", "c"]);
    expect(splitLines("[B]x[I]y[/B]z[/I]")).toEqual(["[B]x[I]y[/I][/B][I]z[/I]"]); // badly nested tags fixed
  });
  it("turns BBCode into one editable line per row", () => {
    const h = bbToHtml("[B]Hi[/B] <there>\n\n[CENTER][URL='https://t.me/x']go[/URL][/CENTER]\n[SIZE=5][COLOR=#22C55E]big[/COLOR][/SIZE]");
    expect(h).toBe('<div><b>Hi</b> &lt;there&gt;</div><div><br></div><div style="text-align:center"><a href="https://t.me/x">go</a></div><div><font size="5"><font color="#22C55E">big</font></font></div>');
  });
  it("turns the edited lines back into BBCode", () => {
    const root = { childNodes: [
      E("DIV", {}, [E("B", {}, [T("Hi")]), T(" there")]),
      E("DIV", {}, [E("BR")]),
      E("DIV", {}, [E("A", { href: "https://t.me/x" }, [T("go")])], { textAlign: "center" }),
      E("DIV", {}, [E("FONT", { size: "5", color: "rgb(34, 197, 94)" }, [T("big")])]),
      E("DIV", {}, [E("SPAN", {}, [T("styled")], { fontWeight: "700", fontStyle: "italic" })])
    ] };
    expect(htmlToBB(root)).toBe("[B]Hi[/B] there\n\n[CENTER][URL='https://t.me/x']go[/URL][/CENTER]\n[COLOR=#22C55E][SIZE=5]big[/SIZE][/COLOR]\n[B][I]styled[/I][/B]");
  });
  it("cleans empty tags", () => { expect(tidy("[B][/B]a[I]b[/I][I]c[/I]")).toBe("a[I]bc[/I]"); expect(tidy("[B]a[/B][B]b[/B]")).toBe("[B]ab[/B]"); });
  it("sends images, tables and spoilers to BBCode mode", () => {
    expect(canEditVisually("[B]ok[/B] [Limited offer]")).toBe(true);
    for (const t of ["[IMG]x[/IMG]", "[TABLE][TR][TD]a[/TD][/TR][/TABLE]", "[SPOILER]x[/SPOILER]"]) expect(canEditVisually(t)).toBe(false);
    expect(canEditVisually("[LIST][*]a[/LIST]")).toBe(true);
  });
  it("edits lists as bullet lines and writes them back as [LIST]", () => {
    const h = bbToHtml("Intro\n[LIST]\n[*][B]Mercury[/B] — US checking\n[*]Wise\n[/LIST]\n[LIST=1][*]one[/LIST]");
    expect(h).toBe('<div>Intro</div><div data-li="ul"><b>Mercury</b> — US checking</div><div data-li="ul">Wise</div><div data-li="ol">one</div>');
    const LI = (kind, kids) => { const n = E("DIV", { "data-li": kind }, kids); return n; };
    const root = { childNodes: [E("DIV", {}, [T("Intro")]), LI("ul", [E("B", {}, [T("Mercury")]), T(" — US checking")]), LI("ul", [T("Wise")]), LI("ol", [T("one")])] };
    expect(htmlToBB(root)).toBe("Intro\n[LIST]\n[*][B]Mercury[/B] — US checking\n[*]Wise\n[/LIST]\n[LIST=1]\n[*]one\n[/LIST]");
  });
});
