import Phaser from 'phaser';
import { detectLang, setLang } from '../../core/i18n';
import { LocalStore, MemoryStore, loadStores, type KeyValueStore } from '../../core/save/stores';
import { generateEnvironmentTextures } from '../art/environment';
import { generatePaperTextures } from '../art/paper';
import { TelegramBridge, withTimeout } from '../telegram';

const CLOUD_TIMEOUT_MS = 3000;

/** The two save stores; cloud is null outside Telegram or on old clients. */
export interface Stores {
  local: KeyValueStore;
  cloud: KeyValueStore | null;
}

function localStore(): KeyValueStore {
  try {
    const probe = '__soul_probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return new LocalStore(localStorage);
  } catch {
    // storage disabled (private mode, blocked cookies): keep the session playable
    return new MemoryStore();
  }
}

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    generatePaperTextures(this);
    generateEnvironmentTextures(this);
    const next = (this.registry.get('nextScene') as string | undefined) ?? 'title';
    if (next !== 'title') {
      this.scene.start(next);
      return;
    }
    void this.loadSave();
  }

  private async loadSave(): Promise<void> {
    const bridge = new TelegramBridge();
    bridge.init();
    // registered once for the whole app; scenes listen on game.events
    bridge.onClose(() => this.game.events.emit('appClose'));
    bridge.onViewportChanged(() => this.game.events.emit('viewport'));
    const cloudRaw = bridge.cloudStore();
    const local = localStore();
    const cloud = cloudRaw ? withTimeout(cloudRaw, CLOUD_TIMEOUT_MS) : null;
    const { best, writable } = await loadStores(cloud ? [local, cloud] : [local]);
    // A store we could not read (or that holds a save from a newer version) may hold progress we never saw:
    // never overwrite it this session. Local falls back to memory so the run stays playable.
    const stores: Stores = { local: writable[0] ? local : new MemoryStore(), cloud: cloud && writable[1] ? cloud : null };
    setLang(best?.world.lang ?? detectLang(bridge.languageCode() ?? navigator.language));
    this.registry.set('bridge', bridge);
    this.registry.set('stores', stores);
    this.registry.set('savedWorld', best?.world ?? null);
    this.scene.start('title');
  }
}
