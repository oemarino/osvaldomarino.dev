/* Sticky header: 8px hairline border, 2px scroll-progress bar, and transform-based scroll-spy underline. */
(function () {
  'use strict';

  var header = document.getElementById('site-header');
  var progressBar = document.getElementById('scroll-progress-bar');
  var nav = document.getElementById('nav-desktop');
  if (!header) return;

  var indicator = nav ? nav.querySelector('.nav-desktop__indicator') : null;
  var navLinks = nav ? Array.prototype.slice.call(nav.querySelectorAll(':scope > a, #nav-work-trigger')) : [];

  // Map nav links (and Work dropdown trigger) that target in-page #sections on this page
  var spyItems = [];
  for (var i = 0; i < navLinks.length; i++) {
    var href = navLinks[i].getAttribute('href') || navLinks[i].getAttribute('data-spy-target') || '';
    if (href.charAt(0) === '#' && href.length > 1) {
      var targetEl = document.getElementById(href.slice(1));
      if (targetEl) {
        spyItems.push({ link: navLinks[i], el: targetEl, top: 0 });
      }
    }
  }

  var activeLink = null;
  var ticking = false;

  function moveIndicator(link) {
    if (!indicator || !nav) return;
    if (!link) {
      indicator.style.opacity = '0';
      return;
    }
    var navRect = nav.getBoundingClientRect();
    var linkRect = link.getBoundingClientRect();
    if (navRect.width === 0 || linkRect.width === 0) return;

    var x = linkRect.left - navRect.left;
    var w = linkRect.width;
    indicator.style.opacity = '1';
    indicator.style.transform =
      'translate3d(' + x.toFixed(2) + 'px, 0, 0) scaleX(' + w.toFixed(2) + ')';
  }

  function setActiveLink(link) {
    if (link === activeLink) return;
    if (activeLink) {
      activeLink.classList.remove('is-active');
      activeLink.removeAttribute('aria-current');
    }
    activeLink = link;
    if (activeLink) {
      activeLink.classList.add('is-active');
      activeLink.setAttribute('aria-current', 'true');
    }
    moveIndicator(activeLink);
  }

  function measureSections() {
    for (var i = 0; i < spyItems.length; i++) {
      var rect = spyItems[i].el.getBoundingClientRect();
      spyItems[i].top = rect.top + window.scrollY;
    }
    spyItems.sort(function (a, b) {
      return a.top - b.top;
    });
  }

  function updateOnScroll() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset || 0;

    // 1. Hairline bottom border after scrolling 8px
    header.setAttribute('data-scrolled', y > 8 ? 'true' : 'false');

    // 2. 2px scroll-progress bar (tied to #post-article on blog posts, else full page)
    if (progressBar) {
      var article = document.getElementById('post-article');
      var ratio = 0;
      if (article) {
        var aRect = article.getBoundingClientRect();
        var aTop = aRect.top + y;
        var aSpan = Math.max(1, article.offsetHeight - window.innerHeight * 0.75);
        ratio = Math.max(0, Math.min(1, (y - aTop + 80) / aSpan));
      } else {
        var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        ratio = maxScroll > 0 ? Math.max(0, Math.min(1, y / maxScroll)) : 0;
      }
      progressBar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
    }

    // 3. Scroll-spy active section
    if (spyItems.length) {
      var maxY = document.documentElement.scrollHeight - window.innerHeight;
      var current = spyItems[0].link;

      if (maxY > 0 && y >= maxY - 24) {
        // Near bottom of page: highlight the last section (Contact)
        current = spyItems[spyItems.length - 1].link;
      } else {
        var triggerY = y + 120;
        for (var i = 0; i < spyItems.length; i++) {
          if (spyItems[i].top <= triggerY) {
            current = spyItems[i].link;
          }
        }
      }
      setActiveLink(current);
    }
  }

  function onScroll() {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateOnScroll);
    }
  }

  function onResize() {
    measureSections();
    updateOnScroll();
    if (activeLink) moveIndicator(activeLink);
  }

  // On non-homepage pages (/blog/...), highlight the link/trigger already marked aria-current="page"
  if (!spyItems.length) {
    var preset = nav ? nav.querySelector('[aria-current="page"], [data-nav-active="true"]') : null;
    if (preset) {
      activeLink = preset;
      preset.classList.add('is-active');
      moveIndicator(preset);
    }
  } else {
    measureSections();
  }

  updateOnScroll();

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(onResize);
  }
})();
