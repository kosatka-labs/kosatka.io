// Шапка, меню на телефоне, вкладки блока «Полный цикл» и появление блоков при прокрутке.
(() => {
  // Шапка получает подложку, когда страницу прокрутили.
  const header = document.querySelector('[data-header]')
  if (header) {
    const mark = () => header.classList.toggle('is-stuck', window.scrollY > 8)
    window.addEventListener('scroll', mark, { passive: true })
    mark()
  }

  // Меню на телефоне.
  const toggle = document.querySelector('[data-menu-toggle]')
  const menu = document.querySelector('[data-menu]')
  if (toggle && menu) {
    const set = (open) => {
      menu.hidden = !open
      toggle.setAttribute('aria-expanded', String(open))
    }
    toggle.addEventListener('click', () => set(menu.hidden))
    menu.addEventListener('click', (event) => {
      if (event.target.closest('a')) set(false)
    })
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !menu.hidden) {
        set(false)
        toggle.focus()
      }
    })
  }

  // Вкладки: щелчок и стрелки на клавиатуре.
  document.querySelectorAll('[data-tabs]').forEach((root) => {
    const tabs = [...root.querySelectorAll('[role="tab"]')]
    const select = (tab, focus) => {
      tabs.forEach((item) => {
        const on = item === tab
        item.setAttribute('aria-selected', String(on))
        item.tabIndex = on ? 0 : -1
        document.getElementById(item.getAttribute('aria-controls')).hidden = !on
      })
      if (focus) tab.focus()
    }
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => select(tab, false))
      tab.addEventListener('keydown', (event) => {
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
        if (!step && event.key !== 'Home' && event.key !== 'End') return
        event.preventDefault()
        const next =
          event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + step + tabs.length) % tabs.length
        select(tabs[next], true)
      })
    })
  })

  // Появление блоков при прокрутке. Блок проявляется один раз, когда входит в окно.
  // Скрытое состояние держится на классе js у <html>; его ставит строка в <head>.
  const root = document.documentElement
  if (root.classList.contains('js')) {
    if (!('IntersectionObserver' in window)) {
      root.classList.remove('js')
      return
    }

    // Заголовок делится на слова, каждому слову записывается номер его строки.
    // Строки считаются в момент появления: к нему шрифт и ширина окна уже известны.
    const splitWords = (title) => {
      const words = []
      ;[...title.childNodes].forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          node.classList.add('w')
          words.push(node)
          return
        }
        if (node.nodeType !== Node.TEXT_NODE) return
        const parts = document.createDocumentFragment()
        // Неразрывный пробел слово не делит: «на Яндекс КИТ» поднимается целиком.
        node.textContent.split(/([ \t\n]+)/).forEach((part) => {
          if (!part) return
          if (/^[ \t\n]+$/.test(part)) {
            parts.append(' ')
            return
          }
          const word = document.createElement('span')
          word.className = 'w'
          word.textContent = part
          parts.append(word)
          words.push(word)
        })
        node.replaceWith(parts)
      })
      let line = -1
      let top = null
      words.forEach((word) => {
        if (top === null || Math.abs(word.offsetTop - top) > 4) {
          line += 1
          top = word.offsetTop
        }
        word.style.setProperty('--i', line)
      })
    }

    const reveal = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        // Блок ниже окна ждёт. Блок выше окна (страницу открыли с середины) проявляется сразу.
        if (!entry.isIntersecting && entry.boundingClientRect.bottom >= 0) return
        reveal.unobserve(entry.target)
        if (entry.target.dataset.reveal === 'lines') splitWords(entry.target)
        entry.target.classList.add('is-in')
      })
    })
    document.querySelectorAll('[data-reveal]').forEach((block) => reveal.observe(block))
  }
})()
