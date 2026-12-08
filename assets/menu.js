(function () {
  var button = document.querySelector(".burger");
  if (!button) return;

  function set(open) {
    document.body.classList.toggle("open", open);
    button.setAttribute("aria-expanded", open ? "true" : "false");
  }

  button.addEventListener("click", function () {
    set(!document.body.classList.contains("open"));
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var dialog = document.getElementById("month");
    if (dialog && dialog.open) return;
    if (document.body.classList.contains("open")) set(false);
  });

  if (location.hash === "#menu") set(true);
})();
