"use strict";

(() => {
  const REPOSITORY_CONTENT_URL = "https://api.github.com/repos/Tr-del-ship/theactualgamewebsite/contents/wiki";
  const app = document.querySelector("#app");
  const searchInput = document.querySelector("#wiki-search");
  const searchResults = document.querySelector("#search-results");
  const categoryLinks = [...document.querySelectorAll(".nav-link[data-category]")];
  const fixedCategories = [
    { name: "Badges", icon: "✦", color: "#d8aeff" },
    { name: "Weapons", icon: "⚔", color: "#ff9f91" },
    { name: "Maps", icon: "⌖", color: "#77dfb0" },
    { name: "Characters", icon: "♟", color: "#85cfff" }
  ];
  const state = {
    entries: [],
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

  function entryHref(entry) {
    return `/index.html?page=${encodeURIComponent(entry.slug)}`;
  }

  function entryImage(entry, className = "") {
    const imageURL = safeImageURL(entry.image);
    if (!imageURL) {
      return `<span class="image-placeholder" aria-hidden="true">${escapeHTML((entry.title || "?").slice(0, 1).toUpperCase())}</span>`;
    }
    return `<img class="${className}" src="${escapeHTML(imageURL)}" alt="${escapeHTML(entry.title)}" loading="lazy">`;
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
          const href = node.getAttribute("href").trim();
          try {
            const url = new URL(href, window.location.href);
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
      const subheading = heading.tagName === "H3";
      return `<li class="${subheading ? "is-subheading" : ""}"><a href="#${escapeHTML(id)}">${escapeHTML(heading.textContent.trim())}</a></li>`;
    });

    return `<nav class="toc" aria-label="Contents">
      <div class="toc-title"><span aria-hidden="true">☷</span> Contents</div>
      <ol>${items.join("")}</ol>
    </nav>`;
  }

  function getPageSlug() {
    return new URLSearchParams(window.location.search).get("page")?.trim() ?? "";
  }

  function updateActiveNavigation() {
    categoryLinks.forEach((link) => {
      const active = normalize(link.dataset.category) === normalize(state.category);
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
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
    const counts = new Map(fixedCategories.map(({ name }) => [name, 0]));
    state.entries.forEach((entry) => {
      const found = fixedCategories.find(({ name }) => normalize(name) === normalize(entry.category));
      if (found) counts.set(found.name, counts.get(found.name) + 1);
    });
    return fixedCategories.map((category) => `<a class="category-tile" href="/index.html?category=${encodeURIComponent(category.name)}" data-category-tile="${escapeHTML(category.name)}">
      <span class="category-icon" style="--icon-color:${category.color};--icon-bg:${category.color}1c" aria-hidden="true">${category.icon}</span>
      <span class="category-tile-copy"><strong>${escapeHTML(category.name)}</strong><span>${counts.get(category.name)} ${counts.get(category.name) === 1 ? "page" : "pages"}</span></span>
    </a>`).join("");
  }

  function currentEntries() {
    return state.category === "All"
      ? state.entries
      : state.entries.filter((entry) => normalize(entry.category) === normalize(state.category));
  }

  function emptyMarkup(category) {
    if (!state.entries.length) {
      return `<section class="empty-state" aria-labelledby="empty-heading">
        <span class="empty-state-icon" aria-hidden="true">✦</span>
        <h2 id="empty-heading">Your wiki adventure starts here</h2>
        <p>No pages have been published yet. Add a wiki entry in Pages CMS and it will appear here automatically.</p>
      </section>`;
    }
    return `<section class="empty-state" aria-labelledby="empty-heading">
      <span class="empty-state-icon" aria-hidden="true">⌕</span>
      <h2 id="empty-heading">No ${escapeHTML(category)} pages yet</h2>
      <p>There aren't any entries in this category right now. Try another category or browse all pages.</p>
    </section>`;
  }

  function renderHome() {
    const entries = currentEntries();
    const categoryHeading = state.category === "All" ? "Explore the Wiki" : `${escapeHTML(state.category)} Pages`;
    const notice = state.loadWarning
      ? `<p class="load-warning" role="status">${escapeHTML(state.loadWarning)}</p>`
      : "";
    app.innerHTML = `<section class="welcome-banner" aria-labelledby="welcome-title">
      <div class="welcome-copy">
        <span class="eyebrow"><span class="eyebrow-dot" aria-hidden="true"></span> Your community game guide</span>
        <h1 id="welcome-title">Welcome to the<br>Baseplate Fighting Games Wiki</h1>
        <p>Your home for everything in the arena. Discover badges, master every weapon, explore the maps, and meet the characters.</p>
      </div>
      <div class="welcome-art" aria-hidden="true"><span>B</span></div>
    </section>
    ${notice}
    <section aria-labelledby="categories-title">
      <div class="section-heading">
        <div><h2 id="categories-title">Browse Categories</h2><p>Jump into the guides you need.</p></div>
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
        ${fixedCategories.map(({ name }) => `<button class="filter-chip ${normalize(state.category) === normalize(name) ? "is-active" : ""}" type="button" data-filter="${escapeHTML(name)}">${escapeHTML(name)}</button>`).join("")}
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
    const sanitizedBody = safeArticleBody(entry.body);
    const articleBody = document.createElement("div");
    articleBody.className = "article-body";
    articleBody.innerHTML = sanitizedBody;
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
      <a class="back-link" href="/index.html"><span aria-hidden="true">←</span> Back to Wiki Home</a>
      <span class="article-updated-note">Community guide</span>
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
      <span class="empty-state-icon" aria-hidden="true">?</span>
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
    const params = new URLSearchParams(window.location.search);
    const slug = getPageSlug();
    if (slug) {
      state.category = "All";
      updateActiveNavigation();
      const entry = state.entries.find((candidate) => normalize(candidate.slug) === normalize(slug));
      if (entry) renderArticle(entry);
      else renderNotFound(slug);
      return;
    }
    const requestedCategory = params.get("category") ?? "All";
    const knownCategory = fixedCategories.find(({ name }) => normalize(name) === normalize(requestedCategory));
    state.category = knownCategory?.name ?? "All";
    updateActiveNavigation();
    renderHome();
  }

  async function loadEntries() {
    try {
      const response = await fetch(REPOSITORY_CONTENT_URL, {
        headers: { Accept: "application/vnd.github+json" }
      });
      if (response.status === 404) {
        state.entries = [];
        renderCurrentRoute();
        return;
      }
      if (!response.ok) {
        throw new Error(`GitHub returned ${response.status} while looking for wiki pages.`);
      }
      const files = await response.json();
      if (!Array.isArray(files)) {
        throw new Error("The wiki folder response was not a file list.");
      }
      const jsonFiles = files.filter((file) => file.type === "file" && /\.json$/i.test(file.name));
      const loaded = await Promise.allSettled(jsonFiles.map(async (file) => {
        if (!file.download_url) throw new Error(`${file.name} does not have a download URL.`);
        const pageResponse = await fetch(file.download_url);
        if (!pageResponse.ok) throw new Error(`Could not load ${file.name} (${pageResponse.status}).`);
        const data = await pageResponse.json();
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
      state.entries = loaded
        .filter((result) => result.status === "fulfilled")
        .map((result) => result.value)
        .sort((a, b) => a.title.localeCompare(b.title));
      if (errors.length) {
        errors.forEach((result) => console.error("Wiki entry failed to load:", result.reason));
        state.loadWarning = `${errors.length} ${errors.length === 1 ? "page could" : "pages could"} not be loaded. Check the browser console for details.`;
      }
      renderCurrentRoute();
    } catch (error) {
      console.error("Unable to load wiki pages:", error);
      app.innerHTML = `<section class="empty-state error-state" role="alert">
        <span class="empty-state-icon" aria-hidden="true">!</span>
        <h2>Couldn't load the wiki</h2>
        <p>${escapeHTML(error.message || "An unexpected error occurred while loading wiki pages.")} Check your connection and try again.</p>
        <button class="primary-link" type="button" id="retry-load">Try again</button>
      </section>`;
      app.querySelector("#retry-load").addEventListener("click", loadEntries);
    }
  }

  categoryLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      updateCategoryInURL(link.dataset.category);
    });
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
  loadEntries();
})();