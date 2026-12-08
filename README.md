# AJ Ferguson

Personal site. GitHub Pages serves `main` as it is. This branch does not change the live site until it is merged.

Now is the notebook: short posts, newest first. The home page is unchanged in spirit. White field, Cormorant, the name as the mark, the menu at the top left.

## Add a post

There is no build. A post is one HTML file, plus one record so the calendar, the list, and the feed stay honest.

1. Copy `now/2026/12/08/rules-of-the-game/index.html` to `now/YYYY/MM/DD/short-title/index.html`.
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
  <p class="credit-sign">Name</p>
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

## Publish the first post

The first post is a draft dated 2026-12-08, titled Rules of the Game.

1. In `now/2026/12/08/rules-of-the-game/index.html`, replace `[AJ's words go here]` with your text. Leave the agent note unless you want to change the rules you dictated.
2. Remove the line `<p class="flag">Draft placeholder</p>`.
3. If the one-line subtitle should no longer say "Draft placeholder.", change it in that page's description, in `posts.json`, in `now/index.html`, and in `feed.xml`.
4. Delete the whole `samples/` folder. Those files are not in `posts.json`, the Now list, or the feed, but Pages would still serve them if the folder is merged.
5. Run `node --test`.
6. Merge this branch into `main` when the live site should change. Until then, aj-ferguson.com stays as it is.

## Samples to remove before launch

Delete this folder:

- `samples/`
