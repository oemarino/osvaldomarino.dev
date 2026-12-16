/* Blog post enhancements: TOC scroll-spy and morphing Copy -> Copied code block buttons. */
(function () {
  'use strict';

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* 1. Sticky desktop TOC scroll-spy */
  var tocNav = document.getElementById('post-toc-nav');
  if (tocNav) {
    var tocLinks = Array.prototype.slice.call(tocNav.querySelectorAll('a[href^="#"]'));
    var headings = [];
    for (var i = 0; i < tocLinks.length; i++) {
      var id = tocLinks[i].getAttribute('href').slice(1);
      var el = document.getElementById(id);
      if (el) headings.push({ link: tocLinks[i], el: el, top: 0 });
    }

    var activeToc = null;
    var tocTicking = false;

    function measureHeadings() {
      for (var j = 0; j < headings.length; j++) {
        headings[j].top = headings[j].el.getBoundingClientRect().top + window.scrollY;
      }
    }

    function updateToc() {
      tocTicking = false;
      if (!headings.length) return;
      var triggerY = window.scrollY + 128;
      var current = headings[0].link;
      for (var j = 0; j < headings.length; j++) {
        if (headings[j].top <= triggerY) {
          current = headings[j].link;
        }
      }
      if (current !== activeToc) {
        if (activeToc) {
          activeToc.classList.remove('is-active');
          activeToc.removeAttribute('aria-current');
        }
        activeToc = current;
        activeToc.classList.add('is-active');
        activeToc.setAttribute('aria-current', 'true');
      }
    }

    function onTocScroll() {
      if (!tocTicking) {
        tocTicking = true;
        requestAnimationFrame(updateToc);
      }
    }

    measureHeadings();
    updateToc();
    window.addEventListener('scroll', onTocScroll, { passive: true });
    window.addEventListener('resize', function () {
      measureHeadings();
      updateToc();
    }, { passive: true });
  }

  /* 2. Code block Copy button with progress-morph feedback (Copy -> Copied ✓) */
  var copyBtns = document.querySelectorAll('.code-copy');
  if (!copyBtns.length) return;

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (e) {
      /* Ignore */
    }
    document.body.removeChild(ta);
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () {
        fallbackCopy(text);
      });
    }
    fallbackCopy(text);
    return Promise.resolve();
  }

  for (var k = 0; k < copyBtns.length; k++) {
    (function (btn) {
      var timer = null;
      if (window.IconSwap) {
        window.IconSwap.setImmediate(btn, 'a');
      }
      btn.addEventListener('click', function () {
        if (btn.getAttribute('data-state') !== 'idle') return;
        var block = btn.closest('.code-block');
        var codeEl = block ? block.querySelector('pre code') : null;
        if (!codeEl) return;

        copyText(codeEl.textContent || '');
        if (window.SiteToast) {
          window.SiteToast.show('Code copied');
        }
        btn.setAttribute('aria-label', 'Code copied');
        btn.setAttribute('aria-pressed', 'true');

        if (window.IconSwap) {
          window.IconSwap.swap(btn, 'b');
        }

        if (reducedMotion.matches) {
          btn.setAttribute('data-state', 'done');
          clearTimeout(timer);
          timer = setTimeout(function () {
            btn.setAttribute('data-state', 'idle');
            btn.setAttribute('aria-label', 'Copy code');
            btn.setAttribute('aria-pressed', 'false');
            if (window.IconSwap) window.IconSwap.swap(btn, 'a');
          }, 1500);
          return;
        }

        // Morph briefly through progress sweep -> Copied ✓ -> idle
        btn.setAttribute('data-state', 'copying');
        clearTimeout(timer);
        timer = setTimeout(function () {
          btn.setAttribute('data-state', 'done');
          timer = setTimeout(function () {
            btn.setAttribute('data-state', 'idle');
            btn.setAttribute('aria-label', 'Copy code');
            btn.setAttribute('aria-pressed', 'false');
            if (window.IconSwap) window.IconSwap.swap(btn, 'a');
          }, 1500);
        }, 200);
      });
    })(copyBtns[k]);
  }
})();
