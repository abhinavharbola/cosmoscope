(function () {
  window.cosmosFatal = function (title, detail) {
    var f = document.getElementById("fatal");
    if (!f || f.dataset.shown) return;
    f.dataset.shown = "1";
    f.textContent = "";
    var box = document.createElement("div");
    var mark = document.createElement("div");
    mark.className = "intro-mark";
    mark.textContent = "Cosmoscope";
    var p = document.createElement("p");
    p.textContent = title;
    box.appendChild(mark);
    box.appendChild(p);
    if (detail) {
      var d = document.createElement("p");
      d.className = "dim mono";
      d.textContent = detail;
      box.appendChild(d);
    }
    f.appendChild(box);
    f.hidden = false;
  };
  function early(message) {
    if (!window.cosmosReady) window.cosmosFatal("Cosmoscope failed to start.", message);
  }
  window.addEventListener("error", function (e) {
    if (e && e.filename && /^https?:/.test(location.protocol) && e.filename.indexOf(location.origin) !== 0) return;
    early(e && e.message);
  });
  window.addEventListener("unhandledrejection", function (e) {
    early(e && e.reason && e.reason.message);
  });
  var entry = document.querySelector('script[type="module"]');
  if (entry) {
    entry.addEventListener("error", function () {
      early("A required script could not be loaded. Check your connection and any content blockers.");
    });
  }
  var visibleMs = 0;
  var tick = setInterval(function () {
    if (window.cosmosReady) {
      clearInterval(tick);
      return;
    }
    if (document.hidden) return;
    visibleMs += 1000;
    if (visibleMs >= 30000) {
      clearInterval(tick);
      early("Startup took too long.");
    }
  }, 1000);
})();
