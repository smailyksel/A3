(function () {
  "use strict";

  document.getElementById("yil").textContent = String(new Date().getFullYear());

  // Konu seçimi. Betik çalışmazsa bütün konular başlıklarıyla alt alta görünür.
  var secici = document.querySelector(".secici");
  var dugmeler = Array.prototype.slice.call(secici.querySelectorAll("button"));

  function goster(secilen) {
    dugmeler.forEach(function (d) {
      var acik = d === secilen;
      d.setAttribute("aria-selected", String(acik));
      d.tabIndex = acik ? 0 : -1;
      document.getElementById(d.getAttribute("aria-controls")).hidden = !acik;
    });
  }

  dugmeler.forEach(function (d, i) {
    document.getElementById(d.getAttribute("aria-controls")).setAttribute("role", "tabpanel");
    d.addEventListener("click", function () { goster(d); });
    d.addEventListener("keydown", function (e) {
      var yon = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!yon) return;
      e.preventDefault();
      var hedef = dugmeler[(i + yon + dugmeler.length) % dugmeler.length];
      goster(hedef);
      hedef.focus();
    });
  });

  secici.hidden = false;
  document.body.classList.add("sekmeli");
  goster(dugmeler[0]);
})();
