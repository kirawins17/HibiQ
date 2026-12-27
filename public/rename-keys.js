// HibiQ's saved settings were kept under its old name ("glow-lyrics." and "gl.") until 3.19. This moves each one to
// "hibiq." once, before anything reads them: it is a plain script ahead of the app's own code in index.html.
(function () {
  try {
    var old = []
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/^(glow-lyrics|gl)\./.test(k)) old.push(k) }
    old.forEach(function (k) {
      var to = 'hibiq.' + k.replace(/^(glow-lyrics|gl)\./, ''), v = localStorage.getItem(k)
      // out first, then in: a full storage has room for one copy, not for two
      localStorage.removeItem(k)
      if (localStorage.getItem(to) !== null) return
      try { localStorage.setItem(to, v) } catch (e) { localStorage.setItem(k, v) }
    })
  } catch (e) { /* storage blocked: there is nothing to move */ }
})()
