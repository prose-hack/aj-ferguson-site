import CMS from "@sveltia/cms";

const html = globalThis.html;
const { useEffect } = CMS.React;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function formatDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  if (!match) return value || "";
  return Number(match[3]) + " " + MONTHS[Number(match[2]) - 1] + " " + match[1];
}

function textOf(value) {
  if (value == null) return "";
  return String(value).trim();
}

CMS.registerPreviewStyle("/assets/site.css");
CMS.registerPreviewStyle("body.page{min-height:100svh;padding:clamp(88px,12vh,128px) 7vw clamp(64px,10vh,120px);background:#fff;color:#111}main{max-width:72rem;margin:0 auto}", { raw: true });

CMS.registerPreviewTemplate("now", ({ entry, widgetFor, getAsset, document: previewDocument }) => {
  useEffect(() => {
    if (previewDocument && previewDocument.body) previewDocument.body.classList.add("page");
  }, [previewDocument]);

  const data = entry.get("data");
  const title = textOf(data && data.get("title")) || "Untitled";
  const date = textOf(data && data.get("date"));
  const image = data && data.get("image");
  const asset = image && getAsset ? getAsset(image) : null;
  const note = data && data.get("agent_note");
  const noteBody = note && note.get ? textOf(note.get("body")) : "";
  const credit = note && note.get ? textOf(note.get("credit")) : "";

  return html`
    <main class="post column">
      <p class="mark"><a href="/">AJ Ferguson</a></p>
      <p class="kicker"><a href="/now/">Now</a></p>
      <p class="date"><time datetime=${date}>${formatDate(date)}</time></p>
      <h1>${title}</h1>
      ${asset && asset.url ? html`<figure class="figure"><img src=${asset.url} alt=${title} /></figure>` : ""}
      <div class="prose voice-author" data-voice="author">${widgetFor("body")}</div>
      ${noteBody || credit ? html`
        <aside class="credit" data-voice="agent">
          <p class="credit-who">Agent note</p>
          ${noteBody ? html`<div>${widgetFor("agent_note.body")}</div>` : ""}
          ${credit ? html`<p class="credit-line">${credit}</p>` : ""}
        </aside>
      ` : ""}
    </main>
  `;
});

CMS.init();
