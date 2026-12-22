# AJ Ferguson

Personal site. GitHub Pages serves `main`. A merge to `main` is what updates aj-ferguson.com.

SmokeTest is the notebook: short posts, newest first. The home page is unchanged in spirit. White field, Cormorant, the name as the mark, the menu at the top left.

## Write a note

Open [aj-ferguson.com/admin/](https://aj-ferguson.com/admin/). The page is public, like the rest of the site. It does nothing until you sign in.

1. On GitHub, create a fine-grained personal access token. Limit it to this repository only, `prose-hack/aj-ferguson-site`. Permissions: Contents, Read and write. Pull requests, Read and write. GitHub adds Metadata itself.
2. On the writing page, click **Sign In Using Access Token** and paste the token there. It stays in that browser. Do not commit it, do not put it in a file here, and do not paste it into a chat. Ignore **Work with Local Repository**. That button edits a folder on your computer. It does not open a pull request, and it does not put a note on the site.
3. New note. Fill in the title, the date, and the body. A subtitle is optional. A share image is optional. If an agent wrote a part, put that part in Agent note and write the credit line, for example `Written by Face.` Leave Agent note empty when every word is yours.
4. Save. That opens a pull request on a branch of its own. The note is not on the site.
5. Wait until the check on that request is green. The check builds the page in the job and runs the tests. It does not add the built files to the request, so the writing screen can still show the note.
6. Read the draft in the writing screen. The pane on the right uses this site's type.
7. Publish from the writing screen, or merge the pull request on GitHub. That is publishing. The check on `main` then builds the page, the list, the small calendar, and the feed, and commits those files. GitHub Pages serves `main`, so the site updates after that commit.

Set the date before the first save. The folder is named from that date, and a later change does not move the folder. The check fails until the date and the folder agree.

There is no grammar button. For a proofing pass, paste the draft to Face. Accept or reject each change yourself.

House Rules is not edited on this screen. It is the hand-written page at `smoke-test/2026/12/08/house-rules/index.html`, listed in `smoke-test/_manual.json`. The generator does not rewrite it.

To build and preview on your own computer, from the repository root:

```bash
node scripts/build-now.js
python3 -m http.server 4000
```

Open `http://127.0.0.1:4000/smoke-test/`.

The writing page is the only page with a looser content-security policy. It has to reach GitHub, frame its preview, and let the editor add styles. Every other page still allows only this site, plus `https://gc.zgo.at` and `https://aj-ferguson.goatcounter.com`.

## Visits

Public pages load `assets/analytics.js` and then GoatCounter's count.js from `https://gc.zgo.at/count.js`, with `data-goatcounter="https://aj-ferguson.goatcounter.com/count"`. `assets/analytics.js` adds the events below and must come first. `/admin/` loads neither.

The two values at the top of `assets/analytics.js` are set:

- `provider` — `"goatcounter"`.
- `siteId` — `aj-ferguson`, the code in `https://aj-ferguson.goatcounter.com`.

Set `provider` back to `null` and the collector is not called. Do Not Track and Global Privacy Control do the same. The scripts set no cookie and no visitor id.

To leave your own browser out, open <https://aj-ferguson.com/#toggle-goatcounter>. GoatCounter's script stores one small flag, `skipgc`, in this browser's localStorage. That is an opt-out, not a visitor id. Open the same address again to remove the flag and count this browser again. A preview on localhost is not counted. Adding `?analytics=0` skips that one view.

A promo link should carry only `utm_source`, `utm_medium`, `utm_campaign`, and `ref`. Never put personal data in the link. `count.js` sends the page's whole query string with the hit.

```
https://aj-ferguson.com/smoke-test/?utm_source=promo&utm_medium=bot&utm_campaign=spring&ref=face
```

GoatCounter files `utm_campaign` (or `campaign`) as the campaign, and `utm_source` or `ref` as the source. Public pages use a same-origin referrer policy: this script can see the previous page on this site, and other sites still receive no referrer.

GoatCounter events have no properties, so each one is a path:

| Path | When |
| --- | --- |
| `scroll-25:/path/`, `scroll-50:/path/`, `scroll-75:/path/`, `scroll-100:/path/` | Scroll depth. `/path/` is the page. |
| `read:/path/` | The end of a post's article body. |
| `engaged-30:/path/`, `engaged-60:/path/`, `engaged-120:/path/`, `engaged-300:/path/` | Seconds the tab was visible. |
| `out:example.com` | A click to another site. The host only. |
| `rss:/path/` | A click on the feed. `/path/` is the page the link was on. |
| `nav:/target-path/` | A click to another page on this site. |
| `404:/requested-path/` | The missing page. |
| `hop:/from/>/to/` or `hop:(entry)>/to/` | One per pageview. `/from/` is the previous page when it is on this site. An outside or empty referrer is `(entry)`. |

A normal pageview is the page path itself, sent by `count.js`, with the query string attached for the campaign.

The screen is Sveltia CMS 5.6.7 (MIT), built into `admin/cms/` so the page does not load the editor from another site. To update it later, change the version in `cms/package.json`, run `npm install` and `npm run build` in `cms/`, and commit `admin/cms/`.

## Who wrote what

The body is AJ's. An agent does not write there.

An agent's effort goes in an aside, named, where it sits:

```html
<aside class="credit" data-voice="agent">
  <p class="credit-who">Agent note</p>
  <p>What the agent actually did, in the agent's words.</p>
  <p class="credit-line">Written by Name.</p>
</aside>
```

That note is the place to capture the work: a summary, a check, a caption. It is not a rewrite of the post.

## Images, sound, picture, and a shop later

`posts.json` already has room for them. The calendar does not invent players or buy buttons from that file.

- `media` is `image`, `audio`, or `video`, each with a site path. In the post, use `<img>`, `<audio controls>`, or `<video controls playsinline>`. Files live in this repository. No iframes.
- `image` on the post is the share picture. If it is `null`, the page uses `/assets/og/name-card.png`. A filename with no slash, saved beside the note, is that picture.
- A picture on its own line takes its place from the title: `![description](photo.png "stack")`, `"left"`, `"right"`, `"frame"`, or `"behind"`. Stack is the whole picture, full width, with the words below it. Left and right sit beside the words and become full width on a narrow phone. Frame is a bordered picture in the column. Behind sits under the words.
- `offers` is for a later shop: a title and a site path, nothing off-site. No offers are shown yet. Selling something means a page of our own, and a deliberate change to the content-security policy (`form-action` is `none` today). `renderOffer` and `renderMedia` in `assets/calendar.js` are the safe markup for that page. They refuse anything that is not a site path.

A file whose `version` is not `1`, or a post with a bad date or a foreign URL, is dropped. Titles are text. They are never treated as HTML.

The first note is House Rules, dated 2026-12-08, at `/smoke-test/2026/12/08/house-rules/`. Its subtitle is “How this blog works.” The body is the credited agent note.

## Publications and the site map (draft, 2026-12-16)

`/publications/` is a quiet list of published pieces: title, outlet, year, link. It is linked only from the footer and from `/map/`, not from the menu. The list lives in `publications/_list.json`. Add a piece there and rebuild.

`/map/` is the site map for people. `/llms.txt` is the same map in plain text for AI agents. `sitemap.xml` lists every page, and `robots.txt` points to it.

These files are written by `scripts/build-map.js`, which runs at the end of `node scripts/build-now.js`. They grow on their own:

- A page can carry one line before `</head>`: `<!-- site-map: section="Site" title="Projects" summary="One line." order="5" -->`. The line sets its section, name, one-line description, and place in the list.
- A public `index.html` with no such line is still listed, under Pages, by its `<title>`.
- A page with `<meta name="robots" content="noindex">` is left out. `/admin/` is never listed.
- SmokeTest notes come from `posts.json`.
- Every public page with the footer gets the small Publications and Site map links.
