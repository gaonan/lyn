const current = new URL(location.href);

if (current.searchParams.get("repair") === "1" ||
    current.searchParams.has("recover") ||
    current.searchParams.get("palette-wall") === "1") {
  const garden = new URL("./garden.html", current);
  garden.search = current.search;
  garden.hash = current.hash;
  location.replace(garden);
} else {
  startArchive();
}

function startArchive() {
  const gallery = document.querySelector(".garden-gallery");
  const list = document.querySelector("#record-list");
  const recordWindow = list.parentElement;
  const status = document.querySelector("#record-status");
  const motion = document.querySelector("#motion-toggle");
  const detail = document.querySelector(".record-detail");
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const keys = ["粉丝数", "转评赞数", "IP 属地", "微博 ID"];
  const shortKeys = ["粉丝", "转评赞", "属地", "ID"];
  const imageTotal = 7;
  const visible = 3;
  const changePhotoEvery = 8500;
  const millisecondsPerRow = 4000;
  let records = [];
  let offset = 0;
  let imageNumber = 0;
  let photoClock;
  let recordFrame;
  let lastFrame;
  let rowHeight = 0;
  let rowProgress = 0;
  let firstRowInTabOrder = 0;
  let photoChanging = false;
  let playing = !preference.matches;

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function openRecord(record) {
    document.querySelector("#detail-name").textContent = record[0];
    document.querySelector("#detail-text").textContent = record[5];
    const metadata = keys.map((key, index) => {
      const item = element("div");
      item.append(element("dt", "", key), element("dd", "", record[index + 1] || "—"));
      return item;
    });
    document.querySelector("#detail-metadata").replaceChildren(...metadata);
    detail.showModal();
    schedule();
  }

  function rowAt(index) {
    const record = records[index % records.length];
    const row = element("li", "record");
    row.append(element("strong", "record-name", record[0]));
    for (const [index, key] of keys.entries()) {
      const value = element("span", "record-metric");
      const label = element("span", "metric-label", shortKeys[index]);
      label.setAttribute("aria-hidden", "true");
      value.setAttribute("aria-label", key + " " + (record[index + 1] || "—"));
      value.append(label, element("span", "record-value", record[index + 1] || "—"));
      row.append(value);
    }
    const quote = element("button", "record-quote");
    quote.type = "button";
    quote.append(element("span", "", record[5]));
    quote.onclick = () => openRecord(record);
    row.append(quote);
    return row;
  }

  async function loadRecords() {
    try {
      const response = await fetch(new URL("./assets/home-archive/records.json?v=2", current));
      if (!response.ok) throw new Error("Records unavailable");
      records = await response.json();
      if (!Array.isArray(records) || !records.length) throw new Error("No records");
      const rolling = records.length > visible;
      const rowCount = rolling ? visible + 1 : records.length;
      list.replaceChildren(...Array.from({length: rowCount}, (_, index) => rowAt(offset + index)));
      recordWindow.toggleAttribute("data-rolling", rolling);
      if (rolling) updateTabOrder();
      sizeRoller();
      status.hidden = true;
      schedule();
    } catch {
      status.textContent = "暂时读不到记录。";
      window.addEventListener("online", loadRecords, {once: true});
    }
  }

  function drawRoller() {
    list.style.transform = "translate3d(0, " + (-rowProgress * rowHeight) + "px, 0)";
  }

  function sizeRoller() {
    rowHeight = list.firstElementChild?.getBoundingClientRect().height ?? 0;
    drawRoller();
  }

  function updateTabOrder() {
    firstRowInTabOrder = rowProgress < 0.5 ? 0 : 1;
    for (let index = 0; index < list.children.length; index++) {
      const inView = index >= firstRowInTabOrder && index < firstRowInTabOrder + visible;
      list.children[index].lastElementChild.tabIndex = inView ? 0 : -1;
    }
  }

  function roll(time) {
    const quoteFocused = list.contains(document.activeElement) && document.activeElement.matches(":focus-visible");
    const elapsed = lastFrame === undefined ? 0 : Math.min(time - lastFrame, 100);
    lastFrame = time;
    if (!quoteFocused) {
      rowProgress += elapsed / millisecondsPerRow;
      if (rowProgress >= 1) {
        rowProgress -= 1;
        // Recycle only after the leading row has moved completely out of view.
        offset = (offset + 1) % records.length;
        list.firstElementChild.remove();
        list.append(rowAt(offset + visible));
        updateTabOrder();
      } else if ((rowProgress < 0.5 ? 0 : 1) !== firstRowInTabOrder) {
        updateTabOrder();
      }
      drawRoller();
    }
    recordFrame = requestAnimationFrame(roll);
  }

  function imageSource(number) {
    return new URL("./assets/home-archive/garden-" + String(number).padStart(2, "0") + ".webp", current).href;
  }

  async function nextPhoto() {
    if (photoChanging || !playing || detail.open || document.hidden) return;
    photoChanging = true;
    try {
      imageNumber = imageNumber % imageTotal + 1;
      const image = new Image();
      image.alt = "康乃馨原来的样子";
      image.src = imageSource(imageNumber);
      await image.decode();
      if (!playing || detail.open) return;
      const previous = gallery.firstElementChild;
      image.dataset.entering = "";
      gallery.append(image);
      gallery.dataset.slide = String(imageNumber);
      if (!preference.matches) {
        const animation = image.getAnimations()[0];
        if (animation) await animation.finished.catch(() => {});
      }
      previous.remove();
      image.removeAttribute("data-entering");
    } catch {
      // A missed image leaves the current frame visible. The next tick continues the sequence.
    } finally {
      photoChanging = false;
    }
  }

  function schedule() {
    clearInterval(photoClock);
    cancelAnimationFrame(recordFrame);
    lastFrame = undefined;
    if (!playing || document.hidden || detail.open) return;
    photoClock = setInterval(nextPhoto, changePhotoEvery);
    if (records.length > visible) recordFrame = requestAnimationFrame(roll);
  }

  function updateMotionControl() {
    const label = playing ? "暂停滚动" : "继续滚动";
    motion.setAttribute("aria-pressed", String(!playing));
    motion.setAttribute("aria-label", label);
    motion.title = label;
    schedule();
  }

  motion.onclick = () => {
    playing = !playing;
    updateMotionControl();
  };
  motion.hidden = false;
  new ResizeObserver(sizeRoller).observe(recordWindow);
  detail.addEventListener("close", schedule);
  document.addEventListener("visibilitychange", schedule);
  updateMotionControl();
  loadRecords();
}
