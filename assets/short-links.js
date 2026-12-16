// Old WordPress short links, /?p=ID, land on the home page. Send the known ones to the post.
(function () {
  var map = {
    "104": "/2012/03/genre-construction-aesthetic-priorities-the-nomenclature-game/",
    "265": "/2015/02/read-like-a-stranger-listen-as-a-pro/",
    "267": "/2015/03/books-worth-looking-into/",
    "273": "/2016/05/why-watching-great-movies-can-help-you-learn-to-write-better-dialogue/",
    "300": "/2015/05/flawed-with-a-gem-of-greatness-underworld-by-don-delillo/",
    "308": "/2016/09/sexy-beast-a-masters-course-in-dialogue/",
    "340": "/2013/02/the-road-by-cormac-mccarthy-the-substance-of-style/",
    "355": "/2013/02/patterns-in-the-noise-the-value-of-a-hot-mess/",
    "372": "/2013/06/time-a-portion-of-talent-some-class/",
    "457": "/2015/02/read-like-a-stranger-listen-as-a-pro/",
    "472": "/2015/03/books-worth-looking-into/",
    "501": "/2015/05/flawed-with-a-gem-of-greatness-underworld-by-don-delillo/"
  };
  var m = /[?&]p=(\d+)(?:&|$)/.exec(window.location.search);
  if (m && Object.prototype.hasOwnProperty.call(map, m[1])) {
    window.location.replace(map[m[1]]);
  }
})();
