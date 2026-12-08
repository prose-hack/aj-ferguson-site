# AJ Ferguson

Personal site. GitHub Pages serves `main`. A merge to `main` is what updates aj-ferguson.com.

Now is the notebook: short posts, newest first. The home page is unchanged in spirit. White field, Cormorant, the name as the mark, the menu at the top left.

## Add a post

There is no build. A post is one HTML file, plus one record so the calendar, the list, and the feed stay honest.

1. Copy `now/2026/12/08/house-rules/index.html` to `now/YYYY/MM/DD/short-title/index.html`.
2. Put your prose in the `voice-author` block. Aim for about 500 words. One image is enough, cropped in the figure.
3. Add an object at the top of `posts.json`:

```json
{
  "date": "YYYY-MM-DD",
  "title": "Title",
  "subtitle": "One line.",
  "url": "/now/YYYY/MM/DD/short-title/",
  "image": null,
  "media": [],
  "offers": []
}
```

`image` is a site path such as `/assets/images/crop.jpg`, or `null`. Paths only. No other websites.

4. Add the same title, subtitle, date, and link at the top of the list in `now/index.html`.
5. If the day falls in the month of the small calendar, add that day's link and dot in the table. `node --test` fails when `posts.json` and that table disagree.
6. Add an `<entry>` at the top of `feed.xml`. The summary is the subtitle.

Then run `node --test`.

Preview from the repository root:

```bash
python3 -m http.server 4000
```

Open `http://127.0.0.1:4000/now/`.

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
- `image` on the post is the share picture. If it is `null`, the page uses `/assets/og/name-card.png`.
- `offers` is for a later shop: a title and a site path, nothing off-site. No offers are shown yet. Selling something means a page of our own, and a deliberate change to the content-security policy (`form-action` is `none` today). `renderOffer` and `renderMedia` in `assets/calendar.js` are the safe markup for that page. They refuse anything that is not a site path.

A file whose `version` is not `1`, or a post with a bad date or a foreign URL, is dropped. Titles are text. They are never treated as HTML.

The first note is House Rules, dated 2026-12-08, at `/now/2026/12/08/house-rules/`. Its subtitle is “How this blog works.” The body is the credited agent note.
