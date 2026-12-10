import React, { useEffect, useRef, useState } from "react";
import { useStore, activeAcc, imageRefs } from "../store.js";
import {
  BLOCK_DEFS, BLOCK_LABEL, XF_FONTS, DIVIDER_STYLES, CTA_STYLES, TONES,
  compileBlock, makeCtx, createBlockData, readAndCompressImage, imgStatus, clone, headingGradient
} from "../lib/core.js";
import {
  Field, Row, TextInput, TextArea, Select, Seg, Check, Range, ColorToken, ListEditor,
  ImageSource, WidthControl, GridEditor, Logo
} from "./controls.jsx";
import { RewriteBlock, GraphicTools } from "./AiTools.jsx";
import { FontPicker } from "./Pickers.jsx";
import HeadingStyle from "./HeadingTools.jsx";

const ALIGN = [["LEFT", "Left"], ["CENTER", "Center"], ["RIGHT", "Right"]];
const FONT_OPTS = [["", "Account default"], ...XF_FONTS.map(f => [f, f])];

function More({ children }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="adv" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>More options</summary>
      <div className="adv-body">{children}</div>
    </details>
  );
}

function SubCard({ title, onUp, onDown, onDup, onDel, children }) {
  return (
    <div className="sub-card">
      <div className="sub-card-head">{title}
        <span className="acts">
          {onUp && <button className="mini-btn" onClick={onUp}>↑</button>}
          {onDown && <button className="mini-btn" onClick={onDown}>↓</button>}
          {onDup && <button className="mini-btn" title="Duplicate" onClick={onDup}>⧉</button>}
          {onDel && <button className="mini-btn del" onClick={onDel}>✕</button>}
        </span>
      </div>
      {children}
    </div>
  );
}

const swap = (arr, i, j) => { if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };

function BlockForm({ b, acc }) {
  const st = useStore.getState;
  const up = (fn, coalesce = true) => st().updateBlock(b.id, fn, coalesce);
  const set = key => v => up(d => { d[key] = v; });
  const setNow = key => v => up(d => { d[key] = v; }, false);
  const theme = acc.theme;

  let main = null, more = null;
  switch (b.type) {
    case "heading":
      main = <>
        <Field label="Small label above (kicker)"><TextInput value={b.kicker} onChange={set("kicker")} placeholder="e.g. BHW MARKETPLACE" /></Field>
        <Field label="Headline"><TextInput value={b.title} onChange={set("title")} primary /></Field>
        <Field label="Subtitle"><TextInput value={b.subtitle} onChange={set("subtitle")} /></Field>
        <Field label="Font & style"><HeadingStyle b={b} def={acc.style.headingFont || "Georgia"} /></Field>
        <Field label="Color style"><Seg value={b.gradient} onChange={setNow("gradient")} options={[[null, "Account"], [true, "Gradient"], [false, "Solid"]]} /></Field>
        {(b.gradient === false || (b.gradient === null && !acc.style.gradient)) && <Field label="Solid color"><ColorToken value={b.color} onChange={setNow("color")} theme={theme} /></Field>}
        {(b.gradient === true || (b.gradient === null && acc.style.gradient)) && <GradientColors b={b} up={up} theme={theme} />}
        <Field label="Symbol colour (★ ✦ ➜ …)"><ColorToken value={b.symbolColor || ""} onChange={setNow("symbolColor")} theme={theme} allowNone /></Field>
        <div className="hint" style={{ marginTop: -6 }}>Plain symbols take the heading colour unless you pick one here. Colour emoji (⚡ ✈️ ❤️) always keep their own colours.</div>
      </>;
      more = <>
        <Range label="Size" value={Number(b.size)} min={4} max={7} format={v => `Size ${v}`} onChange={v => up(d => { d.size = String(v); })} />
        <Field label="Align"><Select value={b.align} onChange={setNow("align")} options={ALIGN} /></Field>
      </>;
      break;
    case "paragraph":
      main = <Field label="Text"><TextArea value={b.text} onChange={set("text")} rows={7} fmt primary theme={theme} /></Field>;
      more = <>
        <Field label="Align"><Seg value={b.align} onChange={setNow("align")} options={[...ALIGN, ["JUSTIFY", "Justify"]]} /></Field>
        <Row>
          <Field label="Font"><BlockFont b={b} setNow={setNow} def={acc.style.bodyFont || "Verdana"} /></Field>
          <Field label="Size"><Select value={b.size} onChange={setNow("size")} options={[["", "Account default"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"]]} /></Field>
        </Row>
        <Field label="Text color"><ColorToken value={b.color} onChange={setNow("color")} theme={theme} allowNone /></Field>
        <div className="f-inline" style={{ gap: 14 }}><Check checked={b.bold} onChange={setNow("bold")} label="Bold" /><Check checked={b.italic} onChange={setNow("italic")} label="Italic" /></div>
      </>;
      break;
    case "image":
      main = <>
        <Field label="Image"><ImageSource item={b} onPatch={(fn, co) => up(fn, co)} /></Field>
        <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => st().setLeftTab("images")}>📚 Choose from your image library</button>
        <WidthControl width={b.width} onChange={(v, co) => up(d => { d.width = v; }, co)} />
        <Field label="Align"><Seg value={b.align} onChange={setNow("align")} options={ALIGN} /></Field>
        <Field label="Caption"><TextInput value={b.caption} onChange={set("caption")} /></Field>
      </>;
      more = <>
        <Field label="Link when clicked (optional)"><TextInput value={b.link} onChange={set("link")} placeholder="https://… or @telegram" /></Field>
        <Check checked={b.frame} onChange={setNow("frame")} label="Show in a browser-style frame" />
        <div className="hint">Tip: select the image on the post and drag its corner handle to resize.</div>
      </>;
      break;
    case "gallery": {
      main = <>
        <Field label="Title"><TextInput value={b.title} onChange={set("title")} primary /></Field>
        <Row>
          <Field label="Layout"><Select value={b.layout} onChange={setNow("layout")} options={[["2col", "2 columns"], ["3col", "3 columns"], ["stack", "Stacked full width"], ["spoiler", "Inside a spoiler"]]} /></Field>
          <Range label="Thumb width" value={b.thumbWidth} min={120} max={420} step={10} format={v => `${v}px`} onChange={set("thumbWidth")} />
        </Row>
        <ImageList b={b} up={up} />
      </>;
      break;
    }
    case "comparison":
      main = <>
        <Field label="Title"><TextInput value={b.title} onChange={set("title")} primary /></Field>
        {b.style === "plain" && <div className="notice info" style={{ margin: 0 }}>This table keeps its own colours and lists. Click any cell on the post to edit it like normal text. The boxes below show its BBCode.</div>}
        <GridEditor headers={b.headers} rows={b.rows} onChange={(fn, co = true) => up(fn, co)} />
        <div className="hint">Type ✔ / yes or ✘ / no in a cell to show colored check marks.</div>
      </>;
      more = <Field label="Highlighted column"><Select value={b.highlightCol} number onChange={setNow("highlightCol")} options={[[-1, "None"], ...b.headers.map((h, i) => [i, h || `Column ${i + 1}`]).slice(1)]} /></Field>;
      break;
    case "pricing":
      main = <>
        <Field label="Title"><TextInput value={b.title} onChange={set("title")} primary /></Field>
        <div className="f-sec">Packages ({b.tiers.length})</div>
        {b.tiers.map((tr, i) => {
          const t = key => v => up(d => { d.tiers[i][key] = v; });
          return (
            <SubCard key={i} title={tr.name || `Package ${i + 1}`} onUp={() => up(d => swap(d.tiers, i, i - 1), false)} onDown={() => up(d => swap(d.tiers, i, i + 1), false)}
              onDup={() => up(d => { d.tiers.splice(i + 1, 0, clone(d.tiers[i])); }, false)} onDel={() => up(d => { d.tiers.splice(i, 1); }, false)}>
              <Row><Field label="Name"><TextInput value={tr.name} onChange={t("name")} /></Field><Field label="Price"><TextInput value={tr.price} onChange={t("price")} /></Field></Row>
              <Field label="Included (one per line or comma separated)"><TextArea value={tr.details} onChange={t("details")} rows={3} /></Field>
              <Row><Field label="Button text"><TextInput value={tr.ctaText} onChange={t("ctaText")} /></Field><Field label="Button link"><TextInput value={tr.ctaUrl} onChange={t("ctaUrl")} placeholder="URL or @telegram" /></Field></Row>
              <Check checked={tr.featured} onChange={v => up(d => { d.tiers[i].featured = v; }, false)} label="★ Highlight as most popular" />
            </SubCard>
          );
        })}
        <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => up(d => { d.tiers.push({ name: "New package", price: "$0", details: "", ctaText: "Order now", ctaUrl: "", featured: false }); }, false)}>＋ Add package</button>
      </>;
      more = <>
        <Field label="Layout"><Select value={b.layout} onChange={setNow("layout")} options={[["", `Account default (${acc.style.pricingLayout})`], ["columns", "Side-by-side columns"], ["stacked", "Stacked rows"]]} /></Field>
        <Field label="Note under table"><TextInput value={b.note} onChange={set("note")} placeholder="e.g. Custom bulk quotes available. PM us" /></Field>
      </>;
      break;
    case "features":
      main = <>
        <Field label="Title"><TextInput value={b.title} onChange={set("title")} primary /></Field>
        <ListEditor items={b.items} onChange={v => up(d => { d.items = v; })} placeholder="Feature, or 'Title: detail'" addLabel="Add feature" />
      </>;
      more = <Field label="Layout"><Select value={b.layout} onChange={setNow("layout")} options={[["", `Account default (${acc.style.featuresLayout})`], ["grid", "2-column grid"], ["spec", "Spec sheet ✔"], ["numbered", "Numbered 01 02"], ["list", "Simple list ▸"]]} /></Field>;
      break;
    case "service":
      main = <>
        <Row><Field label="Title"><TextInput value={b.title} onChange={set("title")} primary /></Field><Field label="Price (optional)"><TextInput value={b.price} onChange={set("price")} placeholder="from $49" /></Field></Row>
        <Field label="Description"><TextArea value={b.description} onChange={set("description")} rows={4} fmt theme={theme} /></Field>
        <Field label="Bullet points"><ListEditor items={b.bullets} onChange={v => up(d => { d.bullets = v; })} placeholder="What's included" addLabel="Add bullet" /></Field>
        <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => st().setLeftTab("images")}>📚 Service image from your library</button>
      </>;
      more = <>
        <Field label="Icon"><TextInput value={b.icon} onChange={set("icon")} />
          <div className="preset-row">{["◈", "★", "⚡", "🚀", "✔", "🔥", "💎", "📈", "🛡", "⏱"].map(ic => <button key={ic} className="btn btn-xs" onClick={() => up(d => { d.icon = ic; }, false)}>{ic}</button>)}</div>
        </Field>
        <Field label="Image (optional)"><Seg value={b.layout} onChange={setNow("layout")} options={[["card", "Image on top"], ["split", "Image left"]]} /></Field>
        <ImageSource item={b.image} onPatch={(fn, co) => up(d => fn(d.image), co)} />
      </>;
      break;
    case "highlight":
      main = <>
        <Field label="Title"><TextInput value={b.title} onChange={set("title")} primary /></Field>
        <Field label="Text"><TextArea value={b.text} onChange={set("text")} rows={4} fmt theme={theme} /></Field>
        <Field label="Tone"><Seg value={b.tone} onChange={setNow("tone")} options={Object.entries(TONES).map(([k, v]) => [k, v.label])} /></Field>
      </>;
      more = <Field label="Style"><Seg value={b.variant} onChange={setNow("variant")} options={[["box", "Box"], ["quote", "Quote"], ["banner", "Banner"]]} /></Field>;
      break;
    case "cta":
      main = <>
        <Field label="Button text"><TextInput value={b.label} onChange={set("label")} primary /></Field>
        <Field label="Link"><TextInput value={b.url} onChange={set("url")} placeholder="https://… or @telegramhandle" /></Field>
        <Field label="Small text under button"><TextInput value={b.subtext} onChange={set("subtext")} /></Field>
      </>;
      more = <Field label="Button style"><Select value={b.style} onChange={setNow("style")} options={[["", `Account default (${CTA_STYLES[acc.style.cta] || acc.style.cta})`], ...Object.entries(CTA_STYLES)]} /></Field>;
      break;
    case "divider":
      main = <Field label="Style"><Select value={b.style} onChange={setNow("style")} options={[["", `Account default (${DIVIDER_STYLES[acc.style.divider] || acc.style.divider})`], ...Object.entries(DIVIDER_STYLES)]} /></Field>;
      break;
    case "spacer":
      main = <Range label="Height" value={b.lines} min={1} max={8} format={v => `${v} line(s)`} onChange={set("lines")} />;
      break;
    case "spoiler":
      main = <>
        <Field label="Spoiler title"><TextInput value={b.title} onChange={set("title")} primary /></Field>
        <SpoilerAlign b={b} setNow={setNow} />
        <Field label="Hidden content"><TextArea value={b.content} onChange={set("content")} rows={8} fmt theme={theme} /></Field>
        <ImageList b={b} up={up} label="Images inside the spoiler" />
        {(b.items || []).length > 0 && <Field label="Images go"><Seg value={b.imagePos || "below"} onChange={setNow("imagePos")} options={[["above", "Above the text"], ["below", "Below the text"]]} /></Field>}
      </>;
      break;
    case "quote":
      main = <>
        <Field label="Quote text"><TextArea value={b.text} onChange={set("text")} rows={4} fmt primary theme={theme} /></Field>
        <Field label="Author / source (optional)"><TextInput value={b.author} onChange={set("author")} /></Field>
      </>;
      more = <Field label="Align"><Seg value={b.align} onChange={setNow("align")} options={[["LEFT", "Left"], ["CENTER", "Center"]]} /></Field>;
      break;
    case "faq":
      main = <>
        <Field label="Title"><TextInput value={b.title} onChange={set("title")} primary /></Field>
        {b.items.map((it, i) => (
          <SubCard key={i} title={`Question ${i + 1}`} onUp={() => up(d => swap(d.items, i, i - 1), false)} onDown={() => up(d => swap(d.items, i, i + 1), false)} onDel={() => up(d => { d.items.splice(i, 1); }, false)}>
            <TextInput className="inp" value={it.q} placeholder="Question" onChange={v => up(d => { d.items[i].q = v; })} />
            <TextArea value={it.a} rows={3} placeholder="Answer" onChange={v => up(d => { d.items[i].a = v; })} />
          </SubCard>
        ))}
        <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => up(d => { d.items.push({ q: "", a: "" }); }, false)}>＋ Add question</button>
      </>;
      main = <>{main}{b.layout !== "list" && <SpoilerAlign b={b} setNow={setNow} label="Spoiler buttons" />}</>;
      more = <Field label="Layout"><Seg value={b.layout} onChange={setNow("layout")} options={[["spoilers", "Click-to-open"], ["list", "Q & A list"]]} /></Field>;
      break;
    case "custom":
      main = <>
        <Field label="Section name"><TextInput value={b.name} onChange={set("name")} /></Field>
        <Field label="BBCode"><TextArea value={b.bbcode} onChange={set("bbcode")} rows={14} mono fmt primary theme={theme} /></Field>
        <button className="btn btn-sm btn-accent" style={{ alignSelf: "flex-start" }} onClick={() => st().importBBCode(b.bbcode, { replaceId: b.id })}>✂ Split into editable sections</button>
        <div className="hint">Turns this BBCode into normal headings, text, images, tables and buttons you can edit one by one. Anything XenForo 2 supports works here: TABLE, SPOILER, ISPOILER, LIST, CODE, MEDIA, ATTACH…</div>
      </>;
      break;
    default:
  }

  const copyBB = () => {
    const bb = compileBlock(b, makeCtx(acc, false)).replace(/​/g, "");
    navigator.clipboard.writeText(bb).then(() => st().toast("Section BBCode copied"));
  };
  const toCustom = () => {
    const bb = compileBlock(b, makeCtx(acc, true)).replace(/​/g, "");
    st().doc(a => { const i = a.blocks.findIndex(x => x.id === b.id); a.blocks[i] = createBlockData("custom", { id: b.id, name: `${BLOCK_LABEL[b.type]} (custom)`, bbcode: bb }); });
  };

  return <>
    {b.type === "image" && b.gen && <GraphicTools key={b.id + (b.gen?.variant ?? "")} b={b} />}
    {main}
    <RewriteBlock b={b} />
    <More>
      {more}
      <div className="f-inline" style={{ flexWrap: "wrap" }}>
        <button className="btn btn-sm" onClick={() => st().moveBlock(b.id, -1)}>↑ Up</button>
        <button className="btn btn-sm" onClick={() => st().moveBlock(b.id, 1)}>↓ Down</button>
        <button className="btn btn-sm" onClick={() => st().duplicateBlock(b.id)}>⧉ Duplicate</button>
        <button className="btn btn-sm btn-danger" onClick={() => st().deleteBlock(b.id)}>✕ Delete</button>
      </div>
      <div className="f-inline" style={{ flexWrap: "wrap" }}>
        <button className="btn btn-sm" onClick={copyBB}>📋 Copy section BBCode</button>
        {b.type !== "custom" && <button className="btn btn-sm" title="Turn this section into raw BBCode you can edit freely" onClick={toCustom}>&lt;/&gt; Convert to custom BBCode</button>}
      </div>
    </More>
  </>;
}

function Empty({ acc }) {
  const local = imageRefs(acc).filter(r => imgStatus(r.item) === "local").length;
  const st = useStore.getState;
  return <>
    <div className="right-empty">
      <div className="big">👆</div>
      <h4>Click a section to edit it</h4>
      <p>Its settings open here. Hover a section to move, copy or delete it.</p>
    </div>
    <div className="thread-summary-card">
      <Logo acc={acc} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 800 }}>{acc.name}</div>
        <div style={{ display: "flex", gap: 4, marginTop: 4 }}>{["primary", "secondary", "accent"].map(k => <span key={k} className="dot" style={{ background: acc.theme[k], width: 12, height: 12 }} />)}</div>
      </div>
      <button className="btn btn-sm" onClick={() => st().openModal("branding")}>Edit branding</button>
    </div>
    {local > 0 && <div className="notice warn">{local} image(s) still need a hosted link before you post. Fix them in Export BBCode.</div>}
  </>;
}

// A section's font: BHW's fonts, each shown in its own style; hovering one shows it on the post
function BlockFont({ b, setNow, def }) {
  const st = useStore.getState;
  useEffect(() => () => st().setFontPreview(null), [b.id]); // eslint-disable-line
  return <FontPicker fonts={XF_FONTS} value={b.font || ""} defaultLabel={`Account default (${def})`}
    onPreview={f => st().setFontPreview(f === null ? null : { id: b.id, font: f })}
    onPick={f => setNow("font")(f)} />;
}

// Where a spoiler's button sits, and how the text inside is aligned
function SpoilerAlign({ b, setNow, label = "Spoiler position" }) {
  const POS = [["LEFT", "⯇ Left"], ["CENTER", "≡ Center"], ["RIGHT", "Right ⯈"]];
  return <>
    <Field label={label}><Seg value={b.align || "LEFT"} onChange={setNow("align")} options={POS} /></Field>
    <Field label="Text inside"><Seg value={b.textAlign || ""} onChange={setNow("textAlign")} options={[["", "Same"], ["LEFT", "Left"], ["CENTER", "Center"], ["RIGHT", "Right"]]} /></Field>
  </>;
}

// A gradient heading's colours: start, middle, end (empty = the account's colours)
function GradientColors({ b, up, theme }) {
  const own = b.gradientColors || [];
  const cur = own.length >= 2 ? (own.length === 2 ? [own[0], "", own[1]] : own) : ["primary", "secondary", "accent"];
  const stops = headingGradient(b, theme);
  const setStop = (i, v) => up(d => {
    const next = [...cur]; next[i] = v;
    d.gradientColors = next[1] ? next : [next[0], next[2]];
  }, false);
  return <Field label="Gradient colours">
    <div className="grad-preview" style={{ background: `linear-gradient(90deg, ${stops.join(", ")})` }} aria-hidden="true" />
    {["Start", "Middle", "End"].map((l, i) => (
      <div className="grad-row" key={l}><span className="hint">{l}</span><ColorToken value={cur[i]} onChange={v => setStop(i, v)} theme={theme} /></div>
    ))}
    <div className="f-inline">
      <button className="btn btn-xs" onClick={() => up(d => { d.gradientColors = [...cur].reverse(); }, false)}>⇄ Reverse</button>
      {own.length > 0 && <button className="btn btn-xs" onClick={() => up(d => { d.gradientColors = []; }, false)}>Use account colours</button>}
    </div>
  </Field>;
}

// Images of a gallery or a spoiler: upload, paste a link, pick from the library, reorder, caption, remove
function ImageList({ b, up, label = "Images" }) {
  const st = useStore.getState;
  const items = b.items || [];
  const blank = extra => ({ localData: "", url: "", attachId: "", useAttach: false, caption: "", ...extra });
  const addFiles = async e => {
    const files = [...e.target.files]; e.target.value = "";
    const add = [];
    for (const f of files) add.push(blank({ localData: await readAndCompressImage(f) }));
    up(d => { (d.items = d.items || []).push(...add); }, false);
  };
  return <>
    <div className="f-sec">{label} ({items.length})</div>
    {items.map((it, i) => (
      <SubCard key={i} title={`Image ${i + 1}`} onUp={() => up(d => swap(d.items, i, i - 1), false)} onDown={() => up(d => swap(d.items, i, i + 1), false)} onDel={() => up(d => { d.items.splice(i, 1); }, false)}>
        <ImageSource item={it} onPatch={(fn, co) => up(d => fn(d.items[i]), co)} />
        <TextInput className="inp" value={it.caption} placeholder="Caption (optional)" onChange={v => up(d => { d.items[i].caption = v; })} />
      </SubCard>
    ))}
    <div className="f-inline">
      <label className="btn btn-sm file-btn">⬆ Upload images<input type="file" accept="image/*" multiple onChange={addFiles} /></label>
      <button className="btn btn-sm" onClick={() => { const u = prompt("Image URL"); if (u?.trim()) up(d => { (d.items = d.items || []).push(blank({ url: u.trim() })); }, false); }}>＋ Add URL</button>
      <button className="btn btn-sm" onClick={() => st().setLeftTab("images")}>📚 From library</button>
    </div>
    <div className="hint">You can also drop image files onto the section on the post.</div>
  </>;
}

export default function RightPanel() {
  const acc = useStore(activeAcc);
  const selectedId = useStore(s => s.selectedId);
  const b = selectedId ? acc.blocks.find(x => x.id === selectedId) : null;
  const bodyRef = useRef(null);
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0; }, [selectedId]);
  const def = b && BLOCK_DEFS.find(d => d.type === b.type);
  const drawer = useStore(s => s.drawer);
  return (
    <aside className="right-pane">
      <div className="right-head">
        {b ? <>
          <div className="rt"><span className="ic">{def?.icon}</span>{BLOCK_LABEL[b.type]}</div>
          <button className="btn btn-xs" title="Deselect (Esc)" onClick={() => { useStore.getState().select(null); useStore.getState().setDrawer(null); }}>✕ Done</button>
        </> : <>
          <div className="rt">Settings</div>
          {drawer === "right" && <button className="btn btn-xs" title="Close (Esc)" onClick={() => useStore.getState().setDrawer(null)}>✕</button>}
        </>}
      </div>
      <div className="right-body" ref={bodyRef}>
        {b ? <BlockForm key={b.id} b={b} acc={acc} /> : <Empty acc={acc} />}
      </div>
    </aside>
  );
}
