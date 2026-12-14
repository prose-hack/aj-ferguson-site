(function () {
  var button = document.querySelector(".burger");
  if (!button) return;
  var nav = document.getElementById("site-nav");

  function focusEl(el) {
    if (el) el.focus({ preventScroll: true });
  }

  function set(open) {
    document.body.classList.toggle("open", open);
    button.setAttribute("aria-expanded", open ? "true" : "false");
    if (!nav) return;
    if (open) {
      nav.inert = false;
      nav.removeAttribute("aria-hidden");
      focusEl(nav.querySelector("a"));
      return;
    }
    if (nav.contains(document.activeElement)) focusEl(button);
    nav.inert = true;
    nav.setAttribute("aria-hidden", "true");
  }

  function menuItems() {
    var list = [button];
    if (!nav) return list;
    var links = nav.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) list.push(links[i]);
    return list;
  }

  button.addEventListener("click", function () {
    set(!document.body.classList.contains("open"));
  });

  document.addEventListener("keydown", function (e) {
    var open = document.body.classList.contains("open");
    if (e.key === "Escape") {
      var dialog = document.getElementById("month");
      if (dialog && dialog.open) return;
      if (!open) return;
      e.preventDefault();
      set(false);
      return;
    }
    if (e.key !== "Tab" || !open) return;
    var list = menuItems();
    var index = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i] === document.activeElement) index = i;
    }
    if (index === -1) {
      e.preventDefault();
      focusEl(list[e.shiftKey ? list.length - 1 : 0]);
      return;
    }
    if (e.shiftKey && index === 0) {
      e.preventDefault();
      focusEl(list[list.length - 1]);
    } else if (!e.shiftKey && index === list.length - 1) {
      e.preventDefault();
      focusEl(list[0]);
    }
  });

  if (location.hash === "#menu") set(true);
})();
