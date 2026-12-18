"use strict";

(() => {
  const REPOSITORY_CONTENT_URL = "https://api.github.com/repos/Tr-del-ship/theactualgamewebsite/contents";
  const DEFAULT_SETTINGS = {
    siteTitle: "Baseplate Fighting Games Wiki",
    logo: "",
    welcomeHeading: "Welcome to the Baseplate Fighting Games Wiki",
    welcomeSubtext: "Your community guide to the game. Discover badges, master every weapon, explore the maps, and meet the characters.",
    backgroundImage: "",
    backgroundColor: "#141619",
    surfaceColor: "#1e2126",
    accentColor: "#e0a800",
    textColor: "#e6e8eb",
    themePresets: []
  };
  const app = document.querySelector("#app");
  const searchInput = document.querySelector("#wiki-search");
  const searchResults = document.querySelector("#search-results");
  const categoryNav = document.querySelector(".category-nav-items");
  const themeWrap = document.querySelector(".theme-wrap");
  const themeSelect = document.querySelector("#theme-select");
  const state = {
    entries: [],
    categories: [],
    settings: { ...DEFAULT_SETTINGS },
    category: "All",
    searchIndex: -1,
    loadWarning: ""
  };

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function normalize(value) {
    return String(value ?? "").trim().toLocaleLowerCase();
  }

  function safeImageURL(value) {
    const source = String(value ?? "").trim();
    if (!source) return "";
    try {
      const url = new URL(source, window.location.origin);
      if (url.protocol !== "http:" && url.protocol !== "https:") return "";
      return url.href;
    } catch {
      return "";
    }
  }

  function validColor(value) {
    return typeof value === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
  }

  function entryHref(entry) {
    return `/index.html?page=${encodeURIComponent(entry.slug)}`;
  }

  function entryImage(entry) {
    const imageURL = safeImageURL(entry.image);
    if (!imageURL) {
      return `<span class="image-placeholder" aria-hidden="true">${escapeHTML((entry.title || "?").slice(0, 1).toUpperCase())}</span>`;
    }
    return `<img src="${escapeHTML(imageURL)}" alt="${escapeHTML(entry.title)}" loading="lazy">`;
  }

  function safeArticleBody(bodyHTML) {
    const documentBody = new DOMParser().parseFromString(String(bodyHTML ?? ""), "text/html").body;
    const allowedTags = new Set([
      "A", "B", "BLOCKQUOTE", "BR", "CAPTION", "CODE", "DD", "DEL", "DIV", "DL", "DT",
      "EM", "H2", "H3", "H4", "H5", "H6", "HR", "I", "IMG", "LI", "OL", "P", "PRE",
      "S", "SMALL", "SPAN", "STRONG", "SUB", "SUP", "TABLE", "TBODY", "TD", "TFOOT",
      "TH", "THEAD", "TR", "U", "UL"
    ]);
    const removeTags = new Set(["AUDIO", "EMBED", "FORM", "IFRAME", "INPUT", "LINK", "META", "OBJECT", "SCRIPT", "SOURCE", "STYLE", "SVG", "VIDEO"]);

    function sanitizeNode(parent) {
      [...parent.childNodes].forEach((node) => {
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        if (removeTags.has(node.tagName)) {
          node.remove();
          return;
        }

        sanitizeNode(node);

        if (!allowedTags.has(node.tagName)) {
          node.replaceWith(...node.childNodes);
          return;
        }

        const tagName = node.tagName;
        [...node.attributes].forEach((attribute) => {
          const name = attribute.name.toLowerCase();
          const allowedAttribute =
            name === "title" ||
            (tagName === "A" && name === "href") ||
            (tagName === "IMG" && (name === "src" || name === "alt")) ||
            ((tagName === "TD" || tagName === "TH") && (name === "colspan" || name === "rowspan"));
          if (!allowedAttribute) node.removeAttribute(attribute.name);
        });

        if (tagName === "A" && node.hasAttribute("href")) {
          try {
            const url = new URL(node.getAttribute("href").trim(), window.location.href);
            if (!["http:", "https:", "mailto:"].includes(url.protocol)) {
              node.removeAttribute("href");
            } else if (url.origin !== window.location.origin) {
              node.setAttribute("rel", "noopener noreferrer");
              node.setAttribute("target", "_blank");
            }
          } catch {
            node.removeAttribute("href");
          }
        }
        if (tagName === "IMG") {
          const imageURL = safeImageURL(node.getAttribute("src"));
          if (imageURL) node.setAttribute("src", imageURL);
          else node.remove();
        }
      });
    }

    sanitizeNode(documentBody);
    return documentBody.innerHTML;
  }

  function createTableOfContents(articleBody) {
    const headings = [...articleBody.querySelectorAll("h2, h3")];
    if (!headings.length) return "";
    const usedIds = new Set();
    const items = headings.map((heading, index) => {
      const base = normalize(heading.textContent)
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || `section-${index + 1}`;
      let id = base;
      let suffix = 2;
      while (usedIds.has(id)) id = `${base}-${suffix++}`;
      usedIds.add(id);
      heading.id = id;
      return `<li class="${heading.tagName === "H3" ? "is-subheading" : ""}"><a href="#${escapeHTML(id)}">${escapeHTML(heading.textContent.trim())}</a></li>`;
    });

    return `<nav class="toc" aria-label="Contents">
      <div class="toc-title">Contents</div>
      <ol>${items.join("")}</ol>
    </nav>`;
  }

  function getPageSlug() {
    return new URLSearchParams(window.location.search).get("page")?.trim() ?? "";
  }

  function updateActiveNavigation() {
    document.querySelectorAll(".wiki-nav [data-category]").forEach((link) => {
      const active = normalize(link.dataset.category) === normalize(state.category);
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function renderCategoryNavigation() {
    categoryNav.innerHTML = state.categories.map((category) =>
      `<a class="nav-link" href="/index.html?category=${encodeURIComponent(category.name)}" data-category="${escapeHTML(category.name)}">${escapeHTML(category.name)}</a>`
    ).join("");
    categoryNav.querySelectorAll("[data-category]").forEach((link) => {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        updateCategoryInURL(link.dataset.category);
      });
    });
    updateActiveNavigation();
  }

  function updateCategoryInURL(category) {
    const url = new URL(window.location.href);
    url.searchParams.delete("page");
    if (category === "All") url.searchParams.delete("category");
    else url.searchParams.set("category", category);
    history.pushState({}, "", `${url.pathname}${url.search}${url.hash}`);
    state.category = category;
    updateActiveNavigation();
    renderHome();
  }

  function applyPalette(palette) {
    const colors = {
      backgroundColor: validColor(palette.backgroundColor) ? palette.backgroundColor.trim() : DEFAULT_SETTINGS.backgroundColor,
      surfaceColor: validColor(palette.surfaceColor) ? palette.surfaceColor.trim() : DEFAULT_SETTINGS.surfaceColor,
      accentColor: validColor(palette.accentColor) ? palette.accentColor.trim() : DEFAULT_SETTINGS.accentColor,
      textColor: validColor(palette.textColor) ? palette.textColor.trim() : DEFAULT_SETTINGS.textColor
    };
    const root = document.documentElement;
    root.style.setProperty("--bg", colors.backgroundColor);
    root.style.setProperty("--surface", colors.surfaceColor);
    root.style.setProperty("--accent", colors.accentColor);
    root.style.setProperty("--text", colors.textColor);
    document.querySelector('meta[name="theme-color"]').content = colors.backgroundColor;
  }

  function applySettings() {
    const settings = state.settings;
    document.querySelectorAll("[data-site-title]").forEach((element) => {
      element.textContent = settings.siteTitle;
    });
    document.title = settings.siteTitle;

    const logo = document.querySelector(".brand-logo");
    const mark = document.querySelector(".brand-mark");
    const logoURL = safeImageURL(settings.logo);
    if (logoURL) {
      logo.src = logoURL;
      logo.hidden = false;
      mark.hidden = true;
      logo.addEventListener("error", () => {
        logo.hidden = true;
        mark.hidden = false;
      }, { once: true });
    } else {
      logo.hidden = true;
      mark.hidden = false;
    }

    const backgroundImage = safeImageURL(settings.backgroundImage);
    document.documentElement.style.setProperty(
      "--wiki-background-image",
      backgroundImage ? `url("${backgroundImage.replace(/["\\]/g, "\\$&")}")` : "none"
    );

    const palette = {
      backgroundColor: settings.backgroundColor,
      surfaceColor: settings.surfaceColor,
      accentColor: settings.accentColor,
      textColor: settings.textColor
    };
    applyPalette(palette);

    const presets = Array.isArray(settings.themePresets)
      ? settings.themePresets.filter((preset) => preset && typeof preset.name === "string" && preset.name.trim())
      : [];
    if (!presets.length) {
      themeWrap.hidden = true;
      return;
    }
    themeWrap.hidden = false;
    themeSelect.innerHTML = `<option value="default">Default</option>${presets.map((preset, index) =>
      `<option value="${index}">${escapeHTML(preset.name.trim())}</option>`
    ).join("")}`;
    themeSelect.onchange = () => {
      const selected = presets[Number(themeSelect.value)];
      if (!selected) {
        applyPalette(palette);
        return;
      }
      applyPalette({
        backgroundColor: validColor(selected.backgroundColor) ? selected.backgroundColor : palette.backgroundColor,
        surfaceColor: validColor(selected.surfaceColor) ? selected.surfaceColor : palette.surfaceColor,
        accentColor: validColor(selected.accentColor) ? selected.accentColor : palette.accentColor,
        textColor: validColor(selected.textColor) ? selected.textColor : palette.textColor
      });
    };
  }

  function cardMarkup(entry) {
    return `<a class="entry-card" href="${entryHref(entry)}">
      <div class="entry-image">${entryImage(entry)}</div>
      <div class="entry-card-content">
        <div class="entry-card-meta">
          ${entry.category ? `<span class="tag category-tag">${escapeHTML(entry.category)}</span>` : ""}
          ${entry.rarity ? `<span class="tag rarity-tag">${escapeHTML(entry.rarity)}</span>` : ""}
        </div>
        <h3>${escapeHTML(entry.title)}</h3>
        <p>${escapeHTML(entry.description || "Open this page to explore the full guide.")}</p>
        <span class="read-more">Read article <span aria-hidden="true">→</span></span>
      </div>
    </a>`;
  }

  function categoryTiles() {
    return state.categories.map((category) => {
      const count = state.entries.filter((entry) => normalize(entry.category) === normalize(category.name)).length;
      const description = category.description || `${count} ${count === 1 ? "page" : "pages"}`;
      return `<a class="category-tile" href="/index.html?category=${encodeURIComponent(category.name)}" data-category-tile="${escapeHTML(category.name)}">
        <span class="category-tile-copy"><strong>${escapeHTML(category.name)}</strong><span>${escapeHTML(description)}</span></span>
        <span class="category-tile-count">${count}</span>
      </a>`;
    }).join("");
  }

  function currentEntries() {
    return state.category === "All"
      ? state.entries
      : state.entries.filter((entry) => normalize(entry.category) === normalize(state.category));
  }

  function emptyMarkup(category) {
    if (!state.entries.length) {
      return `<section class="empty-state" aria-labelledby="empty-heading">
        <h2 id="empty-heading">No pages have been published yet</h2>
        <p>Add a wiki entry in Pages CMS and it will appear here automatically.</p>
      </section>`;
    }
    return `<section class="empty-state" aria-labelledby="empty-heading">
      <h2 id="empty-heading">No ${escapeHTML(category)} pages yet</h2>
      <p>There aren't any entries in this category right now. Try another category or browse all pages.</p>
    </section>`;
  }

  function renderHome() {
    const entries = currentEntries();
    const categoryHeading = state.category === "All" ? "Explore the Wiki" : `${escapeHTML(state.category)} Pages`;
    const notice = state.loadWarning ? `<p class="load-warning" role="status">${escapeHTML(state.loadWarning)}</p>` : "";
    app.innerHTML = `<section class="welcome-banner" aria-labelledby="welcome-title">
      <div class="welcome-copy">
        <span class="eyebrow">Community game guide</span>
        <h1 id="welcome-title">${escapeHTML(state.settings.welcomeHeading)}</h1>
        <p>${escapeHTML(state.settings.welcomeSubtext)}</p>
      </div>
    </section>
    ${notice}
    <section aria-labelledby="categories-title">
      <div class="section-heading">
        <div><h2 id="categories-title">Browse Categories</h2></div>
      </div>
      <div class="category-grid">${categoryTiles()}</div>
    </section>
    <section aria-labelledby="directory-title">
      <div class="section-heading directory-heading">
        <div><h2 id="directory-title">${categoryHeading}</h2><p>${state.category === "All" ? "Find a guide and get back in the fight." : `Showing entries filed under ${escapeHTML(state.category)}.`}</p></div>
        <span class="section-count">${entries.length} ${entries.length === 1 ? "article" : "articles"}</span>
      </div>
      <div class="filter-row" aria-label="Filter pages by category">
        <button class="filter-chip ${state.category === "All" ? "is-active" : ""}" type="button" data-filter="All">All pages</button>
        ${state.categories.map((category) => `<button class="filter-chip ${normalize(state.category) === normalize(category.name) ? "is-active" : ""}" type="button" data-filter="${escapeHTML(category.name)}">${escapeHTML(category.name)}</button>`).join("")}
      </div>
      ${entries.length ? `<div class="entry-grid">${entries.map(cardMarkup).join("")}</div>` : emptyMarkup(state.category)}
    </section>`;

    app.querySelectorAll("[data-filter]").forEach((button) => {
      button.addEventListener("click", () => updateCategoryInURL(button.dataset.filter));
    });
    app.querySelectorAll("[data-category-tile]").forEach((tile) => {
      tile.addEventListener("click", (event) => {
        event.preventDefault();
        updateCategoryInURL(tile.dataset.categoryTile);
      });
    });
    app.querySelectorAll(".entry-image img").forEach((image) => {
      image.addEventListener("error", () => {
        image.replaceWith(Object.assign(document.createElement("span"), {
          className: "image-placeholder",
          textContent: (image.alt || "?").slice(0, 1).toUpperCase(),
          ariaHidden: "true"
        }));
      }, { once: true });
    });
  }

  function renderArticle(entry) {
    const articleBody = document.createElement("div");
    articleBody.className = "article-body";
    const parsedBody = window.marked.parse(entry.body, { breaks: true });
    articleBody.innerHTML = safeArticleBody(parsedBody);
    const toc = createTableOfContents(articleBody);
    const categoryTag = entry.category ? `<span class="tag category-tag">${escapeHTML(entry.category)}</span>` : "";
    const rarityTag = entry.rarity ? `<span class="tag rarity-tag">${escapeHTML(entry.rarity)}</span>` : "";
    const imageURL = safeImageURL(entry.image);
    const imageMarkup = imageURL
      ? `<img src="${escapeHTML(imageURL)}" alt="${escapeHTML(entry.title)}">`
      : `<span class="image-placeholder" aria-hidden="true">${escapeHTML((entry.title || "?").slice(0, 1).toUpperCase())}</span>`;
    const rows = [
      ["Category", entry.category],
      ["Rarity / Difficulty", entry.rarity],
      ["Page", entry.title]
    ].filter(([, value]) => value).map(([label, value]) => `<div class="infobox-row"><dt>${escapeHTML(label)}</dt><dd>${escapeHTML(value)}</dd></div>`).join("");

    app.innerHTML = `<div class="article-toolbar">
      <a class="back-link" href="/index.html">← Back to Wiki Home</a>
    </div>
    <div class="article-layout">
      <article class="article-main">
        <div class="article-tags">${categoryTag}${rarityTag}</div>
        <h1>${escapeHTML(entry.title)}</h1>
        ${entry.description ? `<p class="article-description">${escapeHTML(entry.description)}</p>` : ""}
        <hr class="article-divider">
        ${toc}
        <div class="article-body">${articleBody.innerHTML || "<p>This page does not have any article text yet.</p>"}</div>
      </article>
      <aside class="infobox" aria-label="${escapeHTML(entry.title)} information">
        <div class="infobox-title">${escapeHTML(entry.title)}</div>
        <div class="infobox-image">${imageMarkup}</div>
        <dl class="infobox-rows">${rows}</dl>
      </aside>
    </div>`;
    app.querySelectorAll(".infobox-image img").forEach((image) => {
      image.addEventListener("error", () => {
        image.replaceWith(Object.assign(document.createElement("span"), {
          className: "image-placeholder",
          textContent: (image.alt || "?").slice(0, 1).toUpperCase(),
          ariaHidden: "true"
        }));
      }, { once: true });
    });
  }

  function renderNotFound(slug) {
    app.innerHTML = `<section class="empty-state article-not-found" aria-labelledby="not-found-title">
      <h2 id="not-found-title">Page not found</h2>
      <p>We couldn't find a wiki page for <code>${escapeHTML(slug)}</code>. It may have been moved or not published yet.</p>
      <a class="primary-link" href="/index.html">Back to Wiki Home</a>
    </section>`;
  }

  function showSearchResults(query) {
    state.searchIndex = -1;
    if (!query.trim()) {
      searchResults.hidden = true;
      searchInput.setAttribute("aria-expanded", "false");
      searchResults.innerHTML = "";
      return;
    }
    const matches = state.entries.filter((entry) =>
      [entry.title, entry.category, entry.rarity, entry.description].some((value) => normalize(value).includes(normalize(query)))
    ).slice(0, 7);
    searchResults.innerHTML = matches.length
      ? matches.map((entry, index) => `<a class="search-result" role="option" aria-selected="false" href="${entryHref(entry)}" data-result-index="${index}">
          <span class="search-result-title">${escapeHTML(entry.title)}</span>
          <span class="search-result-meta">${escapeHTML([entry.category, entry.rarity].filter(Boolean).join(" · ") || "Wiki article")}</span>
        </a>`).join("")
      : `<div class="search-empty">No pages found for “${escapeHTML(query.trim())}”.</div>`;
    searchResults.hidden = false;
    searchInput.setAttribute("aria-expanded", "true");
  }

  function highlightSearchResult(index) {
    const results = [...searchResults.querySelectorAll(".search-result")];
    if (!results.length) return;
    state.searchIndex = (index + results.length) % results.length;
    results.forEach((result, resultIndex) => {
      const highlighted = resultIndex === state.searchIndex;
      result.classList.toggle("is-highlighted", highlighted);
      result.setAttribute("aria-selected", String(highlighted));
    });
    results[state.searchIndex].scrollIntoView({ block: "nearest" });
  }

  function renderCurrentRoute() {
    const slug = getPageSlug();
    if (slug) {
      state.category = "All";
      updateActiveNavigation();
      const entry = state.entries.find((candidate) => normalize(candidate.slug) === normalize(slug));
      if (entry) renderArticle(entry);
      else renderNotFound(slug);
      return;
    }
    const requestedCategory = new URLSearchParams(window.location.search).get("category") ?? "All";
    const category = state.categories.find((candidate) => normalize(candidate.name) === normalize(requestedCategory));
    state.category = requestedCategory === "All" ? "All" : (category?.name ?? "All");
    updateActiveNavigation();
    renderHome();
  }

  async function fetchJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) {
      if (response.status === 404) return null;
      throw new Error(`Request failed (${response.status}): ${url}`);
    }
    return response.json();
  }

  async function loadSettings() {
    const response = await fetch("/site-settings.json", { cache: "no-cache" });
    if (response.status === 404) return { ...DEFAULT_SETTINGS };
    if (!response.ok) throw new Error(`Could not load site settings, please try again. (${response.status}).`);
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("The site settings file must contain a JSON object.");
    }
    return {
      ...DEFAULT_SETTINGS,
      ...data,
      themePresets: Array.isArray(data.themePresets) ? data.themePresets : []
    };
  }

  async function loadWikiEntries() {
    const files = await fetchJson(`${REPOSITORY_CONTENT_URL}/wiki`);
    if (!files) return [];
    if (!Array.isArray(files)) throw new Error("The wiki folder response was not a file list.");
    const jsonFiles = files.filter((file) => file.type === "file" && /\.json$/i.test(file.name));
    const loaded = await Promise.allSettled(jsonFiles.map(async (file) => {
      if (!file.download_url) throw new Error(`${file.name} does not have a download URL.`);
      const data = await fetchJson(file.download_url);
      if (!data || typeof data !== "object" || typeof data.title !== "string" || !data.title.trim()) {
        throw new Error(`${file.name} is missing a valid title.`);
      }
      return {
        slug: file.name.replace(/\.json$/i, ""),
        title: data.title.trim(),
        category: typeof data.category === "string" ? data.category.trim() : "",
        rarity: typeof data.rarity === "string" ? data.rarity.trim() : "",
        image: typeof data.image === "string" ? data.image.trim() : "",
        description: typeof data.description === "string" ? data.description.trim() : "",
        body: typeof data.body === "string" ? data.body : ""
      };
    }));
    const errors = loaded.filter((result) => result.status === "rejected");
    errors.forEach((result) => console.error("Wiki entry failed to load:", result.reason));
    if (errors.length) {
      state.loadWarning = `${errors.length} ${errors.length === 1 ? "page could" : "pages could"} not be loaded. Check the browser console for details.`;
    }
    return loaded
      .filter((result) => result.status === "fulfilled")
      .map((result) => result.value)
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  async function loadCategories() {
    const files = await fetchJson(`${REPOSITORY_CONTENT_URL}/categories`);
    if (!files) return [];
    if (!Array.isArray(files)) throw new Error("The categories folder response was not a file list.");
    const jsonFiles = files.filter((file) => file.type === "file" && /\.json$/i.test(file.name));
    const loaded = await Promise.allSettled(jsonFiles.map(async (file) => {
      if (!file.download_url) throw new Error(`${file.name} does not have a download URL.`);
      const data = await fetchJson(file.download_url);
      if (!data || typeof data !== "object" || typeof data.name !== "string" || !data.name.trim()) {
        throw new Error(`${file.name} is missing a valid category name.`);
      }
      return {
        name: data.name.trim(),
        description: typeof data.description === "string" ? data.description.trim() : "",
        order: Number.isFinite(Number(data.order)) ? Number(data.order) : Number.MAX_SAFE_INTEGER
      };
    }));
    const errors = loaded.filter((result) => result.status === "rejected");
    errors.forEach((result) => console.error("Wiki category failed to load:", result.reason));
    return loaded.filter((result) => result.status === "fulfilled").map((result) => result.value);
  }

  function mergeCategories(configuredCategories, entries) {
    const categories = [...configuredCategories];
    entries.forEach((entry) => {
      if (!entry.category || categories.some((category) => normalize(category.name) === normalize(entry.category))) return;
      categories.push({
        name: entry.category,
        description: "",
        order: Number.MAX_SAFE_INTEGER
      });
    });
    return categories.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  }

  async function loadData() {
    const [settingsResult, entriesResult, categoriesResult] = await Promise.allSettled([
      loadSettings(),
      loadWikiEntries(),
      loadCategories()
    ]);
    if (settingsResult.status === "fulfilled") {
      state.settings = settingsResult.value;
    } else {
      console.error("Unable to load site settings:", settingsResult.reason);
      state.loadWarning = "Site settings could not be loaded. Default branding and colors are in use.";
    }
    if (entriesResult.status === "fulfilled") {
      state.entries = entriesResult.value;
    } else {
      console.error("Unable to load wiki pages:", entriesResult.reason);
      state.loadWarning = "Wiki pages could not be loaded. Check your connection and try again.";
    }
    if (categoriesResult.status === "fulfilled") {
      state.categories = mergeCategories(categoriesResult.value, state.entries);
    } else {
      console.error("Unable to load wiki categories:", categoriesResult.reason);
      state.categories = mergeCategories([], state.entries);
    }
    applySettings();
    renderCategoryNavigation();
    renderCurrentRoute();
  }

  document.querySelector(".nav-link[data-category='All']").addEventListener("click", (event) => {
    event.preventDefault();
    updateCategoryInURL("All");
  });
  searchInput.addEventListener("input", () => showSearchResults(searchInput.value));
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" && !searchResults.hidden) {
      event.preventDefault();
      highlightSearchResult(state.searchIndex + 1);
    } else if (event.key === "ArrowUp" && !searchResults.hidden) {
      event.preventDefault();
      highlightSearchResult(state.searchIndex < 0 ? 0 : state.searchIndex - 1);
    } else if (event.key === "Enter" && state.searchIndex >= 0) {
      const selected = searchResults.querySelectorAll(".search-result")[state.searchIndex];
      if (selected) window.location.href = selected.href;
    } else if (event.key === "Escape") {
      searchResults.hidden = true;
      searchInput.setAttribute("aria-expanded", "false");
      searchInput.blur();
    }
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search-wrap")) {
      searchResults.hidden = true;
      searchInput.setAttribute("aria-expanded", "false");
    }
  });
  window.addEventListener("popstate", renderCurrentRoute);
  loadData();
})();
