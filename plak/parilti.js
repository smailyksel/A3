/* Sıvı dolu plağın içindeki parıltılar. Plak dönerken sıvıyla birlikte
   sürüklenir, durunca yavaşça dibe süzülür, plak itilince savrulurlar.
   Uzunluklar yarıçapa oranlıdır (1 = plağın kenarı). */
'use strict';
class Parilti {
  constructor(tuvaller) {
    this.tuvaller = tuvaller;
    this.orta = tuvaller[1];
    this.veri = new Map(tuvaller.map(t => [t, { renkNo: -1, w: 0, p: [] }]));
    this.calisiyor = false;
    this.donuyor = false;
    this.itis = 0;
    this.x = 0;
    this.az = matchMedia('(prefers-reduced-motion: reduce)');
    this.kare = this.kare.bind(this);
    document.addEventListener('visibilitychange', () => this.baslat());
  }

  boyutla() {
    this.en = this.tuvaller[0].offsetWidth;
    const n = Math.round(this.en * Math.min(2, devicePixelRatio || 1));
    for (const t of this.tuvaller) { if (t.width !== n) t.width = t.height = n; this.ciz(t); }
  }

  renkVer(t, no, acik) {
    const d = this.veri.get(t);
    if (d.renkNo === no) return;
    d.renkNo = no;
    d.w = this.donuyor ? 1.57 : 0;
    // Üç karışım sırayla gelir: yıldız, ince sim, ikisi birden.
    const tur = no % 3, adet = [120, 260, 180][tur];
    d.p = Array.from({ length: adet }, () => {
      const r = Math.sqrt(.22 + Math.random() * .7), a = Math.random() * 6.283;
      const yildiz = tur === 0 ? Math.random() < .85 : tur === 2 && Math.random() < .4;
      return { x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0, r, yildiz, boy: yildiz ? .010 + Math.random() * .013 : .0025 + Math.random() * .0045,
        hiz: .82 + Math.random() * .18, agir: .05 + Math.random() * .1, a, da: (Math.random() - .5) * 3, faz: Math.random() * 6.283,
        renk: ['#fff', '#fff', acik, acik, '#ffe3a0'][Math.floor(Math.random() * 5)] };
    });
    this.ciz(t);
  }

  donus(d) { this.donuyor = d; this.baslat(); }

  /* Plağın yatay konumu değişince sıvı ters yöne çalkalanır. */
  it(dx) {
    if (this.en) this.itis = Math.max(-1.5, Math.min(1.5, this.itis - (dx - this.x) / this.en * 2));
    this.x = dx;
    this.baslat();
  }

  baslat() {
    if (this.calisiyor || document.hidden || this.az.matches) return;
    this.calisiyor = true;
    this.son = 0;
    this.dinlenme = 0;
    requestAnimationFrame(this.kare);
  }

  kare(t) {
    if (document.hidden || this.az.matches) { this.calisiyor = false; return; }
    const dt = this.son ? Math.min(.05, (t - this.son) / 1000) : .016;
    this.son = t;
    this.dinlenme = this.donuyor ? 0 : this.dinlenme + dt;
    for (const c of this.tuvaller) {
      if (c !== this.orta && !this.x) continue; // yandakiler yalnızca geçişte görünür
      this.ilerlet(this.veri.get(c), dt);
      this.ciz(c);
    }
    this.itis *= Math.exp(-dt * 5);
    // Durduktan 25 saniye sonra hepsi dibe inmiştir; pil harcanmasın.
    if (this.dinlenme > 25) { this.calisiyor = false; return; }
    requestAnimationFrame(this.kare);
  }

  ilerlet(d, dt) {
    d.w += ((this.donuyor ? 1.57 : 0) - d.w) * (1 - Math.exp(-dt * (this.donuyor ? 1.6 : .9)));
    const uy = 1 - Math.exp(-dt * 6), don = d.w / 1.57;
    for (const p of d.p) {
      const r = Math.hypot(p.x, p.y) || .01, cek = (p.r - r) * .9 * don;
      const hx = -p.y * d.w * p.hiz + p.x / r * cek + this.itis * p.hiz;
      const hy = p.x * d.w * p.hiz + p.y / r * cek + p.agir * (1.2 - .8 * don);
      p.vx += (hx - p.vx) * uy;
      p.vy += (hy - p.vy) * uy;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const y = Math.hypot(p.x, p.y), ust = .975 - (1 - p.hiz) * .5, alt = .46;
      if (y > ust) { p.x *= ust / y; p.y *= ust / y; }
      else if (y < alt) { p.x *= alt / y; p.y *= alt / y; }
      const oynak = Math.min(1, Math.hypot(p.vx, p.vy) * 3);
      p.a += p.da * dt * oynak;
      p.faz += dt * (.4 + 2.4 * oynak);
    }
  }

  ciz(t) {
    const c = t.getContext('2d'), R = t.width / 2;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, t.width, t.height);
    for (const p of this.veri.get(t).p) {
      const isilti = Math.sin(p.faz), x = R + p.x * R, y = R + p.y * R;
      c.globalAlpha = .38 + .62 * isilti * isilti;
      c.fillStyle = p.renk;
      c.beginPath();
      if (p.yildiz) {
        const en = .35 + .65 * Math.abs(isilti); // dönen pul gibi incelir
        for (let i = 0; i < 10; i++) {
          const a = p.a + i * .6283, u = p.boy * R * (i % 2 ? .45 : 1);
          c.lineTo(x + Math.cos(a) * u * en, y + Math.sin(a) * u);
        }
        c.closePath();
      } else c.arc(x, y, p.boy * R, 0, 6.284);
      c.fill();
    }
    c.globalAlpha = 1;
  }
}
