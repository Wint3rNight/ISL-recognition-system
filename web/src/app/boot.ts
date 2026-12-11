// The loading screen, for opening the site only: it's in index.html (so it shows before any of the code arrives) and
// comes down once the first page is ready to look at: on the home page when its 3D world has drawn its first frame,
// elsewhere once the page and its fonts are in. Moving between pages never shows it. index.html also takes it down
// on its own after a few seconds, in case something here never gets to.
let done = false

export function finishBoot() {
  if (done) return
  done = true
  const boot = document.getElementById('boot')
  if (!boot) return
  boot.dataset.done = ''
  const remove = () => boot.remove()
  boot.addEventListener('transitionend', remove, { once: true })
  window.setTimeout(remove, 1000)
}
