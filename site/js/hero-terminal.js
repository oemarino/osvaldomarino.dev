/* Typewriter / stagger reveal for the homepage hero terminal panel. */
(function () {
  'use strict';

  var term = document.getElementById('hero-terminal');
  if (!term) return;

  var lines = Array.prototype.slice.call(term.querySelectorAll('.hero-term__entry'));
  if (!lines.length) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  if (reducedMotion.matches) {
    term.classList.add('is-ready');
    for (var i = 0; i < lines.length; i++) {
      lines[i].classList.add('is-shown');
    }
    return;
  }

  // Capture command text for lightweight typewriter while preserving output text
  var entries = lines.map(function (el) {
    var cmd = el.querySelector('.hero-term__cmd');
    var out = el.querySelector('.hero-term__out');
    var fullCmd = cmd ? cmd.textContent : '';
    if (cmd) cmd.textContent = '';
    return { el: el, cmd: cmd, out: out, fullCmd: fullCmd };
  });

  term.classList.add('is-ready');

  var CHAR_MS = 16;
  var OUT_DELAY_MS = 110;
  var NEXT_LINE_DELAY_MS = 180;

  function runEntry(index) {
    if (index >= entries.length) {
      term.classList.add('is-done');
      return;
    }

    var item = entries[index];
    item.el.classList.add('is-shown');

    if (!item.cmd || !item.fullCmd) {
      if (item.out) item.out.classList.add('is-shown');
      setTimeout(function () {
        runEntry(index + 1);
      }, NEXT_LINE_DELAY_MS);
      return;
    }

    var pos = 0;
    function typeNext() {
      pos += 2; // 2 chars per tick keeps total sequence brisk (~1.2s total)
      item.cmd.textContent = item.fullCmd.slice(0, pos);
      if (pos < item.fullCmd.length) {
        setTimeout(typeNext, CHAR_MS);
      } else {
        setTimeout(function () {
          if (item.out) item.out.classList.add('is-shown');
          setTimeout(function () {
            runEntry(index + 1);
          }, NEXT_LINE_DELAY_MS);
        }, OUT_DELAY_MS);
      }
    }

    typeNext();
  }

  setTimeout(function () {
    runEntry(0);
  }, 160);
})();
