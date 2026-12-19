// Old WordPress addresses that no longer exist land on the 404 page.
// Send the ones we can place to where their content lives now.
(function () {
  var path = window.location.pathname;
  try { path = decodeURIComponent(path); } catch (e) {}
  path = path.replace(/\/index\.(html?|php)$/i, "/");
  var lower = path.toLowerCase();

  // Posts: /YYYY/MM/slug/, with or without the trailing slash, and with
  // /feed/, /amp/, /trackback/ or ?relatedposts after it.
  var posts = {
    "flannery-oconnor-good-country-people": "/2008/11/flannery-oconnor-good-country-people/",
    "good-country-people": "/2008/11/flannery-oconnor-good-country-people/",
    "the-iliad-as-translated-by-lombardo": "/2008/12/the-iliad-as-translated-by-lombardo/",
    "58": "/2008/12/the-iliad-as-translated-by-lombardo/",
    "one-mans-reason-is-another-mans-lame-excuse": "/2009/02/one-mans-reason-is-another-mans-lame-excuse/",
    "colson-whitehead-the-intuitionist": "/2009/02/colson-whitehead-the-intuitionist/",
    "cormac-mccarthy-blood-meridian-or-the-evening-redness-in-the-west": "/2009/02/cormac-mccarthy-blood-meridian-or-the-evening-redness-in-the-west/",
    "michel-houellebecq-platform": "/2009/06/michel-houellebecq-platform/",
    "denis-johnson-jesus-son": "/2009/06/denis-johnson-jesus-son/",
    "margaret-atwood-the-year-of-the-flood": "/2009/07/margaret-atwood-the-year-of-the-flood/",
    "margaret-atwood-the-blind-assassin": "/2009/07/margaret-atwood-the-blind-assassin/",
    "figuring-out-whats-in-my-library-and-why": "/2009/07/figuring-out-whats-in-my-library-and-why/",
    "miranda-july-no-one-belongs-here-more-than-you": "/2009/08/miranda-july-no-one-belongs-here-more-than-you/",
    "philip-k-dick-do-androids-dream-of-electric-sheep": "/2009/09/philip-k-dick-do-androids-dream-of-electric-sheep/",
    "david-bezmozgis-natasha": "/2009/10/david-bezmozgis-natasha/",
    "erskine-caldwell-gods-little-acre": "/2009/11/erskine-caldwell-gods-little-acre/",
    "cultural-add-writing-fiction-and-nabakovs-touchstone": "/2011/05/cultural-add-writing-fiction-and-nabakovs-touchstone/",
    "lolita-the-macguffin-and-arguing-for-the-exploitation-of-human-nature-in-fiction": "/2012/03/lolita-the-macguffin-and-arguing-for-the-exploitation-of-human-nature-in-fiction/",
    "the-happy-accident-of-discovering-khushwant-singh": "/2012/03/the-happy-accident-of-discovering-khushwant-singh/",
    "genre-construction-aesthetic-priorities-the-nomenclature-game": "/2012/03/genre-construction-aesthetic-priorities-the-nomenclature-game/",
    "publication-old-news-but-good-news": "/2013/02/publication-old-news-but-good-news/",
    "patterns-in-the-noise-the-value-of-a-hot-mess": "/2013/02/patterns-in-the-noise-the-value-of-a-hot-mess/",
    "the-road-by-cormac-mccarthy-the-substance-of-style": "/2013/02/the-road-by-cormac-mccarthy-the-substance-of-style/",
    "the-road-by-cormack-mccarthy-the-substance-of-style": "/2013/02/the-road-by-cormac-mccarthy-the-substance-of-style/",
    "time-a-portion-of-talent-some-class": "/2013/06/time-a-portion-of-talent-some-class/",
    "read-like-a-stranger-listen-as-a-pro": "/2015/02/read-like-a-stranger-listen-as-a-pro/",
    "books-worth-looking-into": "/2015/03/books-worth-looking-into/",
    "flawed-with-a-gem-of-greatness-underworld-by-don-delillo": "/2015/05/flawed-with-a-gem-of-greatness-underworld-by-don-delillo/",
    "why-watching-great-movies-can-help-you-learn-to-write-better-dialogue": "/2016/05/why-watching-great-movies-can-help-you-learn-to-write-better-dialogue/",
    "how-watching-great-movies-can-help-you-learn-to-write-better-dialogue-in-fiction": "/2016/05/why-watching-great-movies-can-help-you-learn-to-write-better-dialogue/",
    "sexy-beast-a-masters-course-in-dialogue": "/2016/09/sexy-beast-a-masters-course-in-dialogue/"
  };
  var years = { "2008": 1, "2009": 1, "2011": 1, "2012": 1, "2013": 1, "2015": 1, "2016": 1 };
  function yearAnchor(y) { return "/archive/" + (years[y] ? "#y" + y : ""); }
  function go(to) { window.location.replace(to); }

  // The Por la Noche PDF, at its old upload addresses.
  if (/^\/wp-content\/uploads\/.*por[-_]la[-_]noche.*\.pdf$/i.test(lower)) return go("/publications/pdf/por-la-noche.pdf");
  // The old CV file.
  if (/^\/wp-content\/uploads\/.*curriculum[-_]vitae.*\.pdf$/i.test(lower)) return go("/");

  var post = /^\/(20\d\d)\/(\d\d)\/([^\/]+?)(?:\/(?:feed|amp|trackback))?(?:\/comment-page-\d+)?\/?$/.exec(lower);
  if (post) {
    var slug = post[3].replace(/\.html?$/, "");
    if (Object.prototype.hasOwnProperty.call(posts, slug)) return go(posts[slug]);
    // Any other old post address, including posts held back for now.
    return go("/archive/");
  }
  // Plain old-style permalinks: /archives/123, /?p= is handled on the home page.
  var arch = /^\/archives\/(\d+)\/?$/.exec(lower);
  if (arch) return go("/archive/");

  // Year, month and day archives, with their paged versions and feeds.
  var dated = /^\/(20\d\d)(?:\/(\d\d)(?:\/\d\d)?)?(?:\/page\/\d+)?(?:\/feed)?\/?$/.exec(lower);
  if (dated) return go(yearAnchor(dated[1]));

  // Category, tag and author archives.
  if (/^\/(?:category|tag|author)(?:\/.*)?$/.test(lower)) return go("/archive/");
  // The old Now blog address, renamed to Smoke Test.
  var nowPath = /^\/now(?:\/(.*))?$/.exec(lower);
  if (nowPath) return go("/smoke-test/" + (nowPath[1] || ""));

  // The old blog listing and its pages.
  if (/^\/blog(?:\/page\/\d+)?(?:\/feed)?\/?$/.test(lower) || /^\/page\/\d+\/?$/.test(lower)) return go("/archive/");

  // Feeds.
  if (/^\/(?:feed(?:\/(?:atom|rss|rss2|rdf))?|comments\/feed|rss|atom)\/?$/.test(lower)) return go("/feed.xml");

  // Old About, bio, CV and contact pages.
  if (/^\/(?:about|about-me|bio|cv|contact|resume)(?:\/feed)?\/?$/.test(lower)) return go("/");

  // Old sitemaps.
  if (/^\/(?:sitemap-?\d*|sitemap[-_]index|image-sitemap-\d+|news-sitemap|post-sitemap|page-sitemap)\.xml$/.test(lower) && lower !== "/sitemap.xml") return go("/sitemap.xml");
})();
