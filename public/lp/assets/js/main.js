/* =========================================================================
   WebGran — main.js
   GSAP 3.15 + ScrollTrigger + SplitText e Lenis 1.3 (em /assets/vendor).
   ========================================================================= */

/* ---------- Links (editar aqui) ----------
   Ainda não foram informados pelo cliente: troque os "#" pelos endereços reais. */
const LINKS = {
  cadastro: '/register',         // "Começar agora" / "Criar conta"
  login: '/login',               // "Entrar"
  whatsapp: '#',                 // "Falar com especialista" / "Negociar por volume"  ex.: https://wa.me/55DDDNUMERO
  instagram: '#',                // ex.: https://instagram.com/perfil
  email: '#',                    // ex.: mailto:contato@dominio.com.br
};

(() => {
  'use strict';

  const root = document.documentElement;
  const hasGSAP = !!(window.gsap && window.ScrollTrigger);
  if (!hasGSAP) { root.classList.remove('js'); }

  /* ---------- escala da composição ---------- */
  const mqMobile = window.matchMedia('(max-width: 767.98px)');
  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scale = () => {
    const w = root.clientWidth || window.innerWidth;
    const s = Math.min(1, w / 1440);
    const m = Math.min(1.2, w / 390);
    root.style.setProperty('--s', s);
    root.style.setProperty('--m', m);
    return mqMobile.matches ? m : s;
  };
  let S = scale();
  window.addEventListener('resize', () => { S = scale(); }, { passive: true });

  /* ---------- links do objeto de configuração ---------- */
  document.querySelectorAll('[data-link]').forEach((a) => {
    const url = LINKS[a.dataset.link];
    if (!url) return;
    a.setAttribute('href', url);
    if (/^https?:/.test(url)) { a.target = '_blank'; a.rel = 'noopener'; }
  });

  /* ---------- brilho seguindo o cursor (cards de vidro) ---------- */
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('[data-glow]').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const k = el.offsetWidth / r.width || 1;  // compensa elementos escalados
        el.style.setProperty('--mx', `${(e.clientX - r.left) * k}px`);
        el.style.setProperty('--my', `${(e.clientY - r.top) * k}px`);
      });
    });
  }

  /* ---------- nav: opaca após rolar + menu mobile ---------- */
  const nav = document.querySelector('[data-nav]');
  const toggle = nav.querySelector('[data-menu-toggle]');
  const panel = nav.querySelector('[data-menu-panel]');
  panel.hidden = false; panel.setAttribute('inert', '');
  const setScrolled = (y) => nav.classList.toggle('is-scrolled', y > 40);
  const setMenu = (open) => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    if (open) panel.removeAttribute('inert'); else panel.setAttribute('inert', '');
  };
  toggle.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
  document.addEventListener('pointerdown', (e) => { if (!nav.contains(e.target)) setMenu(false); });
  mqMobile.addEventListener('change', () => setMenu(false));
  setScrolled(window.scrollY);

  /* ---------- 02: grade 16×5 do "2h40" (opacidades do Figma) ---------- */
  const SQ = [
    [.92, .70, .52, .79, .87, .61, .46, .88, .65, .51, .52, .35, .52, .84, .49, .88],
    [.97, .39, .94, .62, .37, .43, .64, .48, .59, .43, .86, .59, .42, .45, .76, .83],
    [.68, .78, .58, .57, .89, .68, .67, 1, .76, .82, .57, .81, .98, .60, .88, .78],
    [.51, .70, .59, .80],
  ];
  document.querySelectorAll('[data-squares]').forEach((g) => {
    let html = '';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 16; c++) {
        const o = (SQ[r] || [])[c];
        html += `<i style="left:${c * 15.5}px;top:${r * 15}px">${o ? `<b style="opacity:${o}"></b>` : ''}</i>`;
      }
    }
    g.innerHTML = html;
  });

  /* ---------- 05: partículas do palco (um elemento, várias sombras) ---------- */
  document.querySelectorAll('[data-pts]').forEach((el) => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const sh = [];
    for (let i = 0; i < 60; i++) {
      const size = 0.8 + rnd() * 1.9;
      sh.push(`${(rnd() * 600).toFixed(1)}px ${(rnd() * 460).toFixed(1)}px 0 ${((size - 1) / 2).toFixed(2)}px rgba(255,255,255,${(0.35 + rnd() * 0.45).toFixed(2)})`);
    }
    el.style.boxShadow = sh.join(',');
  });

  /* ---------- 06: FAQ (um aberto por vez) ---------- */
  document.querySelectorAll('[data-faq]').forEach((faq) => {
    const items = Array.from(faq.querySelectorAll('.fq__i'));
    const set = (it, open) => {
      it.classList.toggle('is-open', open);
      it.querySelector('.fq__q').setAttribute('aria-expanded', String(open));
      const a = it.querySelector('.fq__a');
      if (open) a.removeAttribute('inert'); else a.setAttribute('inert', '');
    };
    items.forEach((it) => {
      set(it, it.classList.contains('is-open'));
      it.querySelector('.fq__q').addEventListener('click', () => {
        const open = !it.classList.contains('is-open');
        items.forEach((o) => set(o, o === it ? open : false));
      });
    });
  });

  /* ---------- sem GSAP: só o básico ---------- */
  if (!hasGSAP) {
    window.addEventListener('scroll', () => setScrolled(window.scrollY), { passive: true });
    return;
  }

  gsap.registerPlugin(ScrollTrigger);
  if (window.SplitText) gsap.registerPlugin(SplitText);
  const EASE = 'expo.out';                 // ≈ cubic-bezier(.16,1,.3,1)
  const reduce = mqReduce.matches;

  /* ---------- Lenis (smooth scroll) ---------- */
  let lenis = null;
  if (!reduce && window.Lenis) {
    lenis = new Lenis({ autoRaf: false, lerp: 0.1, wheelMultiplier: 1 });
    lenis.on('scroll', ScrollTrigger.update);
    lenis.on('scroll', ({ scroll }) => setScrolled(scroll));
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  } else {
    window.addEventListener('scroll', () => setScrolled(window.scrollY), { passive: true });
  }

  /* âncoras internas com offset da nav */
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href');
    if (id.length < 2) { e.preventDefault(); return; }
    const target = document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    const offset = -(mqMobile.matches ? 84 : 100) * S;
    if (lenis) lenis.scrollTo(target, { offset, duration: 1.2 });
    else window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY + offset, behavior: reduce ? 'auto' : 'smooth' });
  });

  /* ---------- utilitários de animação ---------- */
  const IN = { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.9, ease: EASE, clearProps: 'filter,transform' };
  const FROM = { opacity: 0, y: 20, filter: 'blur(10px)' };

  // count-up: <span data-count="1248.90" data-decimals="2" data-prefix="R$ "></span>
  const fmt = (n, d) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const countUp = (el, opts = {}) => {
    const to = parseFloat(el.dataset.count);
    const d = parseInt(el.dataset.decimals || '0', 10);
    const pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
    const o = { v: parseFloat(el.dataset.from || '0') };
    const write = () => { el.textContent = pre + fmt(o.v, d) + suf; };
    if (reduce) { o.v = to; write(); return null; }
    write();
    return gsap.to(o, { v: to, duration: opts.duration || 1.6, ease: 'power3.out', onUpdate: write, ...opts });
  };
  window.WG = { countUp, LINKS };

  // título por linha: desliza + desfoca → nítido
  const splitLines = (el, vars = {}) => {
    if (!window.SplitText) { return gsap.fromTo(el, FROM, { ...IN, ...vars }); }
    let tween;
    SplitText.create(el, {
      type: 'lines', linesClass: 'split-line', autoSplit: true,
      onSplit(self) {
        gsap.set(el, { opacity: 1 });
        tween = gsap.fromTo(self.lines,
          { opacity: 0, y: 28, filter: 'blur(10px)' },
          { opacity: 1, y: 0, filter: 'blur(0px)', duration: 1.1, ease: EASE, stagger: 0.1, ...vars });
        return tween;
      },
    });
    return tween;
  };

  const mm = gsap.matchMedia();

  /* ---------- reduced motion: tudo visível, nada se mexe ---------- */
  mm.add('(prefers-reduced-motion: reduce)', () => {
    gsap.set('.hero-title, [data-hero-in], .hero-panel, .hero-deco, .nav, [data-reveal], [data-reveal-group] > *', { opacity: 1 });
    document.querySelectorAll('[data-count]').forEach((el) => countUp(el));
  });

  /* ---------- reveal on scroll (seções seguintes) ---------- */
  mm.add('(prefers-reduced-motion: no-preference)', () => {
    gsap.utils.toArray('[data-reveal]').forEach((el) => {
      gsap.fromTo(el, FROM, { ...IN, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
    });
    gsap.utils.toArray('[data-reveal-group]').forEach((g) => {
      gsap.fromTo(g.children, FROM, { ...IN, stagger: 0.08, scrollTrigger: { trigger: g, start: 'top 85%', once: true } });
    });
    gsap.utils.toArray('[data-split]:not(.hero-title)').forEach((el) => {
      ScrollTrigger.create({ trigger: el, start: 'top 88%', once: true, onEnter: () => splitLines(el) });
    });
    gsap.utils.toArray('[data-count]').forEach((el) => {
      ScrollTrigger.create({ trigger: el, start: 'top 90%', once: true, onEnter: () => countUp(el) });
    });
  });

  /* =======================================================================
     MOCKUPS DAS SEÇÕES 02–06 (entram uma vez; loops param fora da tela)
     ======================================================================= */
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const card = (name) => $(`[data-anim="${name}"]`);
  const onView = (el, tl, start = 'top 72%') => ScrollTrigger.create({ trigger: el, start, once: true, onEnter: () => tl.play() });
  // loops só rodam com o elemento na tela; começam quando a entrada termina
  const loops = (el, list) => {
    let on = false, started = false;
    const apply = () => list.forEach((t) => (on && started ? t.resume() : t.pause()));
    ScrollTrigger.create({ trigger: el, start: 'top bottom', end: 'bottom top', onToggle: (s) => { on = s.isActive; apply(); } });
    return () => { started = true; apply(); };
  };
  const bob = (targets, y = -5, d = 2.4) => gsap.to(targets, { y, duration: d, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true, stagger: { each: 0.4, from: 'start' } });
  const click = (t) => gsap.timeline().to(t, { scale: 0.86, duration: 0.12, ease: 'power2.in' }).to(t, { scale: 1, duration: 0.35, ease: 'back.out(3)' });

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    /* 02 · entregas manuais: 0h00 → 2h40 + quadradinhos acendendo */
    {
      const c = card('entregas');
      const hm = $('[data-hm]', c);
      const o = { v: 0 };
      const w = () => { const m = Math.round(o.v); hm.textContent = `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
      const tl = gsap.timeline({ paused: true });
      tl.to(o, { v: +hm.dataset.hm, duration: 1.8, ease: 'power3.out', onUpdate: w }, 0)
        .from($$('.sq b', c), { opacity: 0, scale: 0.3, duration: 0.45, ease: 'back.out(2)', stagger: 0.016 }, 0.1);
      w();
      onView(c, tl);
    }

    /* 02 · mensagens: entram uma a uma, badge +37, cursor */
    {
      const c = card('mensagens');
      const badge = $('[data-badge]', c), cur = $('.cur', c), tile = $('.tile-on', c);
      const n = { v: 0 };
      const tl = gsap.timeline({ paused: true, defaults: { ease: EASE } });
      tl.from($$('.row', c), { opacity: 0, x: -18, duration: 0.7, stagger: 0.18 }, 0)
        .from(tile, { opacity: 0, scale: 0.4, rotation: -24, duration: 0.7, ease: 'back.out(2)' }, 0.3)
        .from(badge, { opacity: 0, scale: 0, duration: 0.55, ease: 'back.out(2.6)' }, 0.55)
        .to(n, { v: 37, duration: 1.2, ease: 'power2.out', onUpdate: () => { badge.textContent = `+${Math.round(n.v)}`; } }, 0.55)
        .from(cur, { opacity: 0, x: 46, y: 40, duration: 1, ease: 'power3.out' }, 0.75)
        .add(click(cur), 1.7);
      badge.textContent = '+0';
      const go = loops(c, [
        gsap.to(badge, { scale: 1.08, duration: 0.9, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true }),
        bob(cur, -4, 1.8),
      ]);
      tl.eventCallback('onComplete', go);
      onView(c, tl);
    }

    /* 02 · custo fixo: barras preenchendo + R$ 9 → R$ 0 */
    {
      const c = card('custo');
      const zero = $('[data-zero]', c);
      const z = { v: 9 };
      const tl = gsap.timeline({ paused: true, defaults: { ease: EASE } });
      tl.from($$('.fld', c), { opacity: 0, y: 10, duration: 0.7, stagger: 0.15 }, 0)
        .from($('[data-fill]', c), { scaleX: 0, transformOrigin: '0 50%', duration: 1, ease: 'power3.inOut' }, 0.4)
        .to(z, { v: 0, duration: 1.2, ease: 'power2.out', onUpdate: () => { zero.textContent = `R$ ${Math.round(z.v)}`; } }, 0.5);
      zero.textContent = 'R$ 9';
      onView(c, tl);
    }

    /* 03 · passo 1: itens do catálogo entrando */
    {
      const c = card('passo1');
      const tl = gsap.timeline({ paused: true, defaults: { ease: EASE } });
      tl.from($('.cat', c), { opacity: 0, y: 26, duration: 0.9 }, 0)
        .from($$('.it', c), { opacity: 0, y: 14, scale: 0.94, duration: 0.6, stagger: 0.1 }, 0.3)
        .from($('.it--on .it__ok', c), { scale: 0, duration: 0.5, ease: 'back.out(3)' }, 1.1);
      const go = loops(c, [gsap.to($$('.it__s', c), { rotation: 360, duration: 1.4, ease: 'none', repeat: -1, paused: true })]);
      tl.eventCallback('onComplete', go);
      onView(c, tl);
    }

    /* 03 · passo 2: escudo + bolhas → verificando → aprovado */
    {
      const c = card('passo2');
      const tl = gsap.timeline({ paused: true, defaults: { ease: EASE } });
      tl.from($('.shield', c), { opacity: 0, scale: 0.88, duration: 0.9 }, 0)
        .from($$('.bub', c), { opacity: 0, scale: 0, duration: 0.6, ease: 'back.out(2.2)', stagger: 0.09 }, 0.15)
        .from($('.vpill', c), { opacity: 0, y: 18, duration: 0.8 }, 0.45)
        .to($('.vpill__lp', c), { scale: 1.18, duration: 0.3, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 1)
        .from($('.apill', c), { opacity: 0, y: 14, scale: 0.94, duration: 0.7 }, 1.9);
      const go = loops(c, [bob($$('.bub', c), -6, 2.6)]);
      tl.eventCallback('onComplete', go);
      onView(c, tl);
    }

    /* 03 · passo 3: card "Conteúdo liberado" → "Ver meus pedidos" + cursor */
    {
      const c = card('passo3');
      const pill = $('.apill', c), cur = $('.cur', c);
      const tl = gsap.timeline({ paused: true, defaults: { ease: EASE } });
      tl.from($('.bk', c), { opacity: 0, y: 20, duration: 0.8 }, 0)
        .from($('.wc', c), { opacity: 0, y: 24, duration: 0.9 }, 0.1)
        .from($('.wc__bar', c), { scaleY: 0, transformOrigin: '50% 0', duration: 0.8 }, 0.5)
        .from(pill, { opacity: 0, y: 12, duration: 0.7 }, 1)
        .from(cur, { opacity: 0, x: -50, y: 34, duration: 0.9, ease: 'power3.out' }, 1.2)
        .add(click(cur), 2)
        .to(pill, { scale: 0.96, duration: 0.12, yoyo: true, repeat: 1 }, 2);
      onView(c, tl);
    }

    /* 04 · chat do Telegram: mensagem → aprovado → "Assistir agora" → cursor */
    {
      const c = card('chat');
      const cur = $('[data-cur]', c), cta = $('.ph__cta', c);
      const tl = gsap.timeline({ paused: true, defaults: { ease: EASE } });
      tl.from($$('.ck li', c), { opacity: 0, x: -10, duration: 0.6, stagger: 0.15 }, 0)
        .from($$('[data-c]', c), { opacity: 0, y: 14, duration: 0.6, stagger: 0.32 }, 0.2)
        .from($$('.cv', c), { opacity: 0, scale: 0.85, duration: 0.5, stagger: 0.08 }, 0.95)
        .from(cur, { opacity: 0, x: 40, y: 34, duration: 1, ease: 'power3.out' }, 1.8)
        .add(click(cur), 2.7)
        .to(cta, { scale: 0.97, duration: 0.12, yoyo: true, repeat: 1 }, 2.7);
      const go = loops(c, [
        bob($$('[data-float]', c), -6, 2.6),
        gsap.fromTo($('.ph__sheen', c), { x: 0 }, { x: 420, duration: 2.6, ease: 'power2.inOut', repeat: -1, repeatDelay: 2.4, paused: true }),
        gsap.to($('[data-halo]', c), { opacity: 0.6, duration: 2.2, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true }),
      ]);
      tl.eventCallback('onComplete', go);
      onView(c, tl);
    }

    /* 04 · gestão: gráfico se desenhando (o valor usa o count-up genérico) */
    {
      const c = card('gestao');
      const tl = gsap.timeline({ paused: true, defaults: { ease: EASE } });
      tl.from($('.sp', c), { opacity: 0, y: 20, duration: 0.8 }, 0)
        .fromTo($('.sp__line', c), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.6, ease: 'power2.inOut' }, 0.35)
        .from($('.sp__area', c), { opacity: 0, duration: 1.2 }, 0.7)
        .from($('.sp__vl', c), { scaleY: 0, transformOrigin: '50% 0', duration: 0.5 }, 1.75)
        .from($('.sp__dot', c), { scale: 0, duration: 0.5, ease: 'back.out(3)' }, 1.8)
        .from($('.sp__tt', c), { opacity: 0, y: 8, duration: 0.5 }, 1.95)
        .from($('.sp__dl', c), { opacity: 0, scale: 0.8, duration: 0.5 }, 1.2);
      onView(c, tl);
    }

    /* 04 · produtos: linhas entrando */
    {
      const c = card('produtos');
      const tl = gsap.timeline({ paused: true, defaults: { ease: EASE } });
      tl.from($$('.row', c), { opacity: 0, y: 14, duration: 0.7, stagger: 0.14 }, 0)
        .from($('.tile-on', c), { opacity: 0, scale: 0.4, rotation: -24, duration: 0.7, ease: 'back.out(2)' }, 0.15)
        .from($('.cur', c), { opacity: 0, x: 36, y: 30, duration: 0.9, ease: 'power3.out' }, 0.6)
        .add(click($('.cur', c)), 1.5);
      onView(c, tl);
    }

    /* 04 · split: fluxo acendendo até "Sua conta" / "Taxa WebGran" */
    {
      const c = card('split');
      const tl = gsap.timeline({ paused: true, defaults: { ease: EASE } });
      tl.from($('.vd', c), { opacity: 0, x: -14, duration: 0.7 }, 0)
        .from($('.pixb', c), { opacity: 0, scale: 0, duration: 0.5, ease: 'back.out(2.5)' }, 0.2)
        .fromTo($('.flx__a', c), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.8, ease: 'power2.inOut' }, 0.5)
        .from($('.flx__b', c), { opacity: 0, duration: 0.6 }, 0.8)
        .from($$('.flx__d', c), { scale: 0, transformOrigin: '50% 50%', duration: 0.4, ease: 'back.out(3)', stagger: 0.25 }, 1)
        .from($('.fm__s', c), { scale: 0, duration: 0.4 }, 0.4)
        .from($('.fm__v', c), { scaleY: 0, duration: 0.8, ease: 'power2.inOut' }, 0.5)
        .from($$('.fm__h', c), { scaleX: 0, duration: 0.4, stagger: 0.25 }, 0.9)
        .from($$('.fm__n', c), { scale: 0, duration: 0.4, ease: 'back.out(3)', stagger: 0.25 }, 1.05)
        .from($$('.acc', c), { opacity: 0, x: 16, duration: 0.7, stagger: 0.25 }, 1.05);
      const go = loops(c, [gsap.to($('.flx__b', c), { strokeDashoffset: -12, duration: 0.8, ease: 'none', repeat: -1, paused: true })]);
      tl.eventCallback('onComplete', go);
      onView(c, tl);
    }

    /* 05 · placas flutuando + partículas */
    {
      const stg = $('[data-stage]');
      const plq = $$('[data-plq]', stg);
      const list = plq.map((p, i) => gsap.to(p, { y: [-9, -12, -7][i], duration: [3.2, 3.8, 2.9][i], ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true, delay: i * 0.4 }));
      list.push(gsap.to($$('.tag', stg), { y: -4, duration: 2.6, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true, stagger: 0.8 }));
      list.push(gsap.to($('[data-pts]', stg), { opacity: 0.55, duration: 2.4, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true }));
      loops(stg, list)();
      gsap.from(plq, { opacity: 0, scale: 0.9, duration: 1.2, ease: EASE, stagger: 0.12, scrollTrigger: { trigger: stg, start: 'top 80%', once: true } });
    }

    /* 05 · tabela: destaque desce linha a linha com o scroll */
    {
      const tb = $('.tb');
      const hl = $$('.tb__hr, .tb__gl', tb);
      let cur = 2;
      const go = (row, instant) => {
        if (row === cur && !instant) return;
        cur = row; tb.dataset.row = row;
        gsap.to(hl, { y: (row - 2) * 76, duration: instant ? 0 : 0.6, ease: EASE, overwrite: true });
      };
      const pick = (self) => go(Math.min(4, Math.floor(self.progress * 4) + 1));
      ScrollTrigger.create({
        trigger: tb, start: 'top 70%', end: 'bottom 40%',
        onUpdate: pick, onRefresh: (self) => go(Math.min(4, Math.floor(self.progress * 4) + 1), true),
      });
    }

    /* 06 · CTA: emblema flutuando */
    {
      const img = $('[data-float-cta]');
      loops(img, [gsap.to(img, { y: -8, duration: 3.4, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true })])();
    }
  });

  /* 05 · tilt 3D das placas seguindo o mouse (só desktop com mouse) */
  mm.add('(min-width: 768px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)', () => {
    const stg = $('[data-stage]'), tilt = $('[data-tilt]', stg), sec = stg.closest('.sec');
    const rx = gsap.quickTo(tilt, 'rotationX', { duration: 0.8, ease: 'power3.out' });
    const ry = gsap.quickTo(tilt, 'rotationY', { duration: 0.8, ease: 'power3.out' });
    const move = (e) => {
      const r = stg.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) / r.width;
      const y = (e.clientY - (r.top + r.height / 2)) / r.height;
      ry(gsap.utils.clamp(-1, 1, x) * 10); rx(gsap.utils.clamp(-1, 1, y) * -8);
    };
    const leave = () => { rx(0); ry(0); };
    sec.addEventListener('pointermove', move);
    sec.addEventListener('pointerleave', leave);
    return () => { sec.removeEventListener('pointermove', move); sec.removeEventListener('pointerleave', leave); };
  });

  /* =======================================================================
     HERO
     ======================================================================= */
  const hero = document.querySelector('.hero');
  const tiltEl = hero.querySelector('[data-panel-tilt]');

  const heroIntro = () => {
    const tl = gsap.timeline({ defaults: { ease: EASE } });
    tl.fromTo('.nav', { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: 1, clearProps: 'transform' }, 0.05);
    tl.add(() => { splitLines(hero.querySelector('.hero-title')); }, 0.15);
    tl.fromTo('[data-hero-in]', FROM, { ...IN, duration: 1, stagger: 0.1 }, 0.5);
    tl.fromTo('.hero-deco', { opacity: 0 }, { opacity: 1, duration: 1.4, ease: 'power2.out' }, 0.7);
    tl.fromTo('.hero-panel', { opacity: 0, y: 90 }, { opacity: 1, y: 0, duration: 1.7, clearProps: 'transform' }, 0.35);
    return tl;
  };

  mm.add({
    desktop: '(min-width: 768px) and (prefers-reduced-motion: no-preference)',
    mobile: '(max-width: 767.98px) and (prefers-reduced-motion: no-preference)',
  }, (ctx) => {
    const { desktop } = ctx.conditions;
    const fx = hero.querySelectorAll(desktop ? '.hero-fx--d' : '.hero-fx--m');
    const q = (sel) => Array.from(fx).flatMap((n) => Array.from(n.querySelectorAll(sel)));

    /* painel: perspective(1200px) + rotateX, deita até 0° com o scroll */
    const BASE = desktop ? 12 : 8;
    const tilt = { k: 1.8, p: 0 };
    const applyTilt = () => gsap.set(tiltEl, { rotationX: BASE * tilt.k * (1 - tilt.p), force3D: true });
    applyTilt();
    gsap.to(tilt, { k: 1, duration: 2, ease: EASE, delay: 0.35, onUpdate: applyTilt });
    gsap.to(tilt, {
      p: 1, ease: 'none', onUpdate: applyTilt,
      scrollTrigger: { trigger: hero, start: 'top top', end: () => `+=${(desktop ? 520 : 360) * S}`, scrub: 0.6, invalidateOnRefresh: true },
    });

    /* luz viva: feixe respirando, impacto pulsando */
    const loops = [
      gsap.fromTo(q('[data-beam]'), { scaleX: 0.96 }, { scaleX: 1.05, duration: 3.4, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      gsap.to(q('.lx-nucleo, .lx-brilho, .lx-cam3, .m-nucleo, .m-brilho'), { opacity: 0.72, duration: 2.3, ease: 'sine.inOut', yoyo: true, repeat: -1, stagger: 0.35 }),
      gsap.fromTo(q('[data-impact]'), { scale: 0.965 }, { scale: 1.04, duration: 2.6, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      gsap.to(q('.lx-imp-nucleo, .lx-nucleobase, .m-imp-nucleo'), { opacity: 0.62, duration: 2.6, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
    ];
    ScrollTrigger.create({
      trigger: hero, start: 'top bottom', end: 'bottom top',
      onToggle: (self) => loops.forEach((t) => (self.isActive ? t.resume() : t.pause())),
    });

    const p = particles(hero.querySelector(desktop ? '[data-particles="d"]' : '[data-particles="m"]'), desktop);
    return () => { p && p.destroy(); };
  });

  // intro do hero (fontes carregadas antes de dividir as linhas)
  if (!reduce) {
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(heroIntro);
  } else {
    particles(hero.querySelector(mqMobile.matches ? '[data-particles="m"]' : '[data-particles="d"]'), !mqMobile.matches, true);
  }

  /* =======================================================================
     Partículas (canvas leve, só na região do feixe)
     ======================================================================= */
  function particles(canvas, desktop, still = false) {
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    const W = desktop ? 600 : 390, H = desktop ? 600 : 168;   // coordenadas do Figma
    const CX = desktop ? 300 : 292;                            // centro do feixe dentro do canvas
    const SD = desktop ? 95 : 42;
    const N = desktop ? 70 : 36;
    const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const make = (y) => ({
      x: CX + gauss() * SD,
      y: y ?? Math.random() * H,
      vy: (desktop ? 7 : 4) + Math.random() * (desktop ? 16 : 9),
      vx: (Math.random() - 0.5) * 3,
      r: (desktop ? 0.45 : 0.35) + Math.random() * (desktop ? 1.05 : 0.7),
      a: 0.25 + Math.random() * 0.65,
      ph: Math.random() * Math.PI * 2,
    });
    let pts = Array.from({ length: N }, () => make());
    let k = 1, visible = true;

    const size = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      k = canvas.width / W;
    };
    const draw = (t) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      for (const p of pts) {
        const edge = Math.min(1, p.y / (H * 0.18), (H - p.y) / (H * 0.12));
        const tw = 0.65 + 0.35 * Math.sin(t * 1.6 + p.ph);
        const al = Math.max(0, p.a * edge * tw);
        ctx.globalAlpha = al;
        ctx.fillStyle = p.r > 1 ? '#ffffff' : '#c9daff';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
    };
    let last = 0;
    const tick = (time) => {
      if (!visible) return;
      const dt = Math.min(0.05, time - last || 0.016); last = time;
      for (const p of pts) {
        p.y -= p.vy * dt; p.x += p.vx * dt;
        if (p.y < -4) Object.assign(p, make(H + 2));
      }
      draw(time);
    };
    size(); draw(0);
    const ro = new ResizeObserver(() => { size(); draw(last); });
    ro.observe(canvas);
    if (still) return { destroy() { ro.disconnect(); } };

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting && !document.hidden; }, { rootMargin: '100px' });
    io.observe(canvas);
    const onVis = () => { visible = !document.hidden; };
    document.addEventListener('visibilitychange', onVis);
    gsap.ticker.add(tick);
    return {
      destroy() {
        gsap.ticker.remove(tick); io.disconnect(); ro.disconnect();
        document.removeEventListener('visibilitychange', onVis);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      },
    };
  }
})();
