import { MusicPlayer } from './audio/music';
import { loadCatalog, type Catalog } from './engine/catalog';
import { Renderer } from './engine/renderer';
import { Core } from './game/core';
import { Game } from './game/game';
import { InputManager } from './input/input';
import { api, type SessionInfo } from './net/api';
import { Connection } from './net/connection';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const message = $('message');
const say = (text: string, ok = false) => { message.textContent = text; message.className = ok ? 'ok' : ''; };

const renderer = new Renderer($<HTMLCanvasElement>('screen'));
const music = new MusicPlayer();
const input = new InputManager($('stick'), $('knob'), $('btn-attack'));
let session: SessionInfo | null = null;
let selectedLook = 1;
let game: Game | null = null;

const assetsReady = loadCatalog();
const coreReady = Core.load();

// Desenha a pré-visualização de um outfit (virado para o sul) num canvas 2D.
function preview(catalog: Catalog, images: Record<string, HTMLImageElement>, look: number): HTMLCanvasElement {
  const c = catalog.creatures[look];
  const cv = document.createElement('canvas');
  cv.className = 'preview';
  cv.width = c.frameW;
  cv.height = c.frameH;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(images[c.sheet], c.x, c.y, c.frameW, c.frameH, 0, 0, c.frameW, c.frameH);
  return cv;
}

async function outfitButtons(container: HTMLElement, looks: number[], current: number, onPick: (look: number) => void) {
  const { catalog, images } = await assetsReady;
  container.innerHTML = '';
  for (const look of looks) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(look === current));
    b.append(preview(catalog, images, look), catalog.creatures[look]?.name ?? `#${look}`);
    b.onclick = () => {
      container.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      onPick(look);
    };
    container.append(b);
  }
}

async function showCharacters(info: SessionInfo) {
  session = info;
  $('login-form').hidden = true;
  $('chars').hidden = false;
  const { catalog, images } = await assetsReady;
  const list = $('char-list');
  list.innerHTML = '';
  for (const ch of info.characters) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.append(preview(catalog, images, ch.look), ch.name);
    b.onclick = () => play(ch.id);
    li.append(b);
    list.append(li);
  }
  if (!info.characters.length) list.innerHTML = '<li class="hint">Nenhum personagem ainda. Crie o primeiro abaixo.</li>';
  selectedLook = info.outfits[0] ?? 1;
  await outfitButtons($('outfit-choices'), info.outfits, selectedLook, l => (selectedLook = l));
}

$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  say('Entrando…', true);
  try {
    await showCharacters(await api.login($<HTMLInputElement>('account').value.trim(), $<HTMLInputElement>('password').value));
    say('');
  } catch (err) { say((err as Error).message); }
});

$('btn-register').addEventListener('click', async () => {
  const account = $<HTMLInputElement>('account').value.trim(), password = $<HTMLInputElement>('password').value;
  if (!$<HTMLFormElement>('login-form').reportValidity()) return;
  try {
    await api.register(account, password);
    say('Conta criada! Entrando…', true);
    await showCharacters(await api.login(account, password));
    say('');
  } catch (err) { say((err as Error).message); }
});

$('create-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!session) return;
  try {
    await showCharacters(await api.createCharacter(session.session, $<HTMLInputElement>('char-name').value.trim(), selectedLook));
    $<HTMLInputElement>('char-name').value = '';
    say('Personagem criado.', true);
  } catch (err) { say((err as Error).message); }
});

async function play(characterId: number) {
  if (!session) return;
  try {
    say('Conectando…', true);
    void music.unlock(); // aproveita o clique para liberar o áudio
    const [{ token }, core, { catalog, images }] = await Promise.all([api.play(session.session, characterId), coreReady, assetsReady]);
    const conn = new Connection(token, characterId);
    conn.onClose = reason => {
      game?.stop();
      game = null;
      $('hud').hidden = true;
      $('touch').hidden = true;
      $('panel').hidden = false;
      say(reason);
    };
    game = new Game(renderer, catalog, images, core, conn, input, music, {
      onChat: (name, text) => {
        const log = $('chat-log');
        const line = document.createElement('div');
        line.textContent = `${name}: ${text}`;
        log.append(line);
        while (log.children.length > 6) log.firstChild!.remove();
        setTimeout(() => line.remove(), 15000);
      },
      onHealth: (hp, max) => {
        $('hp-fill').style.width = `${(100 * hp) / max}%`;
        $('hp-text').textContent = `${hp} / ${max}`;
      },
      onPing: ms => { $('ping').textContent = `${ms} ms`; },
    });
    $('panel').hidden = true;
    $('hud').hidden = false;
    $('touch').hidden = false;
    say('');
  } catch (err) { say((err as Error).message); }
}

// HUD
const chatForm = $<HTMLFormElement>('chat-form'), chatInput = $<HTMLInputElement>('chat-input');
function openChat() { chatForm.hidden = false; input.enabled = false; chatInput.focus(); }
function closeChat() { chatForm.hidden = true; input.enabled = true; chatInput.blur(); }
$('btn-chat').onclick = () => (chatForm.hidden ? openChat() : closeChat());
chatForm.addEventListener('submit', e => { e.preventDefault(); game?.chat(chatInput.value); chatInput.value = ''; closeChat(); });
chatInput.addEventListener('keydown', e => { if (e.key === 'Escape') closeChat(); });
window.addEventListener('keydown', e => { if (e.key === 'Enter' && game && chatForm.hidden) { e.preventDefault(); openChat(); } });

$('btn-mute').onclick = () => { music.setMuted(!music.muted); $('btn-mute').style.opacity = music.muted ? '0.4' : '1'; };
$('btn-outfit').onclick = async () => {
  const picker = $('outfit-picker');
  picker.hidden = false;
  input.enabled = false;
  await outfitButtons($('outfit-picker-list'), session?.outfits ?? [1, 2, 3, 4], game?.me?.look ?? 1, look => game?.setOutfit(look));
};
$('outfit-close').onclick = () => { $('outfit-picker').hidden = true; input.enabled = true; };

// Mostra os controles de toque se o primeiro toque acontecer num aparelho com mouse e tela de toque.
window.addEventListener('touchstart', () => $('touch').classList.add('force'), { once: true });
window.addEventListener('resize', () => renderer.resize(12));
renderer.resize(12);
