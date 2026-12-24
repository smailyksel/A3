(function () {
  "use strict";

  // Telif satırındaki yıl
  var yil = document.getElementById("yil");
  if (yil) yil.textContent = String(new Date().getFullYear());

  // "Kopyala" düğmeleri: panoya yazılamazsa metni seçili bırakır
  function sec(el) {
    var aralik = document.createRange();
    aralik.selectNodeContents(el);
    var secim = window.getSelection();
    secim.removeAllRanges();
    secim.addRange(aralik);
  }

  function bildir(dugme, metin) {
    var eski = dugme.getAttribute("data-etiket") || dugme.textContent;
    dugme.setAttribute("data-etiket", eski);
    dugme.textContent = metin;
    window.clearTimeout(dugme._zaman);
    dugme._zaman = window.setTimeout(function () {
      dugme.textContent = eski;
    }, 2200);
  }

  var dugmeler = document.querySelectorAll(".kopya[data-hedef]");
  Array.prototype.forEach.call(dugmeler, function (dugme) {
    dugme.addEventListener("click", function () {
      var hedef = document.getElementById(dugme.getAttribute("data-hedef"));
      if (!hedef) return;
      var metin = hedef.textContent.replace(/\s+/g, " ").trim();
      var yedek = function () {
        sec(hedef);
        bildir(dugme, "Seçildi");
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(metin).then(function () {
          bildir(dugme, "Kopyalandı");
        }, yedek);
      } else {
        yedek();
      }
    });
  });

  // Süre kutusundan ya da paylaşılan adresten gelen soruyu açık göster
  function ac() {
    var hedef = location.hash.indexOf("#s-") === 0 && document.getElementById(location.hash.slice(1));
    if (!hedef) return;
    if (arama && arama.value) { arama.value = ""; suz(); }
    hedef.open = true;
    hedef.scrollIntoView();
  }

  // Sorularda arama: yazılan her sözcük soruda ya da cevapta geçmeli
  var arama = document.getElementById("soru-ara");
  var sonuc = document.getElementById("ara-sonuc");
  function sade(s) {
    return s.toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g")
      .replace(/ç/g, "c").replace(/ö/g, "o").replace(/ü/g, "u");
  }
  function suz() {
    var sozler = sade(arama.value).split(/\s+/).filter(Boolean);
    var bulunan = 0;
    document.querySelectorAll(".durum").forEach(function (durum) {
      var baslik = durum.querySelector("h3").textContent;
      var gorunen = 0;
      durum.querySelectorAll("details").forEach(function (soru) {
        var metin = sade(baslik + " " + soru.textContent);
        var uyar = sozler.every(function (s) { return metin.indexOf(s) !== -1; });
        soru.hidden = !uyar;
        if (uyar) gorunen++;
      });
      durum.hidden = !gorunen;
      bulunan += gorunen;
    });
    sonuc.textContent = !sozler.length ? "" : bulunan ? bulunan + " soru bulundu" : "Eşleşen soru yok, başka bir sözcük deneyin.";
  }
  if (arama) {
    document.querySelector(".ara").hidden = false;
    arama.addEventListener("input", suz);
    document.querySelectorAll(".secici a, .sureler a").forEach(function (a) {
      a.addEventListener("click", function () {
        if (arama.value) { arama.value = ""; suz(); }
        if (a.hash === location.hash) ac();
      });
    });
  }
  window.addEventListener("hashchange", ac);
  ac();
})();
