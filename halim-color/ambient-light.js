function createStageAmbient(stage) {
  const storageKey = "carnation.halim-color.ambient.v1";
  const defaultColor = "#ffc489";
  const defaultStrength = 60;
  const overlay = stage.querySelector(".stage-ambient");
  const controls = stage.querySelector(".ambient-controls");
  const trigger = controls.querySelector(".ambient-trigger");
  const panel = controls.querySelector(".ambient-panel");
  const mobileSlot = stage.parentElement.querySelector(".ambient-mobile-slot");
  const portrait = matchMedia("(max-width: 720px) and (orientation: portrait)");
  const colorInput = panel.querySelector('input[type="color"]');
  const intensity = panel.querySelector('input[type="range"]');
  const amount = panel.querySelector("output");
  let color = defaultColor;
  let strength = 0;
  const falloff = [[0, .42], [.46, .225], [1, 0]];
  const beam = { x: .52, y: .29, width: .72, height: .84 };

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (/^#[0-9a-f]{6}$/i.test(saved?.color) && Number.isInteger(saved.strength)
      && saved.strength >= 0 && saved.strength <= 100) {
      color = saved.color.toLowerCase();
      strength = saved.strength;
    }
  } catch {}

  function colors() {
    const channels = color.match(/[0-9a-f]{2}/gi).map(channel => parseInt(channel, 16)).join(", ");
    return falloff.map(([, weight]) => `rgba(${channels}, ${weight * strength / 100})`);
  }

  function refresh() {
    colorInput.value = color;
    intensity.value = strength;
    amount.value = strength + "%";
    controls.style.setProperty("--lamp-color", strength ? color : "#aaa094");
    if (strength) {
      const stops = colors().map((tone, index) => `${tone} ${falloff[index][0] * 100}%`);
      overlay.style.background = `radial-gradient(ellipse ${beam.width * 100}% ${beam.height * 100}% at ${beam.x * 100}% ${beam.y * 100}%, ${stops.join(", ")})`;
    }
    overlay.hidden = strength === 0;
  }

  function remember() {
    try { localStorage.setItem(storageKey, JSON.stringify({ color, strength })); } catch {}
  }

  function selectColor(next) {
    color = next;
    if (!strength) strength = defaultStrength;
    refresh();
  }

  function showControls(open) {
    const slot = portrait.matches ? mobileSlot : controls;
    if (panel.parentElement !== slot) slot.append(panel);
    panel.hidden = !open;
    mobileSlot.hidden = !open || !portrait.matches;
    trigger.setAttribute("aria-expanded", String(open));
  }

  trigger.addEventListener("click", () => showControls(panel.hidden));
  portrait.addEventListener("change", () => showControls(!panel.hidden));
  showControls(false);

  colorInput.addEventListener("input", () => selectColor(colorInput.value));
  colorInput.addEventListener("change", () => {
    selectColor(colorInput.value);
    remember();
  });
  intensity.addEventListener("input", () => {
    strength = Number(intensity.value);
    refresh();
  });
  intensity.addEventListener("change", remember);
  panel.querySelector("[data-ambient-reset]").addEventListener("click", () => {
    color = defaultColor;
    strength = 0;
    refresh();
    remember();
  });
  refresh();

  return {
    paint(context, width, height) {
      if (!strength) return;
      context.save();
      context.globalCompositeOperation = "screen";
      const rx = width * beam.width;
      const ry = height * beam.height;
      const x = width * beam.x;
      const y = height * beam.y;
      context.translate(x, y);
      context.scale(rx, ry);
      const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      colors().forEach((tone, index) => gradient.addColorStop(falloff[index][0], tone));
      context.fillStyle = gradient;
      context.fillRect(-x / rx, -y / ry, width / rx, height / ry);
      context.restore();
    },
  };
}
