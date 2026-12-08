"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const cal = require("../assets/calendar.js");

test("parseISODate reads the calendar date, not a UTC-shifted day", () => {
  assert.deepEqual(cal.parseISODate("2026-12-08"), { y: 2026, m: 12, d: 8 });
  assert.deepEqual(cal.parseISODate("2026-11-27"), { y: 2026, m: 11, d: 27 });
  assert.equal(cal.parseISODate(""), null);
  assert.equal(cal.parseISODate("08-12-2026"), null);
  assert.equal(cal.parseISODate("2026-02-31"), null);
});

test("addMonths rolls across year boundaries", () => {
  assert.deepEqual(cal.addMonths(2026, 12, 1), { y: 2027, m: 1 });
  assert.deepEqual(cal.addMonths(2026, 1, -1), { y: 2025, m: 12 });
  assert.deepEqual(cal.addMonths(2026, 11, 1), { y: 2026, m: 12 });
});

test("December 2026 starts on Tuesday and marks only in-month post days", () => {
  const posts = [
    { title: "Rules of the Game", date: "2026-12-08", url: "/now/2026/12/08/rules-of-the-game/" },
    { title: "Sample: a cropped margin", date: "2026-12-03", url: "/now/2026/12/03/sample/" },
    { title: "Sample: a rough map", date: "2026-11-27", url: "/now/2026/11/27/sample/" }
  ];
  const month = cal.buildMonth(posts, 2026, 12);
  assert.equal(month.label, "December 2026");
  assert.equal(month.weeks[0][0].date, "2026-11-29");
  assert.equal(month.weeks[0][0].inMonth, false);
  const dec1 = month.weeks[0][2];
  assert.equal(dec1.date, "2026-12-01");
  assert.equal(dec1.inMonth, true);
  const withPosts = month.weeks.flat().filter((day) => day.inMonth && day.posts.length);
  assert.deepEqual(withPosts.map((day) => day.date), ["2026-12-03", "2026-12-08"]);
  assert.equal(withPosts[1].posts[0].title, "Rules of the Game");
  const nov27 = month.weeks.flat().find((day) => day.date === "2026-11-27");
  assert.equal(nov27, undefined);
});

test("titles on the same day stay in the given order", () => {
  const posts = [
    { title: "Later", date: "2026-12-08", url: "/b/" },
    { title: "Earlier", date: "2026-12-08", url: "/a/" }
  ];
  const month = cal.buildMonth(posts, 2026, 12);
  const day = month.weeks.flat().find((d) => d.date === "2026-12-08");
  assert.deepEqual(day.posts.map((p) => p.title), ["Later", "Earlier"]);
});

test("safeUrl allows site paths and rejects scripts, hosts, and traversal", () => {
  assert.equal(cal.safeUrl("/now/2026/12/08/rules-of-the-game/"), "/now/2026/12/08/rules-of-the-game/");
  assert.equal(cal.safeUrl("javascript:alert(1)"), null);
  assert.equal(cal.safeUrl("https://evil.test/a"), null);
  assert.equal(cal.safeUrl("//evil.test/a"), null);
  assert.equal(cal.safeUrl("/../secret"), null);
  assert.equal(cal.safeUrl("/now/%3Cscript%3E"), null);
});

test("dialog lists the month under the grid, escapes text, and counts posts", () => {
  const html = cal.renderMonth([
    { title: 'Rules & "Game"', subtitle: "<no>", date: "2026-12-08", url: "/now/ok/" },
    { title: "Earlier day", subtitle: "A line.", date: "2026-12-03", url: "/now/earlier/" }
  ], 2026, 12);
  assert.match(html, />December 2026</);
  assert.match(html, /aria-label="December 8, 1 post"/);
  assert.match(html, /aria-label="December 3, 1 post"/);
  assert.equal((html.match(/class="dot"/g) || []).length, 2);
  assert.match(html, /href="\/now\/ok\/"/);
  assert.match(html, /Rules &amp; &quot;Game&quot;/);
  assert.match(html, /&lt;no&gt;/);
  assert.doesNotMatch(html, /<no>/);
  assert.match(html, /aria-label="Previous month"/);
  assert.match(html, /aria-label="Next month"/);
  assert.match(html, />Close</);
  const earlier = html.indexOf("Earlier day");
  const rules = html.indexOf("Rules &amp;");
  assert.ok(earlier > 0 && rules > earlier);
});

test("a day with several posts is a short list", () => {
  const html = cal.renderMonth([
    { title: "Later", subtitle: "One", date: "2026-12-08", url: "/b/" },
    { title: "Earlier", subtitle: "Two", date: "2026-12-08", url: "/a/" }
  ], 2026, 12);
  assert.match(html, /aria-label="December 8, 2 posts"/);
  assert.match(html, /href="#month-day-2026-12-08"/);
  assert.match(html, /id="month-day-2026-12-08"/);
  assert.match(html, /href="\/b\/"/);
  assert.match(html, /href="\/a\/"/);
});

test("unsafe urls, offers, and media do not become markup in the month", () => {
  const html = cal.renderMonth([
    {
      title: "Bad",
      subtitle: "x",
      date: "2026-12-03",
      url: "javascript:alert(1)",
      offers: [{ title: "Buy the pin", url: "javascript:alert(1)" }]
    },
    {
      title: "Kept",
      subtitle: "Fine.",
      date: "2026-12-08",
      url: "/p/",
      image: "https://evil.test/a.png",
      media: [{ type: "video", src: "javascript:alert(1)" }],
      offers: [{ title: "Buy the pin", url: "/shop/pin/" }]
    }
  ], 2026, 12);
  assert.match(html, /No notes this month/);
  assert.doesNotMatch(html, /javascript/);
  assert.doesNotMatch(html, /Buy the pin/);
  assert.doesNotMatch(html, /<video/);
  assert.doesNotMatch(html, /evil\.test/);
});

test("a bad sibling is dropped and a valid post remains", () => {
  const html = cal.renderMonth([
    { title: "Bad", subtitle: "x", date: "2026-12-03", url: "javascript:alert(1)" },
    { title: "Kept", subtitle: "Fine.", date: "2026-12-08", url: "/p/", offers: [{ title: "Buy the pin", url: "/shop/pin/" }] }
  ], 2026, 12);
  assert.match(html, /Kept/);
  assert.doesNotMatch(html, /javascript/);
  assert.doesNotMatch(html, /Buy the pin/);
  assert.doesNotMatch(html, /<video/);
  assert.doesNotMatch(html, /shop\/pin/);
});

test("version other than 1 is refused", () => {
  const posts = [{ title: "Kept", subtitle: "Fine.", date: "2026-12-08", url: "/p/" }];
  assert.equal(cal.renderMonth({ version: 2, posts: posts }, 2026, 12), "");
  assert.equal(cal.normalizePosts({ version: 2, posts: posts }), null);
});

test("media and offer helpers escape and reject unsafe sources", () => {
  assert.equal(cal.renderMedia({ type: "video", src: "javascript:alert(1)" }), "");
  assert.equal(cal.renderMedia({ type: "html", src: "/a.html" }), "");
  assert.equal(cal.renderMedia({ type: "image", src: "/a.png", alt: '"onclick' }), '<img src="/a.png" alt="&quot;onclick">');
  assert.match(cal.renderMedia({ type: "audio", src: "/a.mp3" }), /^<audio controls src="\/a\.mp3"><\/audio>$/);
  assert.match(cal.renderOffer({ title: "Pin", url: "/shop/pin/" }), /href="\/shop\/pin\/"/);
  assert.equal(cal.renderOffer({ title: "Pin", url: "https://shop.example/pin" }), "");
});

test("mini calendar is a table with a dot and an accessible name", () => {
  const html = cal.renderMini([
    { title: "Rules <of> the Game", subtitle: "Draft.", date: "2026-12-08", url: "/now/2026/12/08/rules/" }
  ], 2026, 12);
  assert.match(html, /<table class="cal">/);
  assert.match(html, /aria-label="December 8, 1 post"/);
  assert.match(html, /href="\/now\/2026\/12\/08\/rules\/"/);
  assert.equal((html.match(/class="dot"/g) || []).length, 1);
  assert.doesNotMatch(html, /<of>/);
  assert.doesNotMatch(html, /Rules/);
});
