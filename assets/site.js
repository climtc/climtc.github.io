"use strict";
(() => {
  document.querySelectorAll('.book-cover img').forEach(image => {
    const unavailable = () => {
      image.closest('.book-cover').hidden = true;
      image.closest('.book').classList.remove('has-cover');
    };
    image.addEventListener('error', unavailable, {once: true});
    if (image.complete && image.naturalWidth === 0) unavailable();
  });
  const search = document.getElementById("public-search");
  const items = [...document.querySelectorAll(".searchable")];
  function connectSlides(panel, video) {
    const frame = panel.querySelector("[data-deck]");
    const topics = panel.querySelector("select");
    const slides = panel.querySelector(".lecture-slides");
    const zoom = panel.querySelector(".slide-zoom");
    const slideError = panel.querySelector(".slide-error");
    const cues = Array.from(topics.options, option => ({
      start: Number(option.value), slide: Number(option.dataset.slide)
    }));
    let deck;
    let shown = -1;
    function followTime() {
      let index = cues.length - 1;
      while (index > 0 && video.currentTime < cues[index].start) index--;
      if (topics.selectedIndex !== index) topics.selectedIndex = index;
      if (panel.open && deck && shown !== index) {
        deck.show(cues[index].slide);
        shown = index;
      }
    }
    frame.addEventListener("load", () => {
      if (!frame.hasAttribute("src") || frame.contentDocument?.URL === "about:blank") return;
      const doc = frame.contentDocument;
      if (!doc || typeof frame.contentWindow.show !== "function" ||
          !cues.every(cue => cue.slide < doc.querySelectorAll(".slide").length)) {
        slideError.hidden = false;
        return;
      }
      // Keep the standalone presentation unchanged. The video controls this view.
      doc.querySelector(".controls")?.remove();
      deck = frame.contentWindow;
      shown = -1;
      followTime();
      zoom.hidden = false;
    });
    video.addEventListener("loadedmetadata", () => {
      topics.disabled = false;
      followTime();
    });
    for (const event of ["timeupdate", "seeking", "seeked", "ended"]) {
      video.addEventListener(event, followTime);
    }
    topics.addEventListener("change", () => {
      video.currentTime = Number(topics.value);
      followTime();
    });
    function enlarge(on) {
      slides.classList.toggle("enlarged", on);
      zoom.textContent = on ? "원래 크기" : "슬라이드 확대";
      zoom.setAttribute("aria-expanded", String(on));
    }
    zoom.addEventListener("click", () => {
      zoom.focus({preventScroll: true});
      enlarge(!slides.classList.contains("enlarged"));
    });
    zoom.addEventListener("keydown", event => {
      if (event.key === "Escape") enlarge(false);
    });
    zoom.addEventListener("blur", () => enlarge(false));
    function openLinkedLecture() {
      if (location.hash === "#" + panel.id) panel.open = true;
    }
    window.addEventListener("hashchange", openLinkedLecture);
    openLinkedLecture();
    video.addEventListener("error", () => { topics.disabled = true; });
    panel.addEventListener("toggle", () => {
      if (panel.open) {
        if (!frame.hasAttribute("src")) frame.src = frame.dataset.deck;
        followTime();
      } else {
        enlarge(false);
        // Stop the deck's orbital animation while the player is hidden.
        if (deck) deck.show(0);
        shown = -1;
      }
    });
  }

  for (const panel of document.querySelectorAll(".lecture-video")) {
    const video = panel.querySelector("video");
    const status = panel.querySelector('[role="status"]');
    const stream = new URL(video.dataset.stream, document.baseURI);
    if (panel.querySelector("[data-deck]")) connectSlides(panel, video);
    let player;
    let loading = false;
    function failed() {
      status.textContent = "영상을 불러오지 못했습니다. 닫았다가 다시 열어 주세요.";
      status.hidden = false;
      player?.destroy();
      player = null;
      video.removeAttribute("src");
      video.load();
    }
    video.addEventListener("error", failed);
    panel.addEventListener("toggle", async () => {
      if (!panel.open) {
        video.pause();
        player?.stopLoad();
        return;
      }
      video.preload = "metadata";
      if (player) {
        player.startLoad(video.currentTime);
        return;
      }
      if (loading || video.hasAttribute("src")) return;
      video.poster = new URL("poster.jpg", stream).href;
      status.hidden = true;
      const nativeHls = video.canPlayType("application/vnd.apple.mpegurl");
      if (nativeHls && (!window.MediaSource || navigator.vendor === "Apple Computer, Inc.")) {
        video.src = stream.href;
        return;
      }
      loading = true;
      try {
        if (!window.Hls) {
          await new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = new URL("hls.light.min.js", stream).href;
            script.onload = resolve;
            script.onerror = reject;
            document.head.append(script);
          });
        }
        if (!panel.open) return;
        if (!window.Hls.isSupported()) {
          if (nativeHls) {
            video.src = stream.href;
            return;
          }
          status.textContent = "이 브라우저에서는 강연 영상 재생을 지원하지 않습니다.";
          status.hidden = false;
          return;
        }
        player = new window.Hls({ enableWorker: false, maxBufferLength: 16, maxMaxBufferLength: 24 });
        player.on(window.Hls.Events.ERROR, (_, data) => {
          if (data.fatal) failed();
        });
        player.loadSource(stream.href);
        player.attachMedia(video);
      } catch {
        failed();
      } finally {
        loading = false;
      }
    });
  }
  const sections = [...document.querySelectorAll(".collection")];
  const clear = document.getElementById("clear-search");
  document.getElementById("search-bar").hidden = false;
  function filter() {
    const query = search.value.trim().normalize("NFC").toLocaleLowerCase();
    let count = 0;
    items.forEach(item => {
      const match = `${item.dataset.search || ""} ${item.textContent}`.normalize("NFC").toLocaleLowerCase().includes(query);
      item.hidden = !match;
      if (!match) item.querySelectorAll(".lecture-video[open]").forEach(panel => { panel.open = false; });
      count += Number(match);
    });
    sections.forEach(section => { section.hidden = ![...section.querySelectorAll(".searchable")].some(item => !item.hidden); });
    clear.hidden = !query;
    document.getElementById("no-results").hidden = count > 0;
    document.getElementById("search-count").textContent = query ? `검색 결과 ${count}개` : `전체 ${count}개`;
  }
  function reset() { search.value = ""; filter(); search.focus(); }
  search.addEventListener("input", filter);
  clear.addEventListener("click", reset);
  document.getElementById("reset-search").addEventListener("click", reset);
  document.querySelectorAll('.site-header nav a,.hero-counts a').forEach(a => a.addEventListener('click', () => {
    if (search.value) { search.value = ""; filter(); }
  }));
})();
