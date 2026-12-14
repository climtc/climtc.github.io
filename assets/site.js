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
  function setupLectureView(panel, view) {
    const pair = view.querySelector(".lecture-pair");
    const split = pair.querySelector(".lecture-split");
    const full = view.querySelector(".pair-full");
    const reset = view.querySelector(".split-reset");
    const portrait = matchMedia("(orientation: portrait)");
    const youtube = pair.querySelector("[data-youtube]");
    let share = 50;
    function setShare(value) {
      // The YouTube viewport must remain at least 200px on both axes.
      const space = portrait.matches ? pair.clientHeight - split.clientHeight : pair.clientWidth - split.clientWidth;
      const minimum = youtube && space > 0 ? Math.min(75, Math.max(25, Math.ceil(20000 / space))) : 25;
      split.setAttribute("aria-valuemin", minimum);
      share = Math.max(minimum, Math.min(75, Math.round(value)));
      pair.style.setProperty("--video", share + "fr");
      pair.style.setProperty("--slides", (100 - share) + "fr");
      split.setAttribute("aria-valuenow", share);
      split.setAttribute("aria-valuetext", "영상 " + share + "%, 슬라이드 " + (100 - share) + "%");
      split.dataset.ratio = share + " : " + (100 - share);
    }
    function orient() {
      split.setAttribute("aria-orientation", portrait.matches ? "horizontal" : "vertical");
    }
    portrait.addEventListener("change", orient);
    orient();
    setShare(share);
    if (youtube) new ResizeObserver(() => setShare(share)).observe(pair);
    reset.addEventListener("click", () => setShare(50));
    split.addEventListener("keydown", event => {
      const step = event.shiftKey ? 1 : 5;
      const values = {ArrowLeft: share - step, ArrowUp: share - step,
        ArrowRight: share + step, ArrowDown: share + step, Home: 25, End: 75, Enter: 50};
      if (!Object.hasOwn(values, event.key)) return;
      event.preventDefault();
      setShare(values[event.key]);
    });
    let drag;
    split.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      const vertical = portrait.matches;
      const size = vertical ? "clientHeight" : "clientWidth";
      const axis = vertical ? "clientY" : "clientX";
      drag = {axis, start: event[axis], share, length: pair[size] - split[size]};
      split.setPointerCapture(event.pointerId);
      split.classList.add("dragging");
    });
    split.addEventListener("pointermove", event => {
      if (!drag || !split.hasPointerCapture(event.pointerId)) return;
      setShare(drag.share + 100 * (event[drag.axis] - drag.start) / drag.length);
    });
    split.addEventListener("lostpointercapture", () => {
      drag = null;
      split.classList.remove("dragging");
    });

    // Keep the same media elements mounted so entering fullscreen never restarts HLS.
    const background = [];
    function setFull(on) {
      view.classList.toggle("is-full", on);
      full.textContent = on ? "전체화면 종료" : "함께 전체화면";
      full.setAttribute("aria-pressed", String(on));
      if (!on) {
        background.splice(0).forEach(node => { node.inert = false; });
        if (panel.open) full.focus({preventScroll: true});
      }
    }
    function leave() {
      if (document.fullscreenElement === view) document.exitFullscreen();
      else setFull(false);
    }
    document.addEventListener("fullscreenchange", () => {
      if (document.fullscreenElement === view) setFull(true);
      else if (!document.fullscreenElement && view.classList.contains("is-full")) setFull(false);
    });
    full.addEventListener("click", async () => {
      if (view.classList.contains("is-full")) return leave();
      if (document.fullscreenEnabled && view.requestFullscreen) {
        try {
          await view.requestFullscreen();
          return;
        } catch {
          // Some mobile browsers allow native fullscreen for video only.
        }
      }
      if (!panel.open) return;
      for (let node = view; node !== document.body; node = node.parentElement) {
        for (const sibling of node.parentElement.children) {
          if (sibling === node || sibling.inert) continue;
          sibling.inert = true;
          background.push(sibling);
        }
      }
      setFull(true);
      full.focus({preventScroll: true});
    });
    view.addEventListener("keydown", event => {
      if (event.key === "Escape" && background.length && !event.defaultPrevented) leave();
    });
    panel.addEventListener("toggle", () => {
      if (!panel.open && view.classList.contains("is-full")) leave();
    });
  }

  // Expose the talk's relative timeline to the same slide controller used for Jeju.
  function youtubeLecture(panel) {
    const host = panel.querySelector("[data-youtube]");
    const start = Number(host.dataset.start), end = Number(host.dataset.end);
    const duration = end - start;
    const bar = panel.querySelector(".lecture-time input");
    const elapsed = panel.querySelector(".lecture-time span");
    const replay = panel.querySelector(".lecture-time button");
    const status = panel.querySelector('[role="status"]');
    const clock = new EventTarget();
    let player, timer, timeout, loading = false, ready = false, finished = false;
    let position = 0, dragging = false;
    function display(seconds) {
      const t = Math.floor(seconds);
      bar.value = t;
      elapsed.textContent = [Math.floor(t / 60), t % 60].map(n => String(n).padStart(2,"0")).join(":");
      bar.setAttribute("aria-valuetext", elapsed.textContent + " / " + bar.nextElementSibling.textContent);
    }
    function update(seconds) {
      position = seconds;
      if (!dragging) display(position);
      clock.dispatchEvent(new Event("timeupdate"));
    }
    function halt() {
      clearInterval(timer);
      timer = null;
    }
    function clip(seconds) {
      return {videoId: host.dataset.youtube, startSeconds: start + seconds, endSeconds: end};
    }
    function finish() {
      if (finished) return;
      finished = true;
      halt();
      player.pauseVideo();
      // A click on YouTube's own play button must also restart at the talk.
      player.cueVideoById(clip(0));
      update(duration);
      replay.hidden = false;
    }
    function seek(seconds) {
      if (!ready || !panel.open) return;
      if (seconds >= duration) return finish();
      const state = player.getPlayerState();
      const restart = finished || state !== 2;
      finished = false;
      replay.hidden = true;
      halt();
      update(seconds);
      // Preserve the native end bound on playback and keep a paused seek paused.
      if (restart) player.loadVideoById(clip(seconds));
      else player.seekTo(start + seconds, true);
    }
    Object.defineProperty(clock, "currentTime", {get: () => position, set: seek});
    function sample() {
      if (!ready || finished || !panel.open) return;
      const now = player.getCurrentTime();
      if (!Number.isFinite(now)) return;
      // YouTube may drop endSeconds after seekTo. Guard native seeks as well.
      if (now >= end) return finish();
      if (now < start - 0.5) {
        player.seekTo(start, true);
        return;
      }
      update(Math.max(0, now - start));
    }
    function stateChanged({data}) {
      halt();
      if (!ready) return;
      if (!panel.open) {
        if (data === 1) player.pauseVideo();
        return;
      }
      if (data === 0) return finish();
      if (data === 1) {
        finished = false;
        replay.hidden = true;
        timer = setInterval(sample, 150);
        sample();
      } else if (data === 2 && !finished && player.getCurrentTime() > 0) {
        sample();
      }
    }
    function failed() {
      halt();
      clearTimeout(timeout);
      loading = ready = false;
      bar.disabled = replay.hidden = true;
      clock.dispatchEvent(new Event("error"));
      status.textContent = "영상이 열리지 않으면 아래 유튜브 링크를 이용해 주세요.";
      status.hidden = false;
      player?.destroy();
      player = null;
      host.replaceChildren();
    }
    function mount() {
      if (!panel.open) { clearTimeout(timeout); loading = false; return; }
      const frame = document.createElement("iframe");
      frame.title = "강원대 자유전공 포럼 특별 강연 · YouTube";
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      frame.allow = "autoplay; encrypted-media; picture-in-picture";
      const params = new URLSearchParams({enablejsapi: 1, origin: location.origin,
        start, end, playsinline: 1, fs: 0, rel: 0});
      frame.src = "https://www.youtube.com/embed/" + host.dataset.youtube + "?" + params;
      host.replaceChildren(frame);
      player = new YT.Player(frame, {events: {
        onReady() {
          clearTimeout(timeout);
          ready = true;
          loading = finished = bar.disabled = false;
          status.hidden = true;
          update(0);
          clock.dispatchEvent(new Event("loadedmetadata"));
        },
        onStateChange: stateChanged, onError: failed
      }});
    }
    replay.addEventListener("click", () => seek(0));
    bar.addEventListener("pointercancel", () => { dragging = false; display(position); });
    bar.addEventListener("blur", () => { dragging = false; display(position); });
    bar.addEventListener("input", () => { dragging = true; display(Number(bar.value)); });
    bar.addEventListener("change", () => { dragging = false; seek(Number(bar.value)); });
    panel.addEventListener("toggle", () => {
      if (!panel.open) {
        dragging = false;
        halt();
        if (ready) player.pauseVideo();
        return;
      }
      if (ready || loading) return;
      loading = true;
      status.hidden = true;
      timeout = setTimeout(failed, 30000);
      if (window.YT?.Player) return mount();
      window.onYouTubeIframeAPIReady = () => { if (loading) mount(); };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = failed;
      document.head.append(script);
    });
    return clock;
  }

  function connectSlides(panel, video) {
    const view = panel.querySelector(".lecture-view");
    if (view) setupLectureView(panel, view);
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
      if (panel.querySelector("[data-youtube]")) {
        // v21 show() still needs the hidden navigation buttons.
        doc.querySelector(".nav")?.style.setProperty("display", "none", "important");
      } else doc.querySelector(".controls")?.remove();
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
      if (event.key === "Escape" && slides.classList.contains("enlarged")) {
        event.preventDefault();
        enlarge(false);
      }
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
    if (panel.querySelector("[data-youtube]")) {
      connectSlides(panel, youtubeLecture(panel));
      continue;
    }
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
