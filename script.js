'use strict';

const THEMES = ['system', 'light', 'dark'];
const root = document.documentElement;
const themeOptions = document.querySelectorAll('[data-theme-opt]');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
let requestedTheme = root.dataset.theme || 'system';
let themeTransition;

function commitTheme(theme) {
  root.dataset.theme = theme;
  themeOptions.forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.themeOpt === theme));
  });
}

function resolveTheme(theme) {
  return theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme;
}

function setTheme(theme, event) {
  if (!THEMES.includes(theme) || theme === requestedTheme) return;
  requestedTheme = theme;
  try {
    localStorage.setItem('portfolio-theme', theme);
  } catch {
    // The current page can still change appearance.
  }

  themeTransition?.skipTransition();
  const fromDialog = event.currentTarget.closest('dialog');
  if (!document.startViewTransition || fromDialog || reducedMotion.matches || resolveTheme(theme) === resolveTheme(root.dataset.theme)) {
    commitTheme(theme);
    return;
  }

  const rect = event.currentTarget.getBoundingClientRect();
  const pointerInput = event.detail > 0;
  const x = pointerInput ? event.clientX : rect.left + rect.width / 2;
  const y = pointerInput ? event.clientY : rect.top + rect.height / 2;
  root.style.setProperty('--theme-x', `${x}px`);
  root.style.setProperty('--theme-y', `${y}px`);

  const transition = document.startViewTransition(() => {
    if (requestedTheme === theme) commitTheme(theme);
  });
  themeTransition = transition;
  transition.finished.then(() => {
    if (themeTransition === transition) themeTransition = undefined;
  });
}

function cycleTheme(event) {
  setTheme(THEMES[(THEMES.indexOf(requestedTheme) + 1) % THEMES.length], event);
}

commitTheme(requestedTheme);
themeOptions.forEach(button => {
  button.addEventListener('click', event => setTheme(button.dataset.themeOpt, event));
});

const menu = document.getElementById('mobile-menu');
const menuToggle = document.querySelector('.menu-toggle');
const menuClose = document.querySelector('.menu-close');

const compactNav = window.matchMedia('(max-width: 1023px)');

function openMenu() {
  if (menu.open) return;
  menu.showModal();
  menuToggle.setAttribute('aria-expanded', 'true');
  document.body.classList.add('menu-open');
  menuClose.focus();
}

function closeMenu() {
  if (!menu.open) return;
  menu.close();
  syncMenuState();
}

function syncMenuState() {
  if (menu.open) return;
  menuToggle.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('menu-open');
}

menuToggle.addEventListener('click', openMenu);
menuClose.addEventListener('click', closeMenu);
menu.addEventListener('close', syncMenuState);
compactNav.addEventListener('change', event => {
  if (!event.matches) closeMenu();
});
function followSectionLink(event, link, dismiss) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const section = document.getElementById(link.hash.slice(1));
  const heading = section?.querySelector('h2');
  if (!heading) return;
  event.preventDefault();
  dismiss?.();
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  section.scrollIntoView();
}

menu.querySelectorAll('a[data-section]').forEach(link => {
  link.addEventListener('click', event => followSectionLink(event, link, closeMenu));
});
document.querySelectorAll('.sidebar-nav a[data-section], .hero-project-link').forEach(link => {
  link.addEventListener('click', event => followSectionLink(event, link));
});

const pageTop = document.getElementById('top');
document.querySelectorAll('a[href="#top"]').forEach(link => {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== '#top') history.pushState(null, '', '#top');
    pageTop.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
  });
});

const commandShortcut = document.querySelector('[data-command-shortcut]');
if (/Mac|iPhone|iPad/.test(navigator.platform)) commandShortcut.textContent = '⌘ K';

const progressBars = document.querySelectorAll('[data-scroll-progress]');
let scrollFrame = 0;

function updateScrollProgress() {
  scrollFrame = 0;
  const scrollRoot = document.scrollingElement ?? root;
  const scrollable = scrollRoot.scrollHeight - scrollRoot.clientHeight;
  const scrolled = Math.max(0, scrollRoot.scrollTop);
  // Fractional viewport pixels can leave scrollTop just short of the exact endpoint.
  const progress = scrollable > 0 ? Math.min(scrolled / scrollable, 1) : 0;
  const fill = scrollable > 0 && scrollable - scrolled < 0.5 ? 1 : progress;
  progressBars.forEach(bar => { bar.style.transform = `scaleX(${fill})`; });
  updateCurrentSection();
}

function scheduleScrollProgress() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScrollProgress);
}

window.addEventListener('scroll', scheduleScrollProgress, { passive: true });
window.addEventListener('resize', scheduleScrollProgress);
window.addEventListener('pageshow', scheduleScrollProgress);
if ('ResizeObserver' in window) {
  new ResizeObserver(scheduleScrollProgress).observe(document.querySelector('main'));
}

const localTime = document.querySelector('[data-local-time]');
const manilaClock = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false
});

function updateLocalTime() {
  const now = new Date();
  localTime.dateTime = now.toISOString();
  localTime.textContent = `${manilaClock.format(now)} PHT`;
}

updateLocalTime();
window.setInterval(updateLocalTime, 1000);

const commandDialog = document.getElementById('command-dialog');
const commandInput = document.querySelector('[data-command-input]');
const commandItems = Array.from(document.querySelectorAll('[data-command-item]'));
const commandEmpty = document.querySelector('[data-command-empty]');
const commandGroups = document.querySelectorAll('[data-command-group]');
let commandOpener;
let commandIndex = 0;

function visibleCommandItems() {
  return commandItems.filter(item => !item.hidden);
}

function selectCommandItem(index) {
  const items = visibleCommandItems();
  commandItems.forEach(item => item.removeAttribute('data-selected'));
  if (!items.length) return;
  commandIndex = (index + items.length) % items.length;
  items[commandIndex].setAttribute('data-selected', 'true');
  if (commandDialog.open) items[commandIndex].scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

function filterCommands() {
  const terms = commandInput.value.toLowerCase().trim().split(/\s+/);
  commandItems.forEach(item => {
    const haystack = `${item.textContent} ${item.dataset.keywords || ''}`.toLowerCase();
    item.hidden = !terms.every(term => haystack.includes(term));
  });
  commandGroups.forEach(group => {
    group.hidden = !group.querySelector('[data-command-item]:not([hidden])');
  });
  commandEmpty.hidden = visibleCommandItems().length > 0;
  selectCommandItem(0);
}

function openCommand() {
  if (commandDialog.open) return;
  commandOpener = menu.open ? menuToggle : document.activeElement;
  closeMenu();
  commandInput.value = '';
  commandCopy.querySelector('span').textContent = 'Copy email address';
  filterCommands();
  commandDialog.showModal();
  commandDialog.querySelector('[data-command-results]').scrollTop = 0;
}

function closeCommand() {
  if (!commandDialog.open) return;
  commandDialog.close();
  if (commandOpener?.getClientRects().length) commandOpener.focus({ preventScroll: true });
}

document.querySelectorAll('[data-command-open]').forEach(button => button.addEventListener('click', openCommand));
document.querySelector('[data-command-close]').addEventListener('click', closeCommand);
commandInput.addEventListener('input', filterCommands);
commandInput.addEventListener('keydown', event => {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    selectCommandItem(commandIndex + 1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    selectCommandItem(commandIndex - 1);
  } else if (event.key === 'Enter') {
    const selected = visibleCommandItems()[commandIndex];
    if (selected) {
      event.preventDefault();
      selected.click();
    }
  }
});

commandDialog.addEventListener('click', event => {
  if (event.target === commandDialog) closeCommand();
});

commandItems.filter(item => item.matches('a')).forEach(link => {
  link.addEventListener('click', event => {
    if (link.hash && link.getAttribute('href').startsWith('#')) {
      followSectionLink(event, link, closeCommand);
    } else {
      closeCommand();
    }
  });
});

document.querySelector('[data-command-theme]').addEventListener('click', event => {
  cycleTheme(event);
  closeCommand();
});

const portraitArea = document.querySelector('[data-portrait-area]');
if (portraitArea) {
  const finePointer = window.matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const directions = new Image();
  const gazeSource = portraitArea.dataset.portraitSource;
  let ready = false;
  let portraitFrame = 0;
  let pointer;

  function resetPortrait() {
    cancelAnimationFrame(portraitFrame);
    portraitFrame = 0;
    pointer = null;
    delete portraitArea.dataset.gaze;
  }

  function renderPortrait() {
    portraitFrame = 0;
    if (!pointer || !ready) return;
    const rect = portraitArea.getBoundingClientRect();
    const x = (pointer.x - rect.left) / rect.width - 0.5;
    const y = (pointer.y - rect.top) / rect.height - 0.5;
    if (Math.abs(x) < .12 && Math.abs(y) < .12) {
      delete portraitArea.dataset.gaze;
      return;
    }
    const column = x < -.15 ? 0 : x > .15 ? 2 : 1;
    const row = y < 0 ? 0 : 1;
    portraitArea.style.setProperty('--gaze-x', `${column * 50}%`);
    portraitArea.style.setProperty('--gaze-y', `${row * 100}%`);
    portraitArea.dataset.gaze = `${row ? 'down' : 'up'}-${['left', 'center', 'right'][column]}`;
  }

  directions.addEventListener('load', () => {
    ready = true;
    renderPortrait();
  }, { once: true });
  document.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || reducedMotion.matches || !finePointer.matches) return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!directions.getAttribute('src')) directions.src = gazeSource;
    if (!portraitFrame) portraitFrame = requestAnimationFrame(renderPortrait);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', resetPortrait);
  document.addEventListener('pointercancel', resetPortrait);
  window.addEventListener('blur', resetPortrait);
  reducedMotion.addEventListener('change', resetPortrait);
  finePointer.addEventListener('change', resetPortrait);
}

const entranceItems = document.querySelectorAll('.proof-grid, .project-card');
if ('IntersectionObserver' in window && !reducedMotion.matches) {
  const entranceObserver = new IntersectionObserver(entries => {
    entries.forEach(({ target, isIntersecting }) => {
      if (!isIntersecting) return;
      target.classList.add('entering');
      entranceObserver.unobserve(target);
    });
  }, { threshold: 0.12 });
  entranceItems.forEach(item => entranceObserver.observe(item));
}

const sectionLinks = [...document.querySelectorAll('a[data-section]')];
const sections = [...document.querySelectorAll('main section[id]')];
let currentSection = null;

function updateCurrentSection() {
  const marker = Math.min(window.innerHeight * 0.35, 220);
  const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const section = atBottom ? sections.at(-1) : sections.findLast(item => item.getBoundingClientRect().top <= marker);
  if (section === currentSection) return;
  currentSection = section;
  sectionLinks.forEach(link => {
    if (link.dataset.section === section?.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}

const CASE_STUDIES = {
  pasahero: {
    title: 'PasaHERO — AI-Assisted Multimodal Navigation',
    eyebrow: 'Capstone · 2025—present · in development',
    image: 'assets/PASAHERO.webp',
    live: 'https://pasahero-uc.vercel.app/',
    summary: 'A commuter-first navigation platform designed around the realities of Cebu City public transportation.',
    challenge: 'Jeepney routes are difficult to understand, transfers are unclear, and commuters lack one dependable source for route, fare, and landmark guidance.',
    response: 'We designed a rule-based recommendation system that compares route availability, estimated fare, walking distance, transfers, and nearby landmarks, then presents the result through an interactive map.',
    role: 'I contribute across responsive interface development, Node and Express services, the MySQL data model, Mapbox integration, recommendation logic, testing, architecture diagrams, and technical documentation.',
    stack: ['React', 'Tailwind CSS', 'Node.js', 'Express', 'MySQL', 'Sequelize', 'Mapbox GL JS', 'Figma']
  },
  ltoreviewer: {
    title: 'LTO Reviewer — Quiz Master',
    eyebrow: 'Driver exam prep · 2025 · live',
    image: 'assets/bettergovfeaturesreviewer.webp',
    summary: 'An interactive exam-preparation platform for Philippine driver’s-license applicants, built to make review faster, clearer, and more mobile-friendly.',
    challenge: 'Static PDFs provide no immediate feedback, make progress difficult to assess, and create a poor study experience on mobile devices.',
    response: 'I built a responsive quiz engine with categorized questions, instant explanations, score summaries, signed quiz sessions, server-side rate limiting, and automated browser tests.',
    role: 'Product design, frontend and API implementation, question-data architecture, security controls, responsive behavior, testing, and deployment.',
    stack: ['Next.js 15', 'React 18', 'TypeScript', 'Tailwind CSS 4', 'API routes', 'Node test runner', 'Playwright', 'Vercel'],
    live: 'https://quizziz-cedrick.vercel.app/',
    feature: 'https://www.facebook.com/share/p/1PLsyqtzPx/'
  },
  clothing: {
    title: '1968 Clothing — E-Commerce Experience',
    eyebrow: 'Brand landing page · 2025 · live',
    image: 'assets/1968 CLOTHING LANDING PAGE.webp',
    summary: 'A fast, responsive product showcase for a contemporary streetwear identity.',
    challenge: 'The brand needed a distinct online presence that could introduce its visual identity and make apparel easy to explore on mobile and desktop.',
    response: 'I created a bold but direct product experience with a responsive catalog, custom card system, interactive imagery, and optimized local assets.',
    role: 'Visual direction, information architecture, responsive frontend development, catalog structure, interaction design, and deployment.',
    stack: ['HTML5', 'CSS3', 'JavaScript', 'Local JSON', 'Git', 'Vercel'],
    live: 'https://1968-clothing.vercel.app/'
  }
};

const caseDialog = document.getElementById('case-dialog');
const caseContent = document.querySelector('[data-dialog-content]');
const caseClose = document.querySelector('[data-dialog-close]');

function caseBlock(title, content) {
  return `<section class="case-block"><h3>${title}</h3><p>${content}</p></section>`;
}

function openCaseStudy(key) {
  const study = CASE_STUDIES[key];
  if (!study) return;
  const tags = study.stack.map(item => `<li>${item}</li>`).join('');
  const liveLink = study.live
    ? `<a class="button button-primary" href="${study.live}" target="_blank" rel="noopener noreferrer">Open live site ↗</a>`
    : '';
  const featureLink = study.feature
    ? `<a class="text-link" href="${study.feature}" target="_blank" rel="noopener noreferrer">BetterGov.ph feature ↗</a>`
    : '';

  caseContent.innerHTML = `
    <div class="case-intro">
      <div>
        <p class="dialog-eyebrow">${study.eyebrow}</p>
        <h2 id="case-dialog-title">${study.title}</h2>
        <p class="dialog-summary">${study.summary}</p>
        ${(liveLink || featureLink) ? `<div class="dialog-actions">${liveLink}${featureLink}</div>` : ''}
      </div>
      <img class="dialog-hero" src="${study.image}" alt="${study.title} project preview">
    </div>
    ${caseBlock('Challenge', study.challenge)}
    ${caseBlock('Response', study.response)}
    ${caseBlock('My role', study.role)}
    <section class="case-block"><h3>Stack</h3><ul>${tags}</ul></section>
  `;
  caseDialog.showModal();
  caseDialog.scrollTop = 0;
}

document.querySelectorAll('[data-case-study]').forEach(button => {
  button.addEventListener('click', () => openCaseStudy(button.dataset.caseStudy));
});

const imageDialog = document.getElementById('image-dialog');
const dialogImage = document.querySelector('[data-dialog-image]');
const dialogCaption = document.querySelector('[data-image-caption]');
const imageCount = document.querySelector('[data-image-count]');
const galleryItems = [...document.querySelectorAll('[data-gallery] button')];
let currentImage = 0;

function showArchiveImage(index) {
  currentImage = (index + galleryItems.length) % galleryItems.length;
  const { image, caption } = galleryItems[currentImage].dataset;
  dialogImage.src = image;
  dialogCaption.textContent = caption;
  imageCount.textContent = `${currentImage + 1} / ${galleryItems.length}`;
}

galleryItems.forEach((button, index) => {
  button.addEventListener('click', () => {
    showArchiveImage(index);
    imageDialog.showModal();
    imageDialog.scrollTop = 0;
  });
});

document.querySelector('[data-image-previous]')?.addEventListener('click', () => showArchiveImage(currentImage - 1));
document.querySelector('[data-image-next]')?.addEventListener('click', () => showArchiveImage(currentImage + 1));
imageDialog?.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  showArchiveImage(currentImage + (event.key === 'ArrowRight' ? 1 : -1));
});

for (const [dialog, closeButton] of [[caseDialog, caseClose], [imageDialog, document.querySelector('[data-image-close]')]]) {
  if (!dialog) continue;
  let backdropPress = false;
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('pointerdown', event => {
    backdropPress = event.target === dialog;
  });
  dialog.addEventListener('click', event => {
    if (backdropPress && event.target === dialog) dialog.close();
    backdropPress = false;
  });
}

document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    if (document.querySelector("dialog[open]:not(#command-dialog, #mobile-menu)")) return;
    event.preventDefault();
    if (commandDialog.open) closeCommand();
    else openCommand();
    return;
  }
  if (event.key === 'Escape' && commandDialog.open) {
    event.preventDefault();
    closeCommand();
    return;
  }
});

const copyButton = document.querySelector('[data-copy-email]');
const commandCopy = document.querySelector('[data-command-copy]');

async function copyEmail() {
  const email = new URL(document.querySelector('.sidebar-contact a').href).pathname;
  try {
    await navigator.clipboard.writeText(email);
    return true;
  } catch {
    return false;
  }
}

const copyStatus = document.querySelector('[data-copy-status]');
copyButton?.addEventListener('click', async () => {
  copyStatus.textContent = '';
  const copied = await copyEmail();
  copyStatus.textContent = copied ? 'Email copied.' : 'Copy unavailable. Select the email address to copy it manually.';
});

commandCopy.addEventListener('click', async () => {
  const copied = await copyEmail();
  commandCopy.querySelector('span').textContent = copied ? 'Email copied' : 'Copy unavailable';
});

document.querySelector('[data-year]').textContent = new Date().getFullYear();

updateScrollProgress();
