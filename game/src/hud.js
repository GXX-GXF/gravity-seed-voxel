// hud.js — the DOM half of the game: the two pills (shards, gravity), the one-line objective, the
// seven-slot hotbar with counts, the toast, the flip flash, and the title, fail and win screens.

import { HOTBAR } from './blocks.js';

const SWATCH = {
  turf: '#5f9e46',
  stone: '#8a9099',
  wood: '#8d6538',
  leaf: '#4c8f45',
  sand: '#d6c489',
  crystal: '#5fd0dd',
  seed: '#8ef0b8',
};

const $ = (id) => document.getElementById(id);

export function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function createHud() {
  const elements = {
    title: $('title'),
    fail: $('fail'),
    win: $('win'),
    hud: $('hud'),
    crosshair: $('crosshair'),
    shardCount: $('shard-count'),
    gravityPill: $('gravity-pill'),
    gravityWord: $('gravity-word'),
    objective: $('objective-text'),
    toast: $('toast'),
    hotbar: $('hotbar'),
    flash: $('flash'),
    winTime: $('win-time'),
    winFlips: $('win-flips'),
    failLine: $('fail-line'),
  };

  /** The hotbar is built once; update() only changes the numbers and the selected slot. */
  const slots = HOTBAR.map((item, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';
    const top = document.createElement('div');
    top.className = 'top';
    const swatch = document.createElement('span');
    swatch.className = item.key === 'seed' ? 'swatch seed' : 'swatch';
    swatch.style.background = SWATCH[item.key] ?? '#888';
    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = String(index + 1);
    top.append(swatch, key);
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = item.label;
    const count = document.createElement('div');
    count.className = 'count';
    count.textContent = '0';
    slot.append(top, name, count);
    elements.hotbar.append(slot);
    return { item, slot, count };
  });

  let toastTimer = 0;
  let lastFlash = -1;

  function setScreen(mode) {
    const playing = mode === 'play';
    elements.hud.hidden = !playing;
    elements.crosshair.hidden = !playing;
    elements.title.hidden = mode !== 'title';
    elements.fail.hidden = mode !== 'lost';
    elements.win.hidden = mode !== 'won';
  }

  return {
    setScreen,
    /**
     * Paint the state of one frame: mode, shards, gravity, inventory counts, the selected slot and
     * the objective line. `view` is a plain summary the game builds.
     */
    update(view) {
      setScreen(view.mode);
      elements.shardCount.textContent = `${view.crystals} / 3`;
      elements.gravityWord.textContent = view.gravity === 'Up' ? 'Up' : 'Down';
      elements.gravityPill.className = `pill ${view.gravity === 'Up' ? 'up' : 'down'}`;
      if (elements.objective.textContent !== view.objective) elements.objective.textContent = view.objective;

      for (let index = 0; index < slots.length; index += 1) {
        const { item, slot, count } = slots[index];
        const value = view.inventory[item.key] ?? 0;
        count.textContent = item.key === 'seed' ? String(value) : String(value);
        slot.classList.toggle('selected', index === view.selected);
        slot.classList.toggle('empty', value === 0);
      }

      elements.winTime.textContent = formatTime(view.winTime ?? 0);
      elements.winFlips.textContent = String(view.flips ?? 0);
      if (view.failLine && elements.failLine.textContent !== view.failLine) elements.failLine.textContent = view.failLine;

      if (view.flash !== undefined && Math.abs(view.flash - lastFlash) > 0.01) {
        elements.flash.style.opacity = String(Math.min(0.85, view.flash * 0.8));
        lastFlash = view.flash;
      }
    },
    /** A short line over the crosshair, faded out after two seconds. */
    toast(message) {
      elements.toast.textContent = message;
      elements.toast.classList.add('show');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => elements.toast.classList.remove('show'), 2000);
    },
  };
}
